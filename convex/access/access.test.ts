import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { changePapersSchema } from "../assistant/paperChanges";
import { give, paper } from "../screening/reviewers.test-support";
import { setupScreeningWorkpool } from "../screening/workpool.test-support";
import { checked, passed, row, setup, stubUploads, uploaded, type World } from "../reports/reports.test-support";
import { installFakeAutumn, seedCreditsForTest } from "../billing/billing.test-support";
import { sha256Of } from "../files/sent.test-support";
import { offered, permissionIds, permissions } from "../../lib/agent-access";
import { administers, operations } from "../../lib/access-operations";
import { ensureWorkspace } from "../workspaces/create";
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
/** A file sent as a connection sends it: said to files/uploads:start by its checksum, then its bytes put where the address given would put them. */
async function upload(w: World, token: string, purpose: string, file: Blob) {
  const started = await send(w, "", { workspaceId: w.own, requestId: crypto.randomUUID(), operation: "files/uploads:start", args: { purpose, name: "file", contentType: file.type || "application/octet-stream", bytes: file.size, sha256: await sha256Of(file) } }, token);
  expect(started).toMatchObject({ status: 200, result: { post: expect.any(String) } });
  return await w.t.run((ctx) => ctx.storage.store(file));
}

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
  // Sent by a connection, the PDF has nobody to email that its details are ready: no page was open to be found closed.
  const kept = () => w.t.run(ctx => ctx.db.query("reports").withIndex("by_key", q => q.eq("key", first.result)).unique());
  expect((await kept())?.pdf).toMatchObject({ name: "report.pdf" });
  expect((await kept())?.pdf).not.toHaveProperty("by");
  expect((await send(w, "", { workspaceId: w.own, operation: "reports/activation:activate", requestId: "pay", args: { key: first.result, price: 10, payWith: "card", expect: 10 } }, token)).status).toBe(403);
  // How a report's payment stands, with the page it waits on, is for a connection that may publish.
  expect((await send(w, "", { workspaceId: w.own, operation: "reports/activation:terms", args: { key: first.result } }, token)).status).toBe(403);
  // What publishing takes says whether a report can be started now, read on the server's clock.
  expect((await send(w, "", { workspaceId: w.own, operation: "reports/settings:forAuthors", args: {} }, token)).result.taking).toEqual({ open: true, until: null });
  // A draft is given up through the connection that may prepare it, as on its page.
  expect(await send(w, "", { workspaceId: w.own, requestId: "discard", operation: "reports/flow:discard", args: { key: first.result } }, token)).toMatchObject({ status: 200, result: null });
  expect(await kept()).toBeNull();
});

it("starts an upload under the permission of what the file is for", async () => {
  const w = await setup();
  const token = await issue(w, ["read", "screen"]);
  const sha256 = "ab".repeat(32);
  const start = (purpose: string, bytes = 100, said: object = { sha256 }) => send(w, "", { workspaceId: w.own, requestId: crypto.randomUUID(), operation: "files/uploads:start", args: { purpose, name: "paper.pdf", contentType: "application/pdf", bytes, ...said } }, token);
  // A screening's PDF goes up in one POST to the address given, under the screen permission alone.
  expect(await start("screening-pdf")).toMatchObject({ status: 200, result: { post: expect.stringMatching(/^https?:/) } });
  // Its checksum is said before any address is given: the file is taken later only as the bytes said here.
  expect(await start("screening-pdf", 100, {})).toMatchObject({ status: 400, message: expect.stringContaining("sha256") });
  expect(await start("screening-pdf", 100, { sha256: "not a checksum" })).toMatchObject({ status: 400, message: expect.stringContaining("sha256") });
  // A report's file is for a connection that may prepare one, and a community's for one that may set communities up.
  expect((await start("report-pdf")).status).toBe(403);
  expect((await start("community-file")).status).toBe(403);
  // A purpose that isn't one is told the ones there are, and a file over its purpose's size holds no address.
  expect(await start("holiday-photo")).toMatchObject({ status: 400, message: expect.stringContaining("screening-pdf") });
  expect((await start("screening-file", 6 * 1024 * 1024)).status).toBe(400);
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

it("changes a running screening through a connection, and holds what its models then read to the call that changed it", async () => {
  const w = await setup();
  setupScreeningWorkpool(w.t);
  const [token, unpaid] = [await issue(w, ["read", "screen", "spend"]), await issue(w, ["read", "screen"])];
  const workspaceId = w.own;
  const call = (operation: string, args: object, maxCredits?: number, as = token) => send(w, "", { operation, workspaceId, requestId: crypto.randomUUID(), args, maxCredits }, as);
  const criteria = [{ text: "A trial", must: true }];
  const { result: { jobId } } = await call("screening/screenings:create", { name: "Tutoring", criteria, people: [w.authorId], models: [], sources: [], rule: { each: 1, settle: "one", blind: "after" }, saveTo: { kind: "none" } });
  const job = () => w.t.run(ctx => ctx.db.get("screeningJobs", jobId));
  // With no models nothing is read, so no change to it takes a ceiling.
  expect((await call("screening/screenings:rename", { jobId, name: "Tutoring trials" })).status).toBe(200);
  expect((await call("screening/settings:save", { jobId, change: { living: "week" } })).status).toBe(200);
  expect(await job()).toMatchObject({ name: "Tutoring trials", living: { every: "week" } });
  expect((await job())!.accessCall).toBeUndefined();

  await w.t.run(ctx => ctx.db.insert("models", { provider: "openrouter", modelId: "test/reasons", name: "Reasons", inputModalities: ["text"], outputModalities: ["text"], inputPricePerMillion: 1, outputPricePerMillion: 5, costMarkup: 1, contextLength: 200_000, supportedParameters: ["structured_outputs"], isServed: true, sortOrder: 0, syncedAt: 1, createdAt: 1, updatedAt: 1 }));
  const model = { model: "test/reasons" };
  // A model reads: the call that adds it says how much, and needs the permission to spend.
  expect(await call("screening/reviewers:add", { jobId, model })).toMatchObject({ status: 400, message: expect.stringContaining("maxCredits") });
  expect((await call("screening/reviewers:add", { jobId, model }, 50, unpaid)).status).toBe(403);
  expect((await call("screening/reviewers:candidates", { paginationOpts: { numItems: 5, cursor: null } }, undefined, unpaid)).result.page).toMatchObject([{ id: w.authorId }]);
  expect((await call("screening/reviewers:add", { jobId, model }, 50)).status).toBe(200);
  const adding = (await job())!.accessCall!;
  expect(await w.t.run(ctx => ctx.db.get("accessCalls", adding))).toMatchObject({ operation: "screening/reviewers:add", maximum: 50 });

  // What gives the model nothing to read leaves the payer be. An added criterion is read on every open paper, by a new ceiling.
  expect((await call("screening/settings:save", { jobId, change: { name: "Trials of tutoring" } }, undefined, unpaid)).status).toBe(200);
  expect((await job())!.accessCall).toBe(adding);
  const kept = (await job())!.criteria!.map(({ key, text, must }) => ({ key, text, must }));
  const more = { jobId, change: { criteria: [...kept, { text: "In a school", must: false }] } };
  expect(await call("screening/settings:checkChange", more)).toMatchObject({ status: 200, result: null });
  expect(await call("screening/settings:save", more)).toMatchObject({ status: 400, message: expect.stringContaining("maxCredits") });
  expect((await job())!.criteria).toHaveLength(1);
  expect((await call("screening/settings:save", more, 80)).status).toBe(200);
  const saving = (await job())!.accessCall!;
  expect(saving).not.toBe(adding);
  expect((await job())!.criteria).toHaveLength(2);
  // The readings are held to the call that pays now, and go on under it once the connection is revoked.
  await w.t.mutation(internal.access.calls.reserve, { call: saving, amount: 80 });
  await expect(w.t.mutation(internal.access.calls.reserve, { call: saving, amount: 1 })).rejects.toThrow(/exceed/);
  // A criterion reworded is read again where a model was reading it: the save that rewords one says how much too, and nothing changes until it does.
  const [first, second] = (await job())!.criteria!.map(({ key, text, must }) => ({ key, text, must }));
  const reworded = { jobId, change: { criteria: [{ ...first, text: "A randomised trial" }, second] } };
  expect(await call("screening/settings:save", reworded)).toMatchObject({ status: 400, message: expect.stringContaining("maxCredits") });
  expect((await job())!.criteria![0].text).toBe("A trial");
  expect((await job())!.accessCall).toBe(saving);
  expect((await call("screening/settings:save", reworded, 30)).status).toBe(200);
  expect((await job())!.criteria![0].text).toBe("A randomised trial");
  expect(await w.t.run(async ctx => ctx.db.get("accessCalls", (await ctx.db.get("screeningJobs", jobId))!.accessCall!))).toMatchObject({ operation: "screening/settings:save", maximum: 30 });
  // The same list sent again rewords nothing, and takes no ceiling.
  expect((await call("screening/settings:save", reworded, undefined, unpaid)).status).toBe(200);
  // A person's own save that adds a model has the workspace pay as it reads.
  await w.author.mutation(api.screening.reviewers.remove, { workspaceId, jobId, reviewerId: (await w.t.run(async ctx => (await ctx.db.query("screeningReviewers").withIndex("by_job", q => q.eq("jobId", jobId)).collect()).find(one => one.kind === "model")))!._id });
  await w.author.mutation(api.screening.settings.save, { workspaceId, jobId, change: { addModels: [model] } });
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

it("extracts from PDFs a connection sent only under a figure that covers them", async () => {
  installFakeAutumn();
  const w = await setup();
  const token = await issue(w, ["read", "extract", "spend"]);
  await w.t.run(async (ctx) => {
    for (const key of ["extraction.enabled", "extraction.start"]) await ctx.db.insert("featureFlags", { key, enabled: true, updatedAt: 1 });
    await seedCreditsForTest(ctx, { userId: w.authorId, free: 10_000 });
  });
  const file = await upload(w, token, "extraction-pdf", new Blob(["%PDF-1.7"], { type: "application/pdf" }));
  const extract = (requestId: string, maxCredits: number, files: Array<{ file: string; title: string }>) =>
    send(w, "", { operation: "extraction/start:extractFiles", workspaceId: w.own, requestId, maxCredits, args: { name: "Sample sizes", files, questions: [{ question: "What was the sample size?", type: "number" }] } }, token);
  const used = async () => (await send(w, "", { operation: "workspaces" }, token)).result.used;

  // What the PDFs may cost is worked out before anything starts: a figure below it starts nothing and holds nothing.
  const refused = await extract("low", 1, [{ file, title: "Tutoring at scale" }]);
  expect(refused).toMatchObject({ status: 409, message: expect.stringMatching(/holds up to \d+ credits/) });
  const figure = Number(refused.message.match(/holds up to (\d+)/)![1]);
  expect(await w.t.run((ctx) => ctx.db.query("extractionJobs").collect())).toEqual([]);
  expect(await used()).toBe(0);
  expect(await extract("none", 1_000, [])).toMatchObject({ status: 400 });
  // An ID alone is no file of theirs: a stored file this person never said they would send is told so, by the purpose to send it under, and nothing starts.
  const unsaid = await w.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.4"], { type: "application/pdf" })));
  expect(await extract("unsaid", 1_000, [{ file: unsaid, title: "Someone else's" }])).toMatchObject({ status: 400, error: "NOT_FOUND", message: expect.stringContaining("extraction-pdf") });
  expect(await w.t.run((ctx) => ctx.db.query("extractionJobs").collect())).toEqual([]);
  expect(await w.t.run((ctx) => ctx.storage.getUrl(unsaid))).not.toBeNull();

  // Under a figure that covers them the job starts over the files sent, holding what was worked out, counted against the connection.
  const started = await extract("high", 1_000, [{ file, title: "Tutoring at scale" }]);
  expect(started).toMatchObject({ status: 200, result: { jobId: expect.any(String) } });
  const [job] = await w.t.run((ctx) => ctx.db.query("extractionJobs").collect());
  expect(job).toMatchObject({ name: "Sample sizes", usePdfs: true, expectedPapers: 1 });
  expect(await used()).toBe(figure);
});

it("takes a file as a screening's source from a connection only where that person sent it", async () => {
  const w = await setup();
  setupScreeningWorkpool(w.t);
  const token = await issue(w, ["read", "screen"]);
  const call = (operation: string, args: object) => send(w, "", { operation, workspaceId: w.own, requestId: crypto.randomUUID(), args }, token);
  const sync = (set: object, draft?: string) => call("screening/screenings:sync", { ...(draft && { draft }), sources: [{ name: "Records", set }] });
  const drafts = () => w.t.run((ctx) => ctx.db.query("screeningJobs").collect());
  const table = () => new Blob(["title\nTutoring at scale"], { type: "text/csv" });

  // A stored file named by its ID alone, which this person never said they would send, is no source of theirs: nothing is made, and it isn't read.
  const unsaid = await w.t.run((ctx) => ctx.storage.store(table()));
  expect(await sync({ kind: "upload", file: unsaid })).toMatchObject({ status: 400, error: "NOT_FOUND", message: expect.stringContaining("screening-file") });
  expect(await call("screening/held:look", { file: unsaid })).toMatchObject({ status: 400, error: "NOT_FOUND" });
  expect(await call("screening/files:add", { batch: "a batch of this test's own", files: [{ file: unsaid, name: "paper.pdf", bytes: 20 }] })).toMatchObject({ status: 400, error: "NOT_FOUND", message: expect.stringContaining("screening-pdf") });
  expect(await drafts()).toEqual([]);

  // The same bytes sent by the connection are a source, and so is the list of DOIs it had kept, which the server made for it.
  const sent = await upload(w, token, "screening-file", table());
  const made = await sync({ kind: "upload", file: sent });
  expect(made).toMatchObject({ status: 200, result: { jobId: expect.any(String) } });
  const { result: list } = await call("screening/held:keepDois", { dois: ["10.1000/one", "https://doi.org/10.1000/two"] });
  expect(list).toMatchObject({ dois: 2 });
  expect(await sync({ kind: "dois", file: list.file })).toMatchObject({ status: 200 });
  // A file a screening of the workspace reads already is named again freely, as on the page: here the one sent, a day later and more.
  vi.setSystemTime(Date.now() + 2 * 86_400_000);
  await w.t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await w.t.run((ctx) => ctx.db.query("sentFiles").collect())).toEqual([]);
  expect(await sync({ kind: "upload", file: sent })).toMatchObject({ status: 200 });
  // What was said has gone by then: a file sent that long ago and used nowhere would be sent again.
  const late = await w.t.run((ctx) => ctx.storage.store(new Blob(["title\nAnother"], { type: "text/csv" })));
  expect(await sync({ kind: "upload", file: late })).toMatchObject({ status: 400, error: "NOT_FOUND" });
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

it("keeps site administration to Openscholar's admins, and to anyone else its actions are names no action has", async () => {
  const w = await setup({ humanReview: true });
  const report = await checked(w, [passed("byline"), passed("harm")]);
  const site = new Set([...operations].filter(([, entry]) => administers(entry)).map(([name]) => name));
  expect(site.has("reports/review:decide") && site.has("admins/mutations:addUser")).toBe(true);
  type Found = { actions?: Array<{ name: string }>; more?: string[]; index?: Array<{ name: string }>; unknown?: string[] };
  const ofSite = (found: Found) => [...(found.actions ?? []), ...(found.index ?? [])].map((action) => action.name).concat(found.more ?? []).filter((name) => site.has(name));

  // Someone who isn't an admin, with every permission they are offered. The one for site administration isn't theirs to give.
  const token = await issue(w, offered(permissionIds, false));
  await expect(issue(w, ["read", "admin"])).rejects.toThrow("Choose permissions");
  const { id } = (await w.author.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page[0];
  await expect(w.author.mutation(api.access.grants.save, { id, fields: fields(w, ["read", "admin"]) })).rejects.toThrow("Choose permissions");
  for (const args of [{}, { missing: true }, { keywords: "reviewer approve decline report admins models", missing: true }]) {
    const found = await send(w, "", { operation: "find", args }, token);
    expect(found.status).toBe(200);
    expect(ofSite(found.result)).toEqual([]);
  }
  expect((await send(w, "", { operation: "find", args: { names: ["reports/review:decide"] } }, token)).result).toEqual({ actions: [], unknown: ["reports/review:decide"] });
  const told = (await send(w, "", { operation: "brief" }, token)).result.brief;
  expect(told).not.toContain("Administering Openscholar");
  expect(told).not.toContain(permissions.admin);
  // Naming one is answered as naming nothing is, word for word, whatever else the call holds: its answer never says the action exists.
  const answered = async (name: string, body: (name: string) => object) => {
    const { status, message } = await send(w, "", body(name), token);
    return { status, message: String(message).replaceAll(name, "<name>") };
  };
  const ways: Array<(name: string) => object> = [
    (operation) => ({ operation }),
    (operation) => ({ operation, workspaceId: w.own, requestId: "r1", args: { key: report.key, decision: "approve", seenPdfAt: report.pdfAt } }),
    (name) => ({ operation: "run_many", workspaceId: w.own, requestId: "r2", args: { name } }),
    (name) => ({ operation: "run_many", workspaceId: w.own, requestId: "r3", args: { name, each: [{ key: report.key, decision: "approve" }] } }),
  ];
  for (const way of ways) {
    const hidden = await answered("reports/review:decide", way);
    expect(hidden).toEqual(await answered("reports/review:nope", way));
    expect(hidden.status).toBe(400);
  }
  expect((await row(w.t, report.key)).approved).toBeUndefined();
  // The catalogue anyone reads holds none of it.
  const open = async (query = "") => (await (await w.t.fetch("/access/actions" + query)).json()) as Found;
  expect((await open()).index!.length).toBeGreaterThan(50);
  expect(ofSite(await open())).toEqual([]);
  expect(await open("?names=reports/review:decide")).toEqual({ actions: [], unknown: ["reports/review:decide"] });
  expect(ofSite(await open("?keywords=reviewer approve decline report admins models"))).toEqual([]);

  // An admin, in a workspace of their own that the report isn't in.
  const own = await w.t.run(async (ctx) => ensureWorkspace(ctx, { kind: "personal", userId: (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", "reviewer")).unique())!._id }));
  const connect = (name: string, held: Scope["permissions"]) => w.reviewer.action(api.access.keys.issue, { request: { fields: { name, permissions: held, workspaces: [own] }, days: 30 } });
  const page = (key: string) => send(w, "", { operation: "reports/review:page", workspaceId: own, args: { page: 1, show: "review" } }, key);
  // Without the permission it is theirs to switch on: refused by the permission's name, with the link that does it.
  const plain = await connect("Plain", ["read"]);
  expect(await page(plain)).toMatchObject({ status: 403, message: expect.stringMatching(/\/settings\/connections\?connection=\w+&allow=admin/) });
  expect((await send(w, "", { operation: "find", args: { names: ["reports/review:decide"] } }, plain)).result.actions[0]).toMatchObject({ name: "reports/review:decide", missing: [permissions.admin] });
  // Its brief says the permission is theirs to switch on, with the same link, and holds nothing of what it would open.
  const offer = (await send(w, "", { operation: "brief" }, plain)).result.brief;
  expect(offer).not.toContain("Administering Openscholar");
  expect(offer).toContain(permissions.admin);
  expect(offer).toMatch(/\/settings\/connections\?connection=\w+&allow=admin/);
  // With it, the connection reviews every workspace's reports, whichever workspaces it was given.
  const reviewing = await connect("Reviewing", ["read", "admin"]);
  const brief = (await send(w, "", { operation: "brief" }, reviewing)).result.brief;
  expect(brief).toContain("Administering Openscholar");
  expect(brief).not.toMatch(/allow=admin/);
  expect(ofSite((await send(w, "", { operation: "find" }, reviewing)).result).sort()).toEqual([...site].sort());
  expect((await page(reviewing)).result.rows.map((one: { key: string }) => one.key)).toEqual([report.key]);
  // A reviewer sends a report's file under this permission, with no Prepare reports: the admin without it can't, and a file for anything else takes its own permission still.
  stubUploads();
  const start = (key: string, purpose: string) => send(w, "", { workspaceId: own, requestId: crypto.randomUUID(), operation: "files/uploads:start", args: { purpose, name: "report.pdf", contentType: "application/pdf", bytes: 100, sha256: "ab".repeat(32) } }, key);
  expect(await start(reviewing, "report-pdf")).toMatchObject({ status: 200, result: { fileId: expect.any(String), url: expect.stringMatching(/^https?:/) } });
  expect((await start(plain, "report-pdf")).status).toBe(403);
  expect((await start(reviewing, "screening-pdf")).status).toBe(403);
  const declined = await send(w, "", { operation: "reports/review:decide", workspaceId: own, requestId: "d1", args: { key: report.key, decision: "decline", note: "Not a report", seenPdfAt: report.pdfAt } }, reviewing);
  expect(declined).toMatchObject({ status: 200 });
  expect(await row(w.t, report.key)).toMatchObject({ status: "declined", note: "Not a report" });

  // Taken off the admin list, their connection has it no more, whatever it was given.
  await w.t.run(async (ctx) => {
    for (const admin of await ctx.db.query("admins").take(10)) await ctx.db.delete("admins", admin._id);
  });
  expect(await page(reviewing)).toMatchObject({ status: 400, message: expect.stringContaining("No action is named reports/review:page") });
  expect((await send(w, "", { operation: "brief" }, reviewing)).result.brief).not.toContain("Administering Openscholar");
  expect(ofSite((await send(w, "", { operation: "find", args: { missing: true } }, reviewing)).result)).toEqual([]);
  const kept = (await w.reviewer.query(api.access.grants.list, { paginationOpts: { numItems: 100, cursor: null } })).page.find((grant) => grant.name === "Reviewing")!;
  expect(kept.permissions).toEqual(["read"]);
});
