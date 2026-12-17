import { v } from "convex/values";
import { internal } from "./_generated/api";
import { httpAction, internalAction, internalQuery, query } from "./_generated/server";
import { requireAuth } from "./lib/auth";
import { createError, readConvexErrorData } from "./lib/errors";
import { internalMutation } from "./lib/functions";
import { digestOpaqueToken } from "./lib/opaqueTokenDigest";
import { EXPORT_LINK_MS, exportFilename, exportFiles } from "../lib/export";
import { validateAndExpandKeywordsSilently } from "../lib/keyword-validation";
import { LIBRARY_SEARCH_RESULTS_MAX } from "../lib/library/limits";
import { expandShortcuts, shortcutNames } from "../lib/query-shortcuts";
import { exportFormatValidator, exportSourceValidator } from "./exportValidators";
import { keepFile } from "./files/kept";
import { SORTS, libraryOf, narrowing, ordering, readLibraryPage, viewOf } from "./library/queries";
import { shortcutExpansions } from "./research/records";

import { forConnections, workspaceMutation } from "./lib/userActions";
import { captureExportsLater } from "./lib/analyticsEvents";
import { currentSearch } from "../lib/research/records";

/** Rows one export read takes; a library search reads its every match at once. */
const EXPORT_PAGE_SIZE = 100;
/** Leave room for the written and expanded queries, CSV escaping, and one large row after the byte cutoff. */
const HISTORY_PAGE_BYTES = 512 * 1024;
/**
 * Where a part file ends: Convex refuses an HTTP response over 20 MiB, and one more page of
 * rows can follow this mark, so it sits well below.
 */
const PART_BYTES = 15 * 1024 * 1024;
/** How long serving one part may take: an HTTP action runs at most 10 minutes. */
const PART_SERVE_MS = 10 * 60_000;

/**
 * Registers an export of a workspace's library view, search history, query shortcuts or a
 * screening job's results; `/export` downloads it a part at a time. The export is the person's,
 * and reads the workspace it was started in (#650).
 */
export const start = workspaceMutation({
  args: { digest: v.string(), format: exportFormatValidator, source: exportSourceValidator },
  returns: v.null(),
  handler: async (ctx, { userId, workspaceId }, args) => {
    if (!/^[0-9a-f]{64}$/.test(args.digest)) throw createError("VALIDATION_ERROR", "An export needs a SHA-256 digest.");
    const expiresAt = Date.now() + EXPORT_LINK_MS;
    // A screening's files are made on its own Export page, from what the person may see of it: this one is the retired engine's.
    if (args.source.kind === "screening") throw createError("VALIDATION_ERROR", "A screening's files are made on its Export page.");
    const id = await ctx.db.insert("exports", { ...args, userId, workspaceId, part: 1, cursor: null, serving: false, failed: false, expiresAt });
    await ctx.scheduler.runAfter(EXPORT_LINK_MS, internal.exports.expire, { id });
    return null;
  },
});

/**
 * Where an export the person started stands: the part it's on, whether that part is being
 * served, and whether one failed; null once it's finished or expired.
 */
export const progress = query({
  args: { digest: v.string() },
  returns: v.union(v.object({ part: v.number(), serving: v.boolean(), failed: v.boolean(), failureReason: v.optional(v.literal("changed")) }), v.null()),
  handler: async (ctx, { digest }) => {
    const user = await requireAuth(ctx);
    const row = await ctx.db.query("exports").withIndex("by_digest", (q) => q.eq("digest", digest)).unique();
    return row && row.userId === user._id ? { part: row.part, serving: row.serving, failed: row.failed, failureReason: row.failureReason } : null;
  },
});

/** Ends an export whose link ran out; one still being served or since renewed waits for its own time. */
export const expire = internalMutation({
  args: { id: v.id("exports") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get("exports", id);
    if (row && row.expiresAt <= Date.now()) await ctx.db.delete("exports", id);
    return null;
  },
});

/** Takes part `part` of an export to serve: what it writes and where it starts, or null when it isn't ready. */
export const claim = internalMutation({
  args: { digest: v.string(), part: v.number() },
  returns: v.union(
    v.object({ id: v.id("exports"), userId: v.id("users"), workspaceId: v.id("workspaces"), format: exportFormatValidator, source: exportSourceValidator, sourceRevision: v.optional(v.string()), cursor: v.union(v.string(), v.null()) }),
    v.null(),
  ),
  handler: async (ctx, { digest, part }) => {
    const row = await ctx.db.query("exports").withIndex("by_digest", (q) => q.eq("digest", digest)).unique();
    if (!row || row.serving || row.failed || row.part !== part || row.expiresAt < Date.now()) return null;
    const expiresAt = Date.now() + PART_SERVE_MS;
    await ctx.db.patch("exports", row._id, { serving: true, expiresAt });
    await ctx.scheduler.runAfter(PART_SERVE_MS, internal.exports.expire, { id: row._id });
    return { id: row._id, userId: row.userId, workspaceId: row.workspaceId, format: row.format, source: row.source, sourceRevision: row.sourceRevision, cursor: row.cursor };
  },
});

/** Records a served part: the next part's start, or the export's end when `cursor` is null. */
export const finishPart = internalMutation({
  args: { id: v.id("exports"), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { id, cursor }) => {
    const row = await ctx.db.get("exports", id);
    if (!row) return null;
    if (cursor === null) {
      await ctx.db.delete("exports", id);
      return null;
    }
    const expiresAt = Date.now() + EXPORT_LINK_MS;
    await ctx.db.patch("exports", id, { part: row.part + 1, cursor, serving: false, expiresAt });
    await ctx.scheduler.runAfter(EXPORT_LINK_MS, internal.exports.expire, { id });
    return null;
  },
});

/** Marks an export failed, so the page that started it can say so; the link then lapses. */
export const failPart = internalMutation({
  args: { id: v.id("exports"), reason: v.optional(v.literal("changed")) },
  returns: v.null(),
  handler: async (ctx, { id, reason }) => {
    if (!(await ctx.db.get("exports", id))) return null;
    await ctx.db.patch("exports", id, { serving: false, failed: true, failureReason: reason, expiresAt: Date.now() + EXPORT_LINK_MS });
    await ctx.scheduler.runAfter(EXPORT_LINK_MS, internal.exports.expire, { id });
    return null;
  },
});

/**
 * One read of an export, written in its format: the rows' text, how many there were, and
 * where the next read starts (null at the end). `written` rows came before in this part.
 */
export const page = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), source: exportSourceValidator, sourceRevision: v.optional(v.string()), format: exportFormatValidator, cursor: v.union(v.string(), v.null()), written: v.number(), /** Rows to read at most, for a caller that takes one read as its whole file (`fileForAccess`): a download's parts take EXPORT_PAGE_SIZE. */ rows: v.optional(v.number()) },
  returns: v.object({ text: v.string(), count: v.number(), cursor: v.union(v.string(), v.null()) }),
  handler: async (ctx, { userId, workspaceId, source, sourceRevision, format, cursor, written, rows = EXPORT_PAGE_SIZE }) => {
    const write = <Item>(read: { page: Item[]; isDone: boolean; continueCursor: string }, item: (item: Item, index: number) => string) => ({
      text: read.page.map((row, i) => item(row, written + i)).join(""),
      count: read.page.length,
      cursor: read.isDone ? null : read.continueCursor,
    });
    if (source.kind === "library") {
      const numItems = source.view.searchText === undefined ? rows : LIBRARY_SEARCH_RESULTS_MAX;
      // A collection shared with the person from another workspace is read where it is (#653), while it's still shared with them: each read checks.
      const library = await libraryOf(ctx, { userId, workspaceId }, source.view.collectionId);
      return write(await readLibraryPage(ctx, library, source.view, { cursor, numItems }), exportFiles.library[format].item);
    }
    if (source.kind === "screening") throw createError("VALIDATION_ERROR", "A screening's files are made on its Export page.");
    if (source.kind === "shortcuts") {
      const read = await ctx.db.query("queryShortcuts").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)).paginate({ cursor, numItems: rows, maximumBytesRead: HISTORY_PAGE_BYTES });
      return write({ ...read, page: read.page.map((row) => row.data) }, exportFiles.shortcuts[format].item);
    }
    const read = await ctx.db.query("searches").withIndex("by_workspace_and_createdAt", (q) => q.eq("workspaceId", workspaceId)).order("desc").paginate({ cursor, numItems: rows, maximumBytesRead: HISTORY_PAGE_BYTES });
    // Each query with the workspace's shortcuts expanded, as the history page shows it.
    // ponytail: one lookup per shortcut name the page uses; a page naming more than a
    // function's 4,096 lookups fails the export by name, and would need the names read in chunks.
    const expansions = await shortcutExpansions(ctx, workspaceId, shortcutNames(read.page.map((row) => row.data.query).join("\n")));
    const searches = read.page.map(({ data }) => ({
      ...currentSearch(data),
      resolvedQuery: validateAndExpandKeywordsSilently(data.query, (text) => expandShortcuts(text, expansions)).expandedQuery,
    }));
    return write({ ...read, page: searches }, exportFiles.history[format].item);
  },
});

/**
 * `GET /export?token=…&part=n`: one part of an export as a complete file. Each page is read
 * only when the download has taken the one before it, and the part ends once it passes
 * PART_BYTES, leaving where the next starts. Pages are separate reads: a row whose sort
 * value changes mid-export can appear twice or not at all.
 */
export const download = httpAction(async (ctx, request) => {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const part = Number(url.searchParams.get("part") ?? "1");
  const claimed = token && Number.isInteger(part) && part > 0
    ? await ctx.runMutation(internal.exports.claim, { digest: await digestOpaqueToken(token), part })
    : null;
  if (!claimed) return new Response("This export link has expired or was used. Start the export again.", { status: 410 });

  const { id, userId, workspaceId, source, format } = claimed;
  const at = new Date();
  if (source.kind === "screening") {
    await ctx.runMutation(internal.exports.failPart, { id });
    return new Response("A screening's files are made on its Export page.", { status: 410 });
  }
  const files = exportFiles[source.kind];
  const file = files[format];
  const encoder = new TextEncoder();
  let cursor = claimed.cursor;
  let started = false;
  let bytes = 0;
  let count = 0;
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, text: string) => {
    const chunk = encoder.encode(text);
    bytes += chunk.byteLength;
    controller.enqueue(chunk);
  };
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!started) {
          started = true;
          send(controller, file.start(at));
        }
        const read: { text: string; count: number; cursor: string | null } = await ctx.runQuery(internal.exports.page, { userId, workspaceId, source, sourceRevision: claimed.sourceRevision, format, cursor, written: count });
        send(controller, read.text);
        count += read.count;
        cursor = read.cursor;
        if (cursor === null || bytes >= PART_BYTES) {
          await ctx.runMutation(internal.exports.finishPart, { id, cursor });
          send(controller, file.end(count));
          controller.close();
        }
      } catch (error) {
        console.error("[export] Stopped part way", { userId, format, source, part, written: count, bytes, error });
        await ctx.runMutation(internal.exports.failPart, { id, reason: readConvexErrorData(error)?.code === "CONFLICT" ? "changed" : undefined }).catch((cause) => console.error("[export] Couldn't mark the export failed", { id, cause }));
        controller.error(error);
      }
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${exportFilename(files.name(at), format, part)}"`,
      "Cache-Control": "no-store",
    },
  });
});

/**
 * Rows a file a connection's export makes holds at most: one read's worth (a library page is LIBRARY_PAGE_MAX at
 * most, convex/library/queries.ts), so the action that writes it holds one page and never gathers them. The rest goes
 * in another file (`next`).
 */
const FILE_ROWS = 500;
/** Deletes a file a connection's action wrote (./files/kept.ts), once its download has had its time. */
export const dropFile = internalMutation({
  args: { id: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await ctx.storage.delete(id);
    return null;
  },
});

/**
 * An export for a connection: the same rows in the same file the pages' export downloads, written here whole and kept
 * an hour at an address of its own. The pages' export hands its file to the browser a part at a time against a link
 * that lapses in two minutes (`start`, `download`), which suits a browser that fetches at once and not an agent that
 * may wait on its person between two calls.
 */
/** What a connection's file of the workspace counts as in analytics, as the pages' own downloads do. */
const EXPORTED_AS = { library: "library", history: "search_history", shortcuts: "bookmarks" } as const;

export const fileForAccess = forConnections(
  {
    path: "exports:file",
    description:
      "Writes a file of what the workspace holds and returns `url`, the address to download it from with a plain GET for the next hour (no token: the address is the key, so keep it out of anything shared), with a `name` to save it under, its `rows` and `bytes`. `what` is \"library\" (the saved papers, each with its title, authors, abstract, year, journal, DOI, citations, open access and PDF addresses, rating and the days it was saved and changed), " +
      "\"history\" (the workspace's saved searches, as the History page's own upload reads them back) or \"shortcuts\" (its query shortcuts, as the Bookmarks page's upload reads them back). `format` is csv or json. " +
      "The library is narrowed and ordered as library/queries:papers narrows it, by the same `search`, `collectionId`, `rated`, `minRating`, `maxRating`, `yearFrom`, `yearTo`, `savedFrom`, `savedTo`, `sort` and `ascending`: with none of them it is the whole library, newest saved first. " +
      `A file holds up to ${FILE_ROWS} rows, or every match of a \`search\`: \`next\` then says there is more, and the same call with \`from\` set to it writes a file of what follows.`,
  },
  internalAction({
    args: { userId: v.id("users"), workspaceId: v.id("workspaces"), what: v.union(v.literal("library"), v.literal("history"), v.literal("shortcuts")), format: exportFormatValidator, ...narrowing, ...ordering, from: v.optional(v.union(v.string(), v.null())) },
    returns: v.object({ url: v.string(), name: v.string(), rows: v.number(), bytes: v.number(), next: v.optional(v.string()) }),
    handler: async (ctx, { userId, workspaceId, what, format, from, sort, ascending, ...given }): Promise<{ url: string; name: string; rows: number; bytes: number; next?: string }> => {
      await ctx.runQuery(internal.workspaces.actor.activeActor, { userId, workspaceId });
      const source = what === "library" ? { kind: what, view: { ...viewOf(given), sortBy: SORTS[sort ?? "saved"], sortOrder: ascending ? ("asc" as const) : ("desc" as const) } } : { kind: what };
      const files = exportFiles[what];
      const file = files[format];
      const at = new Date();
      const read: { text: string; count: number; cursor: string | null } = await ctx.runQuery(internal.exports.page, { userId, workspaceId, source, format, cursor: from || null, written: 0, rows: FILE_ROWS });
      const text = file.start(at) + read.text + file.end(read.count);
      const { count: rows, cursor } = read;
      const { url, bytes } = await keepFile(ctx, new Blob([text], { type: file.contentType }));
      await captureExportsLater(ctx, { userId, workspaceId, viaConnection: true }, [{ export: EXPORTED_AS[what], format, delivery: "download", count: rows }]);
      return { url, name: exportFilename(files.name(at), format), rows, bytes, ...(cursor === null ? {} : { next: cursor }) };
    },
  }),
);
