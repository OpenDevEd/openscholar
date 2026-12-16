import { signedInAs as accessContext, forConnections } from "../../lib/userActions";
import { internalQuery as accessQuery } from "../../lib/functions";
/** Live credit total for one job, for the cost badge and completion toast, and what a job would cost before it runs. */

import { query, type QueryCtx } from "../../_generated/server";
import { assistantQuery, defineUserQuery, userQuery } from "../../lib/userActions";
import { v } from "convex/values";
import type { Doc } from "../../_generated/dataModel";
import { getCurrentUser } from "../../lib/auth";
import { extractionPricing, extractionStamp } from "../../ai/serverModel";
import { extractionPaperCredits, extractionRetryCredits } from "../../../lib/pricing";
import { resolveOwnedJob } from "../access";
import { capLeft } from "../../billing/memberCaps";
import { workingIn } from "../../workspaces/actor";
import { creditsAgg } from "../aggregates";
import { MAX_QUESTIONS_PER_JOB, questionTypeValidator } from "../validators";
import { readResultCounts } from "../resultCounts";

export const getJobCostAction = defineUserQuery({
  path: "extraction/queries/costs:getJobCost",
  description: "Reads how many credits one of the workspace's extractions has spent so far, retries included: `credits`. Null for an extraction that isn't the workspace's.",
  args: { jobId: v.id("extractionJobs") },
  returns: v.union(v.object({ credits: v.number() }), v.null()),
  run: async (ctx, actor, { jobId }) => {
    const job = await ctx.db.get("extractionJobs", jobId);
    if (!job || job.workspaceId !== actor.workspaceId) return null;
    return { credits: await creditsAgg.sum(ctx, { namespace: jobId }) };
  },
});
export const getJobCost = userQuery(getJobCostAction);
export const getJobCostForAssistant = assistantQuery(getJobCostAction);

/**
 * The most a new job of `papers` papers and these questions costs the signed-in person, on the
 * models their extractions run on: what its start checks their balance against
 * (../mutations/jobs.ts `startJobFor`). Null when signed out.
 */
const estimateJobArgs = v.object({ papers: v.number(), questions: v.array(questionTypeValidator), usePdfs: v.boolean(), workspaceId: v.optional(v.id("workspaces")) });
const estimateJobDefinition = {
  // The page's workspace, whose preset an organization's work runs on (#651); none, the person's own.
  args: estimateJobArgs.fields,
  returns: v.union(v.number(), v.null()),
  handler: async (ctx: QueryCtx, { papers, questions, usePdfs, workspaceId }: typeof estimateJobArgs.type) => {
    const working = await workingIn(ctx, await getCurrentUser(ctx), workspaceId);
    if (!working) return null;
    const pricing = await extractionPricing(ctx, await extractionStamp(ctx, working));
    return Math.max(0, papers) * extractionPaperCredits(pricing, questions.map((type) => ({ type })), usePdfs);
  },
};
export const estimateJob = query({ args: estimateJobArgs.fields, returns: estimateJobDefinition.returns, handler: estimateJobDefinition.handler });
export const estimateJobForAccess = forConnections(
  {
    path: "extraction/queries/costs:estimateJob",
    description:
      "Says the most an extraction of `papers` papers with these questions would cost, in credits, on the models the workspace's extractions run on: nothing is spent. It is a ceiling, what every paper would cost at its longest: a job is charged for what its models read and wrote, never more. `questions` are the types of the questions asked, one each, and `usePdfs` whether papers are read from their PDF where there is one, which costs more than their abstract.",
  },
  accessQuery({
  args: { ...estimateJobArgs.fields, userId: v.id("users"), workspaceId: v.id("workspaces") },
  returns: estimateJobDefinition.returns,
  handler: async (ctx, { userId, ...args }) => estimateJobDefinition.handler(await accessContext(ctx, userId), args),
}));

/** The most retrying a job's `count` failed questions costs (../mutations/retry.ts). */
export async function retryCredits(ctx: QueryCtx, job: Doc<"extractionJobs">, count: number) {
  const questions = await ctx.db.query("extractionQuestions").withIndex("by_job", (q) => q.eq("jobId", job._id)).take(MAX_QUESTIONS_PER_JOB);
  const textPerPaper = questions.filter((question) => question.type !== "boolean").length;
  return extractionRetryCredits(await extractionPricing(ctx, job), count, job.usePdfs ?? false, { textPerPaper, papers: job.totalPapers || count });
}

/**
 * What's left, in the month the page is in (its first moment in UTC), of the cap on the member whose
 * job this is, or null with no cap: a retry or a resume of the job is checked against it, whoever
 * asks for it (#652). Null for an unowned or missing job.
 */
export const capLeftOf = query({
  args: { jobId: v.id("extractionJobs"), month: v.number() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, { jobId, month }) => {
    const owned = await resolveOwnedJob(ctx, jobId);
    return owned.status === "ok" ? ((await capLeft(ctx, owned.job.workspaceId, owned.job.createdBy, month)) ?? null) : null;
  },
});

/** What retrying a job's failures costs, for the retry dialog. Zero for an unowned or missing job. */
export const estimateRetry = query({
  args: { jobId: v.id("extractionJobs") },
  returns: v.number(),
  handler: async (ctx, { jobId }) => {
    const owned = await resolveOwnedJob(ctx, jobId);
    if (owned.status !== "ok") return 0;
    return await retryCredits(ctx, owned.job, (await readResultCounts(ctx, jobId)).retryable);
  },
});
