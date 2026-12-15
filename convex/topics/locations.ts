import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator, type PaginationOptions } from "convex/server";
import { stream } from "convex-helpers/server/stream";
import schema from "../schema";
import { query, type QueryCtx } from "../lib/functions";
import type { Doc } from "../_generated/dataModel";
import { createError } from "../lib/errors";
import { readEvidenceLibraryAdminLaunchTarget } from "../evidenceLibraries/setupRecords";
import { readActiveTopicsEnabled } from "../evidenceLibraries/activeTopics";
import { metadataValidator, recordTopicIdsValidator } from "./validators";
import { MAX_LOCATIONS, publicationGroupKey } from "../../lib/topics/identity";

type Location = Doc<"topicLocations">;
export async function linkedDois(ctx: Pick<QueryCtx, "db">, id: string | null) {
  if (!id) return [];
  return (await ctx.db.query("topicOpenAlexDois").withIndex("by_openalexId_and_doi", q => q.eq("openalexId", id)).take(2)).map(row => row.doi);
}

/** Only a copy without its own DOI can move when an OpenAlex work gains or loses a DOI. */
export async function groupOf(ctx: Pick<QueryCtx, "db">, row: Pick<Location, "libraryId" | "itemKey" | "doi" | "openalexId">, links?: Map<string, Promise<string[]>>) {
  const {libraryId, itemKey, doi, openalexId} = row;
  if (doi || !openalexId) return publicationGroupKey(libraryId, itemKey, doi, openalexId, []);
  const dois = links?.get(openalexId) ?? linkedDois(ctx, openalexId);
  links?.set(openalexId, dois);
  return publicationGroupKey(libraryId, itemKey, doi, openalexId, await dois);
}

async function publicLibrary(ctx: QueryCtx, libraryId: Location["libraryId"], withTopics: boolean) {
  const library = await ctx.db.get("evidenceLibraries", libraryId);
  // Every live community its owners haven't unlisted, as the public directory lists them: a paper page lists each one
  // that holds the paper. A topic page lists only those with Topics on, which `topics` says.
  if (!library || library.state !== "active" || library.unlisted) return null;
  const url = await readEvidenceLibraryAdminLaunchTarget(ctx, library);
  return url ? {id: library._id, name: library.name, url, topics: withTopics && await readActiveTopicsEnabled(ctx, library)} : null;
}
/** Read each library and each work's DOI links once per query, including during a regroup. */
export function publicLocations(ctx: QueryCtx, withTopics = false) {
  const cache = new Map<Location["libraryId"], ReturnType<typeof publicLibrary>>();
  const links = new Map<string, Promise<string[]>>();
  return async (row: Location) => {
    if (row.state !== "published" || await groupOf(ctx, row, links) !== row.groupKey) return null;
    if (!cache.has(row.libraryId)) cache.set(row.libraryId, publicLibrary(ctx, row.libraryId, withTopics));
    return cache.get(row.libraryId)!;
  };
}

const libraryFields = {id: v.id("evidenceLibraries"), name: v.string(), url: v.string()};
const publicLibraryValidator = v.object({...libraryFields, topics: v.boolean()});
export const locationValidator = v.object({id: v.id("topicLocations"), itemKey: v.string(), topicIds: recordTopicIdsValidator, metadata: metadataValidator, library: publicLibraryValidator});

/** Page before checking availability. Unavailable copies still occupy their place in the index. */
export function locationsPage(ctx: QueryCtx, groupKey: string, paginationOpts: PaginationOptions) {
  if (groupKey.length > 2200 || paginationOpts.numItems > MAX_LOCATIONS) throw createError("VALIDATION_ERROR", "Invalid location page");
  return ctx.db.query("topicLocations").withIndex("by_groupKey_and_libraryId_and_itemKey", q => q.eq("groupKey", groupKey)).paginate(paginationOpts);
}

export async function eligibleLocations(visible: ReturnType<typeof publicLocations>, rows: Location[]) {
  const eligible = await Promise.all(rows.map(async row => {
    if (!row.metadata) return null;
    const library = await visible(row);
    if (!library) return null;
    return {id: row._id, itemKey: row.itemKey, topicIds: row.topicIds, metadata: row.metadata, library};
  }));
  return eligible.flatMap(row => row ? [row] : []);
}

/** A paper under both its DOI and its work ID. Convex allows one native cursor.
 * Read the work's copies alongside the DOI when the page can show everything it
 * needs. A short page or a tight read budget can still require a second query. */
export const paperLocations = query({
  args: {groupKey: v.string(), also: v.optional(v.string()), paginationOpts: paginationOptsValidator},
  returns: v.object({
    ...paginationResultValidator(v.object({
      id: v.id("topicLocations"), itemKey: v.string(), library: v.object(libraryFields), pdf: metadataValidator.fields.pdf,
    })).fields,
    separate: v.boolean(),
    extraAtLimit: v.boolean(),
  }),
  handler: async (ctx, {groupKey, also, paginationOpts}) => {
    if (also !== undefined && (also.length > 2200 || !also.startsWith("openalex:") || !groupKey.startsWith("doi:") || paginationOpts.cursor !== null)) {
      throw createError("VALIDATION_ERROR", "Invalid paper locations");
    }
    const read = await locationsPage(ctx, groupKey, paginationOpts);
    const visible = publicLocations(ctx);
    const copies = await eligibleLocations(visible, read.page);
    let separate = also !== undefined;
    let extraAtLimit = false;
    // A location can contain a large abstract. Reserve room for the libraries and never
    // expose a helper stream's cursor, which could name an unlisted library.
    const mib = 1024 * 1024;
    const remaining = also && read.page.length ? (await ctx.meta.getTransactionMetrics()).bytesRead.remaining : Infinity;
    if (also && remaining >= 8 * mib) {
      const others = await stream(ctx.db, schema).query("topicLocations")
        .withIndex("by_groupKey_and_libraryId_and_itemKey", q => q.eq("groupKey", also))
        .paginate({cursor: null, numItems: paginationOpts.numItems, maximumBytesRead: Math.min(4 * mib, remaining - 6 * mib)});
      // Like the native page, a full page may have more. Apply the cap before
      // filtering, even if some of the first hundred are no longer public.
      extraAtLimit = others.page.length === MAX_LOCATIONS;
      if (others.isDone || extraAtLimit) {
        copies.push(...await eligibleLocations(visible, others.page));
        separate = false;
      }
    }
    return {
      ...read, separate, extraAtLimit,
      page: copies.map(({id, itemKey, metadata, library}) => ({
        id, itemKey, library: {id: library.id, name: library.name, url: library.url}, pdf: metadata.pdf,
      })),
    };
  },
});
