/**
 * Each workspace's Screen all papers run under a limit, and the rest wait their turn (#335,
 * one pool per workspace since #650), copied from Firecrawl's per-team concurrency
 * (`apps/api/src/lib/concurrency-limit.ts`): jobs are never refused, a job's papers wait in
 * their workspace's queue, oldest job first, and every paper that finishes lets the next one
 * start. One workspace's 1,000 papers no longer hold the whole pool while another's job waits.
 */
import type { Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { planLimit } from "../billing/accounts";
import { SCREENING_POOL_SIZE, screeningPool } from "../workpool";
import { progressOf } from "./bookkeeping";
import type { startFactsValidator } from "./validators";

/**
 * Papers a person may have running when their plan sets no `concurrency` in Autumn: the
 * whole pool, so one person alone runs as fast as before. Firecrawl falls back the same way.
 */
const DEFAULT_PAPER_CONCURRENCY = SCREENING_POOL_SIZE;

/** The most models one screening may have reading where its workspace's plan sets no number. */
const MODELS_A_SCREENING = 5;
/** How many models one screening in the workspace may have reading: its plan's number (lib/billing/plans.ts `screening_models`). */
export const modelsLimit = async (ctx: QueryCtx | MutationCtx, workspaceId: Id<"workspaces">) => (await planLimit(ctx, workspaceId, "screening_models")) ?? MODELS_A_SCREENING;

/** The most papers one screening takes where its plan sets no number, and never more, whatever a plan says: 1,000 or 5,000 by plan. */
const PAPERS_A_SCREENING = 5_000;
/** How many papers one screening in the workspace may hold: its plan's number, within the most any screening takes. */
export const papersLimit = async (ctx: QueryCtx | MutationCtx, workspaceId: Id<"workspaces">) => Math.min((await planLimit(ctx, workspaceId, "request_papers")) ?? PAPERS_A_SCREENING, PAPERS_A_SCREENING);

/** How many papers a workspace may have running at once, never more than the pool. */
export async function paperLimit(ctx: QueryCtx | MutationCtx, workspaceId: Id<"workspaces">) {
  const concurrency = (await planLimit(ctx, workspaceId, "concurrency")) ?? DEFAULT_PAPER_CONCURRENCY;
  return Math.max(1, Math.min(SCREENING_POOL_SIZE, concurrency));
}

type StartFacts = Infer<typeof startFactsValidator>;

/** Reads what a pass over each of `workspaceIds` needs (./validators.ts): how many readings each may have running. */
export async function readStartFacts(ctx: QueryCtx, workspaceIds: Id<"workspaces">[]): Promise<StartFacts> {
  return { limits: await Promise.all(workspaceIds.map(async (workspaceId) => ({ workspaceId, limit: await paperLimit(ctx, workspaceId) }))) };
}

/** A workspace's first waiting readings of screenings with reviewers: oldest screening first, then in each one's order. */
const waitingVotes = (ctx: QueryCtx | MutationCtx, workspaceId: Id<"workspaces">, most: number) =>
  ctx.db
    .query("screeningVotes")
    .withIndex("by_waitingWorkspace_and_waitingSince", (q) => q.eq("waitingWorkspace", workspaceId).gte("waitingSince", 0))
    .take(Math.min(most, SCREENING_POOL_SIZE));

/**
 * Starts a workspace's waiting readings while it's under its limit, first counting off `finished` ones that stopped
 * running. The unit of work is one model's reading of one paper: a row of `screeningVotes`. They share the workspace's slots with every other paper
 * it has running. The work goes into the pool in one call, and the pool's callback finds each reading by its work.
 */
export async function startWaitingVotes(ctx: MutationCtx, workspaceId: Id<"workspaces">, finished = 0, facts?: StartFacts) {
  const slots = await ctx.db.query("screeningSlots").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)).unique();
  let running = Math.max(0, (slots?.running ?? 0) - finished);
  const limit = facts?.limits.find((row) => row.workspaceId === workspaceId)?.limit ?? (await paperLimit(ctx, workspaceId));
  if (running < limit) {
    const waiting = await waitingVotes(ctx, workspaceId, limit - running);
    if (waiting.length) {
      const workIds = await screeningPool.enqueueActionBatch(ctx, internal.screening.reading.readPaper, waiting.map((vote) => ({ voteId: vote._id })), { onComplete: internal.screening.readings.done, context: {} });
      for (const [i, vote] of waiting.entries()) await ctx.db.patch("screeningVotes", vote._id, { workId: workIds[i], slot: true, waitingWorkspace: undefined, waitingSince: undefined });
      const started = new Map<Id<"screeningJobs">, number>();
      for (const vote of waiting) started.set(vote.jobId, (started.get(vote.jobId) ?? 0) + 1);
      for (const [jobId, taken] of started) {
        const progress = await progressOf(ctx, jobId);
        await ctx.db.patch("screeningJobProgress", progress._id, { running: (progress.running ?? 0) + taken });
      }
      running += waiting.length;
    }
  }
  if (!slots) await ctx.db.insert("screeningSlots", { workspaceId, running });
  else if (slots.running !== running) await ctx.db.patch("screeningSlots", slots._id, { running });
}
