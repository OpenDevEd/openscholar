/**
 * Papers a job reads from what the account already holds (#341): a collection, every saved
 * paper, or an earlier screening job's papers that stand one way, the included ones unless asked otherwise. Each has one fixed order, so
 * "papers 1 to 300" are the same papers every time: a collection's and saved papers newest
 * saved first, as the library page lists them; a job's in the order it took them.
 */
import { v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { internalQuery, type ActionCtx } from "../lib/functions";
import { createError } from "../lib/errors";
import { MAX_AUTHORS } from "../lib/listCaps";
import { readLibraryPage } from "../library/queries";
import { paperResultValidator, paperSetValidator, screeningPaperInputValidator } from "../screening/validators";
import { checkRange, type SearchPaper } from "./search";
import { authorMetadata, sourceMetadata } from "../../lib/library/paper-metadata";
import { screeningRevision } from "../screening/accounting";
import { type InWorkspace } from "../workspaces/actor";
import { findItem } from "../library/find";

type PaperSet = Infer<typeof paperSetValidator>;
export type HeldSet = Exclude<PaperSet, { kind: "search" } | { kind: "zotero" } | { kind: "evidenceLibrary" }>;

/** Papers one read takes: a saved paper holds its abstract and its whole OpenAlex record. */
const PAGE = 100;
const PAGE_BYTES = 8 * 1024 * 1024;

function fromLibrary(item: Doc<"libraryItems">): SearchPaper {
  const names = authorMetadata(item);
  return {
    paper: item.paperKey,
    ...(item.crossRefs ? { crossRefs: item.crossRefs } : {}),
    title: item.title,
    ...(item.abstract ? { abstract: item.abstract } : {}),
    ...sourceMetadata(item),
    ...names,
    authors: names.authors?.slice(0, MAX_AUTHORS),
    ...(item.publicationYear === undefined ? {} : { publicationYear: item.publicationYear }),
    ...(item.doi ? { doi: item.doi } : {}),
    ...(item.journal ? { venue: item.journal } : {}),
    ...(item.citedByCount === undefined ? {} : { citedByCount: item.citedByCount }),
  };
}

const fromResult = (paper: Doc<"screeningResults">): SearchPaper => ({
  ...sourceMetadata(paper),
  paper: paper.paperKey, ...(paper.crossRefs ? { crossRefs: paper.crossRefs } : {}), title: paper.title, abstract: paper.abstract, authors: paper.authors, publicationYear: paper.publicationYear, doi: paper.doi, venue: paper.venue, citedByCount: paper.citedByCount,
  // A paper that is only its PDF goes on as that PDF: with no abstract, the file is what it is screened on.
  ...(paper.file ? { file: paper.file, ...(paper.pages === undefined ? {} : { pages: paper.pages }) } : {}),
});

/** Papers the workspace's library holds, by key, as a set reads them; a key it doesn't hold is left out. A step reads `SAVED_A_READ` at most. */
export const saved = internalQuery({
  args: { workspaceId: v.id("workspaces"), keys: v.array(v.string()) },
  returns: v.array(screeningPaperInputValidator),
  handler: async (ctx, { workspaceId, keys }) => {
    if (keys.length > SAVED_A_READ) throw new Error(`Saved papers are read ${SAVED_A_READ} at a time.`);
    return (await Promise.all(keys.map((key) => findItem(ctx, workspaceId, key)))).flatMap((item) => (item ? [fromLibrary(item)] : []));
  },
});
// Read whole, unlike a page: a saved paper is one document, at most 1 MiB, so ten stay well inside a transaction's 16 MiB.
export const SAVED_A_READ = 10;

/** One page of a held set's papers, in its order. Another workspace's collection or another person's job reads as not found. */
export const page = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), set: paperSetValidator, cursor: v.union(v.string(), v.null()), numItems: v.number(), revision: v.optional(v.string()), /** Which of a screening's papers, by where they stand: the included ones unless it says. */ result: v.optional(paperResultValidator) },
  returns: v.object({ page: v.array(screeningPaperInputValidator), isDone: v.boolean(), continueCursor: v.string() }),
  handler: async (ctx, { workspaceId, set, cursor, numItems, revision, result = "include" }) => {
    if (set.kind === "search") throw new Error("A search's papers are read from OpenAlex (./search.ts)");
    if (set.kind === "zotero") throw new Error("A Zotero set's papers are read from Zotero (../zotero/actions.ts `papersOf`)");
    if (set.kind === "evidenceLibrary") throw new Error("A library's papers are read from the library (../evidenceLibraries/sourceActions.ts `papers`)");
    const opts = { cursor, numItems: Math.min(numItems, PAGE), maximumBytesRead: PAGE_BYTES };
    if (set.kind === "screening") {
      const job = await ctx.db.get("screeningJobs", set.jobId);
      if (!job || !(job.workspaceId === workspaceId)) throw createError("NOT_FOUND", "Screening not found");
      // One the old-screening migration is still bringing over holds only some of its papers as they will stand: nothing is read from it until it is whole.
      if (job.shape !== 2) throw createError("CONFLICT", "This screening is being updated. Try again in a minute.");
      if (revision !== undefined && revision !== await screeningRevision(ctx, job)) {
        throw createError("CONFLICT", "Screening decisions changed. Remove this source and select it again to review the current Included papers.");
      }
      const read = await ctx.db
        .query("screeningResults")
        .withIndex("by_job_and_result", (q) => q.eq("jobId", set.jobId).eq("result", result))
        .paginate(opts);
      return { page: read.page.map(fromResult), isDone: read.isDone, continueCursor: read.continueCursor };
    }
    const collection = set.kind === "collection" ? await ctx.db.get("collections", set.collectionId) : undefined;
    if (collection === null || (collection && collection.workspaceId !== workspaceId)) throw createError("NOT_FOUND", "Collection not found");
    const read = await readLibraryPage(ctx, { workspaceId, collection }, { sortBy: "savedAt", sortOrder: "desc" }, opts);
    return { page: read.page.map(fromLibrary), isDone: read.isDone, continueCursor: read.continueCursor };
  },
});

/** The set's pages from `cursor` on, each of at most `size()` papers, with where the set goes on after it (`after`, missing on the last). */
async function* pages(ctx: ActionCtx, { userId, workspaceId }: InWorkspace, set: HeldSet, cursor: string | null, size: () => number, revision?: string, result?: Infer<typeof paperResultValidator>) {
  for (;;) {
    // Typed here: the generated API's types depend on this module, so inference would loop.
    const read: { page: SearchPaper[]; isDone: boolean; continueCursor: string } = await ctx.runQuery(internal.paperSets.held.page, { userId, workspaceId, set, cursor, numItems: size(), revision, result });
    yield { papers: read.page, after: read.isDone ? undefined : read.continueCursor };
    if (read.isDone) return;
    cursor = read.continueCursor;
  }
}

/**
 * Papers `first` to `last` (counting from 1) of a held set, and where the set goes on after
 * them (`resume`, missing once it has no more). Given `resume`, the papers that follow it,
 * as many as the range holds: a request's next job reads on from where the last one stopped,
 * so papers that left the set since, as a pruned collection's do, don't shift the ones still
 * to come. Pages end exactly where the skipped papers end and where the range ends, and
 * only the range is kept: never more than one job's papers.
 */
export async function heldPapers(ctx: ActionCtx, reader: InWorkspace, set: HeldSet, { first, last }: { first: number; last: number }, resume?: string, revision?: string, /** Which of a screening's papers, by where they stand: the included ones unless it says. */ result?: Infer<typeof paperResultValidator>): Promise<{ papers: SearchPaper[]; resume?: string }> {
  checkRange(first, last);
  const papers: SearchPaper[] = [];
  let skip = resume === undefined ? first - 1 : 0;
  const want = last - first + 1;
  for await (const read of pages(ctx, reader, set, resume ?? null, () => skip || want - papers.length, revision, result)) {
    if (skip) skip -= read.papers.length;
    else papers.push(...read.papers);
    if (papers.length >= want) return { papers, ...(read.after === undefined ? {} : { resume: read.after }) };
  }
  return { papers };
}
