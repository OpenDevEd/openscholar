import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import type { Note } from "../activity/validators";
import { noteActivity } from "../activity/notes";
import { v, type Infer } from "convex/values";
import { mutation, type MutationCtx, type QueryCtx } from "../lib/functions";
import type { Doc, Id } from "../_generated/dataModel";
import { requireAuth } from "../lib/auth";
import { createError } from "../lib/errors";
import { STEP_TEXT_MAX } from "../../lib/assistant/steps";
import { digestOpaqueToken } from "../lib/opaqueTokenDigest";
import { type Author, accountMutation, accountQuery, accountWorkspaceMutation, assistantMutation, assistantQuery, defineUserMutation, defineUserQuery, reversedBy } from "../lib/userActions";
import { answersAmong, clearPaperAnswers, removeAnswers, screeningFor, seedAnswers, setPaperAnswers, sweepAnswers, type AnswerSource } from "./answers";
import {
  ANSWERED_PAPERS_MAX, applySearchEdit, commandValidator, currentSearch, historyArrays, historySummary, listedSearchValidator, listedSortValidator, paperResponsesValidator, RATED_PAPERS_MAX, ratingValidator, restoredSearch, restoresNothing, restoreReverses, searchValidator, SHORTCUT_NAMES_MAX, shortcutSortValidator, shortcutValidator, UNDO_SHORTCUT_MAX, undoCommandValidator,
  type ResearchCommand, type SavedSearch, type StoredSearch, type UndoCommand,
} from "../../lib/research/records";
import { stream } from "convex-helpers/server/stream";
import { makerValidator, makersIn } from "../workspaces/makers";
import { internal } from "../_generated/api";
import { internalMutation } from "../lib/functions";
import schema from "../schema";
import { byMakerValidator, countMakerPage, countRecordPage, countRow } from "./recordCounts";
import { expandShortcuts, shortcutNames, shortcutSortName } from "../../lib/query-shortcuts";
import { searchTerms, searchText, shortcutText, withText } from "../lib/searchText";
import { personalWorkspaceOf, requireMakerOrAdmin, type Actor, type InWorkspace } from "../workspaces/actor";
import { personalRatingRow, setPersonalRating } from "../ratings";
import { paperIdOf } from "../../lib/papers/paper-ref";
import { countOf } from "../lib/listCounts";
import { personName } from "../lib/people";
import { guestRole, itemGuestsOf } from "../sharing/items";
import { guestRoleValidator, sharedFromValidator, type GuestRole } from "../sharing/validators";
import { workspaceFrom } from "../workspaces/personal";

const accountArgs = { accountId: v.string() };
const pageArgs = { paginationOpts: paginationOptsValidator };

// Each action is defined once; the page's function and the assistant's are made from it.

/** Most searches one listed page holds. */
const LISTED_PAGE_MAX = 50;
/**
 * Searches a read that leaves one out looks through, and bytes any listed read takes, at most.
 * A page that stops there comes back short with a cursor, and the list reads on from it.
 */
const FILTER_ROWS = 1_000;
const LISTED_BYTES = 8 * 1024 * 1024;

export const listedSearchesAction = defineUserQuery({
  path: "research/records:listedSearches",
  description:
    "Lists the saved searches in the workspace without their screening answers, a page at a time: newest, oldest, most or fewest results first. In an organization, each names who ran it (`by`). Given `text`, those whose query or questions best match its words, best first; given `exclude`, all but the search with that ID; given `by`, only the searches that member ran (their `userId` from workspaces/makers:counts). A page can come back short without being the last.",
  args: { ...pageArgs, sort: listedSortValidator, text: v.optional(v.string()), exclude: v.optional(v.string()), by: v.optional(v.id("users")) },
  returns: paginationResultValidator(v.object({ ...listedSearchValidator.fields, by: v.optional(makerValidator) })),
  run: async (ctx, { userId, workspaceId }, { paginationOpts, sort, text, exclude, by }) => {
    const opts = { ...paginationOpts, numItems: Math.min(paginationOpts.numItems, LISTED_PAGE_MAX) };
    const byCount = sort === "most" || sort === "least";
    const order = sort === "oldest" || sort === "least" ? "asc" : "desc";
    const needle = searchTerms(text);
    const index = byCount ? "by_workspace_and_count" : "by_workspace_and_createdAt";
    // One member's, given `by`, read along their own index range.
    const mine = byCount ? "by_workspace_and_createdBy_and_count" : "by_workspace_and_createdBy_and_createdAt";
    const read = await (needle
      ? ctx.db.query("searches").withSearchIndex("search_text", q => (by === undefined ? q.search("searchText", needle).eq("workspaceId", workspaceId) : q.search("searchText", needle).eq("workspaceId", workspaceId).eq("createdBy", by))).paginate({ ...opts, maximumBytesRead: LISTED_BYTES })
      : exclude !== undefined
        ? (by === undefined
            ? stream(ctx.db, schema).query("searches").withIndex(index, q => q.eq("workspaceId", workspaceId))
            : stream(ctx.db, schema).query("searches").withIndex(mine, q => q.eq("workspaceId", workspaceId).eq("createdBy", by))
          ).order(order).filterWith(async row => row.localId !== exclude).paginate({ ...opts, maximumRowsRead: FILTER_ROWS, maximumBytesRead: LISTED_BYTES })
        : (by === undefined
            ? ctx.db.query("searches").withIndex(index, q => q.eq("workspaceId", workspaceId))
            : ctx.db.query("searches").withIndex(mine, q => q.eq("workspaceId", workspaceId).eq("createdBy", by))
          ).order(order).paginate({ ...opts, maximumBytesRead: LISTED_BYTES }));
    // A search's matches leave the excluded one out of their page.
    const rows = needle && exclude !== undefined ? read.page.filter(row => row.localId !== exclude) : read.page;
    const makerOf = await makersIn(ctx, workspaceId, userId);
    return { ...read, page: await Promise.all(rows.map(async row => {
      const { screeningResponses: _answers, ...listed } = currentSearch(row.data);
      const by = await makerOf(row.createdBy);
      return by ? { ...listed, by } : listed;
    })) };
  },
});
export const listedSearches = accountQuery(listedSearchesAction);
export const listedSearchesForAssistant = assistantQuery(listedSearchesAction);

export const countSearchesAction = defineUserQuery({
  path: "research/records:countSearches",
  description: "Says how many saved searches the person has.",
  args: {},
  returns: v.number(),
  // Someone who has saved nothing has no count; one from before counts were kept gets theirs from migrations/pagedRecords.
  run: async (ctx, { workspaceId }) => (await countRow(ctx, "searches", workspaceId))?.count ?? 0,
});
export const countSearches = accountQuery(countSearchesAction);
export const countSearchesForAssistant = assistantQuery(countSearchesAction);

/** One step of a workspace's first count of its searches, shortcuts or screening or extraction jobs (./recordCounts.ts). */
export const countRecordsPage = internalMutation({
  args: { table: v.union(v.literal("searches"), v.literal("queryShortcuts"), v.literal("screeningJobs"), v.literal("extractionJobs")), workspaceId: v.id("workspaces") },
  returns: v.null(),
  handler: async (ctx, { table, workspaceId }) => {
    await countRecordPage(ctx, table, workspaceId);
    return null;
  },
});

/** One step of the first count of what one person made of a table in an organization (./recordCounts.ts, #656). */
export const countMakerRecordsPage = internalMutation({
  args: { table: byMakerValidator, workspaceId: v.id("workspaces"), createdBy: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { table, workspaceId, createdBy }) => {
    await countMakerPage(ctx, table, workspaceId, createdBy);
    return null;
  },
});

/** Most shortcuts one listed page holds. */
const SHORTCUT_PAGE_MAX = 50;

export const listedShortcutsAction = defineUserQuery({
  path: "research/records:listedShortcuts",
  description:
    "Lists the person's query shortcuts (the Bookmarks page), each a short name that expands to a longer query, a page at a time: newest or oldest first, or by name. Given `text`, those whose name or expansion best match its words, best first. " +
    "In an organization the shortcuts are its members', each with `by`, who added it; `by` as an argument (a member's `userId`, from workspaces/makers:counts) lists that member's alone.",
  args: { ...pageArgs, sort: shortcutSortValidator, text: v.optional(v.string()), by: v.optional(v.id("users")) },
  returns: paginationResultValidator(v.object({ ...shortcutValidator.fields, by: v.optional(makerValidator) })),
  run: async (ctx, { userId, workspaceId }, { paginationOpts, sort, text, by }) => {
    const opts = { ...paginationOpts, numItems: Math.min(paginationOpts.numItems, SHORTCUT_PAGE_MAX), maximumBytesRead: LISTED_BYTES };
    const named = sort === "alpha" || sort === "alpha-desc";
    const order = sort === "oldest" || sort === "alpha" ? "asc" : "desc";
    const needle = searchTerms(text);
    const page = await (needle
      ? ctx.db.query("queryShortcuts").withSearchIndex("search_text", q => (by === undefined ? q.search("searchText", needle).eq("workspaceId", workspaceId) : q.search("searchText", needle).eq("workspaceId", workspaceId).eq("createdBy", by))).paginate(opts)
      : (by === undefined
          ? ctx.db.query("queryShortcuts").withIndex(named ? "by_workspace_and_sortName" : "by_workspace_and_createdAt", q => q.eq("workspaceId", workspaceId))
          : ctx.db.query("queryShortcuts").withIndex(named ? "by_workspace_and_createdBy_and_sortName" : "by_workspace_and_createdBy_and_createdAt", q => q.eq("workspaceId", workspaceId).eq("createdBy", by))
        ).order(order).paginate(opts));
    const makerOf = await makersIn(ctx, workspaceId, userId);
    return { ...page, page: await Promise.all(page.page.map(async row => {
      const maker = await makerOf(row.createdBy);
      return maker ? { ...row.data, by: maker } : row.data;
    })) };
  },
});
export const listedShortcuts = accountQuery(listedShortcutsAction);
export const listedShortcutsForAssistant = assistantQuery(listedShortcutsAction);

export const countShortcutsAction = defineUserQuery({
  path: "research/records:countShortcuts",
  description: "Says how many query shortcuts the person has.",
  args: {},
  returns: v.number(),
  run: async (ctx, { workspaceId }) => (await countRow(ctx, "queryShortcuts", workspaceId))?.count ?? 0,
});
export const countShortcuts = accountQuery(countShortcutsAction);
export const countShortcutsForAssistant = assistantQuery(countShortcutsAction);

/** The workspace's shortcut named `name`, for a change to it. */
function shortcut(ctx: Pick<QueryCtx, "db">, workspaceId: Id<"workspaces">, name: string) {
  return ctx.db.query("queryShortcuts").withIndex("by_workspace_and_shorthand", q => q.eq("workspaceId", workspaceId).eq("data.shorthand", name)).unique();
}

/** The workspace's shortcuts among `names`. */
async function shortcutsAmong(ctx: Pick<QueryCtx, "db">, workspaceId: Id<"workspaces">, names: string[]) {
  const rows = await Promise.all(
    names.map(name => ctx.db.query("queryShortcuts").withIndex("by_workspace_and_shorthand", q => q.eq("workspaceId", workspaceId).eq("data.shorthand", name)).first()),
  );
  return rows.flatMap(row => (row ? [row.data] : []));
}

/** The expansions of the workspace's shortcuts among `names`, by name, for `expandShortcuts`. */
export async function shortcutExpansions(ctx: Pick<QueryCtx, "db">, workspaceId: Id<"workspaces">, names: string[]) {
  return Object.fromEntries((await shortcutsAmong(ctx, workspaceId, names)).map(shortcut => [shortcut.shorthand, shortcut.expansion]));
}

export const shortcutsOfAction = defineUserQuery({
  path: "research/records:shortcutsOf",
  description: `Reads the person's shortcuts with these names, at most ${SHORTCUT_NAMES_MAX} of them, as one page; a name they haven't saved is left out.`,
  args: { names: v.array(v.string()) },
  returns: paginationResultValidator(shortcutValidator),
  run: async (ctx, { workspaceId }, { names }) => {
    if (names.length > SHORTCUT_NAMES_MAX) throw new Error(`Shortcuts are read ${SHORTCUT_NAMES_MAX} names at a time.`);
    return { page: await shortcutsAmong(ctx, workspaceId, names), isDone: true, continueCursor: "" };
  },
});
export const shortcutsOf = accountQuery(shortcutsOfAction);
export const shortcutsOfForAssistant = assistantQuery(shortcutsOfAction);

export const ratingsAction = defineUserQuery({
  path: "research/records:ratings",
  description: "Lists the papers the person has rated, each with its rating from 0 to 5.",
  args: pageArgs,
  returns: paginationResultValidator(ratingValidator),
  run: async (ctx, { userId }, args) => {
    const page = await ctx.db.query("ratings").withIndex("by_user_and_collection_and_paper", q => q.eq("userId", userId).eq("collectionId", undefined)).paginate(args.paginationOpts);
    // Named as pages name papers: an OpenAlex paper by its address.
    return { ...page, page: page.page.map(({ paperId, rating }) => ({ paperId: paperIdOf(paperId), rating })) };
  },
});
export const ratings = accountQuery(ratingsAction);
export const ratingsForAssistant = assistantQuery(ratingsAction);

/** The person's ratings among `paperIds`. */
export async function ratingsAmong(ctx: Pick<QueryCtx, "db">, userId: Id<"users">, paperIds: string[]) {
  const rows = await Promise.all(paperIds.map(paperId => personalRatingRow(ctx, userId, paperId)));
  // Each under the ID it was asked for: a rating is kept under the paper's key.
  return paperIds.flatMap((paperId, at) => (rows[at] ? [{ paperId, rating: rows[at].rating }] : []));
}

export const ratingsOfAction = defineUserQuery({
  path: "research/records:ratingsOf",
  description: `Reads the person's ratings of the papers with these IDs, at most ${RATED_PAPERS_MAX} of them, as one page; a paper they haven't rated is left out.`,
  args: { paperIds: v.array(v.string()) },
  returns: paginationResultValidator(ratingValidator),
  run: async (ctx, { userId }, { paperIds }) => {
    if (paperIds.length > RATED_PAPERS_MAX) throw new Error(`Ratings are read ${RATED_PAPERS_MAX} papers at a time.`);
    return { page: await ratingsAmong(ctx, userId, paperIds), isDone: true, continueCursor: "" };
  },
});
export const ratingsOf = accountQuery(ratingsOfAction);
export const ratingsOfForAssistant = assistantQuery(ratingsOfAction);

/** A search as its page reads it: everything but its screening answers, which `answersOf` reads for the papers on screen. */
const listed = (search: SavedSearch) => { const { screeningResponses: _answers, ...fields } = search; return fields; };

export const getSearchAction = defineUserQuery({
  path: "research/records:getSearch",
  description:
    "Reads one saved search by ID: its query, filters, sort, page and screening questions. Its screening answers are read by paper with answersOf. In an organization it names who ran it (`by`); `guests` is how many people outside its workspace were given it, when any were. " +
    "`shareId` is the ID its link carries, which opens it for its workspace's members and its guests. " +
    "One shared with the person from another workspace reads the same in their own workspace, by the ID sharing/shared:list gives, with `guest`: what they may do with it (`viewer`: read and export; `editor`: also change it) and the workspace it's in. Its query comes with that workspace's shortcuts written out.",
  args: { id: v.string() },
  returns: v.union(v.object({ ...listedSearchValidator.fields, shareId: v.optional(v.string()), by: v.optional(makerValidator), guest: v.optional(v.object({ role: guestRoleValidator, from: sharedFromValidator })), guests: v.optional(v.number()) }), v.null()),
  run: async (ctx, actor, args) => {
    const found = await readableSearch(ctx, actor, args.id);
    if (!found) return null;
    const { search, guest } = found;
    const fields = listed(currentSearch(search.data));
    if (guest) {
      const maker = await ctx.db.get("users", search.createdBy);
      return { ...fields, id: args.id, query: await writtenOut(ctx, search, fields.query), ...(maker ? { by: { name: personName(maker) || maker.email, ...(maker.avatarUrl ? { imageUrl: maker.avatarUrl } : {}), you: false } } : {}), guest: { role: guest, from: await workspaceFrom(ctx, search.workspaceId) } };
    }
    const by = await (await makersIn(ctx, actor.workspaceId, actor.userId))(search.createdBy);
    const guests = await countOf(ctx, itemGuestsOf(search._id));
    return { ...fields, shareId: search._id, ...(by ? { by } : {}), ...(guests ? { guests } : {}) };
  },
});
export const getSearch = accountQuery(getSearchAction);
export const getSearchForAssistant = assistantQuery(getSearchAction);

export const answersOfAction = defineUserQuery({
  path: "research/records:answersOf",
  description: `Reads a saved search's screening answers for the papers with these IDs, at most ${ANSWERED_PAPERS_MAX} of them, as one page; a paper with no answers is left out. Given \`version\`, the answers as they were at that screening version, which a revision of the search names.`,
  args: { id: v.string(), paperIds: v.array(v.string()), version: v.optional(v.number()) },
  returns: paginationResultValidator(paperResponsesValidator),
  run: async (ctx, actor, { id, paperIds, version }) => {
    if (paperIds.length > ANSWERED_PAPERS_MAX) throw new Error(`Answers are read ${ANSWERED_PAPERS_MAX} papers at a time.`);
    const search = (await readableSearch(ctx, actor, id))?.search;
    const screening = search && (await screeningFor(ctx, search._id));
    return { page: screening ? await answersAmong(ctx, screening, paperIds, version) : [], isDone: true, continueCursor: "" };
  },
});
export const answersOf = accountQuery(answersOfAction);
export const answersOfForAssistant = assistantQuery(answersOfAction);

export const revisionsAction = defineUserQuery({
  path: "research/records:revisions",
  description: "Lists a saved search's earlier versions, newest first, each marked as made by the person or by the assistant. Each names the screening version its answers stood at, which answersOf reads by paper.",
  args: { ...pageArgs, id: v.string() },
  returns: paginationResultValidator(v.object({ revision: v.number(), author: v.union(v.literal("user"), v.literal("assistant")), data: listedSearchValidator, answersVersion: v.optional(v.number()), deleted: v.boolean(), createdAt: v.number() })),
  run: async (ctx, actor, args) => {
    const found = await readableSearch(ctx, actor, args.id);
    if (!found) return { page: [], isDone: true, continueCursor: "" };
    const { search, guest } = found;
    const page = await ctx.db.query("searchRevisions").withIndex("by_search_and_revision", q => q.eq("searchId", search._id)).order("desc")
      // Revisions saved before #354 hold their search's whole history; a page of them stops at
      // this many bytes and goes on from its cursor.
      .paginate({ ...args.paginationOpts, maximumBytesRead: REVISION_PAGE_BYTES });
    // A guest reads each as they read the search: by the ID they asked with, its shortcuts written out.
    const data = async (row: Doc<"searchRevisions">) => { const fields = listed(currentSearch(row.data)); return guest ? { ...fields, id: args.id, query: await writtenOut(ctx, search, fields.query) } : fields; };
    return { ...page, page: await Promise.all(page.page.map(async row => ({ revision: row.revision, author: row.author, data: await data(row), ...(row.answersVersion === undefined ? {} : { answersVersion: row.answersVersion }), deleted: row.deleted, createdAt: row.createdAt }))) };
  },
});
/** Bytes one page of revisions reads at most. */
const REVISION_PAGE_BYTES = 8 * 2 ** 20;
export const revisions = accountQuery(revisionsAction);
export const revisionsForAssistant = assistantQuery(revisionsAction);

const historyKind = v.union(v.literal("query"), v.literal("question"));
const historyEntryValidator = v.object({ text: v.string(), field: v.optional(searchValidator.fields.field), timestamp: v.string() });

export const searchHistoryAction = defineUserQuery({
  path: "research/records:searchHistory",
  description: "Lists a saved search's earlier queries, or its research questions, newest first, a page at a time.",
  args: { ...pageArgs, id: v.string(), kind: historyKind },
  returns: paginationResultValidator(historyEntryValidator),
  run: async (ctx, actor, args) => {
    const found = await readableSearch(ctx, actor, args.id);
    if (!found) return { page: [], isDone: true, continueCursor: "" };
    const { search } = found;
    // A guest reads an earlier query as they read the search's: its workspace's shortcuts written out.
    const said = async <Entry extends { text: string }>(entry: Entry) => (found.guest && args.kind === "query" ? { ...entry, text: await writtenOut(ctx, search, entry.text) } : entry);
    // A search not moved yet still holds its history: all of it, as one page.
    const legacy = args.kind === "query" ? search.data.queryHistory : search.data.questionHistory;
    if (legacy) {
      const entries = legacy.map((entry) => ("query" in entry ? { text: entry.query, field: entry.field, timestamp: entry.timestamp } : { text: entry.question, timestamp: entry.timestamp }));
      return { page: await Promise.all(entries.reverse().map(said)), isDone: true, continueCursor: "" };
    }
    const page = await ctx.db.query("searchHistory").withIndex("by_search_and_kind_and_position", q => q.eq("searchId", search._id).eq("kind", args.kind)).order("desc")
      .paginate({ ...args.paginationOpts, numItems: Math.min(args.paginationOpts.numItems, HISTORY_PAGE_MAX) });
    return { ...page, page: await Promise.all(page.page.map(({ text, field, timestamp }) => said({ text, ...(field ? { field } : {}), timestamp }))) };
  },
});
export const searchHistory = accountQuery(searchHistoryAction);
export const searchHistoryForAssistant = assistantQuery(searchHistoryAction);

export const searchHistoryEntryAction = defineUserQuery({
  path: "research/records:searchHistoryEntry",
  description: "Reads one of a saved search's earlier queries, or research questions, a number of steps before the newest.",
  args: { id: v.string(), kind: historyKind, stepsBack: v.number(), cursor: v.optional(v.string()) },
  // Either the entry (null when there's none that far back), or where to go on from after
  // skipping as many entries as one read allows.
  returns: v.union(v.object({ entry: v.union(historyEntryValidator, v.null()) }), v.object({ skipped: v.number(), cursor: v.string() })),
  run: async (ctx, actor, args) => {
    const found = await readableSearch(ctx, actor, args.id);
    if (!found || !Number.isInteger(args.stepsBack) || args.stepsBack < 0) return { entry: null };
    const { search } = found;
    const said = async <Entry extends { text: string }>(entry: Entry) => (found.guest && args.kind === "query" ? { ...entry, text: await writtenOut(ctx, search, entry.text) } : entry);
    const legacy = args.kind === "query" ? search.data.queryHistory : search.data.questionHistory;
    if (legacy) {
      const entry = legacy[legacy.length - 1 - args.stepsBack];
      return { entry: entry ? await said("query" in entry ? { text: entry.query, ...(entry.field ? { field: entry.field } : {}), timestamp: entry.timestamp } : { text: entry.question, timestamp: entry.timestamp }) : null };
    }
    const page = await ctx.db.query("searchHistory").withIndex("by_search_and_kind_and_position", q => q.eq("searchId", search._id).eq("kind", args.kind)).order("desc")
      .paginate({ cursor: args.cursor ?? null, numItems: args.stepsBack + 1, maximumRowsRead: HISTORY_SKIP_ROWS, maximumBytesRead: HISTORY_SKIP_BYTES });
    const row = page.page[args.stepsBack];
    if (row) return { entry: await said({ text: row.text, ...(row.field ? { field: row.field } : {}), timestamp: row.timestamp }) };
    return page.isDone ? { entry: null } : { skipped: page.page.length, cursor: page.continueCursor };
  },
});
export const searchHistoryEntry = accountQuery(searchHistoryEntryAction);
export const searchHistoryEntryForAssistant = assistantQuery(searchHistoryEntryAction);

/** Most rows and bytes one read skips on the way to an entry far back in a history. */
const HISTORY_SKIP_ROWS = 10_000;
const HISTORY_SKIP_BYTES = 8 * 2 ** 20;

/** Most history entries one page returns: about 2 MB of the longest saved OQL queries. */
const HISTORY_PAGE_MAX = 100;

/**
 * Appends entries to a search's history, reading its last position once.
 *
 * ponytail: one transaction writes at most 16,000 rows, so a search with more entries than
 * that can't move or be imported; none on shared dev comes near.
 */
async function addHistory(ctx: MutationCtx, search: Pick<Doc<"searches">, "_id">, kind: "query" | "question", entries: Array<{ text: string; field?: SavedSearch["field"]; timestamp: string }>) {
  if (!entries.length) return;
  const last = await ctx.db.query("searchHistory").withIndex("by_search_and_kind_and_position", q => q.eq("searchId", search._id).eq("kind", kind)).order("desc").first();
  let position = last?.position ?? -1;
  for (const entry of entries) await ctx.db.insert("searchHistory", { searchId: search._id, kind, ...entry, position: ++position });
}

const queryEntry = (entry: { query: string; field?: SavedSearch["field"]; timestamp: string }) => ({ text: entry.query, ...(entry.field ? { field: entry.field } : {}), timestamp: entry.timestamp });
const questionEntry = (entry: { question: string; timestamp: string }) => ({ text: entry.question, timestamp: entry.timestamp });

/**
 * Moves a search's history arrays into searchHistory rows and keeps only their summary on
 * the search (#354). Every search saved before #354 holds the arrays, and moving removes
 * them, so a search moves once. Safe to run again.
 */
export async function moveSearchHistory(ctx: MutationCtx, searchId: Id<"searches">) {
  const search = await ctx.db.get("searches", searchId);
  if (!search || (!search.data.queryHistory && !search.data.questionHistory)) return false;
  await addHistory(ctx, search, "query", (search.data.queryHistory ?? []).map(queryEntry));
  await addHistory(ctx, search, "question", (search.data.questionHistory ?? []).map(questionEntry));
  const { queryHistory: _queries, questionHistory: _questions, ...data } = search.data;
  await ctx.db.patch("searches", search._id, { data: { ...data, ...historySummary(search.data.queryHistory ?? [], search.data.questionHistory ?? []) } });
  return true;
}

/**
 * Most history entries a copy replaces or copies, per kind: with the longest saved OQL
 * queries, about 6 MB read from each search and 6 MB written.
 *
 * ponytail: a copy to or from a search with more fails by name, and changes nothing; copy
 * in batches if one ever needs to.
 */
const COPY_HISTORY_MAX = 300;

/**
 * Replaces `search`'s history with the history of the user's search `fromId`, as it was at
 * `fromUpdatedAt`; returns its summary.
 */
async function copyHistory(ctx: MutationCtx, { userId, workspaceId }: InWorkspace, search: Doc<"searches">, fromId: string, fromUpdatedAt: string) {
  const found = await findSearch(ctx, workspaceId, fromId);
  if (!found) throw new Error("Search not found.");
  await moveSearchHistory(ctx, found._id);
  const from = (await ctx.db.get("searches", found._id))!;
  if (from.data.updatedAt !== fromUpdatedAt) throw new Error("That search changed. Choose it again.");
  const { queryHistoryCount, questionCount, latestQuestion, questionText } = currentSearch(from.data);
  // A search given its own history keeps it.
  if (from._id === search._id) return { queryHistoryCount, questionCount, latestQuestion, questionText };
  for (const kind of ["query", "question"] as const) {
    const range = (id: Id<"searches">) => ctx.db.query("searchHistory").withIndex("by_search_and_kind_and_position", q => q.eq("searchId", id).eq("kind", kind));
    const replaced = await range(search._id).take(COPY_HISTORY_MAX + 1);
    const rows = await range(from._id).take(COPY_HISTORY_MAX + 1);
    if (replaced.length > COPY_HISTORY_MAX) throw new Error(`This search has more than ${COPY_HISTORY_MAX} ${kind} history entries to replace.`);
    if (rows.length > COPY_HISTORY_MAX) throw new Error(`Search ${fromId} has more than ${COPY_HISTORY_MAX} ${kind} history entries to copy.`);
    for (const row of replaced) await ctx.db.delete("searchHistory", row._id);
    for (const { text, field, timestamp, position } of rows) await ctx.db.insert("searchHistory", { searchId: search._id, kind, text, ...(field ? { field } : {}), timestamp, position });
  }
  return { queryHistoryCount, questionCount, latestQuestion, questionText };
}

/** Fields the page writes itself as it shows a search. */
const KEPT_BY_THE_PAGE = new Set(["count", "page", "updatedAt"]);
/** And what a search keeps of its own history, which a query run again adds to without changing it. */
const HISTORY = new Set(["queryHistoryCount", "questionCount", "latestQuestion", "questionText"]);

/** Whether a change left the search different, apart from what the page and its history keep. */
function changedSearch(before: Doc<"searches">["data"], after: Doc<"searches">["data"]) {
  const kept = (data: Doc<"searches">["data"]) => JSON.stringify(Object.entries(currentSearch(data)).filter(([field]) => !KEPT_BY_THE_PAGE.has(field) && !HISTORY.has(field)).sort(([a], [b]) => a.localeCompare(b)));
  return kept(before) !== kept(after);
}

/** What a change from a search's page did to it, for its Activity (#656); a change to no one search, such as a shortcut, notes nothing. */
export function searchNote(command: Infer<typeof commandValidator>): Note | null {
  if (command.kind === "createSearch") return { kind: "search", id: command.search.id, happened: "created", ...(command.search.query ? { detail: command.search.query } : {}) };
  if (command.kind !== "editSearch") return null;
  const { id, edit } = command;
  // The model's answers, which the page saves as they come, aren't a change anyone made.
  if (edit.kind === "responses") return edit.by === "model" ? null : { kind: "search", id, happened: "answered", count: 1 };
  if (edit.kind === "removeQueryHistoryEntry") return null;
  // The page keeps a search's result count and page current as it shows it; that's not a change anyone made.
  if (edit.kind === "patch" && [...Object.keys(edit.fields), ...edit.clear].every((field) => KEPT_BY_THE_PAGE.has(field))) return null;
  return { kind: "search", id, happened: "edited", ...(edit.kind === "query" && edit.query ? { detail: edit.query } : {}) };
}

export function findSearch(ctx: Pick<QueryCtx, "db">, workspaceId: Id<"workspaces">, localId: string) {
  return ctx.db.query("searches").withIndex("by_workspace_and_localId", q => q.eq("workspaceId", workspaceId).eq("localId", localId)).unique();
}

/**
 * The search the person may read: the one in the workspace they act in, by the ID its page shows
 * there, which is its own within that workspace; or one given to them as a guest (#653), by its
 * document's ID, which is what their own workspace's page of it goes by and no other search has.
 * `guest` is their role on that one.
 */
async function readableSearch(ctx: Pick<QueryCtx, "db">, actor: InWorkspace, id: string): Promise<{ search: Doc<"searches">; guest: GuestRole | null } | null> {
  // The two kinds of ID never stand for each other: no search is made with a document's ID as its own (applyCommand).
  const searchId = ctx.db.normalizeId("searches", id);
  if (!searchId) {
    const own = await findSearch(ctx, actor.workspaceId, id);
    return own ? { search: own, guest: null } : null;
  }
  const search = await ctx.db.get("searches", searchId);
  const guest = search ? await guestRole(ctx, actor, search) : null;
  return search && guest ? { search, guest } : null;
}

/**
 * A query of a search as its guest reads it, or as it leaves for another workspace: with its
 * workspace's shortcuts written out, since the other workspace doesn't have them, or has them as
 * something else.
 *
 * ponytail: one pass, as the person's own shortcuts get; an expansion that itself names a shortcut
 * the guest also has is expanded again by their page. Marking the query as written out would stop that.
 */
export async function writtenOut(ctx: Pick<QueryCtx, "db">, search: Doc<"searches">, query: string) {
  const names = shortcutNames(query);
  return names.length ? expandShortcuts(query, await shortcutExpansions(ctx, search.workspaceId, names)).expandedQuery : query;
}

/** Who a change to answers is recorded as: the assistant, or the person and what the page said. */
const answerSource = (author: Author, by?: "model" | "person"): AnswerSource => (author === "assistant" ? "assistant" : by ?? "person");

function validateSearch(search: SavedSearch) {
  if (!search.id || !Number.isFinite(Date.parse(search.createdAt)) || !Number.isFinite(Date.parse(search.updatedAt))) throw new Error("Invalid saved search identity or timestamp.");
  for (const range of [search.yearRange, search.ratingRange]) {
    if (range && (range.length !== 2 || range[0] > range[1])) throw new Error("Invalid search range.");
  }
  for (const date of [search.dateRange?.from, search.dateRange?.to]) {
    if (date !== undefined && !Number.isFinite(Date.parse(date))) throw new Error("Invalid search date.");
  }
}

/** A revision stores the search's fields, who made it, and the screening version its answers are rebuilt from. */
async function revision(ctx: MutationCtx, search: Doc<"searches">, author: Author, by: Id<"users">, deleted = false) {
  const answersVersion = (await screeningFor(ctx, search._id))?.version;
  await ctx.db.insert("searchRevisions", { createdBy: by, searchId: search._id, revision: search.revision, author, data: search.data, ...(answersVersion === undefined ? {} : { answersVersion }), deleted, createdAt: Date.now() });
}

/** One revision of a search, if it was kept. */
export function revisionRow(ctx: Pick<QueryCtx, "db">, searchId: Id<"searches">, number: number) {
  return ctx.db.query("searchRevisions").withIndex("by_search_and_revision", q => q.eq("searchId", searchId).eq("revision", number)).unique();
}

/** The revision a search is made at. */
const FIRST_REVISION = 1;

/**
 * A search as it stands, for the undo of its creation to check against: the row itself, the
 * revision it's at, and the version of its answers. A screening job answers into the
 * search's screening without touching the search, so only that version shows it.
 */
async function asMade(ctx: Pick<QueryCtx, "db">, search: Doc<"searches">) {
  const answers = (await screeningFor(ctx, search._id))?.version;
  return { created: search._creationTime, revision: search.revision, ...(answers === undefined ? {} : { answers }) };
}

/**
 * What a search holds, apart from when it last changed, how many queries it has tried, and
 * what its results page writes as it's read (its result count, the page last opened): an
 * edit since undone, or the search simply being opened, leaves this as it was.
 */
const contents = ({ updatedAt: _at, queryHistoryCount: _tried, count: _count, page: _page, ...rest }: StoredSearch) => JSON.stringify(Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)));

/**
 * Applies one change, in the caller's transaction, for the person it's made for. Returns the
 * command that reverses it (#342), when it changed something that can be put back: making a
 * search, changing its query or filters, a shortcut, a rating. Deleting, clearing, and
 * changes to questions and answers return none.
 */
export async function applyCommand(ctx: MutationCtx, { userId, workspaceId }: InWorkspace, command: ResearchCommand, author: Author): Promise<UndoCommand | undefined> {
  switch (command.kind) {
    case "createSearch": {
      validateSearch(command.search);
      // A search's own ID is never one of the table's document IDs, which is what a guest's page of a shared search goes by (readableSearch).
      if (ctx.db.normalizeId("searches", command.search.id)) throw new Error("Invalid saved search identity or timestamp.");
      if (await findSearch(ctx, workspaceId, command.search.id)) {
        if (command.ifExists === "keep") return;
        throw new Error("Search already exists.");
      }
      // The history it starts with: what came with it, or else its first query.
      const queries = command.history?.queryHistory.length ? command.history.queryHistory : [{ query: command.search.query, field: command.search.field, timestamp: command.search.createdAt }];
      const questions = command.history?.questionHistory ?? [];
      const stored = { ...command.search, ...historySummary(queries, questions), screeningResponses: [] };
      const id = await ctx.db.insert("searches", withText({ workspaceId, createdBy: userId, localId: command.search.id, data: stored, revision: FIRST_REVISION }, searchText(stored)));
      await addHistory(ctx, { _id: id }, "query", queries.map(queryEntry));
      await addHistory(ctx, { _id: id }, "question", questions.map(questionEntry));
      // Answers carried in a new search come from an import or the assistant; neither says who gave them.
      await seedAnswers(ctx, userId, id, command.search.screeningResponses, author === "assistant" ? "assistant" : "unrecorded", Date.now());
      const made = (await ctx.db.get("searches", id))!;
      await revision(ctx, made, author, userId);
      return { kind: "deleteSearch", id: command.search.id, expect: await asMade(ctx, made) };
    }
    case "editSearch": {
      const found = await findSearch(ctx, workspaceId, command.id);
      if (!found) throw new Error("Search not found.");
      // A search still holding its history moves it first, so the history is only ever in its rows.
      const search = (await moveSearchHistory(ctx, found._id)) ? (await ctx.db.get("searches", found._id))! : found;
      const now = new Date();
      const edit = command.edit;
      // One paper's answers: the page writes these one paper at a time, so they touch only that paper and make no revision.
      if (edit.kind === "responses" || (edit.kind === "clearResponses" && edit.paperId)) {
        if (edit.kind === "responses") await setPaperAnswers(ctx, userId, search._id, edit.paperId, edit.responses, answerSource(author, edit.by), now.getTime());
        else await clearPaperAnswers(ctx, search._id, edit.paperId!, now.getTime());
        await ctx.db.patch("searches", search._id, { data: { ...search.data, updatedAt: now.toISOString() } });
        return;
      }
      // The search's own fields; its answers live in their rows and change only through the edits below.
      const previous: SavedSearch = { ...currentSearch(search.data), screeningResponses: [] };
      let data: SavedSearch;
      if (edit.kind === "restore") {
        // `expect` names the revision whose query and filters the search should hold now. It
        // holds them at that revision, and again once every change after it has been undone.
        if (edit.expect !== undefined && search.revision !== edit.expect) {
          const left = await revisionRow(ctx, search._id, edit.expect);
          if (!left || left.deleted || !restoresNothing(previous, currentSearch(left.data))) throw createError("CONFLICT", "This search has changed since then, so it was left as it is.");
        }
        const then = await revisionRow(ctx, search._id, edit.revision);
        if (!then || then.deleted) throw createError("NOT_FOUND", "That version of the search wasn't kept.");
        data = restoredSearch(previous, currentSearch(then.data), now.toISOString());
      } else if (edit.kind === "copySearch") {
        data = { ...applySearchEdit(previous, edit, now.toISOString()), ...(await copyHistory(ctx, { userId, workspaceId }, search, edit.from, edit.fromUpdatedAt)) };
      } else data = applySearchEdit(previous, edit, now.toISOString());
      validateSearch(data);
      // An edit that takes answers from every paper: all of them, or those to one question.
      const removes = edit.kind === "clearResponses" || edit.kind === "clearScreeningQuestions" ? { all: true as const }
        : edit.kind === "removeQuestionResponses" || edit.kind === "replaceScreeningQuestion" ? { question: edit.question } : null;
      const screening = removes && (await screeningFor(ctx, search._id));
      const next = { ...search, data: { ...data, screeningResponses: [] }, revision: search.revision + 1 };
      let answersChanged = false;
      if (removes && screening) {
        // The first papers go with the edit; a screening with more is swept on in the background.
        const removed = await removeAnswers(ctx, screening, "question" in removes ? removes.question : undefined, now.getTime());
        answersChanged = removed.changed;
        if (removed.cursor !== null) await ctx.scheduler.runAfter(0, internal.research.records.sweepAnswersBatch, { screeningId: screening._id, through: removed.through, cursor: removed.cursor });
      }
      // A copy may change only the history rows, so it always makes a revision.
      if (edit.kind !== "copySearch" && !answersChanged && JSON.stringify({ ...data, updatedAt: previous.updatedAt }) === JSON.stringify(previous)) return;
      await ctx.db.patch("searches", search._id, { data: next.data, revision: next.revision, searchText: withText({ ...search, data: next.data }, searchText(next.data)).searchText });
      if (edit.kind === "query") await addHistory(ctx, search, "query", [{ text: edit.query, field: edit.field, timestamp: data.updatedAt }]);
      // Going back to an earlier query is one more query the search has had.
      if (edit.kind === "restore" && data.queryHistoryCount > previous.queryHistoryCount) await addHistory(ctx, search, "query", [{ text: data.query, field: data.field, timestamp: data.updatedAt }]);
      if (edit.kind === "question") await addHistory(ctx, search, "question", [{ text: edit.question, timestamp: data.updatedAt }]);
      if (edit.kind === "removeQueryHistoryEntry") {
        const entry = await ctx.db.query("searchHistory").withIndex("by_search_and_kind_and_timestamp", q => q.eq("searchId", search._id).eq("kind", "query").eq("timestamp", edit.timestamp))
          .filter(q => q.and(q.eq(q.field("text"), edit.query), q.eq(q.field("field"), edit.field))).first();
        if (!entry) throw new Error("History entry not found.");
        await ctx.db.delete("searchHistory", entry._id);
      }
      await revision(ctx, next, author, userId);
      // A change to the query or the filters is reversed by restoring the revision before it,
      // when that revision was kept and restoring it would bring something back.
      const reversible = (edit.kind === "patch" || edit.kind === "query" || edit.kind === "restore") && restoreReverses(previous, data);
      if (!reversible || !(await revisionRow(ctx, search._id, search.revision))) return;
      if (restoresNothing(data, previous)) return;
      return { kind: "editSearch", id: command.id, edit: { kind: "restore", revision: search.revision, expect: next.revision } };
    }
    case "deleteSearch": {
      const found = await findSearch(ctx, workspaceId, command.id);
      if (!found) return;
      if (command.expect) {
        // Still the search that was made: the same row, holding what it held then, its answers
        // untouched. A change since undone leaves it so. Anything else done to it keeps it.
        // `expect` is the caller's word, so what the search held then is read from its first
        // revision: a later one named there would pass a changed search off as untouched.
        const [then, now, made] = [command.expect, await asMade(ctx, found), await revisionRow(ctx, found._id, FIRST_REVISION)];
        if (then.revision !== FIRST_REVISION || now.created !== then.created || now.answers !== then.answers || !made || contents(found.data) !== contents(made.data)) {
          throw createError("CONFLICT", "This search has changed since then, so it was left as it is.");
        }
      }
      // Its history stays in its rows, with the revisions, after the search is gone.
      const search = (await moveSearchHistory(ctx, found._id)) ? (await ctx.db.get("searches", found._id))! : found;
      await revision(ctx, { ...search, revision: search.revision + 1 }, author, userId, true);
      await ctx.db.delete("searches", search._id);
      return;
    }
    case "shortcut": {
      if (!command.shorthand.trim()) throw new Error("Bookmark name is required.");
      const row = await shortcut(ctx, workspaceId, command.shorthand);
      type Value = typeof command.value;
      const before: Value = row ? { expansion: row.data.expansion, createdAt: row.data.createdAt } : null;
      const same = (a: Value, b: Value) => a?.expansion === b?.expansion && a?.createdAt === b?.createdAt;
      if (command.expect !== undefined && !same(before, command.expect)) throw createError("CONFLICT", "This shortcut has changed since then, so it was left as it is.");
      // What puts it back: the shortcut as it was, or none, as long as it's still what this change made it.
      // A change that changes nothing has no undo, and neither does one with a shortcut too long to keep on either side.
      const tooLong = [before, command.value].some(value => value && value.expansion.length > UNDO_SHORTCUT_MAX);
      const undo: UndoCommand | undefined = same(before, command.value) || tooLong
        ? undefined
        : { kind: "shortcut", shorthand: command.shorthand, value: before, expect: command.value };
      if (command.value === null) { if (row) await ctx.db.delete("queryShortcuts", row._id); return undo; }
      const data = { shorthand: command.shorthand, ...command.value };
      if (row) await ctx.db.patch("queryShortcuts", row._id, { data, searchText: withText({ ...row, data }, shortcutText(data)).searchText });
      else await ctx.db.insert("queryShortcuts", withText({ workspaceId, createdBy: userId, data, sortName: shortcutSortName(command.shorthand) }, shortcutText(data)));
      return undo;
    }
    // A clear takes the rows up to the newest there is now. A clock can't draw that line:
    // a row made a moment earlier or later can carry the same millisecond.
    case "clearSearches": {
      const newest = await ctx.db.query("searches").withIndex("by_workspace", q => q.eq("workspaceId", workspaceId)).order("desc").first();
      if (newest) await clearBatch(ctx, { userId, workspaceId }, author, newest._creationTime);
      return;
    }
    case "clearShortcuts": {
      const newest = await ctx.db.query("queryShortcuts").withIndex("by_workspace", q => q.eq("workspaceId", workspaceId)).order("desc").first();
      if (newest) await clearShortcutBatch(ctx, { userId, workspaceId }, newest._creationTime);
      return;
    }
    case "rating":
      return applyRating(ctx, userId, command);
  }
}

/** Sets or clears a person's rating of a paper, which is theirs whatever workspace they're in (#650). Returns what puts it back. */
export async function applyRating(ctx: MutationCtx, userId: Id<"users">, command: Extract<ResearchCommand, { kind: "rating" }>): Promise<UndoCommand | undefined> {
  if (!command.paperId || (command.rating !== null && (!Number.isInteger(command.rating) || command.rating < 0 || command.rating > 5))) throw new Error("Rating must be an integer from 0 to 5.");
  const before = (await personalRatingRow(ctx, userId, command.paperId))?.rating ?? null;
  if (command.expect !== undefined && before !== command.expect) throw createError("CONFLICT", "This rating has changed since then, so it was left as it is.");
  await setPersonalRating(ctx, userId, command.paperId, command.rating);
  // A rating set to what it already was has nothing to undo.
  return before === command.rating ? undefined : { kind: "rating", paperId: command.paperId, rating: before, expect: command.rating };
}

/**
 * Refuses taking away a search someone else made, and changing or taking away a bookmark someone
 * else added, unless the person is an admin of the workspace; and Clear all in an organization,
 * which has none (#650). In their own workspace a person is its admin, so nothing is refused there.
 */
export async function checkRemoval(ctx: QueryCtx, actor: Actor, command: ResearchCommand) {
  if (command.kind === "clearSearches" || command.kind === "clearShortcuts") {
    if ((await ctx.db.get("workspaces", actor.workspaceId))?.kind !== "personal") throw createError("FORBIDDEN", "An organization's history and bookmarks have no Clear all.");
    return;
  }
  if (actor.role === "admin") return;
  const row = command.kind === "deleteSearch" ? await findSearch(ctx, actor.workspaceId, command.id)
    : command.kind === "shortcut" ? await shortcut(ctx, actor.workspaceId, command.shorthand)
      : null;
  if (row) requireMakerOrAdmin(actor, row.createdBy);
}

async function received(ctx: MutationCtx, userId: Id<"users">, key: string) {
  return await ctx.db.query("researchReceipts").withIndex("by_user_and_key", q => q.eq("userId", userId).eq("key", key)).unique();
}

export const changeAction = defineUserMutation({
  path: "research/records:change",
  description:
    "Changes the person's research records: create, edit or delete a saved search, set or remove a query shortcut, rate a paper, or clear every saved search or every shortcut they have (a batch at a time; searches keep their revisions). Edits to a search show live on the person's open page and are kept as revisions. " +
    "A change that can be reversed returns `undo`: the action to run and the arguments to run it with to put things back. It is refused if the record changed again in between. Making a search, changing its query or filters, a shortcut and a rating can be reversed; deleting, clearing, and changes to questions and answers can't.",
  args: { requestId: v.string(), command: commandValidator },
  returns: v.object({ undo: reversedBy("research/records:change", { command: undoCommandValidator }) }),
  spendsCredits: false,
  outsideEffect: false,
  undoable: true,
  retryKey: "requestId",
  // The assistant asks the person before a change nothing puts back, by the rules that decide whether a change returns an undo (applyCommand).
  asksFirst: async (ctx, actor, { command }) => {
    const { workspaceId } = actor;
    switch (command.kind) {
      case "createSearch":
      case "rating":
        return false;
      case "clearSearches":
      case "clearShortcuts":
        return true;
      // A deleted search stays deleted, whatever the delete names as what it expects to find: that
      // says the search hasn't changed, not that the person agreed. The Undo button runs as allowed.
      case "deleteSearch":
        return true;
      // No undo is returned for a shortcut too long to keep, as it was or as it would be, and
      // a step keeps none that holds more than it can: the undo carries both.
      case "shortcut": {
        const row = await shortcut(ctx, workspaceId, command.shorthand);
        const before = row ? { expansion: row.data.expansion, createdAt: row.data.createdAt } : null;
        const undo = { command: { kind: "shortcut", shorthand: command.shorthand, value: before, expect: command.value } };
        return [before, command.value].some(value => value && value.expansion.length > UNDO_SHORTCUT_MAX) || JSON.stringify(undo).length > STEP_TEXT_MAX;
      }
      case "editSearch": {
        const edit = command.edit;
        // Changes to questions, answers and history stay done.
        if (edit.kind !== "patch" && edit.kind !== "query" && edit.kind !== "restore") return true;
        const shared = await readableSearch(ctx, actor, command.id);
        // A change to someone else's search, shared with the person, returns nothing to put it back with.
        if (shared?.guest) return true;
        const found = shared?.search;
        if (!found) return false;
        if (edit.kind !== "restore") {
          const previous: SavedSearch = { ...currentSearch(found.data), screeningResponses: [] };
          const next = applySearchEdit(previous, edit, previous.updatedAt);
          // What a restore leaves as it is, the screening questions and the chats started from the search, isn't put back by one.
          if (!restoreReverses(previous, next)) return true;
          // A change only to what the results page writes as it's read, the page opened and the count, has nothing to put back.
          if (restoresNothing(next, previous)) return false;
        }
        // The rest is undone by restoring the revision before it. A search from before revisions were kept has none to go back to.
        return (await revisionRow(ctx, found._id, found.revision)) === null;
      }
    }
  },
  // The receipt makes a retried request apply once, from the page or from the assistant. It
  // keeps the undo, so a caller that lost the first answer gets the same one from a retry.
  run: async (ctx, actor, args) => {
    const { userId, author } = actor;
    const key = `change:${args.requestId}`;
    const receipt = await received(ctx, userId, key);
    // A request already applied answers as it did then, whatever the person may do now.
    if (receipt) return receipt.undo ? { undo: { path: "research/records:change" as const, args: { command: receipt.undo } } } : {};
    await checkRemoval(ctx, actor, args.command);
    // A change to a search shared with the person to edit (#653) is made where the search is, under the ID it has there,
    // and noted in its Activity there. One shared to view isn't theirs to change. A guest's change is theirs to make, not
    // to take back: it returns no undo, and they restore no revision and copy no other search's history into it.
    const shared = args.command.kind === "editSearch" ? await readableSearch(ctx, actor, args.command.id) : null;
    const guest = shared?.guest ? shared.search : null;
    if (guest && args.command.kind === "editSearch") {
      if (shared?.guest === "viewer") throw createError("FORBIDDEN", "This search is shared with you to view. Save a copy of it to change it.");
      if (args.command.edit.kind === "copySearch" || args.command.edit.kind === "restore") throw createError("FORBIDDEN", "Only the search's own workspace does that.");
    }
    const command = guest && args.command.kind === "editSearch" ? { ...args.command, id: guest.localId } : args.command;
    const workspaceId = guest ? guest.workspaceId : actor.workspaceId;
    // What the change did to its search, for its Activity (#656): noted here, not declared, so a
    // retried request or a change that left the search as it was notes nothing.
    const note = searchNote(command);
    const before = note ? await findSearch(ctx, workspaceId, note.id) : null;
    const applied = await applyCommand(ctx, { userId, workspaceId }, command, author);
    const undo = guest ? undefined : applied;
    await ctx.db.insert("researchReceipts", { userId, key, ...(undo ? { undo } : {}) });
    if (note) {
      const after = await findSearch(ctx, workspaceId, note.id);
      // Answers are kept apart from the search, so its revision doesn't move with them.
      if (after && (note.happened === "answered" || !before || changedSearch(before.data, after.data))) {
        await noteActivity(ctx, { workspaceId, by: userId, viaAssistant: author === "assistant", viaConnection: actor.accessCall !== undefined }, note);
      }
    }
    return undo ? { undo: { path: "research/records:change" as const, args: { command: undo } } } : {};
  },
});
export const change = accountMutation(changeAction);
export const changeForAssistant = assistantMutation(changeAction);

/**
 * Searches one clearing transaction deletes, each leaving a revision, and the bytes of them
 * it reads: deleting a search reads it a few times over and writes it once more.
 */
const CLEAR_BATCH = 25;
const CLEAR_BYTES = 2 * 1024 * 1024;

/**
 * Deletes a batch of the searches made up to `before`, the newest when they asked, and schedules
 * the next until none are left; one saved since stays. A search from before its history
 * had its own rows moves it as it goes, which can take a transaction by itself, so it's
 * deleted alone.
 */
async function clearBatch(ctx: MutationCtx, writer: InWorkspace, author: Author, before: number) {
  const batch = await ctx.db.query("searches").withIndex("by_workspace", q => q.eq("workspaceId", writer.workspaceId).lte("_creationTime", before))
    .paginate({ cursor: null, numItems: CLEAR_BATCH, maximumBytesRead: CLEAR_BYTES });
  const old = batch.page.findIndex(search => search.data.queryHistory || search.data.questionHistory);
  const deleted = old === -1 ? batch.page : batch.page.slice(0, Math.max(1, old));
  for (const search of deleted) await applyCommand(ctx, writer, { kind: "deleteSearch", id: search.localId }, author);
  if (!batch.isDone || deleted.length < batch.page.length) await ctx.scheduler.runAfter(0, internal.research.records.clearSearchesBatch, { ...writer, author, before });
}

/** Carries on a sweep of a screening's rows for the removals they owe, a page at a time (./answers.ts). */
export const sweepAnswersBatch = internalMutation({
  args: { screeningId: v.id("screenings"), through: v.number(), cursor: v.string() },
  returns: v.null(),
  handler: async (ctx, { screeningId, through, cursor }) => {
    const screening = await ctx.db.get("screenings", screeningId);
    if (!screening) return null;
    const next = await sweepAnswers(ctx, screening, through, cursor);
    if (next.cursor !== null) await ctx.scheduler.runAfter(0, internal.research.records.sweepAnswersBatch, { screeningId, through, cursor: next.cursor });
    return null;
  },
});

/** Shortcuts one clearing transaction deletes, and the bytes of them it reads. */
const CLEAR_SHORTCUTS = 100;

/** Deletes a batch of the shortcuts made up to `before`, the newest when they asked, and schedules the next until none are left. */
async function clearShortcutBatch(ctx: MutationCtx, writer: InWorkspace, before: number) {
  const batch = await ctx.db.query("queryShortcuts").withIndex("by_workspace", q => q.eq("workspaceId", writer.workspaceId).lte("_creationTime", before))
    .paginate({ cursor: null, numItems: CLEAR_SHORTCUTS, maximumBytesRead: CLEAR_BYTES });
  for (const row of batch.page) await ctx.db.delete("queryShortcuts", row._id);
  if (!batch.isDone) await ctx.scheduler.runAfter(0, internal.research.records.clearShortcutsBatch, { ...writer, before });
}

export const clearShortcutsBatch = internalMutation({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), before: v.number() },
  returns: v.null(),
  handler: async (ctx, { userId, workspaceId, before }) => {
    await clearShortcutBatch(ctx, { userId, workspaceId }, before);
    return null;
  },
});

export const clearSearchesBatch = internalMutation({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), author: v.union(v.literal("user"), v.literal("assistant")), before: v.number() },
  returns: v.null(),
  handler: async (ctx, { userId, workspaceId, author, before }) => {
    await clearBatch(ctx, { userId, workspaceId }, author, before);
    return null;
  },
});

export const importBatch = accountWorkspaceMutation({
  // Each search comes with the history this browser kept of it, into the workspace the page is in (#650).
  args: { searches: v.array(v.object({ search: searchValidator, history: v.optional(v.object(historyArrays)) })), shortcuts: v.array(shortcutValidator), ratings: v.array(ratingValidator) },
  returns: v.null(),
  handler: async (ctx, { userId, workspaceId }, args) => {
    if (args.searches.length + args.shortcuts.length + args.ratings.length > 25) throw new Error("Import at most 25 records per batch.");
    const items: Array<{ key: string; command: ResearchCommand }> = [
      ...args.searches.map(({ search, history }) => ({ key: `search:${search.id}`, command: { kind: "createSearch" as const, search, ...(history ? { history } : {}) } })),
      ...args.shortcuts.map(({ shorthand, ...value }) => ({ key: `shortcut:${shorthand}`, command: { kind: "shortcut" as const, shorthand, value } })),
      ...args.ratings.map(({ paperId, rating }) => ({ key: `rating:${paperId}`, command: { kind: "rating" as const, paperId, rating } })),
    ];
    for (const { key, command } of items) {
      const fingerprint = await digestOpaqueToken(JSON.stringify(command));
      const receipt = await received(ctx, userId, `import:${key}`);
      if (receipt?.fingerprint === fingerprint) continue;
      if (command.kind === "createSearch" && (receipt || await findSearch(ctx, workspaceId, command.search.id))) {
        // Preserve a local edit made after an interrupted import as a separate copy.
        const copyKey = `import:${key}:${fingerprint}`;
        if (!await received(ctx, userId, copyKey)) {
          await applyCommand(ctx, { userId, workspaceId }, { ...command, search: { ...command.search, id: `${command.search.id}-${fingerprint}` } }, "user");
          await ctx.db.insert("researchReceipts", { userId, key: copyKey, fingerprint });
        }
        continue;
      }
      if (receipt) throw new Error("This local bookmark or rating changed after import. Your local copy has been kept.");
      // What the account holds already: the same bookmark or rating is fine, a different one keeps the local copy.
      const existing = command.kind === "shortcut"
        ? (await shortcut(ctx, workspaceId, command.shorthand))?.data.expansion
        : command.kind === "rating"
          ? (await personalRatingRow(ctx, userId, command.paperId))?.rating
          : undefined;
      if (existing !== undefined) {
        const same = command.kind === "shortcut" ? existing === command.value?.expansion : command.kind === "rating" && existing === command.rating;
        if (!same) throw new Error("This local bookmark or rating differs from your saved account record. Your local copy has been kept.");
      } else await applyCommand(ctx, { userId, workspaceId }, command, "user");
      await ctx.db.insert("researchReceipts", { userId, key: `import:${key}`, fingerprint });
    }
    return null;
  },
});
