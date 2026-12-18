/**
 * A saved search's papers for Screen all, read on the server (#341). The request is the one
 * its results page makes (`paramsToBucketSearchFilters`): the same keyword expansion,
 * filters and sort, read through ./openalex.ts; the rating filter is the results page's too.
 */
import { v, type Infer } from "convex/values";
import { abstractFromIndex } from "../../lib/papers/abstract-text";
import { internalMutation, internalQuery, type ActionCtx, type QueryCtx } from "../lib/functions";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createError } from "../lib/errors";
import { spendOpenAlexRequests } from "../lib/rateLimit";
import { screeningPaperInputValidator } from "../screening/validators";
import { currentSearch, restoreSearch, type SavedSearch } from "../../lib/research/records";
import { DEFAULT_SEARCH_PARAMS } from "../../lib/search-params/parsers";
import { searchResultToParams } from "../../lib/search-params/converters";
import { paramsToBucketSearchFilters } from "../../lib/bucket/search-filters";
import { isRatingFilterActive } from "../../lib/search/rating-filter";
import { expandShortcuts, shortcutNames } from "../../lib/query-shortcuts";
import { findSearch, ratingsAmong, shortcutExpansions } from "../research/records";
import { personalWorkspaceOf, type InWorkspace } from "../workspaces/actor";
import { readPaperWork, readSearchRun, searchRequestValidator, type SearchSnapshot } from "./openalex";
import { noPaperIn, paperSources, type SearchSource } from "../../lib/search/source";
import { requestSource } from "../lib/searchSource";
import { paperTitle, toPaperKey } from "../../lib/papers/paper-ref";
import { onceEach } from "../../lib/papers/paper-detail";

/** The fields a screening paper keeps. */
export const SCREENING_FIELDS = "id,display_name,title,doi,publication_year,abstract_inverted_index,authorships,cited_by_count,primary_location,best_oa_location,type,open_access";
/** The fields the assistant reads of a paper: those, and what kind of work it is and whether it's free to read. */
export const ASSISTANT_FIELDS = `${SCREENING_FIELDS},language,publication_date`;

export type SearchPaper = Infer<typeof screeningPaperInputValidator>;

export const savedSearchValidator = v.object({
  clerkId: v.string(),
  request: v.union(searchRequestValidator, v.null()),
  ratingRange: v.union(v.array(v.number()), v.null()),
  /** The revision the search was at when this was read. */
  revision: v.number(),
});
export type SavedSearchRequest = Infer<typeof savedSearchValidator>;

/** A search as its results page reads it: its settings, and the query and OpenAlex request a chat or an extraction keeps of it. Null filters for a query OpenAlex can't read. */
export async function filtersOf(ctx: QueryCtx, workspaceId: Id<"workspaces">, saved: SavedSearch) {
  const params = { ...DEFAULT_SEARCH_PARAMS, ...searchResultToParams(restoreSearch({ ...saved, screeningResponses: [] })), q: saved.query };
  // The workspace's shortcuts this query uses, as the results page expands them.
  const expansions = await shortcutExpansions(ctx, workspaceId, shortcutNames(saved.query));
  const filters = paramsToBucketSearchFilters(params, { expand: (query) => expandShortcuts(query, expansions) });
  // The source it reads goes with the request, so what's kept of it, a job's snapshot among them, stays on that source.
  return { params, filters: filters && { ...filters, openAlexQuery: { ...filters.openAlexQuery, source: await requestSource(ctx, filters.openAlexQuery) } } };
}

/** The request a search's results page makes for it, and its rating filter: a saved search's, or one that's only being tried. */
export async function requestOf(ctx: QueryCtx, { userId, workspaceId }: InWorkspace, saved: SavedSearch, revision: number): Promise<SavedSearchRequest> {
  const user = await ctx.db.get("users", userId);
  if (!user) throw createError("UNAUTHENTICATED", "Authentication required");
  const { params, filters } = await filtersOf(ctx, workspaceId, saved);
  const request = filters?.openAlexQuery ?? null;
  const ratingRange: [number, number] = [params.rmin, params.rmax];
  return { clerkId: user.clerkId, request, ratingRange: isRatingFilterActive(ratingRange, params.rated) ? ratingRange : null, revision };
}

/** The request a saved search's results page makes, and its rating filter. */
export const readSearch = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), searchId: v.string() },
  returns: savedSearchValidator,
  handler: async (ctx, { userId, workspaceId, searchId }) => {
    const reader = { userId, workspaceId };
    const row = await findSearch(ctx, reader.workspaceId, searchId);
    if (!row) throw createError("NOT_FOUND", "Search not found");
    return await requestOf(ctx, reader, currentSearch(row.data), row.revision);
  },
});

/** The person's ratings of these papers. */
export const ratingsOf = internalQuery({
  args: { userId: v.id("users"), paperIds: v.array(v.string()) },
  returns: v.array(v.object({ paperId: v.string(), rating: v.number() })),
  handler: async (ctx, { userId, paperIds }) => {
    if (paperIds.length > PAPERS_A_READ) throw new Error(`Rated papers are read ${PAPERS_A_READ} at a time`);
    return await ratingsAmong(ctx, userId, paperIds);
  },
});

/** Counts requests against the account's OpenAlex allowance, the one its searches spend too. */
export const spendRequests = internalMutation({
  args: { clerkId: v.string(), count: v.number() },
  returns: v.boolean(),
  handler: async (ctx, { clerkId, count }) => spendOpenAlexRequests(ctx, clerkId, count),
});

/** Times a count that lost a race for the counter is tried, and the longest wait before the first retry. */
const SPEND_TRIES = 6;
const SPEND_WAIT_MS = 300;
/**
 * Counts requests against an account's OpenAlex allowance, from an action. Calls made at
 * once write the same counter (the assistant reads ten papers in one step), and those that
 * keep losing the race fail: each is tried again a moment later, further apart each time.
 */
export const spender =
  (ctx: Pick<ActionCtx, "runMutation">, clerkId: string) =>
  async (count: number): Promise<boolean> => {
    for (let tries = 1; ; tries += 1) {
      try {
        return await ctx.runMutation(internal.paperSets.search.spendRequests, { clerkId, count });
      } catch (error) {
        if (tries >= SPEND_TRIES || !/changed while this mutation was being run/.test(String(error))) throw error;
        await new Promise((resolve) => setTimeout(resolve, Math.random() * SPEND_WAIT_MS * tries));
      }
    }
  };

/**
 * A paper by its ID or DOI, as the site reads one: from the source its searches run on, then from OpenAlex when that is
 * our index and it lacks the paper. With the source that held it. Throws when none does.
 */
export async function readPaperById<Paper>(ctx: Pick<ActionCtx, "runQuery" | "runMutation">, clerkId: string, id: string, select: string): Promise<{ paper: Paper; source: SearchSource }> {
  const active: SearchSource = await ctx.runQuery(internal.featureFlags.internal.searchSource, {});
  const found = await readPaperWork<Paper>(id, select, spender(ctx, clerkId), active);
  if (!found) throw createError("NOT_FOUND", noPaperIn(paperSources(id, active)));
  return found;
}

export type Work = {
  id: string;
  display_name?: string | null;
  title?: string | null;
  doi?: string | null;
  publication_year?: number | null;
  publication_date?: string | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  authorships?: Array<{ author?: { id?: string | null; display_name?: string | null } | null; institutions?: Array<{ display_name?: string | null; country_code?: string | null }> | null }> | null;
  cited_by_count?: number | null;
  primary_location?: { source?: { display_name?: string | null } | null; pdf_url?: string | null } | null;
  best_oa_location?: { pdf_url?: string | null } | null;
  type?: string | null;
  language?: string | null;
  open_access?: { is_oa?: boolean | null; oa_url?: string | null; oa_status?: string | null } | null;
  funders?: Array<{ id?: string | null; display_name?: string | null }> | null;
  has_content?: { pdf?: boolean | null } | null;
  /** The ID our index knows it by, where it goes by OpenAlex's (lib/openalex/work-id.ts `appWork`). */
  openscholar_id?: string;
};

/**
 * A search result as a screening reads it: with the record our index knows it by. Our index can hold two records of one
 * OpenAlex work, such as a preprint and the paper: each is a record of its own, so the second is counted as a duplicate
 * merged and not taken for the first read again (convex/screening/gathering.ts `fill`). Nothing else takes the record:
 * a library item or a screen-all result has no place for it.
 */
export const recordOf = (work: Work): SearchPaper => ({ ...toPaper(work), ...(work.openscholar_id ? { record: work.openscholar_id } : {}) });

export function toPaper(work: Work): SearchPaper {
  const authors = onceEach(work.authorships ?? []).flatMap((a) => (a.author?.display_name ? [a.author.display_name] : []));
  return {
    paper: toPaperKey(work.id)!,
    title: paperTitle(work),
    ...(work.abstract_inverted_index ? { abstract: abstractFromIndex(work.abstract_inverted_index) } : {}),
    ...(authors.length ? { authors } : {}),
    ...(typeof work.publication_year === "number" ? { publicationYear: work.publication_year } : {}),
    ...(work.doi ? { doi: work.doi } : {}),
    ...(work.primary_location?.source?.display_name ? { venue: work.primary_location.source.display_name } : {}),
    ...(typeof work.cited_by_count === "number" ? { citedByCount: work.cited_by_count } : {}),
    ...(work.type ? { workType: work.type } : {}),
    ...(typeof work.open_access?.is_oa === "boolean" ? { isOpenAccess: work.open_access.is_oa } : {}),
    ...(work.open_access?.oa_status ? { oaStatus: work.open_access.oa_status } : {}),
    ...(work.open_access?.oa_url ? { oaUrl: work.open_access.oa_url } : {}),
    ...(work.best_oa_location?.pdf_url || work.primary_location?.pdf_url ? { pdfUrl: work.best_oa_location?.pdf_url || work.primary_location?.pdf_url || undefined } : {}),
  };
}

/** Papers one read of a set takes at most: a step of a job's reading takes far fewer, and a bulk change this many. */
export const PAPERS_A_READ = 1_000;

/** Refuses a range that isn't papers `first` to `last` from 1 up, or holds more than one read takes. */
export function checkRange(first: number, last: number) {
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first) {
    throw createError("VALIDATION_ERROR", "Pick papers from 1 up, with the first before the last");
  }
  if (last - first + 1 > PAPERS_A_READ) {
    throw createError("VALIDATION_ERROR", `Read up to ${PAPERS_A_READ.toLocaleString("en")} papers at a time`);
  }
}

/** A saved search as it stands: its results page's request and its rating filter. */
export function snapshotOf(found: SavedSearchRequest): SearchSnapshot {
  if (!found.request) throw createError("VALIDATION_ERROR", "This search's query isn't valid. Fix it on the results page first.");
  return { request: found.request, ...(found.ratingRange ? { rating: { min: found.ratingRange[0], max: found.ratingRange[1] } } : {}) };
}

/**
 * Papers `first` to `last` (counting from 1) of the person's saved search, in its results
 * page's order, kept to its rating filter. Spends one OpenAlex request per page read.
 * `ended`: the search has no results past these. Given `snapshot`, the papers of the search
 * as it was then, whatever has been edited since: a request's later jobs read the same
 * search its first job did. `run`: whether the request goes on after these papers, and where
 * the job before them stopped; `resume` is then where the job after them starts (./openalex.ts).
 */
export async function searchPapers(
  ctx: ActionCtx,
  reader: InWorkspace,
  { searchId, first, last }: { searchId: string; first: number; last: number },
  snapshot?: SearchSnapshot,
  run: { resume?: string; goesOn: boolean } = { goesOn: false },
  /** A screening's reading: each paper with its record, and a work's second records apart (`twins`). */
  records = false,
): Promise<{ papers: SearchPaper[]; twins: SearchPaper[]; ended: boolean; snapshot: SearchSnapshot; resume?: string; taken: number }> {
  checkRange(first, last);
  // Typed here: the generated API's types depend on this module, so inference would loop.
  const found: SavedSearchRequest = await ctx.runQuery(internal.paperSets.search.readSearch, { userId: reader.userId, workspaceId: reader.workspaceId, searchId });
  const taken = snapshot ?? snapshotOf(found);
  const { request, rating } = taken;

  const { works, ended, resume } = await readSearchRun<Work>(request, { first, last, select: SCREENING_FIELDS, ...run }, spender(ctx, found.clerkId));
  // OpenAlex can return a work twice in one read: a job holds it once, or it is screened and paid for twice. A second
  // record our index holds of one work comes back apart (`twins`), for a screening to count as a duplicate merged.
  const [ids, seen] = [new Set<string>(), new Set<string>()];
  const [papers, twins]: SearchPaper[][] = [[], []];
  for (const paper of works.map(records ? recordOf : toPaper)) {
    if (!ids.has(paper.paper)) { ids.add(paper.paper); papers.push(paper); }
    else if (paper.record && !seen.has(paper.record)) twins.push(paper);
    if (paper.record) seen.add(paper.record);
  }
  return { papers: await keptByRating(ctx, reader.userId, papers, rating), twins: await keptByRating(ctx, reader.userId, twins, rating), ended, snapshot: taken, ...(resume ? { resume } : {}), taken: works.length };
}

/** The papers a search's rating filter keeps, as its results page does: those the person rated within it. Every paper, when it has none. */
export async function keptByRating(ctx: ActionCtx, userId: Id<"users">, papers: SearchPaper[], rating: { min: number; max: number } | undefined): Promise<SearchPaper[]> {
  if (!rating || !papers.length) return papers;
  const rated: Array<{ paperId: string; rating: number }> = await ctx.runQuery(internal.paperSets.search.ratingsOf, { userId, paperIds: papers.map((paper) => paper.paper) });
  const ratings = new Map(rated.map((row) => [row.paperId, row.rating]));
  return papers.filter((paper) => {
    const value = ratings.get(paper.paper);
    return value !== undefined && value >= rating.min && value <= rating.max;
  });
}
