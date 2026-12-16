// A model that can't read a paper says why to whoever reads the paper: with only "failed", nobody can tell a model that fails on everything from a paper it can't read.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { started, team } from "./reviewers.test-support";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("tells why a model's reading failed, in the provider's words", async () => {
  const made = await team(["ann"]);
  const { t, workspaceId } = made;
  const { jobId, papers } = await started(made, ["ann"], 2, { rule: { each: 1, settle: "all", blind: "after" } });
  const model = await t.run(async (ctx) => {
    const reviewerId = await ctx.db.insert("screeningReviewers", { jobId, kind: "model", addedAt: 1, addedBy: made.ids.ann!, dealt: 2 });
    for (const [place, paper] of papers.entries()) await ctx.db.insert("screeningVotes", { jobId, resultId: paper._id, reviewerId, place, status: "waiting", workId: `reading ${place}` });
    return reviewerId;
  });
  // The pool hands back the action's error as Convex threw it, with its code and where it was thrown.
  const thrown = 'Uncaught ConvexError: {"code":"AI_PROVIDER_ERROR","message":"AI provider error: No object generated: response did not match schema."}\n    at async handler (../../convex/screening/reading.ts:60:8)\n';
  await t.mutation(internal.screening.readings.done, { workId: "reading 0", context: {}, result: { kind: "failed", error: thrown } } as never);
  await t.mutation(internal.screening.readings.done, { workId: "reading 1", context: {}, result: { kind: "failed", error: "The model returned nothing for this paper." } } as never);

  const on = async (at: number) => (await made.as.ann!.query(api.screening.paperViews.paper, { workspaceId, jobId, paperId: papers[at]!._id }))!.cast.find((one) => one.reviewer === model);
  expect(await on(0)).toMatchObject({ failed: true, why: "AI provider error: No object generated: response did not match schema." });
  expect(await on(1)).toMatchObject({ failed: true, why: "The model returned nothing for this paper." });
});
