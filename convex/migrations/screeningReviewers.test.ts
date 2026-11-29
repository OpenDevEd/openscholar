// The screenings from before a screening had reviewers, brought into that shape: each keeps what it decided.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { runAll, standingOf, team } from "../screening/reviewers.test-support";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a screening from before screenings had reviewers", () => {
  it("keeps each paper's result, gives the model that ran it a vote on each, and lets a person's vote decide from then on", async () => {
    const made = await team(["ann"]);
    const { workspaceId } = made;
    const { jobId, modelId } = await made.t.run(async (ctx) => {
      const modelId = await ctx.db.insert("models", { modelId: "test/reader", name: "Test: Reader", provider: "openrouter", inputPricePerMillion: 1, outputPricePerMillion: 2, costMarkup: 1, contextLength: 200_000, supportedParameters: ["tools"], isServed: true, sortOrder: 0, syncedAt: 1, createdAt: 1, updatedAt: 1 });
      const jobId = await ctx.db.insert("screeningJobs", {
        workspaceId,
        createdBy: made.ids.ann!,
        status: "completed",
        totalPapers: 3,
        questions: [{ key: "q1", question: "Is it about tutoring?" }, { key: "q2", question: "Is it a trial?" }],
        // The old rule: a paper needed two points, whatever its required answers said.
        scoringConfig: { rules: [{ questionKey: "q1", yesPoints: 1, noPoints: 0, nullPoints: 0, required: true }, { questionKey: "q2", yesPoints: 1, noPoints: 0, nullPoints: 0 }], starThresholds: [1, 2, 3, 4, 5].map((stars) => ({ minScore: stars > 2 ? 2 : stars, stars })) },
        set: { kind: "saved" },
        label: "Saved papers",
        screeningId: await ctx.db.insert("screenings", { workspaceId, version: 0, createdAt: 1 }),
        serverModelId: modelId,
        createdAt: 1,
        updatedAt: 5,
        completedAt: 5,
      });
      const paper = (n: number, outcome: "included" | "excluded" | "unclear", answers: Record<string, boolean | null>) =>
        ctx.db.insert("screeningResults", { jobId, paperKey: `openalex:W${n}`, ref: { source: "openalex", work: `W${n}` }, title: `Paper ${n}`, abstract: "Found something.", status: "completed", answers, outcome, qualified: outcome === "included", creditsUsed: 2, createdAt: n, completedAt: n });
      await paper(1, "included", { q1: true, q2: true });
      // Met its one required question, and was excluded on its points: under the rule that follows must-haves alone it would be included.
      await paper(2, "excluded", { q1: true, q2: false });
      await paper(3, "unclear", { q1: null, q2: true });
      await ctx.db.insert("screeningJobProgress", { jobId, completed: 3, skipped: 0, failed: 0, qualified: 1 });
      return { jobId, modelId };
    });

    await made.t.mutation(internal.migrations.screeningReviewers.one, { jobId });
    await runAll(made.t, vi.runAllTimers);

    const after = await standingOf(made.t, jobId);
    expect(after.papers.map((one) => one.result)).toEqual(["include", "exclude", "maybe"]);
    expect(after.counts).toEqual({ include: 1, maybe: 1, exclude: 1, conflict: 0 });
    // The model's own votes follow its answers: it includes the paper the old points excluded, and that paper stays excluded.
    expect(after.reviewers[`model:${modelId}`]).toMatchObject({ dealt: 3, cast: 3, include: 2, maybe: 1, exclude: 0, spent: 6 });
    const seen = await made.as.ann!.query(api.screening.view.get, { workspaceId, jobId });
    expect(seen).toMatchObject({ name: "Saved papers", total: 3, finishedAt: 5, each: 0, criteria: [{ key: "q1", text: "Is it about tutoring?", must: true }, { key: "q2", must: false }], sources: [{ name: "Saved papers", taken: 3 }] });

    // Brought over twice, nothing is made twice.
    await made.t.mutation(internal.migrations.screeningReviewers.one, { jobId });
    await runAll(made.t, vi.runAllTimers);
    expect((await standingOf(made.t, jobId)).reviewers[`model:${modelId}`]).toMatchObject({ dealt: 3, cast: 3 });

    // Reopened, a person who joins and votes on the excluded paper lets go of what it kept: the first vote on it now decides.
    await made.as.ann!.mutation(api.screening.screenings.reopen, { workspaceId, jobId });
    await made.as.ann!.mutation(api.screening.reviewers.joinIn, { workspaceId, jobId });
    await runAll(made.t, vi.runAllTimers);
    const second = (await made.t.run((ctx) => ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId)).collect()))[1]!;
    await made.as.ann!.mutation(api.screening.voting.vote, { workspaceId, jobId, paperId: second._id, decision: "include" });
    await runAll(made.t, vi.runAllTimers);
    const voted = await standingOf(made.t, jobId);
    expect(voted.papers.map((one) => one.result)).toEqual(["include", "include", "maybe"]);
    expect(voted.counts).toEqual({ include: 2, maybe: 1, exclude: 0, conflict: 0 });
  });
  it("stops one still running where it got to: its hold is settled, its chat lets it go, and the papers it hadn't read wait for its model", async () => {
    const made = await team(["ann"]);
    const { workspaceId } = made;
    const ann = made.ids.ann!;
    const { jobId, modelId } = await made.t.run(async (ctx) => {
      const modelId = await ctx.db.insert("models", { modelId: "test/reader", name: "Test: Reader", provider: "openrouter", inputPricePerMillion: 1, outputPricePerMillion: 2, costMarkup: 1, contextLength: 200_000, supportedParameters: ["tools"], isServed: true, sortOrder: 0, syncedAt: 1, createdAt: 1, updatedAt: 1 });
      const jobId = await ctx.db.insert("screeningJobs", {
        workspaceId, createdBy: ann, status: "processing", totalPapers: 5000, reading: true, readPlace: { read: 2, papers: 2 }, spendHold: "hold_running",
        questions: [{ key: "q1", question: "Is it about tutoring?" }],
        scoringConfig: { rules: [{ questionKey: "q1", yesPoints: 1, noPoints: 0, nullPoints: 0 }], starThresholds: [1, 1, 1, 1, 1].map((minScore, at) => ({ minScore, stars: at + 1 })) },
        set: { kind: "saved" }, label: "Saved papers", screeningId: await ctx.db.insert("screenings", { workspaceId, version: 0, createdAt: 1 }), serverModelId: modelId, createdAt: 1, updatedAt: 5,
      });
      await ctx.db.insert("screeningResults", { jobId, paperKey: "openalex:W1", ref: { source: "openalex", work: "W1" }, title: "Paper 1", abstract: "Found something.", status: "completed", answers: { q1: true }, outcome: "included", qualified: true, createdAt: 1 } as never);
      await ctx.db.insert("screeningResults", { jobId, paperKey: "openalex:W2", ref: { source: "openalex", work: "W2" }, title: "Paper 2", abstract: "Found more.", status: "processing", waitingWorkspace: workspaceId, waitingSince: 2, createdAt: 1 } as never);
      await ctx.db.insert("screeningJobProgress", { jobId, completed: 1, skipped: 0, failed: 0, qualified: 1, running: 2 });
      // Its workspace has three readings running: two of them this screening's, which its engine will never free.
      await ctx.db.insert("screeningSlots", { workspaceId, running: 3 });
      const threadId = await ctx.db.insert("assistantThreads", { workspaceId, createdBy: ann, title: "Screen", agentThreadId: "screen", lastMessageAt: 1, createdAt: 1, updatedAt: 1 } as never);
      const stepId = await ctx.db.insert("assistantSteps", { threadId, order: 0, userId: ann, workspaceId, toolCallId: "screen", path: "screening/start:screen", input: "{}", status: "done", startedAt: 1 } as never);
      await ctx.db.insert("assistantJobs", { threadId, stepId, userId: ann, kind: "screening", jobId });
      return { jobId, modelId };
    });

    await made.t.mutation(internal.migrations.screeningReviewers.one, { jobId });
    await runAll(made.t, vi.runAllTimers);

    const after = await standingOf(made.t, jobId);
    expect(after.papers.map((one) => one.result)).toEqual(["include", "waiting"]);
    expect(after.reviewers[`model:${modelId}`]).toMatchObject({ dealt: 2, cast: 1 });
    const rows = await made.t.run(async (ctx) => ({
      job: await ctx.db.get("screeningJobs", jobId),
      waiting: (await ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId)).collect()).filter((one) => one.waitingWorkspace !== undefined),
      docked: await ctx.db.query("assistantJobs").collect(),
      settled: (await ctx.db.system.query("_scheduled_functions").collect()).filter((fn) => fn.name.includes("laterSpent")).map((fn) => fn.args[0]),
    }));
    expect(rows.job).toMatchObject({ shape: 2, status: "completed", finishedAt: 5, totalPapers: 2 });
    expect(rows).toMatchObject({ waiting: [], docked: [], settled: [{ chargeId: "hold_running" }] });
    // Its slots are let go, and its source holds the papers it took and offers to read on.
    expect(await made.t.run(async (ctx) => ({ slots: (await ctx.db.query("screeningSlots").collect())[0]?.running, source: (await ctx.db.query("screeningSources").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique()) }))).toMatchObject({ slots: 1, source: { state: "failed", failureCode: "stopped", read: 2, taken: 2 } });
  });
  it("counts each paper where it stood without saving it anywhere again, keeps an extraction's revision, and takes answers kept only in the search's history", async () => {
    const made = await team(["ann"]);
    const { workspaceId } = made;
    const ann = made.ids.ann!;
    const { id: collectionId } = await made.as.ann!.mutation(api.library.collections.createCollection, { workspaceId, name: "Included" });
    const { jobId, modelId } = await made.t.run(async (ctx) => {
      const modelId = await ctx.db.insert("models", { modelId: "test/reader", name: "Test: Reader", provider: "openrouter", inputPricePerMillion: 1, outputPricePerMillion: 2, costMarkup: 1, contextLength: 200_000, supportedParameters: ["tools"], isServed: true, sortOrder: 0, syncedAt: 1, createdAt: 1, updatedAt: 1 });
      const screeningId = await ctx.db.insert("screenings", { workspaceId, version: 1, createdAt: 1 });
      const jobId = await ctx.db.insert("screeningJobs", {
        workspaceId, createdBy: ann, status: "completed", totalPapers: 2, targetCollectionId: collectionId,
        questions: [{ key: "q1", question: "Is it about tutoring?" }],
        scoringConfig: { rules: [{ questionKey: "q1", yesPoints: 1, noPoints: 0, nullPoints: 0 }], starThresholds: [1, 1, 1, 1, 1].map((minScore, at) => ({ minScore, stars: at + 1 })) },
        set: { kind: "saved" }, label: "Saved papers", screeningId, serverModelId: modelId, createdAt: 1, updatedAt: 5, completedAt: 5,
      });
      // Saved to the collection when it was included, and taken out of it by hand since.
      await ctx.db.insert("screeningResults", { jobId, paperKey: "openalex:W1", ref: { source: "openalex", work: "W1" }, title: "Paper 1", abstract: "Found something.", status: "completed", answers: { q1: true }, outcome: "included", qualified: true, savedToLibrary: true, createdAt: 1 } as never);
      // Its answers live in the search's screening, as of version 1.
      await ctx.db.insert("screeningResults", { jobId, paperKey: "openalex:W2", ref: { source: "openalex", work: "W2" }, title: "Paper 2", abstract: "Found more.", status: "completed", answersVersion: 1, outcome: "excluded", qualified: false, createdAt: 1 } as never);
      await ctx.db.insert("screeningAnswerHistory", { screeningId, paperId: "https://openalex.org/W2", version: 1, at: 1, answers: [{ question: "Is it about tutoring?", answer: false, setBy: "model", updatedAt: 1, model: { answer: false, confidence: 0.8, at: 1 } }] } as never);
      await ctx.db.insert("screeningJobProgress", { jobId, completed: 2, skipped: 0, failed: 0, qualified: 1, exportRevision: 3 });
      return { jobId, modelId };
    });

    await made.t.mutation(internal.migrations.screeningReviewers.one, { jobId });
    // Until its papers are brought over it is no screening with reviewers: no list or page reads it half done. Run again, it makes nothing twice.
    expect((await made.t.run((ctx) => ctx.db.get("screeningJobs", jobId)))?.shape).toBeUndefined();
    await made.t.mutation(internal.migrations.screeningReviewers.one, { jobId });
    await runAll(made.t, vi.runAllTimers);
    expect(await made.t.run(async (ctx) => ({ shape: (await ctx.db.get("screeningJobs", jobId))?.shape, reviewers: (await ctx.db.query("screeningReviewers").withIndex("by_job", (q) => q.eq("jobId", jobId)).collect()).length, sources: (await ctx.db.query("screeningSources").withIndex("by_job", (q) => q.eq("jobId", jobId)).collect()).length }))).toEqual({ shape: 2, reviewers: 1, sources: 1 });

    const after = await standingOf(made.t, jobId);
    expect(after.papers.map((one) => one.result)).toEqual(["include", "exclude"]);
    expect(after.counts).toEqual({ include: 1, maybe: 0, exclude: 1, conflict: 0 });
    expect(after.reviewers[`model:${modelId}`]).toMatchObject({ dealt: 2, cast: 2 });
    const rows = await made.t.run(async (ctx) => ({
      members: await ctx.db.query("libraryItemCollections").withIndex("by_collection_item", (q) => q.eq("collectionId", collectionId)).collect(),
      revision: (await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique())!.exportRevision,
      second: (await ctx.db.query("screeningVotes").withIndex("by_job_and_place", (q) => q.eq("jobId", jobId).eq("place", 1)).collect())[0],
    }));
    expect(rows.members).toEqual([]);
    expect(rows.revision).toBe(3);
    expect(rows.second).toMatchObject({ status: "cast", answers: { q1: "no" }, confidences: { q1: 0.8 } });
  });
});
