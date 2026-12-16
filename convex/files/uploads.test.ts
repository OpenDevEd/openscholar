// Uploads to R2 (#1695): a file is only its sender's to finish and hand on, it must arrive whole, and what nothing
// takes is swept away. R2 is answered by a fetch stub that holds what it is sent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { REPORT_PDF_BYTES, UPLOAD_PART_BYTES } from "../../lib/files/limits";
import { R2_TEST, details, row, setup, stubUploads } from "../reports/reports.test-support";
import { freshUpload } from "./uploads";

/** What the stub R2 holds, by key, and the parts of uploads under way. */
let held: Map<string, number>;

beforeEach(() => {
  held = new Map();
  stubUploads();
  vi.stubGlobal("fetch", async (input: string | Request, init: RequestInit = {}) => {
    const request = typeof input === "string" ? new Request(input, init) : input;
    const url = new URL(request.url);
    if (!url.href.startsWith(R2_TEST)) return new Response("not here", { status: 404 });
    const key = decodeURIComponent(url.pathname.replace("/uploads/", ""));
    if (request.method === "HEAD") return held.has(key) ? new Response(null, { headers: { "content-length": String(held.get(key)), "content-type": "application/pdf" } }) : new Response(null, { status: 404 });
    if (request.method === "POST" && url.searchParams.has("uploads")) return new Response("<InitiateMultipartUploadResult><UploadId>up-1</UploadId></InitiateMultipartUploadResult>");
    if (request.method === "POST" && url.searchParams.has("uploadId")) {
      held.set(key, Number(url.searchParams.get("size") ?? 0) || held.get(`${key}#parts`) || 0);
      return new Response("<CompleteMultipartUploadResult/>");
    }
    if (request.method === "PUT" && request.headers.get("x-amz-copy-source")) {
      const from = decodeURIComponent(request.headers.get("x-amz-copy-source")!.replace("/uploads/", ""));
      held.set(key, held.get(from)!);
      return new Response("<CopyObjectResult/>");
    }
    if (request.method === "DELETE") return held.delete(key), new Response(null, { status: 204 });
    return new Response("unexpected", { status: 400 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const keyOf = (world: Awaited<ReturnType<typeof setup>>, fileId: Id<"storedFiles">) => world.t.run(async (ctx) => (await ctx.db.get("storedFiles", fileId))!.key);

describe("uploads to R2", () => {
  it("gives one address for a small file and parts for a large one, and refuses one too large or empty", async () => {
    const world = await setup();
    const small = await world.author.action(api.files.uploads.start, { purpose: "report-pdf", name: "report.pdf", contentType: "application/pdf", bytes: 2048 });
    expect(small.url).toMatch(/^https:\/\/r2\.test\/uploads\/report-pdf\/.+\/report\.pdf\?.*X-Amz-Signature=/);
    const large = await world.author.action(api.files.uploads.start, { purpose: "report-supplement", name: "data.zip", contentType: "application/zip", bytes: UPLOAD_PART_BYTES * 2 + 1 });
    expect(large.parts).toHaveLength(3);
    expect(large.partBytes).toBe(UPLOAD_PART_BYTES);
    await expect(world.author.action(api.files.uploads.start, { purpose: "report-pdf", name: "huge.pdf", contentType: "application/pdf", bytes: REPORT_PDF_BYTES + 1 })).rejects.toThrow(/too large/);
    await expect(world.author.action(api.files.uploads.start, { purpose: "report-pdf", name: "empty.pdf", contentType: "application/pdf", bytes: 0 })).rejects.toThrow(/empty/);
  });

  it("is finished only by its sender, once R2 holds all of it, and is then theirs alone to hand on", async () => {
    const world = await setup();
    const { fileId } = await world.author.action(api.files.uploads.start, { purpose: "report-pdf", name: "report.pdf", contentType: "application/pdf", bytes: 2048 });
    // Not arrived yet: R2 holds nothing.
    await expect(world.author.action(api.files.uploads.finish, { fileId })).rejects.toThrow(/didn't arrive whole/);
    held.set(await keyOf(world, fileId), 1000);
    await expect(world.author.action(api.files.uploads.finish, { fileId })).rejects.toThrow(/didn't arrive whole/);
    held.set(await keyOf(world, fileId), 2048);
    await expect(world.stranger.action(api.files.uploads.finish, { fileId })).rejects.toThrow(/isn't one of yours/);
    await world.author.action(api.files.uploads.finish, { fileId });
    // Kept under a key of its own, which no address was signed for; the copy it was sent as goes.
    const sent = [...held.keys()].find((key) => !key.startsWith("kept/"));
    expect(await keyOf(world, fileId)).toBe(`kept/${sent}`);
    await world.t.finishAllScheduledFunctions(() => {});
    expect([...held.keys()]).toEqual([`kept/${sent}`]);
    const [author, stranger] = await world.t.run(async (ctx) => {
      const user = (clerkId: string) => ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId)).unique();
      return [(await user("author"))!._id, (await user("stranger"))!._id];
    });
    expect(await world.t.run((ctx) => freshUpload(ctx, fileId, author, "report-pdf"))).toMatchObject({ bytes: 2048, state: "kept" });
    expect(await world.t.run((ctx) => freshUpload(ctx, fileId, stranger, "report-pdf"))).toBeNull();
    expect(await world.t.run((ctx) => freshUpload(ctx, fileId, author, "report-cover"))).toBeNull();
  });

  it("sweeps away uploads never finished and files nothing took, leaves held ones, and tries a failed delete again", async () => {
    vi.useFakeTimers();
    try {
      const world = await setup();
      const sending = await world.author.action(api.files.uploads.start, { purpose: "report-pdf", name: "a.pdf", contentType: "application/pdf", bytes: 10 });
      const unheld = await world.author.action(api.files.uploads.start, { purpose: "report-pdf", name: "b.pdf", contentType: "application/pdf", bytes: 10 });
      const kept = await world.author.action(api.files.uploads.start, { purpose: "report-pdf", name: "c.pdf", contentType: "application/pdf", bytes: 10 });
      for (const { fileId } of [unheld, kept]) {
        held.set(await keyOf(world, fileId), 10);
        await world.author.action(api.files.uploads.finish, { fileId });
      }
      await world.t.run((ctx) => ctx.db.patch("storedFiles", kept.fileId, { heldBy: "report:r1" }));
      vi.advanceTimersByTime(3 * 24 * 60 * 60 * 1000);
      await world.t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await world.t.mutation(internal.files.uploads.sweep, {})).toBe(2);
      const state = () => world.t.run(async (ctx) => (await Promise.all([sending, unheld, kept].map(({ fileId }) => ctx.db.get("storedFiles", fileId)))).map((file) => file?.state ?? null));
      // Their rows stay until R2 has let the bytes go.
      expect(await state()).toEqual(["dropping", "dropping", "kept"]);
      // R2 refuses the deletes at first: the rows wait, and the sweep tries again an hour on.
      const answer = globalThis.fetch;
      vi.stubGlobal("fetch", async (input: string | Request, init?: RequestInit) => ((typeof input === "string" ? init?.method : input.method) === "DELETE" ? new Response("busy", { status: 503 }) : answer(input, init)));
      await world.t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await state()).toEqual(["dropping", "dropping", "kept"]);
      vi.stubGlobal("fetch", answer);
      vi.advanceTimersByTime(2 * 60 * 60 * 1000);
      expect(await world.t.mutation(internal.files.uploads.sweep, {})).toBe(2);
      await world.t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await state()).toEqual([null, null, "kept"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

it("publishes via the device connection from agreement through upload, checks and free activation", async () => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://openscholar.test");
  try {
    const w = await setup();
    // A free series without model checks. R2 is stubbed above and the PDF
    // reader hands back a fixture. All author calls go through the HTTP API.
    await w.reviewer.mutation(api.reports.settings.update, { prices: { standard: 0 } });
    await w.t.run(async ctx => {
      const settings = await ctx.db.query("reportSettings").unique();
      await ctx.db.patch("reportSettings", settings!._id, { checks: [] });
    });
    const post = async (route: string, args: object, token?: string) => {
      const r = await w.t.fetch("/access" + route, { method: "POST", headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) }, body: JSON.stringify(args) });
      const body = await r.json();
      expect(r.status, route + " " + JSON.stringify(body.error ?? body.message)).toBe(200);
      return body;
    };
    const client = await post("/device", { name: "Journal" });
    await w.author.mutation(api.access.grants.decide, { code: client.user_code, fields: {
      name: "Journal", workspaces: [w.own], permissions: ["read", "prepare", "publish", "sign"],
    } });
    const token = (await post("/token", { device_code: client.device_code })).access_token;
    const call = async (operation: string, args: object = {}) =>
      (await post("", { workspaceId: w.own, operation, args, requestId: crypto.randomUUID() }, token)).result;
    const { agreement } = await call("reports/settings:forAuthors");
    const key = await call("reports/flow:sign", { name: "Ada Author", onBehalfOfAll: true, version: agreement.version, licence: "CC BY 4.0" });
    const read = async () => (await call("reports/flow:get", { key })).report;
    await call("reports/flow:startUpload", { key });
    const name = "report.pdf";
    const { fileId, url } = await call("files/uploads:start", { purpose: "report-pdf", name, contentType: "application/pdf", bytes: 2048 });
    expect(url).toMatch(/^https:\/\/r2\.test\/uploads\//);
    held.set(await keyOf(w, fileId), 2048);
    await call("files/uploads:finish", { fileId });
    expect(await call("reports/flow:attachPdf", { key, file: fileId, name })).toBeNull();
    const { _id: reportId, pdf } = await row(w.t, key);
    await w.t.mutation(internal.reports.readingState.finish, { reportId, at: pdf!.at, pages: 12, metadata: details() });
    const report = await read();
    // Given no details, the checks read the ones kept: a connection that changed one field needn't send every other back.
    expect(await call("reports/flow:saveDetails", { key, pdfAt: report.pdf.at, changes: { keywords: ["Dagbani"] } })).toBe(true);
    await call("reports/checks:run", { key, from: { pdfAt: report.pdf.at }, locale: "en-US" });
    expect((await read()).metadata).toMatchObject({ title: report.metadata.title, keywords: ["Dagbani"] });
    expect(await call("reports/activation:estimate", { key, payWith: "balance" })).toMatchObject({ price: 0, due: 0, checkout: false });
    expect((await read()).stage).toBe("ready");
    vi.stubEnv("AUTUMN_URL", "https://autumn.test");
    vi.stubEnv("AUTUMN_SECRET_KEY", "am_sk_test_fake");
    const billing = vi.fn(async (url: string) => {
      if (url.includes("?type=URL")) return new Response(null, { status: 404 });
      if (url.endsWith("/customers.get_or_create")) return Response.json({ balances: {} });
      if (url.endsWith("/balances.check")) return Response.json({ allowed: true });
      if (url.endsWith("/balances.finalize")) return Response.json({});
      throw new Error("No purchase expected");
    });
    vi.stubGlobal("fetch", billing);
    expect(await call("reports/activation:activate", { key, payWith: "balance", price: 0, expect: 0 })).toEqual({ live: true });
    expect(billing.mock.calls.filter(([url]) => url.startsWith("https://autumn.test/")).map(([url]) => url.split("/").pop())).toEqual(["customers.get_or_create", "balances.check", "balances.finalize"]);
    expect(await read()).toMatchObject({ key, stage: "live" });
  } finally {
    vi.useRealTimers();
  }
});
