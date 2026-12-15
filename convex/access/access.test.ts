import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { give, paper } from "../screening/reviewers.test-support";
import { setupScreeningWorkpool } from "../screening/workpool.test-support";
import { setup, uploaded, type World } from "../reports/reports.test-support";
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
