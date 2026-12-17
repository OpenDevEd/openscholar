/**
 * Internal job / question lifecycle mutations — the plumbing the
 * queue setup action calls between source fetch and paper processing.
 *
 *   - maybeFinalizeJob: O(1) "all done" check from extractionJobs counters.
 *   - createJobDirect / createQuestionDirect: test/queue job/question
 *     record creation used by fixtures and setup helpers.
 *
 * Plan-02 retires the per-paper workpool enqueue helper that used to
 * live here — paper queue workers call download/index and extraction
 * helpers directly through Workpool actions.
 */

import { internalMutation } from "../../../lib/functions";
import { v } from "convex/values";
import { writeJobSources } from "../../jobSources";
import { extractionStamp } from "../../../ai/serverModel";
import {
  assertValidJobTransition,
  type JobStatus,
} from "../../stateMachine";
import {
  bucketItemInputValidator,
  questionTypeValidator,
  sourceTypeValidator,
} from "../../validators";
import { readJobCounters } from "../../jobCounters";
import { hasWaitingChanges } from "../../counts";
import { jobText } from "../../../lib/searchText";
import { personalWorkspaceOf } from "../../../workspaces/personal";
import { noteActivity } from "../../../activity/notes";

export const maybeFinalizeJob = internalMutation({
  args: {
    jobId: v.id("extractionJobs"),
    expectedEpoch: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const job = await ctx.db.get("extractionJobs", args.jobId);
    if (!job) return null;
    if (
      args.expectedEpoch !== undefined &&
      (job.runEpoch ?? 0) !== args.expectedEpoch
    ) {
      return null;
    }

    if (
      job.status === "cancelled" ||
      job.status === "failed" ||
      job.status === "completed" ||
      // Paused and creditsExhausted are non-terminal pauses. Do not let
      // a late counter-increment cascade through to `completed`/`failed`
      // while the job is parked — the resume path
      // owns status transitions back to active.
      job.status === "paused" ||
      job.status === "creditsExhausted" ||
      // A retry is still putting papers back to extracting in batches; the last batch
      // clears this and checks again (mutations/retry.ts).
      job.retryReset ||
      // Its setup is still reading sources: papers it hasn't saved yet are still to come.
      (job.setup !== undefined && !job.setup.done)
    ) {
      return null;
    }

    const now = Date.now();
    const total = job.totalPapers ?? 0;

    // Degenerate case: every source was non-processable, so totalPapers was
    // set to 0 at enqueue time. Fail the job immediately so the UI is not
    // stuck on "extracting".
    if (total === 0) {
      assertValidJobTransition(job.status as JobStatus, "failed");
      await ctx.db.patch("extractionJobs", args.jobId, {
        status: "failed",
        completedAt: now,
        updatedAt: now,
      });
      return null;
    }

    // The counts worker hasn't folded every change yet; it checks again once it has, when
    // the counts row alone is exact (../../counts.ts).
    if (await hasWaitingChanges(ctx, args.jobId)) return null;
    const { processed, failed } = await readJobCounters(ctx, args.jobId);

    // While the job is still mid-flight, don't patch its row: bumping `updatedAt` here would
    // bring back the per-paper contention on that one row that its counts row took away.
    // `updatedAt` belongs to real state changes; the counts row is what moves as papers finish.
    if (processed + failed < total) {
      return null;
    }

    const status: JobStatus = failed >= total ? "failed" : "completed";
    assertValidJobTransition(job.status as JobStatus, status);
    await ctx.db.patch("extractionJobs", args.jobId, {
      status,
      completedAt: now,
      updatedAt: now,
    });
    // Its Activity (#656): the papers it extracted from, as whoever ran it.
    if (status === "completed" && job.workspaceId) await noteActivity(ctx, { workspaceId: job.workspaceId, by: job.createdBy, viaAssistant: false, automatic: true }, { kind: "extraction", id: args.jobId, happened: "extracted", count: processed });
    return null;
  },
});

export const createJobDirect = internalMutation({
  args: {
    userId: v.id("users"),
    name: v.string(),
    sourceType: sourceTypeValidator,
    bucketItems: v.array(bucketItemInputValidator),
  },
  returns: v.id("extractionJobs"),
  handler: async (ctx, args) => {

    const workspaceId = await personalWorkspaceOf(ctx, args.userId);
    const jobId = await ctx.db.insert("extractionJobs", {
      workspaceId,
      createdBy: args.userId,
      name: args.name,
      searchText: jobText({ name: args.name }),
      sourceType: args.sourceType,
      status: "pending",
      totalPapers: 0,
      runEpoch: 0,
      ...(await extractionStamp(ctx, { userId: args.userId, workspaceId })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await writeJobSources(ctx, jobId, args.bucketItems);
    return jobId;
  },
});

export const createQuestionDirect = internalMutation({
  args: {
    jobId: v.id("extractionJobs"),
    key: v.string(),
    question: v.string(),
    type: questionTypeValidator,
    description: v.optional(v.string()),
    order: v.number(),
  },
  returns: v.id("extractionQuestions"),
  handler: async (ctx, args) => {
    return await ctx.db.insert("extractionQuestions", {
      jobId: args.jobId,
      key: args.key,
      question: args.question,
      type: args.type,
      description: args.description,
      order: args.order,
      createdAt: Date.now(),
    });
  },
});
