import { convexTest } from "convex-test";
import { api, internal } from "../../_generated/api";
import schema from "../../schema";
import { insertMany, seedAccount, text } from "../../lib/maxSize.test-support";
import { seedCreditsForTest } from "../../billing/billing.test-support";
import { screeningRevision } from "../../screening/accounting";
import { personalWorkspaceOf } from "../../workspaces/personal";
import { setupScreeningWorkpool } from "../../screening/workpool.test-support";
import type { FunctionArgs } from "convex/server";
import type { Id } from "../../_generated/dataModel";
import { setupExtractionPaperWorkpool } from "../queue/workpool.test-support";
import { paperOf } from "../../lib/paperRef.test-support";

type Pick = FunctionArgs<typeof api.extraction.mutations.startJob>["sources"][number];
type Upload = NonNullable<FunctionArgs<typeof api.extraction.mutations.startJob>["uploads"]>[number];

export async function screeningInputs(count = 2) {
  const t = convexTest(schema);
  // The job's setup hands its papers to the paper pool.
  setupExtractionPaperWorkpool(t);
  setupScreeningWorkpool(t);
  const { userId, as } = await seedAccount(t, "screening_owner");
  // A screening whose papers are settled: `count` of them included, as the bookkeeping leaves them.
  const workspaceId = await t.run(async ctx => {
    await seedCreditsForTest(ctx, { userId, free: 100_000 });
    return await personalWorkspaceOf(ctx, userId);
  });
  const { jobId } = await t.mutation(internal.screening.screenings.open, { userId, workspaceId, author: "user", name: "Reading interventions", criteria: [{ text: "Randomized?", must: true }], rule: { each: 1, settle: "all", blind: "after" }, sources: [{ set: { kind: "saved" }, name: "Saved papers" }], people: [userId], models: [], saveTo: { kind: "none" } });
  const sourceId = await t.run(async ctx => (await ctx.db.query("screeningSources").withIndex("by_job", q => q.eq("jobId", jobId)).first())!._id);
  await insertMany(t, "screeningResults", Array.from({ length: count }, (_, i) => ({
    jobId, sourceId, place: i, ...paperOf(`openalex:W${i}`), title: `Study ${i}`, abstract: text(2_000, i), authors: ["Piper, B.", "ليلى"], publicationYear: 2024, venue: "Education Research", doi: `10.1234/${i}`, citedByCount: 0,
    status: "completed", answers: {}, result: "include", createdAt: 1,
  })), 100);
  const counts = (include: number, exclude: number) => t.run(async ctx => {
    const progress = (await ctx.db.query("screeningJobProgress").withIndex("by_job", q => q.eq("jobId", jobId)).unique())!;
    await ctx.db.patch("screeningJobProgress", progress._id, { counts: { ...progress.counts!, include, exclude }, exportRevision: (progress.exportRevision ?? 0) + 1 });
  });
  await counts(count, 0);
  /** Moves the `n`th paper as settling a vote does: its result, the counts, and the revision an extraction checks. */
  const decide = async (n: number, result: "include" | "exclude") => {
    await t.run(async ctx => {
      const paper = (await ctx.db.query("screeningResults").withIndex("by_job_and_result", q => q.eq("jobId", jobId).eq("result", result === "include" ? "exclude" : "include")).collect()).find(one => one.title === `Study ${n}`)!;
      await ctx.db.patch("screeningResults", paper._id, { result });
    });
    const included = await t.run(async ctx => (await ctx.db.query("screeningResults").withIndex("by_job_and_result", q => q.eq("jobId", jobId).eq("result", "include")).collect()).length);
    await counts(included, count - included);
  };
  // The screening as an extraction's pick: all its included papers as they are when the job starts.
  const selection = (): Pick => ({ set: { kind: "screening", jobId }, first: 1, last: 1_000_000 });
  /** The screening's decisions as they stand, which a job started now reads. */
  const revision = async () => t.run(async ctx => screeningRevision(ctx, (await ctx.db.get("screeningJobs", jobId))!));
  const start = async (picks?: Pick[], uploads?: Upload[]) => as.mutation(api.extraction.mutations.startJob, { name: "Included snapshot", sources: picks ?? [selection()], ...(uploads ? { uploads } : {}), questions: [{ key: "answer", question: "What was measured?", type: "string" }], usePdfs: false });
  const papers = (extractionJobId: Id<"extractionJobs">) => t.run(ctx => ctx.db.query("extractionPapers").withIndex("by_job", q => q.eq("jobId", extractionJobId)).take(count + 1));
  // Runs the job's setup, which reads its sources and saves its papers; a setup that failed throws why.
  const snapshot = async (extractionJobId: Id<"extractionJobs">) => {
    const before = (await t.run(ctx => ctx.db.get("extractionJobs", extractionJobId)))!;
    await t.action(internal.extraction.actions.setupExtractionQueueJob, { jobId: extractionJobId, expectedEpoch: before.runEpoch ?? 0 });
    const job = (await t.run(ctx => ctx.db.get("extractionJobs", extractionJobId)))!;
    if (job.status === "failed") throw new Error(job.error?.message);
    return { totalPapers: (await papers(extractionJobId)).length, processableCount: job.totalPapers };
  };
  return { t, as, userId, jobId, selection, revision, start, snapshot, papers, decide, counts };
}
