// A screening's included papers go into a collection in an Evidence Library, and papers it leaves out leave one it
// read (plans/evidence-library-sources): queued as they move, written as the person, named when the library holds none.
import type { FunctionArgs } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { seedCreditsForTest } from "../billing/billing.test-support";
import { SERVER_MODEL_SLUG } from "../ai/config";
import { encrypt } from "../lib/crypto";
import { shelve } from "../screening/bookkeeping";
import { setupScreeningWorkpool } from "../screening/workpool.test-support";
import { give, paper, runAll } from "../screening/reviewers.test-support";
import { createReadySetupFixture } from "../../tests/helpers/evidence-library-setup-fixture";

const KEY = "1".repeat(64);
const READ = "6f1c2a7e-0000-4000-8000-000000000001";
const MADE = "6f1c2a7e-0000-4000-8000-0000000000aa";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Start = FunctionArgs<typeof api.screening.screenings.create>;
type Call = { method: string; path: string; body: Record<string, unknown> | null };

async function setup(name: string, access: "owner" | "viewer" = "owner") {
  const fixture = await createReadySetupFixture(name);
  const libraryId = fixture.created.libraryId;
  setupScreeningWorkpool(fixture.t);
  vi.stubEnv("ENCRYPTION_KEY", KEY);
  const userId = await fixture.t.run(async (ctx) => {
    const credential = (await ctx.db.query("evidenceLibraryCredentials").withIndex("by_libraryId", (q) => q.eq("libraryId", libraryId)).collect()).find((row) => row.credentialKey === "library-service")!;
    await ctx.db.patch("evidenceLibraryCredentials", credential._id, { encryptedValue: encrypt("machine-secret", KEY) });
    const userId = (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", fixture.clerkUserId)).unique())!._id;
    await seedCreditsForTest(ctx, { userId, free: 100_000 });
    await ctx.db.insert("models", { modelId: SERVER_MODEL_SLUG, name: "Server model", provider: "test", inputPricePerMillion: 0.1, outputPricePerMillion: 0.5, costMarkup: 1.3, isServed: true, sortOrder: 1, supportedParameters: [], syncedAt: 1, createdAt: 1, updatedAt: 1 });
    return userId;
  });
  const calls: Call[] = [];
  // What runs while a write to a collection is out, once.
  const hooks: { during?: () => Promise<void>; refuse?: boolean; down?: string } = {};
  const collection = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id === MADE ? "Included from tutoring" : "Reading list", description: null, private: true, count: 3, access, owner: { name: "Ada", image: null }, ...extra });
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method: init?.method ?? "GET", path: url.pathname, body });
    if (url.pathname === "/api/v1/openscholar/sources/resolve") return Response.json({ keys: ["AAAAAAAA", "BBBBBBBB", "CCCCCCCC"], total: 3, truncated: false });
    if (url.pathname.endsWith("/collections") && init?.method === "POST") return Response.json({ collection: collection(MADE, { name: body.name, count: 0 }) }, { status: 201 });
    if (url.pathname.startsWith("/api/v1/openscholar/collections/")) return Response.json(collection(url.pathname.split("/").at(-1)!));
    if (url.pathname === "/api/v1/openscholar/records/match") return Response.json({ matches: (body.papers as Array<{ openalexId?: string }>).flatMap((paper, at) => (paper.openalexId === "W7" ? [{ at, key: "MATCHED1" }] : [])) });
    if (url.pathname.endsWith("/records")) {
      const during = hooks.during;
      hooks.during = undefined;
      await during?.();
      if (url.pathname.endsWith(`/collections/${READ}/records`) && hooks.refuse) return Response.json({ error: "role", message: "You can only view this collection." }, { status: 403 });
      if (hooks.down && url.pathname.endsWith(`/collections/${hooks.down}/records`)) return new Response("Service unavailable", { status: 503 });
      // The new collection's library shows no CCCCCCCC; the collection read holds every record.
      const shown = (key: string) => key !== "HIDDENKY" && !(key === "CCCCCCCC" && url.pathname.includes(MADE));
      return Response.json({ count: 5, changed: (body.keys as string[]).filter(shown), missing: (body.keys as string[]).filter((key) => !shown(key)) });
    }
    return new Response("Not found", { status: 404 });
  }));
  const person = fixture.t.withIdentity({ subject: fixture.clerkUserId });
  /** Starts a screening of the community's records as the person, as the screening form does: the range it reads, where its included papers go, and whether its excluded ones leave the collection it read. */
  const screen = ({ set, first, last, saveTo, prune }: { set: Start["sources"][number]["set"]; first: number; last: number; saveTo: Start["saveTo"]; prune?: true }) =>
    person.action(api.screening.screenings.create, { name: "Tutoring", criteria: [{ text: "Is it randomized?", must: true }], rule: { each: 1, settle: "one", blind: "after" }, sources: [{ set, name: "Reading list", first, last }], people: [userId], models: [], saveTo, ...(prune ? { prune } : {}) });
  return { ...fixture, libraryId, calls, hooks, person, screen };
}

/** The collections a screening reads, which a paper it excludes leaves. */
const sourceSets = async (ctx: MutationCtx, jobId: Id<"screeningJobs">) => (await ctx.db.query("screeningSources").withIndex("by_job", (q) => q.eq("jobId", jobId)).collect()).map((source) => ({ set: source.set }));

/** A result of the job as an included paper. */
async function included(t: Awaited<ReturnType<typeof setup>>["t"], jobId: Id<"screeningJobs">, paperKey: string, ref: Record<string, string>, crossRefs?: { openalexId?: string }) {
  return await t.run(async (ctx) => {
    const id = await ctx.db.insert("screeningResults", { jobId, paperKey, ref: ref as never, ...(crossRefs ? { crossRefs } : {}), title: paperKey, authors: [], status: "completed", outcome: "included", qualified: true, createdAt: 1 });
    const job = (await ctx.db.get("screeningJobs", jobId))!;
    await shelve(ctx, job, (await ctx.db.get("screeningResults", id))!, { becameIncluded: true, left: false }, await sourceSets(ctx, jobId));
    return id;
  });
}

it("makes a new collection in the library once, puts the included papers there, and names the ones the library holds no record of", async () => {
  const { t, libraryId, calls, person, screen } = await setup("libwrites");
  const set = { kind: "evidenceLibrary" as const, libraryId, source: { readerCollection: READ } };
  const saveTo = { kind: "newLibraryCollection" as const, libraryId, name: "Included from tutoring", private: true, requestId: "form-1" };
  const { jobId } = await screen({ set, first: 1, last: 3, saveTo });
  expect(calls.filter((call) => call.method === "POST" && call.path.endsWith("/collections")).map((call) => call.body)).toEqual([{ name: "Included from tutoring", private: true, requestId: "form-1" }]);
  expect(await t.run((ctx) => ctx.db.get("screeningJobs", jobId))).toMatchObject({ unsaved: true, libraryDestination: { libraryId, collection: MADE, name: "Included from tutoring" } });

  // A record of the library goes by its key, another paper by the record the library holds for it, if any.
  const own = await included(t, jobId, `library:${libraryId}:AAAAAAAA`, { source: "library", libraryId, key: "AAAAAAAA" });
  const matched = await included(t, jobId, "openalex:W7", { source: "openalex", work: "W7" }, { openalexId: "W7" });
  const unmatched = await included(t, jobId, "openalex:W9", { source: "openalex", work: "W9" }, { openalexId: "W9" });
  const hidden = await included(t, jobId, `library:${libraryId}:HIDDENKY`, { source: "library", libraryId, key: "HIDDENKY" });
  expect(await t.run((ctx) => ctx.db.query("libraryWrites").collect())).toHaveLength(4);
  await t.action(internal.evidenceLibraries.sourceActions.flushWrites, { job: jobId });

  const added = calls.find((call) => call.method === "POST" && call.path.endsWith(`/collections/${MADE}/records`));
  expect((added?.body?.keys as string[]).toSorted()).toEqual(["AAAAAAAA", "HIDDENKY", "MATCHED1"]);
  const writes = await t.run(async (ctx) => Object.fromEntries(await Promise.all([own, matched, unmatched, hidden].map(async (id) => [(await ctx.db.get("screeningResults", id))!.paperKey, (await ctx.db.get("screeningResults", id))!.libraryWrite]))));
  expect(writes).toEqual({ [`library:${libraryId}:AAAAAAAA`]: "added", "openalex:W7": "added", "openalex:W9": "missing", [`library:${libraryId}:HIDDENKY`]: "missing" });
  expect(await t.run((ctx) => ctx.db.query("libraryWrites").collect())).toEqual([]);

  // The screening keeps where they went and how many the library didn't take.
  const workspaceId = (await person.query(api.workspaces.queries.personal, {}))!;
  expect(await person.query(api.screening.view.get, { workspaceId, jobId })).toMatchObject({ destination: { kind: "community", libraryCollection: MADE, name: "Included from tutoring" } });
  expect(await t.run(async (ctx) => (await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique()))).toMatchObject({ libraryAdded: 2, libraryMissing: 2 });
});

it("refuses to save to a collection the person may only view, and takes excluded papers out of one they edit", async () => {
  const viewer = await setup("libwrites-viewer", "viewer");
  const saveTo = { kind: "libraryCollection" as const, libraryId: viewer.libraryId, collection: READ };
  await expect(viewer.screen({ set: { kind: "evidenceLibrary", libraryId: viewer.libraryId, source: { library: true } }, first: 1, last: 3, saveTo })).rejects.toThrow(/only view/);
  await expect(viewer.screen({ set: { kind: "evidenceLibrary", libraryId: viewer.libraryId, source: { readerCollection: READ } }, first: 1, last: 3, saveTo: { kind: "none" }, prune: true })).rejects.toThrow(/only view/);
  // Refused for the collection it prunes before a new one is made for its included papers: none is left behind.
  const newOne = { kind: "newLibraryCollection" as const, libraryId: viewer.libraryId, name: "Included", private: true, requestId: "form-3" };
  await expect(viewer.screen({ set: { kind: "evidenceLibrary", libraryId: viewer.libraryId, source: { readerCollection: READ } }, first: 1, last: 3, saveTo: newOne, prune: true })).rejects.toThrow(/only view/);
  expect(viewer.calls.filter((call) => call.method === "POST" && call.path.endsWith("/collections"))).toEqual([]);

  const { t, libraryId, calls, hooks, screen } = await setup("libwrites-prune");
  const { jobId } = await screen({ set: { kind: "evidenceLibrary", libraryId, source: { readerCollection: READ } }, first: 1, last: 3, saveTo: { kind: "none" }, prune: true });
  expect(await t.run((ctx) => ctx.db.get("screeningJobs", jobId))).toMatchObject({ prune: true, pruneName: "Reading list" });
  const left = await t.run(async (ctx) => {
    const id = await ctx.db.insert("screeningResults", { jobId, paperKey: `library:${libraryId}:BBBBBBBB`, ref: { source: "library", libraryId, key: "BBBBBBBB" }, title: "B", authors: [], status: "completed", outcome: "excluded", qualified: false, createdAt: 1 });
    await shelve(ctx, (await ctx.db.get("screeningJobs", jobId))!, (await ctx.db.get("screeningResults", id))!, { becameIncluded: false, left: true }, await sourceSets(ctx, jobId));
    return id;
  });
  await t.action(internal.evidenceLibraries.sourceActions.flushWrites, { job: jobId });
  expect(calls.find((call) => call.method === "DELETE")).toMatchObject({ path: expect.stringContaining(`/collections/${READ}/records`), body: { keys: ["BBBBBBBB"] } });
  expect(await t.run((ctx) => ctx.db.get("screeningResults", left))).toMatchObject({ pruned: true });
  // Counted removed once the library confirms it.
  const progress = () => t.run(async (ctx) => (await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique())!);
  expect((await progress()).removed).toBe(1);

  // Taken off the collection before the next paper leaves: that one isn't counted, and the job says why.
  hooks.refuse = true;
  await t.run(async (ctx) => {
    const id = await ctx.db.insert("screeningResults", { jobId, paperKey: `library:${libraryId}:CCCCCCCC`, ref: { source: "library", libraryId, key: "CCCCCCCC" }, title: "C", authors: [], status: "completed", outcome: "excluded", qualified: false, createdAt: 1 });
    await shelve(ctx, (await ctx.db.get("screeningJobs", jobId))!, (await ctx.db.get("screeningResults", id))!, { becameIncluded: false, left: true }, await sourceSets(ctx, jobId));
  });
  await t.action(internal.evidenceLibraries.sourceActions.flushWrites, { job: jobId });
  expect((await progress()).removed).toBe(1);
  expect(await t.run((ctx) => ctx.db.get("screeningJobs", jobId))).toMatchObject({ libraryPruneProblem: "role" });
  expect((await t.run((ctx) => ctx.db.get("screeningJobs", jobId)))?.libraryWriteProblem).toBeUndefined();
});

it("writes a paper that moved while a batch was out, and only the collection the papers go to says which it took", async () => {
  const { t, libraryId, hooks, screen } = await setup("libwrites-moves");
  const saveTo = { kind: "newLibraryCollection" as const, libraryId, name: "Included", private: true, requestId: "form-2" };
  const { jobId } = await screen({ set: { kind: "evidenceLibrary", libraryId, source: { readerCollection: READ } }, first: 1, last: 3, saveTo, prune: true });
  const flush = () => t.action(internal.evidenceLibraries.sourceActions.flushWrites, { job: jobId });
  const written = (id: Id<"screeningResults">) => t.run(async (ctx) => (await ctx.db.get("screeningResults", id))?.libraryWrite ?? null);
  const move = (id: Id<"screeningResults">, outcome: "included" | "excluded") =>
    t.run(async (ctx) => {
      await ctx.db.patch("screeningResults", id, { outcome, qualified: outcome === "included" });
      await shelve(ctx, (await ctx.db.get("screeningJobs", jobId))!, (await ctx.db.get("screeningResults", id))!, { becameIncluded: outcome === "included", left: outcome === "excluded" }, await sourceSets(ctx, jobId));
    });

  // The job's flush waiting on its timer, run in its place: false when none waits.
  const scheduledFlush = async () => {
    const waiting = await t.run(async (ctx) => {
      const found = (await ctx.db.system.query("_scheduled_functions").collect()).filter((fn) => fn.name.includes("flushWrites") && fn.state.kind === "pending" && (fn.args[0] as { job?: string }).job === jobId);
      for (const fn of found) await ctx.scheduler.cancel(fn._id);
      return found.length > 0;
    });
    if (waiting) await flush();
    return waiting;
  };

  // A paper included while the first batch is out goes in with the next, which the first starts.
  const first = await included(t, jobId, `library:${libraryId}:AAAAAAAA`, { source: "library", libraryId, key: "AAAAAAAA" });
  let late: Id<"screeningResults"> | undefined;
  hooks.during = async () => {
    late = await included(t, jobId, `library:${libraryId}:BBBBBBBB`, { source: "library", libraryId, key: "BBBBBBBB" });
  };
  expect(await scheduledFlush()).toBe(true);
  expect(await written(first)).toBe("added");
  expect(await written(late!)).toBeNull();
  expect(await scheduledFlush()).toBe(true);
  expect(await written(late!)).toBe("added");

  // A record the new collection's library doesn't show stays missing from it when it comes back to the collection read.
  const back = await included(t, jobId, `library:${libraryId}:CCCCCCCC`, { source: "library", libraryId, key: "CCCCCCCC" });
  await flush();
  expect(await written(back)).toBe("missing");
  await move(back, "excluded");
  await move(back, "included");
  await flush();
  expect(await written(back)).toBe("missing");

  // One that comes to be left out is no longer kept, or counted, as missing from it.
  const missing = () => t.run(async (ctx) => ({
    listed: (await ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId)).collect()).filter((paper) => paper.libraryWrite === "missing").map((paper) => paper.paperKey),
    counted: (await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique())?.libraryMissing,
  }));
  expect(await missing()).toEqual({ listed: [`library:${libraryId}:CCCCCCCC`], counted: 1 });
  await move(back, "excluded");
  expect(await missing()).toEqual({ listed: [], counted: 0 });
});

it("asks a library that didn't answer again for its own writes while the rest go out, and writes nothing for an account suspended since", async () => {
  const { t, libraryId, calls, hooks, clerkUserId, screen } = await setup("libwrites-retry");
  const saveTo = { kind: "newLibraryCollection" as const, libraryId, name: "Included", private: true, requestId: "form-4" };
  const { jobId } = await screen({ set: { kind: "evidenceLibrary", libraryId, source: { readerCollection: READ } }, first: 1, last: 3, saveTo, prune: true });
  const flush = () => t.action(internal.evidenceLibraries.sourceActions.flushWrites, { job: jobId });
  const progress = () => t.run(async (ctx) => (await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique())!);
  const waiting = () => t.run((ctx) => ctx.db.query("libraryWrites").collect());

  const kept = await included(t, jobId, `library:${libraryId}:AAAAAAAA`, { source: "library", libraryId, key: "AAAAAAAA" });
  await t.run(async (ctx) => {
    const id = await ctx.db.insert("screeningResults", { jobId, paperKey: `library:${libraryId}:BBBBBBBB`, ref: { source: "library", libraryId, key: "BBBBBBBB" }, title: "B", authors: [], status: "completed", outcome: "excluded", qualified: false, createdAt: 1 });
    await shelve(ctx, (await ctx.db.get("screeningJobs", jobId))!, (await ctx.db.get("screeningResults", id))!, { becameIncluded: false, left: true }, await sourceSets(ctx, jobId));
  });
  // The collection read doesn't answer: the new one gets its paper, and the paper leaving waits, counted once.
  hooks.down = READ;
  await flush();
  expect(await t.run(async (ctx) => (await ctx.db.get("screeningResults", kept))?.libraryWrite)).toBe("added");
  expect(await waiting()).toMatchObject([{ change: "remove", collection: READ, attempts: 1 }]);
  expect((await progress()).removed ?? 0).toBe(0);
  hooks.down = undefined;
  await flush();
  // Asked twice: the try it didn't answer, and the one that took it out.
  expect(calls.filter((call) => call.method === "DELETE").map((call) => call.body)).toEqual([{ keys: ["BBBBBBBB"] }, { keys: ["BBBBBBBB"] }]);
  expect((await progress()).removed).toBe(1);
  expect(await waiting()).toEqual([]);

  // Its account suspended, what it queues next is never sent.
  await t.run(async (ctx) => {
    const user = (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkUserId)).unique())!;
    await ctx.db.patch("users", user._id, { state: "suspended" });
  });
  const sent = calls.length;
  const late = await included(t, jobId, `library:${libraryId}:CCCCCCCC`, { source: "library", libraryId, key: "CCCCCCCC" });
  await flush();
  expect(calls.slice(sent)).toEqual([]);
  expect(await waiting()).toEqual([]);
  expect(await t.run(async (ctx) => (await ctx.db.get("screeningResults", late))?.libraryWrite ?? null)).toBeNull();
});

it("sends a running screening with reviewers to a collection in a community: the papers it has included go there, and the ones it includes next follow", async () => {
  const { t, libraryId, calls, person, clerkUserId } = await setup("libsent");
  const workspaceId = (await person.query(api.workspaces.queries.personal, {}))!;
  const userId = (await t.run((ctx) => ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkUserId)).unique()))!._id;
  const { jobId } = await t.mutation(internal.screening.screenings.open, { userId, workspaceId, author: "user", name: "Tutoring", criteria: [], rule: { each: 1, settle: "one", blind: "after" }, sources: [{ set: { kind: "saved" }, name: "Saved papers" }], people: [userId], models: [], saveTo: { kind: "none" } });
  const [first, second] = (await give(t, jobId, 0, [paper(1), paper(2)])).papers;
  const run = () => runAll(t, vi.runAllTimers);
  const written = (paperId: Id<"screeningResults">) => t.run(async (ctx) => (await ctx.db.get("screeningResults", paperId))?.libraryWrite ?? null);
  await person.mutation(api.screening.voting.vote, { workspaceId, jobId, paperId: first!._id, decision: "include" });
  await run();
  expect(await written(first!._id)).toBeNull();

  await person.action(api.screening.settings.saveToCommunity, { workspaceId, jobId, change: { saveTo: { kind: "libraryCollection", libraryId, collection: READ } } });
  await run();
  expect(await t.run((ctx) => ctx.db.get("screeningJobs", jobId))).toMatchObject({ unsaved: true, libraryDestination: { libraryId, collection: READ, name: "Reading list" } });
  // The community was asked which of its records the paper is, as the person.
  expect(calls.some((call) => call.path === "/api/v1/openscholar/records/match")).toBe(true);
  expect(await written(first!._id)).not.toBeNull();

  await person.mutation(api.screening.voting.vote, { workspaceId, jobId, paperId: second!._id, decision: "include" });
  await run();
  expect(await written(second!._id)).not.toBeNull();
});
