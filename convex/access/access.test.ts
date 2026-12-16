import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { changePapersSchema } from "../assistant/paperChanges";
import { give, paper } from "../screening/reviewers.test-support";
import { setupScreeningWorkpool } from "../screening/workpool.test-support";
import { setup, uploaded, type World } from "../reports/reports.test-support";
import { permissions } from "../../lib/agent-access";
import type { Scope } from "./validators";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://openscholar.test");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

async function send(w: World, route: string, body: unknown, token?: string) {
  const answer = await w.t.fetch("/access" + route, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) } });
  return { status: answer.status, ...await answer.json() };
}
const fields = (w: World, permissions: Scope["permissions"] = ["read"]): Scope => ({ name: "Notebook", permissions, workspaces: [w.own] });
const issue = (w: World, permissions?: Scope["permissions"]) => w.author.action(api.access.keys.issue, { request: { fields: fields(w, permissions), days: 30 } });

it("binds the decision to one installation, keeps independent devices separate and revokes immediately", async () => {
  const w = await setup();
  const client = { name: "My custom agent", icon: "🪁", device: "Laptop" };
  const first = await send(w, "/device", client);
  expect(first).toMatchObject({ status: 200, verification_uri_complete: "https://openscholar.test/settings/connections?setup=" + first.user_code });
  const poll = (device_code: string) => send(w, "/token", { device_code });
  expect(await poll(first.user_code)).toMatchObject({ error: "expired_token" });
  expect(await poll(first.device_code)).toMatchObject({ error: "authorization_pending" });
  expect(await poll(first.device_code)).toMatchObject({ error: "slow_down" });
  expect(await w.author.query(api.access.grants.request, { code: first.user_code })).toEqual(client);
  const decision = { code: first.user_code, fields: fields(w) };
  await w.author.mutation(api.access.grants.decide, decision);
  await expect(w.stranger.mutation(api.access.grants.decide, decision)).rejects.toThrow();
  const { access_token } = await poll(first.device_code);
  expect(await poll(first.device_code)).toMatchObject({ error: "expired_token" });
  const second = await send(w, "/device", client);
  await w.author.mutation(api.access.grants.decide, { code: second.user_code, fields: fields(w) });
  const other = await poll(second.device_code);
  const use = (token: string) => send(w, "", { operation: "workspaces" }, token);
  expect((await use(access_token)).result.page.map((p: { workspaceId: string }) => p.workspaceId)).toEqual([w.own]);
  const list = (await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page;
  expect(list).toHaveLength(2);
  const { id } = list.find(g => g.requests)!;
  expect(list[0]).not.toHaveProperty("digest");
  await expect(w.stranger.mutation(api.access.grants.revoke, { id })).rejects.toThrow();
  await w.author.mutation(api.access.grants.revoke, { id });
  expect((await use(access_token)).status).toBe(401);
  expect((await use(other.access_token)).status).toBe(200);
});

it("recovers a lost exchange reply only for that installation until its first authenticated call", async () => {
  const w = await setup();
  const { user_code: code, device_code } = await send(w, "/device", { name: "Notebook" });
  const poll = (nonce: string) => send(w, "/token", { device_code, nonce });
  const nonce = "a".repeat(64);
  const id = await w.author.mutation(api.access.grants.decide, { code, fields: fields(w) });
  expect(await w.author.query(api.access.grants.request, { code })).toEqual({ grant: id });
  expect(await w.stranger.query(api.access.grants.request, { code })).toBeNull();
  const first = await poll(nonce);
  expect(first.status).toBe(200);
  expect(await poll("b".repeat(64))).toMatchObject({ error: "expired_token" });
  const retry = await poll(nonce);
  expect(retry.access_token).toBe(first.access_token);
  expect((await send(w, "", { operation: "workspaces" }, retry.access_token)).status).toBe(200);
  expect(await poll(nonce)).toMatchObject({ error: "expired_token" });
  await vi.advanceTimersByTimeAsync(601_000);
  await w.t.finishInProgressScheduledFunctions();
  expect((await send(w, "", { operation: "workspaces" }, retry.access_token)).status).toBe(200);
});

it("can recover a last-second exchange for one minute without extending the setup link", async () => {
  const w = await setup();
  const { user_code: code, device_code } = await send(w, "/device", { name: "Notebook" });
  const poll = () => send(w, "/token", { device_code, nonce: "a".repeat(64) });
  await w.author.mutation(api.access.grants.decide, { code, fields: fields(w) });
  await vi.advanceTimersByTimeAsync(599_000);
  const { access_token } = await poll();
  expect(access_token).toBeTruthy();
  await vi.advanceTimersByTimeAsync(2000);
  await w.t.finishInProgressScheduledFunctions();
  expect((await poll()).access_token).toEqual(access_token);
  await vi.advanceTimersByTimeAsync(60_000);
  await w.t.finishInProgressScheduledFunctions();
  expect(await poll()).toMatchObject({ error: "expired_token" });
  expect((await send(w, "", { operation: "workspaces" }, access_token)).status).toBe(401);
});

it("cleans up an exchanged credential abandoned before verification", async () => {
  const w = await setup();
  const { user_code: code, device_code } = await send(w, "/device", { name: "Notebook" });
  await w.author.mutation(api.access.grants.decide, { code, fields: fields(w) });
  const { access_token } = await send(w, "/token", { device_code });
  expect(access_token).toBeTruthy();
  await vi.advanceTimersByTimeAsync(601_000);
  await w.t.finishInProgressScheduledFunctions();
  expect((await send(w, "", { operation: "workspaces" }, access_token)).status).toBe(401);
  expect((await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page).toEqual([]);
});

it("never issues a declined or expired request", async () => {
  const w = await setup();
  for (const decline of [true, false]) {
    const { device_code, user_code } = await send(w, "/device", { name: "Agent" });
    if (decline) await w.author.mutation(api.access.grants.decide, { code: user_code, fields: null });
    else vi.setSystemTime(Date.now() + 601000);
    expect((await send(w, "/token", { device_code })).error).toBe(decline ? "access_denied" : "expired_token");
  }
  expect((await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page).toEqual([]);
});

it("rotates and expires keys, enforces workspace and actor boundaries, and applies edits on the next request", async () => {
  const w = await setup();
  const key = await issue(w);
  const counts = { operation: "reports/flow:counts", workspaceId: w.own };
  const call = (args: object, credential = key) => send(w, "", { ...counts, ...args }, credential);
  expect(await call({})).toMatchObject({ status: 200, result: { all: 0 } });
  expect((await call({ workspaceId: w.lab })).status).toBe(403);
  expect((await call({ operation: "admins/mutations:grant" })).status).toBe(400);
  for (const arg of ["userId", "approved", "stepId", "workspaceId", "actingAs"]) expect((await call({ args: { [arg]: w.strangerId } })).status).toBe(400);
  const [grant] = (await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page;
  const { id } = grant;
  await w.author.mutation(api.access.grants.save, { id, fields: { ...fields(w), workspaces: null } });
  expect((await call({ workspaceId: w.lab })).status).toBe(200);
  await w.t.run(async ctx => {
    const row = await ctx.db.query("organizationMemberships").withIndex("by_clerkUserId_and_state", q => q.eq("clerkUserId", "author")).first();
    await ctx.db.delete("organizationMemberships", row!._id);
  });
  expect((await call({ workspaceId: w.lab })).status).not.toBe(200);
  const rotated = await w.author.action(api.access.keys.issue, { request: { rotate: id } });
  expect((await call({})).status).toBe(401);
  expect((await call({}, rotated)).status).toBe(200);
  vi.setSystemTime(grant.expires! + 1);
  expect((await call({}, rotated)).status).toBe(401);
});

it("reuses a signed agreement on retry and attaches the owner's uploaded PDF", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "prepare"]);
  const sign = { operation: "reports/flow:sign", workspaceId: w.own, requestId: "sign-1", args: { name: "Ada Author", onBehalfOfAll: true, version: 1, licence: "CC BY 4.0" } };
  expect((await send(w, "", sign, token)).status).toBe(403);
  const [{ id }] = (await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page;
  await w.author.mutation(api.access.grants.save, { id, fields: fields(w, ["prepare", "read", "sign"]) });
  const first = await send(w, "", sign, token);
  expect(first).toMatchObject({ status: 200, result: expect.any(String) });
  expect(await send(w, "", sign, token)).toEqual(first);
  expect((await send(w, "", { ...sign, args: { ...sign.args, name: "Other" } }, token)).status).toBe(409);
  const file = await uploaded(w, { by: w.author, bytes: 17 });
  expect(await send(w, "", { workspaceId: w.own, requestId: "pdf", operation: "reports/flow:attachPdf", args: { file, key: first.result, name: "report.pdf" } }, token)).toMatchObject({ status: 200, result: null });
  expect((await send(w, "", { workspaceId: w.own, operation: "reports/flow:get", args: { key: first.result } }, token)).result.report.key).toBe(first.result);
  expect((await send(w, "", { workspaceId: w.own, operation: "reports/activation:activate", requestId: "pay", args: { key: first.result, price: 10, payWith: "card", expect: 10 } }, token)).status).toBe(403);
  // How a report's payment stands, with the page it waits on, is for a connection that may publish.
  expect((await send(w, "", { workspaceId: w.own, operation: "reports/activation:terms", args: { key: first.result } }, token)).status).toBe(403);
  // What publishing takes says whether a report can be started now, read on the server's clock.
  expect((await send(w, "", { workspaceId: w.own, operation: "reports/settings:forAuthors", args: {} }, token)).result.taking).toEqual({ open: true, until: null });
});

it("enforces one monthly budget across concurrent requests", async () => {
  const w = await setup();
  await w.author.action(api.access.keys.issue, { request: { fields: { ...fields(w, ["spend", "screen"]), monthlyCredits: 10, workspaces: null }, days: 90 } });
  const [{ id: grant }] = (await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page;
  const ids = await w.t.run(ctx => Promise.all([w.own, w.lab].map(workspace => ctx.db.insert("accessCalls", { grant, workspace, operation: "screening/screenings:create", maximum: 8 }))));
  const spend = (index: number, amount: number) => w.t.mutation(internal.access.calls.reserve, { call: ids[index], amount });
  await expect(spend(0, 9)).rejects.toThrow();
  const outcomes = await Promise.allSettled([spend(0, 6), spend(1, 6)]);
  expect(outcomes.filter(o => o.status === "fulfilled")).toHaveLength(1);
  vi.setSystemTime(Date.now() + 32 * 86400000);
  await spend(outcomes[0].status === "fulfilled" ? 1 : 0, 7);
  vi.setSystemTime(Date.now() + 90 * 86400000);
  await expect(spend(0, 1)).rejects.toThrow(/no longer spend/);
});

it("settles an extraction hold exactly once and attributes the real charge to its connection", async () => {
  const w = await setup();
  const token = await issue(w, ["spend", "extract"]);
  const [{ id: grant }] = (await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 20, cursor: null } })).page;
  const userId = w.authorId, chargeId = "test-hold";
  const call = await w.t.run(async ctx => {
    const accessCall = await ctx.db.insert("accessCalls", { grant, workspace: w.own, operation: "extraction/start:extract", maximum: 10 });
    const release = await ctx.scheduler.runAfter(60000, internal.billing.charge.releaseLock, { chargeId, attempt: 0 });
    await ctx.db.insert("billingHolds", { userId, workspaceId: w.own, chargeId, spend: true, accessCall, credits: 10, release });
    return accessCall;
  });
  await w.t.mutation(internal.access.calls.reserve, { call, amount: 10 });
  const spent = async () => (await send(w, "", { operation: "workspaces" }, token)).result.used;
  expect(await spent()).toBe(10);
  await w.t.mutation(internal.billing.charge.recordUnder, {
    userId, workspaceId: w.own, chargeId: "row", under: chargeId, credits: 4, kind: "extraction", description: "Tutoring", createdAt: Date.now(),
  });
  for (let i = 0; i < 2; i++) await w.t.mutation(internal.billing.charge.endSpent, { chargeId, spent: 4 });
  expect(await spent()).toBe(4);
  expect(await w.t.run(ctx => ctx.db.query("billingUsage").unique())).toMatchObject({ description: "Tutoring (Notebook)", credits: 4 });
});

it("creates a screening through the API, returns its setup and prevents unapproved model spending", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "screen"]);
  const create = { operation: "screening/screenings:create", workspaceId: w.own, requestId: "review",
    args: { name: "Review", criteria: [{ text: "Tutoring trials", must: true }], people: [w.authorId], models: [], sources: [],
      rule: { each: 1, settle: "one", blind: "after" }, saveTo: { kind: "none" } } };
  expect((await send(w, "", { ...create, args: { ...create.args, models: [{ model: "reviewer" }] }, maxCredits: 30 }, token)).status).toBe(403);
  const created = await send(w, "", create, token);
  expect(created).toMatchObject({ status: 200, result: { jobId: expect.any(String) } });
  const view = await send(w, "", { operation: "screening/view:get", workspaceId: w.own, args: created.result }, token);
  expect(view.status).toBe(200);
  expect(view.result).toBeTruthy();
  expect((await send(w, "", { ...create, requestId: "save", args: { ...create.args, saveTo: { kind: "new", name: "Saved" } } }, token)).status).toBe(403);
});

it("quotes the deduplicated draft and enforces the ceiling again at creation and resume", async () => {
  const w = await setup();
  setupScreeningWorkpool(w.t);
  const token = await issue(w, ["read", "screen", "spend"]);
  const workspaceId = w.own;
  const call = (name: string, args: object, maxCredits?: number, requestId = crypto.randomUUID()) =>
    send(w, "", { operation: "screening/screenings:" + name, workspaceId, requestId, args, maxCredits }, token);
  const sources = [{ set: { kind: "saved" }, name: "Saved papers" }];
  const { result } = await call("sync", { sources });
  const draft = result.jobId;
  const models = [{ model: "test/reasons" }];
  await w.t.run(ctx => ctx.db.insert("models", { provider: "openrouter", modelId: models[0].model, name: "Reasons", inputModalities: ["text"], outputModalities: ["text"], inputPricePerMillion: 1, outputPricePerMillion: 5, costMarkup: 1, contextLength: 200_000, supportedParameters: ["structured_outputs"], isServed: true, sortOrder: 0, syncedAt: 1, createdAt: 1, updatedAt: 1 }));
  expect((await call("estimate", { draft, models })).status).toBe(409);
  const { checkId } = await give(w.t, draft, 0, [paper(1), paper(2), paper(1)]);
  await w.t.mutation(internal.screening.gathering.end, { checkId });
  const estimate = await call("estimate", { draft, models });
  expect(estimate).toMatchObject({ status: 200, result: { papers: 2 } });
  const { maxCredits } = estimate.result;
  expect(maxCredits).toBeGreaterThan(1);
  // The list of models prices a paper as the estimate does, so one is chosen without estimating each.
  expect((await call("models", { paginationOpts: { numItems: 20, cursor: null } })).result.page).toEqual([{ model: "test/reasons", name: "Reasons", paperCredits: maxCredits / 2, readsPdfs: false }]);
  const args = { draft, sources, models, name: "Tutoring", criteria: [{ text: "A trial", must: true }], people: [],
    rule: { each: 1, settle: "one", blind: "after" }, saveTo: { kind: "none" } };
  const id = crypto.randomUUID();
  const refused = await call("create", args, maxCredits - 1, id);
  expect(refused).toMatchObject({ status: 400, message: expect.stringContaining("maxCredits") });
  expect(await call("create", args, maxCredits - 1, id)).toEqual(refused);
  expect(await call("create", args, maxCredits)).toMatchObject({ status: 200, result: { jobId: draft } });
  const job = () => w.t.run(ctx => ctx.db.get("screeningJobs", draft));
  const initial = (await job())!.accessCall!;
  expect((await call("pause", { jobId: draft })).status).toBe(200);
  expect((await call("resume", { jobId: draft })).status).toBe(400);
  expect((await call("resume", { jobId: draft }, maxCredits)).status).toBe(200);
  const next = (await job())!.accessCall!;
  expect(next).not.toBe(initial);
  await w.t.mutation(internal.screening.readings.pauseAtLimit, { jobId: draft, call: initial });
  expect((await job())!.paused).toBeFalsy();
  const grant = await w.t.run(async ctx => (await ctx.db.get("accessCalls", next))!.grant);
  await w.author.mutation(api.access.grants.revoke, { id: grant });
  expect((await call("pause", { jobId: draft })).status).toBe(401);
  await w.t.mutation(internal.access.calls.reserve, { call: next, amount: maxCredits });
  await expect(w.t.mutation(internal.access.calls.reserve, { call: next, amount: 1 })).rejects.toThrow(/exceed/);
  await w.t.mutation(internal.screening.readings.pauseAtLimit, { jobId: draft, call: next });
  expect((await job())!.paused).toBe(true);
  await w.author.mutation(api.screening.screenings.resume, { workspaceId, jobId: draft });
  expect((await job())!.accessCall).toBeUndefined();
});

it("retires expired keys and limits setup per source", async () => {
  const w = await setup();
  const token = await issue(w);
  const [{ id }] = (await w.author.query(api.access.grants.list, { paginationOpts: { cursor: null, numItems: 10 } })).page;
  vi.setSystemTime(Date.now() + 31 * 86400000);
  await w.t.mutation(internal.access.grants.expireKey, { id });
  expect((await send(w, "", { operation: "workspaces" }, token)).status).toBe(401);
  expect((await w.author.query(api.access.grants.list, { paginationOpts: { cursor: null, numItems: 10 } })).page).toHaveLength(0);
  for (let i = 0; i < 12; i++) expect((await send(w, "/device", { name: "Laptop" })).status).toBe(200);
  expect((await send(w, "/device", { name: "Laptop" })).status).toBe(429);
  const second = await w.t.fetch("/access/device", { method: "POST", headers: { "X-Forwarded-For": "192.0.2.44" }, body: JSON.stringify({ name: "Second" }) });
  expect(second.status).toBe(200);
});

const grantOf = async (w: World) => (await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page[0];
const collectionsOf = async (w: World, token: string) => (await send(w, "", { operation: "library/collections:listCollections", workspaceId: w.own, args: { paginationOpts: { numItems: 50, cursor: null } } }, token)).result.page as Array<{ name: string }>;

it("tells a connection what it may run, and refuses the rest by the permission it lacks", async () => {
  const w = await setup();
  const token = await issue(w, ["read"]);
  const brief = await send(w, "", { operation: "brief" }, token);
  expect(brief.status).toBe(200);
  expect(brief.result.workspaces.map((workspace: { workspaceId: string }) => workspace.workspaceId)).toEqual([w.own]);
  expect(brief.result.brief).toContain("Notebook");
  const names = (found: { result: { actions?: Array<{ name: string }>; more?: string[]; index?: Array<{ name: string }> } }) => [...(found.result.actions ?? []), ...(found.result.index ?? [])].map((action) => action.name).concat(found.result.more ?? []);
  const all = names(await send(w, "", { operation: "find" }, token));
  expect(all).toContain("library/collections:listCollections");
  expect(all).not.toContain("library/collections:createCollection");
  // The calls that change many at once are found like actions: the one for papers only with the permission it needs.
  expect(all).toEqual(expect.arrayContaining(["run_many", "undo"]));
  expect(all).not.toContain("change_papers");
  // Only a change's answer says how to undo it: a search changes nothing.
  const count = (await send(w, "", { operation: "find", args: { names: ["research/papers:count", "run_many"] } }, token)).result.actions;
  expect(count.map((action: { name: string; undoable?: true }) => [action.name, !!action.undoable])).toEqual([["research/papers:count", false], ["run_many", true]]);
  // Words that are actions' own names bring those alone, where a search by them would bring others whole too.
  expect(names(await send(w, "", { operation: "find", args: { keywords: "research/papers:count run_many" } }, token))).toEqual(["research/papers:count", "run_many"]);
  expect(names(await send(w, "", { operation: "find", args: { keywords: "research/papers:count papers" } }, token)).length).toBeGreaterThan(1);
  // The brief says where the person's pages are, for what is theirs to do there, and an organization's apart from their own: its credits are bought on its own page.
  expect(brief.result.brief).toContain("https://openscholar.test: the library at /library");
  expect(brief.result.brief).not.toContain("/o/lab");
  const inLab = await w.author.action(api.access.keys.issue, { request: { fields: { ...fields(w), workspaces: [w.own, w.lab] }, days: 30 } });
  expect((await send(w, "", { operation: "brief" }, inLab)).result.brief).toContain("Learning Lab under /o/lab");
  expect(names(await send(w, "", { operation: "find", args: { keywords: "invite member organization" } }, token))).not.toContain("organizations/manage:invite");
  const whole = await send(w, "", { operation: "find", args: { names: ["library/collections:createCollection"] } }, token);
  expect(whole.result.actions[0]).toMatchObject({ name: "library/collections:createCollection", changes: true, arguments: expect.stringContaining("name: string"), missing: [permissions.organize] });
  const refused = await send(w, "", { operation: "library/collections:createCollection", workspaceId: w.own, requestId: "c1", args: { name: "Tutoring" } }, token);
  expect(refused).toMatchObject({ status: 403, message: expect.stringMatching(/https:\/\/openscholar\.test\/settings\/connections\?connection=\w+&allow=organize/) });
  // A name that isn't an action's says how to find one. A registered action no connection runs says why. Site administration is answered as unknown.
  expect((await send(w, "", { operation: "library/collections:nope", workspaceId: w.own }, token)).message).toContain("find");
  expect((await send(w, "", { operation: "organizations/manage:deleteOrganization", workspaceId: w.own }, token)).message).toContain("settings page");
  expect((await send(w, "", { operation: "admins/queries:listAdmins", workspaceId: w.own }, token)).message).toContain("No action is named");
});

it("runs what the built-in assistant would stop to ask about, under the permission the person gave", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "organize"]);
  const made = await send(w, "", { operation: "library/collections:createCollection", workspaceId: w.own, requestId: "c1", args: { name: "Tutoring" } }, token);
  // What reverses a change comes back as a call to send.
  expect(made).toMatchObject({ status: 200, result: { undo: { operation: "library/collections:deleteCollection", args: { collectionId: made.result.id } } } });
  // Deleting a collection can't be undone, so the assistant asks first. A connection's permission is the person's standing yes.
  expect(await send(w, "", { operation: "library/collections:deleteCollection", workspaceId: w.own, requestId: "d1", args: { collectionId: made.result.id } }, token)).toMatchObject({ status: 200 });
  expect(await collectionsOf(w, token)).toEqual([]);
});

it("makes a bulk change as one call, answers a retry from it, and undoes it by its requestId", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "organize"]);
  const many = { operation: "run_many", workspaceId: w.own, requestId: "bulk-1", args: { name: "library/collections:createCollection", each: [{ name: "One" }, { name: "Two" }, { name: "" }] } };
  const first = await send(w, "", many, token);
  expect(first).toMatchObject({ status: 200, result: { made: 2, failed: 1, undo: { operation: "undo", args: { change: "bulk-1" } } } });
  expect(await send(w, "", many, token)).toEqual(first);
  expect((await collectionsOf(w, token)).map((collection) => collection.name).sort()).toEqual(["One", "Two"]);
  // An action that reads, spends, or isn't one change of a registered action can't be run many times in a call.
  expect((await send(w, "", { ...many, requestId: "bulk-2", args: { name: "library/collections:listCollections", each: [{}] } }, token)).status).toBe(400);
  // Only the connection that holds the action's permission undoes it, in the workspace it was made in.
  const reader = await w.author.action(api.access.keys.issue, { request: { fields: { ...fields(w), name: "Reader" }, days: 30 } });
  expect((await send(w, "", { operation: "undo", workspaceId: w.own, args: { change: "bulk-1" } }, reader)).status).not.toBe(200);
  expect(await send(w, "", { operation: "undo", workspaceId: w.own, args: { change: "bulk-1" } }, token)).toMatchObject({ status: 200, result: { reversed: 2 } });
  expect(await collectionsOf(w, token)).toEqual([]);
  expect(await send(w, "", { operation: "undo", workspaceId: w.own, args: { change: "bulk-1" } }, token)).toMatchObject({ status: 200, result: { reversed: 0 } });
  expect(await w.t.run((ctx) => ctx.db.query("accessUndos").collect())).toEqual([]);
});

it("changes every paper of a set in one call and puts the change back", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "organize"]);
  for (const [paper, title] of [["https://openalex.org/W1", "One"], ["https://openalex.org/W2", "Two"]]) await w.author.mutation(api.library.mutations.saveToLibrary, { workspaceId: w.own, paper, title, rating: 2 });
  const ratings = async () => (await w.t.run((ctx) => ctx.db.query("libraryItems").collect())).map((item) => item.rating).sort();
  const rated = await send(w, "", { operation: "change_papers", workspaceId: w.own, requestId: "rate-1", args: { papers: { kind: "saved" }, do: "rate", rating: 5 } }, token);
  expect(rated).toMatchObject({ status: 200, result: { papers: 2, made: 2 } });
  expect(await ratings()).toEqual([5, 5]);
  expect(await send(w, "", { operation: "undo", workspaceId: w.own, args: { change: "rate-1" } }, token)).toMatchObject({ status: 200, result: { reversed: 2 } });
  expect(await ratings()).toEqual([2, 2]);
  // What it takes is found by words or by name, and names every argument and every kind of set the call's own check takes.
  const found = (await send(w, "", { operation: "find", args: { keywords: "save every paper a search finds" } }, token)).result.actions.find((action: { name: string }) => action.name === "change_papers");
  const shape = changePapersSchema().shape;
  for (const key of Object.keys(shape)) expect(found.arguments).toContain(key);
  for (const set of shape.papers.options) expect(found.arguments).toContain(`kind: "${set.shape.kind.value}"`);
  // Arguments that don't fit come back with it.
  expect(await send(w, "", { operation: "change_papers", workspaceId: w.own, requestId: "rate-2", args: { papers: "saved", do: "rate" } }, token)).toMatchObject({ status: 400, action: { name: "change_papers", arguments: found.arguments } });
});

it("changes the papers of a screening that stand one way, the included ones unless it says", async () => {
  const w = await setup();
  setupScreeningWorkpool(w.t);
  const token = await issue(w, ["read", "organize"]);
  const { jobId } = await w.t.mutation(internal.screening.screenings.open, { userId: w.authorId, workspaceId: w.own, author: "user", name: "Tutoring", criteria: [{ text: "Is it a trial?", must: true }],
    rule: { each: 1, settle: "one", blind: "after" }, sources: [{ set: { kind: "saved" }, name: "Saved papers" }], people: [w.authorId], models: [], saveTo: { kind: "none" } });
  const { papers } = await give(w.t, jobId, 0, [paper(1), paper(2), paper(3)]);
  await w.t.run(async (ctx) => {
    await ctx.db.patch("screeningResults", papers[0]!._id, { result: "include" });
    await ctx.db.patch("screeningResults", papers[1]!._id, { result: "maybe" });
  });
  const saved = async () => (await w.t.run((ctx) => ctx.db.query("libraryItems").collect())).map((item) => item.paperKey).sort();
  const save = (set: object, requestId: string) => send(w, "", { operation: "change_papers", workspaceId: w.own, requestId, args: { papers: { kind: "screening", jobId, ...set }, do: "save" } }, token);
  expect(await save({ result: "maybe" }, "unsure")).toMatchObject({ status: 200, result: { papers: 1, made: 1 } });
  expect(await saved()).toEqual(["openalex:W2"]);
  expect(await save({}, "included")).toMatchObject({ status: 200, result: { papers: 1, made: 1 } });
  expect(await saved()).toEqual(["openalex:W1", "openalex:W2"]);
});

it("keeps a connection limited to some workspaces out of communities and workspaces it wasn't given", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "screen", "people", "communities"]);
  const libraryId = await w.t.run((ctx) => ctx.db.insert("evidenceLibraries", { workspaceId: w.lab, name: "Library", slug: "library", state: "active", createdByClerkUserId: "orgadmin", updatedByClerkUserId: "orgadmin", createdAt: 1, updatedAt: 1 } as never));
  const team = { operation: "evidenceLibraries/assistant:team", workspaceId: w.own, args: { libraryId } };
  // The community is in the organization's workspace, which the person is in and this connection wasn't given.
  expect((await send(w, "", team, token)).status).toBe(403);
  // Named inside a screening's source, it is the same community.
  const source = { operation: "screening/screenings:sync", workspaceId: w.own, requestId: "s1", args: { sources: [{ name: "Library", set: { kind: "evidenceLibrary", libraryId, source: { library: true } } }] } };
  expect((await send(w, "", source, token)).status).toBe(403);
  expect((await send(w, "", { operation: "workspaces/move:move", workspaceId: w.own, requestId: "m1", args: { kind: "collection", id: "x", to: w.lab } }, token)).status).toBe(403);
  // Named by an invitation to it, it is the same community: the call is refused as the one above, before the action reads anything.
  const refused = await send(w, "", team, token);
  const invitationId = await w.t.run((ctx) => ctx.db.insert("itemInvitations", { kind: "library", item: libraryId, email: "new@test.local", role: "editor", invitedBy: w.authorId, expiresAt: Date.now() + 86_400_000, state: "pending", delivery: "sent" }));
  expect(await send(w, "", { operation: "evidenceLibraries/assistant:changeInvitation", workspaceId: w.own, requestId: "i1", args: { invitationId, cancel: true } }, token)).toEqual(refused);
  // A move acts from the community's own workspace, so moving it out names it too.
  expect(await send(w, "", { operation: "workspaces/move:move", workspaceId: w.own, requestId: "m2", args: { kind: "community", id: libraryId, to: w.own } }, token)).toEqual(refused);
  // An author profile of that workspace, which the person edits, is out of reach too.
  const profileId = await w.t.run(async (ctx) => {
    const made = await ctx.db.insert("authorProfiles", { name: "Ada Author", headline: "", affiliation: "", bio: "", website: "", linkedin: "", orcid: "", openalex: "", workspaceId: w.lab, revision: 1, updatedAt: 1 });
    await ctx.db.insert("itemAccess", { kind: "author", item: made, name: "Ada Author", userId: w.authorId, role: "editor", grantedBy: w.authorId, grantedAt: 1 });
    return made;
  });
  const link = (requestId: string) => send(w, "", { operation: "authors/links:add", workspaceId: w.own, requestId, args: { profileId, authorId: "A5023888391" } }, token);
  const links = () => w.t.run((ctx) => ctx.db.query("authorRecordLinks").collect());
  expect(await link("l1")).toEqual(refused);
  expect(await links()).toHaveLength(0);
  const { id } = await grantOf(w);
  // What is the person's own, wherever it is, needs their own workspace among the connection's.
  const mine = (workspaceId: string) => send(w, "", { operation: "sharing/shared:counts", workspaceId }, token);
  await w.author.mutation(api.access.grants.save, { id, fields: { ...fields(w, ["read", "people", "communities"]), workspaces: [w.lab] } });
  expect((await mine(w.lab)).status).toBe(403);
  await w.author.mutation(api.access.grants.save, { id, fields: { ...fields(w, ["read", "people", "communities"]), workspaces: [w.lab, w.own] } });
  expect((await mine(w.lab)).status).toBe(200);
  await w.author.mutation(api.access.grants.save, { id, fields: { ...fields(w, ["read", "people", "communities"]), workspaces: null } });
  expect((await send(w, "", team, token)).status).toBe(200);
  expect((await link("l2")).status).toBe(200);
  expect(await links()).toHaveLength(1);
});

it("resumes an extraction under no hold only through the action that holds credits", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "extract"]);
  // Started on its page and paused: it holds nothing, and going on charges as it reads.
  const jobId = await w.t.run(async (ctx) => {
    for (const key of ["extraction.enabled", "extraction.start"]) await ctx.db.insert("featureFlags", { key, enabled: true, updatedAt: 1 });
    return await ctx.db.insert("extractionJobs", { userId: w.authorId, sourceType: "history", status: "paused", pausedFromStatus: "extracting", totalPapers: 1, runEpoch: 0, name: "Paused", createdAt: 1, updatedAt: 1 } as never);
  });
  const status = () => w.t.run(async (ctx) => (await ctx.db.get("extractionJobs", jobId))?.status);
  expect((await send(w, "", { operation: "extraction/mutations/resume:resumeExtraction", workspaceId: w.own, requestId: "r1", args: { jobId } }, token)).status).toBe(403);
  // Nor as a bulk change, which answers that none was made.
  expect((await send(w, "", { operation: "run_many", workspaceId: w.own, requestId: "r2", args: { name: "extraction/mutations/resume:resumeExtraction", each: [{ jobId }] } }, token)).status).toBe(409);
  expect(await status()).toBe("paused");
  // The action that spends needs the spend permission, and a figure to hold.
  expect((await send(w, "", { operation: "extraction/start:resume", workspaceId: w.own, requestId: "r3", maxCredits: 100, args: { jobId } }, token)).status).toBe(403);
});

it("counts what a connection's call holds where the hold is taken, and gives back what it didn't spend", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "spend"]);
  const { id: grant } = await grantOf(w);
  const userId = w.authorId;
  const used = async () => (await send(w, "", { operation: "workspaces" }, token)).result.used;
  const accessCall = await w.t.run((ctx) => ctx.db.insert("accessCalls", { grant, workspace: w.own, operation: "research/web:search", maximum: 10 }));
  const hold = (chargeId: string, credits: number) => w.t.mutation(internal.billing.charge.hold, { userId, workspaceId: w.own, chargeId, credits, expiresAt: Date.now() + 60_000, accessCall });
  // More than the call allows holds nothing.
  await expect(hold("over", 11)).rejects.toThrow(/exceed/);
  expect(await w.t.run((ctx) => ctx.db.query("billingHolds").collect())).toEqual([]);
  await hold("search", 10);
  expect(await used()).toBe(10);
  // Settled at what it cost, the rest is the connection's again.
  await w.t.mutation(internal.billing.charge.recordUsage, { userId, workspaceId: w.own, chargeId: "search", credits: 4, kind: "search", description: "Web search", createdAt: Date.now() });
  expect(await used()).toBe(4);
  // A hold given back whole costs the connection nothing.
  await hold("released", 6);
  expect(await used()).toBe(10);
  await w.t.mutation(internal.billing.charge.endHold, { chargeId: "released" });
  expect(await used()).toBe(4);
  // A call that spends says the most it may hold.
  expect((await send(w, "", { operation: "research/web:search", workspaceId: w.own, args: { query: "tutoring" } }, token)).status).toBe(400);
});
