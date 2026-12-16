// A reviewer given a screening's settled papers to check (./reviewers.ts `checkSettled`): the papers keep their results until they vote,
// and a vote against a result sends the paper back to be settled where votes count, and only marks it where they don't.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { auditJob } from "./audit";
import { runAll, settleAll, standingOf, started, team, type Team } from "./reviewers.test-support";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Decision = "include" | "maybe" | "exclude";
type Settle = "all" | "most" | "one";
const run = (made: Team) => runAll(made.t, vi.runAllTimers);

/** Two papers Ann and Ben settle as Include, then Cat joins to check them. */
async function settledThenChecked(settle: Settle, more: { byHand?: boolean } = {}) {
  const made = await team(["ann", "ben", "cat"]);
  const { jobId, papers } = await started(made, ["ann", "ben"], 2, { rule: { each: "all", settle, blind: "after" } });
  const ids = papers.map((one) => one._id) as [Id<"screeningResults">, Id<"screeningResults">];
  const vote = (name: string, paperId: Id<"screeningResults">, decision: Decision) =>
    made.as[name]!.mutation(api.screening.voting.vote, { workspaceId: made.workspaceId, jobId, paperId, decision, ...(decision === "exclude" ? { reason: "other" } : {}) });
  for (const paperId of ids) {
    await vote("ann", paperId, "include");
    await settleAll(made.t);
    if (settle !== "one") await vote("ben", paperId, "include");
    await settleAll(made.t);
  }
  if (more.byHand) for (const paperId of ids) await made.as.ann!.mutation(api.screening.voting.resolve, { workspaceId: made.workspaceId, jobId, paperId, decision: "include" });
  await run(made);
  expect((await standingOf(made.t, jobId)).papers.map((one) => one.result)).toEqual(["include", "include"]);

  await made.as.ann!.mutation(api.screening.settings.save, { workspaceId: made.workspaceId, jobId, change: { addPeople: [made.ids.cat!], check: [made.ids.cat!] } });
  await run(made);
  return { made, jobId, ids, vote };
}

const checkingOf = async ({ as, workspaceId }: Team, jobId: Id<"screeningJobs">, name: string) =>
  (await as.ann!.query(api.screening.view.get, { workspaceId, jobId }))!.reviewers.find((one) => one.id === name)?.checking;

describe("checking the settled papers", () => {
  it("gives the papers to the one checking, keeps their results until they vote, and sends one back to conflict where their vote counts", async () => {
    const { made, jobId, ids, vote } = await settledThenChecked("all");
    const held = await standingOf(made.t, jobId);
    expect(held.papers.map((one) => [one.result, one.on.cat])).toEqual([["include", "waiting"], ["include", "waiting"]]);
    expect(held.counts).toMatchObject({ include: 2, conflict: 0 });
    // Cat sees the papers to vote on, without the others' votes until she has voted.
    const todo = await made.as.cat!.query(api.screening.paperViews.queue, { workspaceId: made.workspaceId, jobId, queue: "todo", paginationOpts: { numItems: 10, cursor: null } });
    expect(todo.page.map((one) => one.id).sort()).toEqual([...ids].sort());
    expect(todo.page.every((one) => one.cast.every((entry) => entry.vote === undefined))).toBe(true);

    await vote("cat", ids[0], "exclude");
    await vote("cat", ids[1], "include");
    await run(made);
    const after = await standingOf(made.t, jobId);
    expect(after.papers.map((one) => one.result)).toEqual(["conflict", "include"]);
    expect(after.counts).toMatchObject({ include: 1, conflict: 1 });
    expect((await made.t.run((ctx) => auditJob(ctx, jobId))).problems).toEqual([]);
    // Ann, who settles conflicts, finds the one Cat disagreed on among those she disagrees on, and how the check went.
    const differs = await made.as.ann!.query(api.screening.paperViews.list, { workspaceId: made.workspaceId, jobId, reviewer: made.ids.cat!, voted: "differs", paginationOpts: { numItems: 10, cursor: null } });
    expect(differs.page.map((one) => one.id)).toEqual([ids[0]]);
    expect(await checkingOf(made, jobId, made.ids.cat!)).toEqual({ papers: 2, done: 2, back: 1, marked: 0 });
  });

  it("only marks a paper the first vote decided, and one settled by hand", async () => {
    for (const [settle, byHand] of [["one", false], ["all", true]] as const) {
      const { made, jobId, ids, vote } = await settledThenChecked(settle, { byHand });
      await vote("cat", ids[0], "exclude");
      await run(made);
      const after = await standingOf(made.t, jobId);
      expect(after.papers.map((one) => one.result)).toEqual(["include", "include"]);
      expect(after.papers[0]!.on.cat).toBe("exclude");
      expect((await made.t.run((ctx) => auditJob(ctx, jobId))).problems).toEqual([]);
      const differs = await made.as.ann!.query(api.screening.paperViews.list, { workspaceId: made.workspaceId, jobId, reviewer: made.ids.cat!, voted: "differs", paginationOpts: { numItems: 10, cursor: null } });
      expect(differs.page.map((one) => one.id)).toEqual([ids[0]]);
      expect(await checkingOf(made, jobId, made.ids.cat!)).toEqual({ papers: 2, done: 1, back: 0, marked: 1 });
    }
  });

  it("leaves the papers as they were settled when the one checking is taken off before voting", async () => {
    const { made, jobId, ids, vote } = await settledThenChecked("all");
    await vote("cat", ids[0], "include");
    await run(made);
    const catRow = await made.t.run(async (ctx) => (await ctx.db.query("screeningReviewers").withIndex("by_job", (q) => q.eq("jobId", jobId)).collect()).find((one) => one.userId === made.ids.cat)!._id);
    await made.as.ann!.mutation(api.screening.settings.save, { workspaceId: made.workspaceId, jobId, change: { remove: [{ reviewerId: catRow }] } });
    await run(made);
    const after = await standingOf(made.t, jobId);
    expect(after.papers.map((one) => [one.result, one.on.cat])).toEqual([["include", "include"], ["include", undefined]]);
    expect((await made.t.run((ctx) => auditJob(ctx, jobId))).problems).toEqual([]);
  });

  it("works out what another check would move from votes only the person asking may see", async () => {
    // Three people agree on each paper under "most agree": one more vote against it moves nothing.
    const made = await team(["ann", "ben", "dan", "cat", "eve"]);
    const { workspaceId } = made;
    const { jobId, papers } = await started(made, ["ann", "ben", "dan"], 2, { rule: { each: "all", settle: "most", blind: "after" } });
    for (const paper of papers) for (const name of ["ann", "ben", "dan"]) await made.as[name]!.mutation(api.screening.voting.vote, { workspaceId, jobId, paperId: paper._id, decision: "include" });
    await run(made);
    await made.as.ann!.mutation(api.screening.settings.save, { workspaceId, jobId, change: { addPeople: [made.ids.cat!], check: [made.ids.cat!] } });
    await run(made);
    const change = { addPeople: [made.ids.eve!], check: [made.ids.eve!] };
    // Ann sees the votes: Eve's vote against either paper would move neither.
    expect((await made.as.ann!.action(api.screening.effects.preview, { workspaceId, jobId, change })).checks?.[made.ids.eve!]).toEqual({ papers: 2, byHand: 0, back: 0 });
    // Cat has yet to vote on both, so their votes are kept from her: each is counted as one a vote against could move, whatever the votes are.
    expect((await made.as.cat!.action(api.screening.effects.preview, { workspaceId, jobId, change })).checks?.[made.ids.eve!]).toEqual({ papers: 2, byHand: 0, back: 2 });
  });

  it("lets go of a paper once a model checking it has read it, settled on its reading with the others", async () => {
    const made = await team(["ann", "ben"]);
    const { jobId, papers } = await started(made, ["ann", "ben"], 1, { rule: { each: "all", settle: "all", blind: "after" } });
    const paperId = papers[0]!._id;
    for (const name of ["ann", "ben"]) await made.as[name]!.mutation(api.screening.voting.vote, { workspaceId: made.workspaceId, jobId, paperId, decision: "include" });
    await run(made);
    // A model given the settled paper to check, its reading under way.
    const criterion = (await made.t.run((ctx) => ctx.db.get("screeningJobs", jobId)))!.criteria![0]!.key;
    await made.t.run(async (ctx) => {
      await ctx.db.patch("screeningJobs", jobId, { heldAt: Date.now() });
      const reviewerId = await ctx.db.insert("screeningReviewers", { jobId, kind: "model", addedAt: 1, addedBy: made.ids.ann!, dealt: 1, checkAt: Date.now() });
      await ctx.db.insert("screeningVotes", { jobId, resultId: paperId, reviewerId, place: 0, status: "waiting", workId: "check reading", check: "include" });
    });
    await settleAll(made.t);
    expect((await standingOf(made.t, jobId)).papers[0]!.result).toBe("include");

    // Its reading says the paper fails the must-have: under "everyone agrees" that is a split.
    await made.t.mutation(internal.screening.readings.done, { workId: "check reading", context: {}, result: { kind: "success", returnValue: { read: true, answers: { [criterion]: "no" }, confidences: {}, credits: 3 } } } as never);
    await run(made);
    expect((await standingOf(made.t, jobId)).papers[0]!.result).toBe("conflict");
    expect((await made.t.run((ctx) => auditJob(ctx, jobId))).problems).toEqual([]);
  });
});
