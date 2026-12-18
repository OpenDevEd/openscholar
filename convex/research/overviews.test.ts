import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { accountOf, grantPlanFeaturesForTest, seedCreditsForTest } from "../billing/billing.test-support";
import { seedOrganizationFeatures } from "../organizationFeatures.test-support";
import { personalWorkspaceOf } from "../workspaces/personal";
import { PAID_PER_DAY } from "./overviews";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-29T10:00:00Z"));
  // A new search is counted against OpenAlex in the background; nothing here waits for it.
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ meta: { count: 1 }, results: [] }), { status: 200 })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema);
  const ids = await t.run(async (ctx) => {
    const [alice, bob] = await Promise.all(["alice", "bob"].map((clerkId) => ctx.db.insert("users", { clerkId, email: `${clerkId}@example.com`, state: "active", createdAt: 1, updatedAt: 1 })));
    // The overview entry of the person's preset, Balanced.
    await ctx.db.insert("models", {
      modelId: "acme/cheap", name: "Cheap", provider: "acme", inputPricePerMillion: 1, outputPricePerMillion: 5,
      isServed: false, costMarkup: 1, sortOrder: 0, syncedAt: 1, createdAt: 1, updatedAt: 1,
      supportedParameters: ["tools", "reasoning"], reasoningEfforts: ["low", "medium"], defaultEffort: "medium",
    });
    await ctx.db.insert("aiModelConfig", { key: "preset.balanced.overview", modelId: "acme/cheap", effort: "medium", updatedAt: 1 });
    await seedCreditsForTest(ctx, { userId: alice });
    // An organization both are in, on its own plan.
    const team = await grantPlanFeaturesForTest(ctx, await seedOrganizationFeatures(ctx, ["alice", "bob"], {}), []);
    return { alice, bob, home: await personalWorkspaceOf(ctx, alice), team };
  });
  const as = (who: "alice" | "bob") => t.withIdentity({ subject: who });
  const scope = (who: "alice" | "bob", workspaceId: Id<"workspaces">) => ({ accountId: who, workspaceId });
  const search = async (query: string, workspaceId = ids.home) => (await as("alice").mutation(api.research.searches.create, { query, workspaceId })).id;
  const ensure = (searchId: string, args: { lens?: string; pay?: boolean; again?: boolean } = {}, workspaceId = ids.home) =>
    as("alice").mutation(api.research.overviews.ensure, { ...scope("alice", workspaceId), searchId, lens: args.lens ?? "overview", ...(args.pay ? { pay: true } : {}), ...(args.again ? { again: true } : {}) });
  const view = (who: "alice" | "bob" = "alice", workspaceId = ids.home) => as(who).query(api.research.overviews.view, scope(who, workspaceId));
  const stored = () => t.run((ctx) => ctx.db.query("searchOverviews").take(50));
  const setPerDay = (perDay: number | null) =>
    t.run(async (ctx) => {
      const account = await accountOf(ctx, ids.alice);
      await ctx.db.patch("billingAccounts", account!._id, { limits: { overviews_per_day: perDay } });
    });
  return { t, ...ids, as, scope, search, ensure, view, stored, setPerDay };
}

describe("AI overviews of a search", () => {
  it("writes the open lens free up to the plan's number a day, then waits to be asked for and paid", async () => {
    const { search, ensure, view, stored, setPerDay } = await setup();
    await setPerDay(2);
    const first = await search("teacher training");
    const second = await search("tutoring outcomes");
    const third = await search("school meals");
    expect(await ensure(first)).toBe("started");
    // Asked again while it runs, or once it's written, it isn't written or counted twice.
    expect(await ensure(first)).toBe("writing");
    expect(await ensure(second)).toBe("started");
    expect(await ensure(third)).toBe("ask");
    expect((await stored()).filter((row) => !row.paid)).toHaveLength(2);
    // Asked for with credits, it's written and counted as paid.
    expect(await ensure(third, { pay: true })).toBe("started");
    expect(await view()).toMatchObject({ day: "2026-10-29", free: 2, paid: 1, perDay: 2 });
    expect((await stored()).filter((row) => row.paid)).toHaveLength(1);
  });

  it("writes none free on Custom, where they're paid, but an organization's work runs on its preset, so its members' stay free", async () => {
    const { as, search, ensure, view, stored, setPerDay, team } = await setup();
    await setPerDay(2);
    await as("alice").mutation(api.userAiConfig.mutations.choose, { choice: "custom" });
    const mine = await search("teacher training");

    expect(await view()).toMatchObject({ perDay: 0 });
    expect(await ensure(mine)).toBe("ask");
    expect(await ensure(mine, { pay: true })).toBe("started");
    expect((await stored()).map((row) => row.paid)).toEqual([true]);

    const theirs = await search("school meals", team);
    expect(await ensure(theirs, {}, team)).toBe("started");
    expect((await stored()).find((row) => row.workspaceId === team)?.paid).toBe(false);

    // Back on a preset, the plan's free ones return.
    await as("alice").mutation(api.userAiConfig.mutations.choose, { choice: "balanced" });
    expect(await view()).toMatchObject({ perDay: 2 });
  });

  it("prices and writes a Custom person's overview on the model they picked", async () => {
    const { t, as, search, ensure, view } = await setup();
    const dearer = await t.run((ctx) =>
      ctx.db.insert("models", {
        modelId: "acme/dear", name: "Dear", provider: "acme", inputPricePerMillion: 10, outputPricePerMillion: 50,
        isServed: false, costMarkup: 1, sortOrder: 0, syncedAt: 1, createdAt: 1, updatedAt: 1, supportedParameters: ["tools"],
      }),
    );
    const balanced = (await view()).credits!;
    await as("alice").mutation(api.userAiConfig.mutations.setCustom, { picks: [{ task: "overview", modelId: dearer }] });
    expect((await view()).credits).toBeGreaterThan(balanced);

    expect(await ensure(await search("teacher training"), { pay: true })).toBe("started");
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(10));
    expect(scheduled.map((run) => (run.args[0] as { modelId?: string }).modelId)).toContain(dearer);
  });

  it("writes none free on a plan without them, and no more than PAID_PER_DAY paid ones a day, until the next day in UTC", async () => {
    const { search, ensure, view, setPerDay } = await setup();
    await setPerDay(0);
    const searches = [];
    for (let n = 0; n <= PAID_PER_DAY; n++) searches.push(await search(`search ${n}`));
    expect(await ensure(searches[0])).toBe("ask");
    for (const id of searches.slice(0, PAID_PER_DAY)) expect(await ensure(id, { pay: true })).toBe("started");
    expect(await ensure(searches[PAID_PER_DAY], { pay: true })).toBe("limit");
    vi.setSystemTime(new Date("2026-10-30T00:00:01Z"));
    expect(await ensure(searches[PAID_PER_DAY], { pay: true })).toBe("started");
    expect(await view()).toMatchObject({ day: "2026-10-30", free: 0, paid: 1 });
  });

  it("doesn't take an overview written from one source for another's", async () => {
    const { t, search, ensure } = await setup();
    const asked = await search("teacher training");
    expect(await ensure(asked)).toBe("started");
    await t.run(async (ctx) => {
      const [row] = await ctx.db.query("searchOverviews").take(1);
      await ctx.db.patch("searchOverviews", row._id, { status: "done" });
    });
    expect(await ensure(asked)).toBe("written");
    await t.run((ctx) => ctx.db.insert("featureFlags", { key: "search.openscholar", enabled: true, updatedAt: 1 }));
    expect(await ensure(asked)).toBe("started");
  });

  it("doesn't take an overview written for one query in OQL for another's", async () => {
    const { t, as, home, ensure, stored } = await setup();
    const oql = async (query: string) => (await as("alice").mutation(api.research.searches.create, { query, field: "oql", workspaceId: home })).id;
    const tutoring = await oql("title has (tutoring)");
    expect(await ensure(tutoring)).toBe("started");
    const [row] = await stored();
    await t.mutation(internal.research.overviews.finishRun, { overviewId: row._id, startedAt: row.startedAt, text: "Written." });
    // The same query reads it; another query is another search.
    expect(await ensure(await oql("title has (tutoring)"))).toBe("written");
    expect(await ensure(await oql("title has (kelp)"))).toBe("started");
    expect(await stored()).toHaveLength(2);
  });

  it("reads a written overview again for a search with the same request, and writes it anew only when asked", async () => {
    const { t, as, scope, home, search, ensure, stored, setPerDay } = await setup();
    await setPerDay(5);
    const id = await search("teacher training");
    await ensure(id);
    const [row] = await stored();
    await t.mutation(internal.research.overviews.finishRun, { overviewId: row._id, startedAt: row.startedAt, text: "Written." });
    // Another search asking the same of OpenAlex reads the same overview.
    expect(await ensure(await search("teacher training"))).toBe("written");
    expect(await ensure(id, { again: true })).toBe("started");
    expect(await stored()).toHaveLength(1);
    // Read in another language, it's another overview, written in that language.
    expect(await as("alice").mutation(api.research.overviews.ensure, { ...scope("alice", home), searchId: id, lens: "overview", locale: "fr" })).toBe("started");
    expect((await stored()).map((one) => one.lens).sort()).toEqual(["overview", "overview~fr"]);
  });

  it("gives back the overview a failed run counted, and ends a run that never finishes", async () => {
    const { t, search, ensure, view, stored, setPerDay } = await setup();
    await setPerDay(1);
    const id = await search("teacher training");
    await ensure(id);
    const [row] = await stored();
    await t.mutation(internal.research.overviews.finishRun, { overviewId: row._id, startedAt: row.startedAt, error: "failed" });
    expect(await view()).toMatchObject({ free: 0 });
    // Tried again, it starts: the day's free one wasn't spent.
    expect(await ensure(id)).toBe("started");
    // A run that dies without ending is failed once its time is up, and only that run.
    const [running] = await stored();
    await t.mutation(internal.research.overviews.expire, { overviewId: running._id, startedAt: running.startedAt - 1 });
    expect((await stored())[0].status).toBe("running");
    await t.mutation(internal.research.overviews.expire, { overviewId: running._id, startedAt: running.startedAt });
    expect((await stored())[0]).toMatchObject({ status: "failed", error: "timeout" });
  });

  it("drops what a run a newer one replaced writes, and gives a failed run's overview back only on the day it was counted", async () => {
    const { t, search, ensure, view, stored, setPerDay } = await setup();
    await setPerDay(5);
    const id = await search("teacher training");
    await ensure(id);
    const [first] = await stored();
    vi.advanceTimersByTime(1_000);
    // Write again starts a newer run on the same row: the older one's text and end are dropped.
    await t.mutation(internal.research.overviews.finishRun, { overviewId: first._id, startedAt: first.startedAt, text: "First." });
    expect(await ensure(id, { again: true })).toBe("started");
    const [second] = await stored();
    await t.mutation(internal.research.overviews.progress, { overviewId: first._id, startedAt: first.startedAt, text: "Stale line.\n" });
    expect(await t.mutation(internal.research.overviews.finishRun, { overviewId: first._id, startedAt: first.startedAt, text: "Stale." })).toBe(false);
    expect((await stored())[0]).toMatchObject({ status: "running", text: "" });
    // The newer run, failing after midnight, leaves the new day's count alone.
    vi.setSystemTime(new Date("2026-10-30T00:00:05Z"));
    await ensure(await search("school meals"));
    await t.mutation(internal.research.overviews.finishRun, { overviewId: second._id, startedAt: second.startedAt, error: "failed" });
    expect(await view()).toMatchObject({ day: "2026-10-30", free: 1 });
  });

  it("keeps a person's lenses theirs, shares one with the workspace, and lets others hide but not change it", async () => {
    const { as, scope, view, team } = await setup();
    const mine = await as("alice").mutation(api.research.overviews.saveLens, { ...scope("alice", team), name: "Funding", instruction: "Who funds this research.", shared: false });
    expect((await view("bob", team)).lenses.map((lens) => lens.id)).not.toContain(mine);
    const shared = await as("alice").mutation(api.research.overviews.saveLens, { ...scope("alice", team), name: "Methods", instruction: "Which study designs are used.", shared: true });
    // A new lens opens for who wrote it.
    expect((await view("alice", team)).open).toBe(shared);
    expect((await view("bob", team)).lenses.find((lens) => lens.id === shared)).toMatchObject({ name: "Methods", shared: true, mine: false });
    await expect(as("bob").mutation(api.research.overviews.saveLens, { ...scope("bob", team), id: shared, name: "Mine now", instruction: "Anything.", shared: true })).rejects.toThrow();
    // Taken off Bob's list, it's still on Alice's; the built-in Overview lens can't be taken off.
    await as("bob").mutation(api.research.overviews.removeLens, { ...scope("bob", team), id: shared });
    expect((await view("bob", team)).lenses.map((lens) => lens.id)).not.toContain(shared);
    expect((await view("alice", team)).lenses.map((lens) => lens.id)).toContain(shared);
    await expect(as("bob").mutation(api.research.overviews.removeLens, { ...scope("bob", team), id: "overview" })).rejects.toThrow();
    // Hidden lenses that no longer exist are forgotten, so shared lenses that come and go never fill the list.
    for (let n = 0; n < 30; n++) {
      const churn = await as("alice").mutation(api.research.overviews.saveLens, { ...scope("alice", team), name: `Churn ${n}`, instruction: "Anything.", shared: true });
      await as("bob").mutation(api.research.overviews.removeLens, { ...scope("bob", team), id: churn });
      await as("alice").mutation(api.research.overviews.removeLens, { ...scope("alice", team), id: churn });
    }
    // Edited, its version moves on, so an overview written for the old words isn't shown for the new ones.
    await as("alice").mutation(api.research.overviews.saveLens, { ...scope("alice", team), id: shared, name: "Methods", instruction: "Which study designs, and how large.", shared: true });
    expect((await view("alice", team)).lenses.find((lens) => lens.id === shared)).toMatchObject({ version: 2, instruction: "Which study designs, and how large." });
  });

  it("writes none for a search filtered by the person's ratings, which OpenAlex can't count", async () => {
    const { as, scope, ensure, stored, home } = await setup();
    const { id } = await as("alice").mutation(api.research.searches.create, { query: "teacher training", workspaceId: home, ratedOnly: true });
    expect(await ensure(id)).toBe("unavailable");
    expect(await as("alice").query(api.research.overviews.get, { ...scope("alice", home), searchId: id, lens: "overview" })).toEqual({ available: false, reason: "ratings", overview: null });
    expect(await stored()).toHaveLength(0);
  });

  it("keeps folded and the open lens per person, and refuses a lens that isn't on their list", async () => {
    const { as, scope, view, home } = await setup();
    await as("alice").mutation(api.research.overviews.setView, { ...scope("alice", home), open: "trend", collapsed: true });
    expect(await view()).toMatchObject({ open: "trend", collapsed: true });
    await expect(as("alice").mutation(api.research.overviews.setView, { ...scope("alice", home), open: "someone-elses" })).rejects.toThrow();
  });
});
