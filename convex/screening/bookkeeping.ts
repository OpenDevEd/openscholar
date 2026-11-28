/**
 * Screen all's bookkeeping, done in batches by one worker (`@convex-dev/batch-worker`), the
 * way Firecrawl queues its billing operations and commits them from one batch process. A
 * finished paper writes only its own result row, stamped with `doneAt`, and pings the queue.
 * The worker then, a batch at a time:
 * - moves the papers' answers into the job's screening;
 * - scores each on its answers as they stand there, counts the job's finished papers into
 *   its progress row (./accounting.ts), and finishes the job;
 * - saves the qualified papers to the person's library, and takes the ones left out from
 *   the collection a pruning job read;
 * - starts the person's next waiting papers in the slots the finished ones freed (./slots.ts).
 * Papers finishing together never write the same document; only the worker writes these.
 */
import { defineBatchWorkerValidators, ping } from "@convex-dev/batch-worker";
import { v } from "convex/values";
import { components, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internalMutation, internalQuery } from "../lib/functions";
import { upsertLibraryItem } from "../library/mutations";
import { findItem } from "../library/find";
import { newCollection } from "../library/collections";
import { readConvexErrorData } from "../lib/errors";

import { addCollectionMembership, removeCollectionMembership } from "../library/collectionMembership";
import { reviewersOf, VOTE_WRITES, votesOf } from "./dealing";
import { type Move } from "./accounting";
import { readStartFacts, startWaitingVotes } from "./slots";
import { settlePapers } from "./settling";
import { startFactsValidator } from "./validators";
import { captureLater } from "../lib/analyticsEvents";
import { noteActivity } from "../activity/notes";
import { forgetMissing, queueLibraryWrite } from "../evidenceLibraries/writes";

/** Papers per batch: each moves its answers and may save a library item, a few dozen reads. */
const BATCH = 50;

const { vQueryArgs, vQueryReturns, vMutationArgs, vMutationReturns } = defineBatchWorkerValidators({
  // `facts` is what the pass that starts the next papers needs, read by the query (./slots.ts).
  batch: { results: v.array(v.id("screeningResults")), facts: v.optional(startFactsValidator) },
});

/** When a waiting paper finished; a read value is always the resolved timestamp. */
const doneAtOf = (result: Doc<"screeningResults">) => result.doneAt as bigint | undefined;

/** Wakes the worker for papers just stamped `doneAt`. Costs a read while it's already running. */
export async function bookkeepLater(ctx: MutationCtx) {
  await ping(ctx, components.batchWorker, {
    name: "screening",
    workQuery: internal.screening.bookkeeping.nextFinished,
    workerMutation: internal.screening.bookkeeping.bookkeep,
    // A burst of papers finishing together goes into one batch.
    config: { debounceMs: 200 },
  });
}

/**
 * The next papers waiting to be bookkept, in commit order. The worker clears a paper's
 * `doneAt` once it's handled, so the queue's index holds only waiting papers, and a scan
 * from the last commit picks up papers that finished in it but didn't fit the batch.
 */
export const nextFinished = internalQuery({
  args: vQueryArgs,
  returns: vQueryReturns,
  handler: async (ctx, { cursor }) => {
    const read = await ctx.db
      .query("screeningResults")
      .withIndex("by_doneAt", (q) => q.gte("doneAt", cursor ?? 0n))
      .take(BATCH);
    // As many as their votes leave room for (./dealing.ts `papersAStep`): a paper of a screening with many reviewers counts for each. The rest come in the next batch.
    const reviewers = new Map(await Promise.all([...new Set(read.map((row) => row.jobId))].map(async (jobId) => [jobId, (await reviewersOf(ctx, jobId)).length] as const)));
    let room = VOTE_WRITES;
    const rows = read.filter((row, at) => (room -= reviewers.get(row.jobId) || 1) >= 0 || at === 0);
    const last = rows.length ? doneAtOf(rows.at(-1)!) : undefined;
    if (last === undefined) return { kind: "idle" as const };
    const jobs = await Promise.all([...new Set(rows.map((row) => row.jobId))].map((jobId) => ctx.db.get("screeningJobs", jobId)));
    const workspaces = [...new Set(jobs.flatMap((job) => (job ? [job.workspaceId] : [])))];
    return { kind: "work" as const, batch: { results: rows.map((row) => row._id), facts: await readStartFacts(ctx, workspaces) }, cursor: last };
  },
});

export async function progressRow(ctx: Pick<QueryCtx, "db">, jobId: Id<"screeningJobs">) {
  return await ctx.db
    .query("screeningJobProgress")
    .withIndex("by_job", (q) => q.eq("jobId", jobId))
    .unique();
}

/** A job's progress row, which every job has from the moment it's made. */
export async function progressOf(ctx: QueryCtx | MutationCtx, jobId: Id<"screeningJobs">) {
  const row = await progressRow(ctx, jobId);
  if (!row) throw new Error(`Screening job ${jobId} has no progress row`);
  return row;
}

/** Saves a qualified paper to the person's library and the job's collection; saving one already there changes nothing. */
export async function saveQualified(ctx: MutationCtx, job: Doc<"screeningJobs">, result: Doc<"screeningResults">) {
  const libraryItemId = await upsertLibraryItem(
    ctx,
    { userId: job.createdBy, workspaceId: job.workspaceId },
    {
      paper: result.paperKey,
      ...(result.crossRefs ? { crossRefs: result.crossRefs } : {}),
      title: result.title,
      authors: result.authors,
      authorsUnparsed: result.authorsUnparsed,
      doi: result.doi,
      abstract: result.abstract,
      publicationYear: result.publicationYear,
      journal: result.venue,
      citedByCount: result.citedByCount,
      workType: result.workType,
      isOpenAccess: result.isOpenAccess,
      oaStatus: result.oaStatus,
      oaUrl: result.oaUrl,
      pdfUrl: result.pdfUrl,
    },
    result.stars ?? 0,
    // A screening with reviewers includes records it read from a file, which no index knows: they are saved with what the file gave.
    { preserveRating: true, keepUnpublishedReport: true, fromFile: job.shape === 2 },
  );
  const collection = job.targetCollectionId ? await ctx.db.get("collections", job.targetCollectionId) : null;
  if (collection) await addCollectionMembership(ctx, { collection, item: (await ctx.db.get("libraryItems", libraryItemId))! });
  await ctx.db.patch("screeningResults", result._id, { savedToLibrary: true, libraryItemId });
}

/**
 * The screening with the collection its included papers go to made, where it is to be made: null where its workspace
 * has no room for another, which the screening then says (`libraryWriteProblem: "full"`), its papers still settled. Made
 * after it said so, the papers included meanwhile are saved to it too.
 */
export async function withCollection(ctx: MutationCtx, job: Doc<"screeningJobs">): Promise<Doc<"screeningJobs"> | null> {
  if (!job.newCollection || job.targetCollectionId) return job;
  const targetCollectionId = await newCollection(ctx, { userId: job.createdBy, workspaceId: job.workspaceId }, job.newCollection).catch((error: unknown) => {
    if (!readConvexErrorData(error)) throw error;
    return null;
  });
  if (!targetCollectionId) {
    if (job.libraryWriteProblem !== "full") await ctx.db.patch("screeningJobs", job._id, { libraryWriteProblem: "full" });
    return null;
  }
  await ctx.db.patch("screeningJobs", job._id, { targetCollectionId, newCollection: undefined, libraryWriteProblem: undefined });
  if (job.libraryWriteProblem === "full") await ctx.scheduler.runAfter(0, internal.screening.settings.shelveIncluded, { jobId: job._id, cursor: null });
  return { ...job, targetCollectionId, newCollection: undefined, libraryWriteProblem: undefined };
}

/**
 * Puts a paper where its place in the job sends it, and says what that adds to the job's
 * count of papers saved and of papers removed. One that becomes included is saved, unless
 * the job saves nothing. In a job that prunes the collection it read, one that comes to be
 * left out (excluded, or failed) leaves that collection, and comes back if a changed answer
 * includes it after all; an unclear one stays.
 */
export async function shelve(ctx: MutationCtx, job: Doc<"screeningJobs">, result: Doc<"screeningResults">, { becameIncluded, left }: Move, sets: Array<{ set: Doc<"screeningJobs">["set"] | Doc<"screeningSources">["set"]; /** The record of the paper that collection holds, where it isn't the paper's own. */ paperKey?: string }> = [{ set: job.set }], { met = false }: { /** The paper was just met in these sources, already excluded: it leaves them though it left others before. */ met?: boolean } = {}) {
  const moved = { saved: 0, removed: 0 };
  if (becameIncluded && !job.unsaved) {
    moved.saved = result.savedToLibrary ? 0 : 1;
    await saveQualified(ctx, job, result);
  }
  // An Evidence Library collection gets its included papers through the library's own writes (../evidenceLibraries/writes.ts).
  if (becameIncluded && job.libraryDestination) await queueLibraryWrite(ctx, job, result, "add", job.libraryDestination);
  if (job.libraryDestination) await forgetMissing(ctx, job, result);
  if (!job.prune || !(becameIncluded || left)) return moved;
  // Every collection that held it is pruned, the one it was read from and any other it was met in again, each by the record it holds: each would otherwise keep a paper the screening excluded, and one brought back gets its own record again.
  let removed = false;
  let back = false;
  const wasPruned = Boolean(result.pruned);
  for (const { set, paperKey } of sets) {
    if (set?.kind === "evidenceLibrary") {
      // Each community collection is written to on its own: one taken out of before never keeps another from being.
      await pruneLibraryCollection(ctx, job, result, { becameIncluded, left }, moved, set, met || !wasPruned);
      continue;
    }
    if (set?.kind !== "collection") continue;
    const collectionId = set.collectionId;
    // A screening moved to another workspace (#654) leaves the collection it read alone.
    const collection = await ctx.db.get("collections", collectionId);
    if (collection?.workspaceId !== job.workspaceId) continue;
    const item = await findItem(ctx, job.workspaceId, paperKey ?? result.paperKey);
    if (!item) continue;
    const membership = await ctx.db.query("libraryItemCollections").withIndex("by_collection_item", (q) => q.eq("collectionId", collectionId).eq("libraryItemId", item._id)).unique();
    if (left && membership) {
      await removeCollectionMembership(ctx, membership);
      removed = true;
    }
    if (becameIncluded && !membership) {
      await addCollectionMembership(ctx, { collection, item });
      back ||= Boolean(result.pruned);
    }
  }
  if (removed && !result.pruned) {
    await ctx.db.patch("screeningResults", result._id, { pruned: true });
    moved.removed = 1;
  }
  if (back) {
    await ctx.db.patch("screeningResults", result._id, { pruned: undefined });
    moved.removed = -1;
  }
  return moved;
}

/**
 * `shelve` for a job that prunes the reader's library collection it read: a paper that comes to be left out leaves it,
 * and comes back if a changed answer includes it. The job counts it removed once the library confirms it (`written`).
 */
async function pruneLibraryCollection(ctx: MutationCtx, job: Doc<"screeningJobs">, result: Doc<"screeningResults">, { becameIncluded, left }: Move, moved: { saved: number; removed: number }, set: Doc<"screeningJobs">["set"], leaves: boolean) {
  if (set?.kind !== "evidenceLibrary" || !("readerCollection" in set.source) || !set.source.readerCollection || "search" in set.source) return moved;
  const from = { libraryId: set.libraryId, collection: set.source.readerCollection };
  if (left && leaves) {
    await queueLibraryWrite(ctx, job, result, "remove", from, { prune: true });
    await ctx.db.patch("screeningResults", result._id, { pruned: true });
  }
  if (becameIncluded && result.pruned) {
    await queueLibraryWrite(ctx, job, result, "add", from, { prune: true });
    await ctx.db.patch("screeningResults", result._id, { pruned: undefined });
  }
  return moved;
}

/** `progress`'s counts of papers saved and removed with `moved` added. */
export const withMoved = (progress: Pick<Doc<"screeningJobProgress">, "saved" | "removed">, moved: { saved: number; removed: number }) => ({
  ...(moved.saved ? { saved: (progress.saved ?? 0) + moved.saved } : {}),
  ...(moved.removed ? { removed: Math.max(0, (progress.removed ?? 0) + moved.removed) } : {}),
});

/**
 * Notes in their Activity (#656) what a job did once it ends or is stopped, as whoever ran it: the
 * papers it screened, on it and on the search or collection it read; those it saved to its
 * collection; and those it took out of the collection it read. A failed job screened none. A paper
 * an answer moves after the job ended moves without a note; the screening's own Activity has the answer.
 */
export async function noteEnded(ctx: MutationCtx, job: Doc<"screeningJobs">, progress?: Doc<"screeningJobProgress"> | null) {
  const { completed, saved, removed } = progress ?? (await progressRow(ctx, job._id)) ?? {};
  const pruned = job.prune && job.set?.kind === "collection" ? job.set.collectionId : undefined;
  const read = job.set?.kind === "search" ? { kind: "search" as const, id: job.set.searchId } : job.set?.kind === "collection" ? { kind: "collection" as const, id: job.set.collectionId } : null;
  const detail = job.name ?? job.label;
  const about = detail ? { detail } : {};
  await noteActivity(ctx, { workspaceId: job.workspaceId, by: job.createdBy, viaAssistant: false }, [
    ...(completed ? [{ kind: "screening" as const, id: job._id, happened: "screened" as const, count: completed }, ...(read ? [{ ...read, happened: "screened" as const, count: completed, ...about }] : [])] : []),
    ...(job.targetCollectionId && saved ? [{ kind: "collection" as const, id: job.targetCollectionId, happened: "added" as const, count: saved, ...about }] : []),
    ...(pruned && removed ? [{ kind: "collection" as const, id: pruned, happened: "removed" as const, count: removed, ...about }] : []),
  ]);
}

/**
 * One screening's share of a batch, in a transaction of its own inside the batch's: where it throws, nothing it wrote
 * stays, and the batch goes on with the other screenings' papers (`bookkeep`).
 */
export const bookkeepJob = internalMutation({
  args: { jobId: v.id("screeningJobs"), results: v.array(v.id("screeningResults")) },
  returns: v.object({ votes: v.optional(v.number()) }),
  handler: async (ctx, { jobId, results: ids }) => {
    const jobResults = (await Promise.all(ids.map((id) => ctx.db.get("screeningResults", id)))).filter((result): result is Doc<"screeningResults"> => result !== null && result.doneAt !== undefined);
    const job = await ctx.db.get("screeningJobs", jobId);
    let freed: { votes?: number } = {};
    if (job?.shape === 2) {
      // A screening with reviewers: its papers are settled on their votes (./settling.ts).
      const { freed: slots, queued } = await settlePapers(ctx, job, jobResults);
      if (slots || queued) freed = { votes: slots };
    }
    // Bookkept, or its job is gone: out of the queue.
    for (const result of jobResults) await ctx.db.patch("screeningResults", result._id, { doneAt: undefined });
    return freed;
  },
});

/** Lets go of the slots held by readings that have come back on these papers, where their screening couldn't be bookkept (`bookkeep`), and says how many. */
export const releaseSlots = internalMutation({
  args: { jobId: v.id("screeningJobs"), results: v.array(v.id("screeningResults")) },
  returns: v.number(),
  handler: async (ctx, { jobId, results }) => {
    let freed = 0;
    for (const resultId of results) {
      for (const vote of await votesOf(ctx, resultId)) {
        if (!vote.slot || vote.workId !== undefined) continue;
        await ctx.db.patch("screeningVotes", vote._id, { slot: undefined });
        freed++;
      }
    }
    const progress = freed ? await progressRow(ctx, jobId) : null;
    if (progress?.running) await ctx.db.patch("screeningJobProgress", progress._id, { running: Math.max(0, progress.running - freed) });
    return freed;
  },
});

/** One batch of finished papers: counts, answers, library saves, and finishing their jobs. */
export const bookkeep = internalMutation({
  args: vMutationArgs,
  returns: vMutationReturns,
  handler: async (ctx, { results: ids, facts }) => {
    const results = (await Promise.all(ids.map((id) => ctx.db.get("screeningResults", id)))).filter(
      (result): result is Doc<"screeningResults"> => result !== null && result.doneAt !== undefined,
    );
    const byJob = new Map<Id<"screeningJobs">, Doc<"screeningResults">[]>();
    for (const result of results) byJob.set(result.jobId, [...(byJob.get(result.jobId) ?? []), result]);
    // Papers of each workspace's that stopped running. A paper skipped before it started held no slot, but its
    // workspace is still listed: with it out of the queue, the papers that waited behind it can start.
    const freedVotes = new Map<Id<"workspaces">, number>();
    for (const [jobId, jobResults] of byJob) {
      const workspaceId = (await ctx.db.get("screeningJobs", jobId))?.workspaceId;
      const keep = async (batch: Doc<"screeningResults">[]) => {
        const done: { votes?: number } = await ctx.runMutation(internal.screening.bookkeeping.bookkeepJob, { jobId, results: batch.map((result) => result._id) });
        if (workspaceId && done.votes !== undefined) freedVotes.set(workspaceId, (freedVotes.get(workspaceId) ?? 0) + done.votes);
      };
      try {
        await keep(jobResults);
      } catch {
        // One paper that can't be bookkept rolls back its whole batch: each is tried alone, so only that one is held back.
        for (const result of jobResults) {
          try {
            await keep([result]);
          } catch (error) {
            // Every screening of the deployment waits behind this queue: a paper that can't be bookkept must not hold the
            // others up. It leaves the queue as it stood, to be tried again when it next changes, and what went wrong is
            // logged with the screening it happened in.
            console.error("[screening] A screening's paper couldn't be bookkept", { jobId, paper: result._id, error: String(error instanceof Error ? (error.stack ?? error.message) : error).slice(0, 1500) });
            await ctx.db.patch("screeningResults", result._id, { doneAt: undefined });
            // The readings that came back on it held slots of the workspace, which its other screenings wait for: those are given back whatever is wrong with it.
            const released: number = await ctx.runMutation(internal.screening.bookkeeping.releaseSlots, { jobId, results: [result._id] }).catch(() => 0);
            if (workspaceId && released) freedVotes.set(workspaceId, (freedVotes.get(workspaceId) ?? 0) + released);
          }
        }
      }
    }
    for (const [workspaceId, finished] of freedVotes) await startWaitingVotes(ctx, workspaceId, finished, facts);
    return null;
  },
});
