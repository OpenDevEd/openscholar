// Uploads to R2 (#1695): a file is only its sender's to finish and hand on, it must arrive whole, and what nothing
// takes is swept away. R2 is answered by a fetch stub that holds what it is sent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { UPLOAD_PART_BYTES } from "../../lib/files/limits";
import { R2_TEST, setup, stubUploads } from "../reports/reports.test-support";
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
    await expect(world.author.action(api.files.uploads.start, { purpose: "report-pdf", name: "huge.pdf", contentType: "application/pdf", bytes: 101 * 1024 * 1024 })).rejects.toThrow(/too large/);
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
    const [author, stranger] = await world.t.run(async (ctx) => {
      const user = (clerkId: string) => ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId)).unique();
      return [(await user("author"))!._id, (await user("stranger"))!._id];
    });
    expect(await world.t.run((ctx) => freshUpload(ctx, fileId, author, "report-pdf"))).toMatchObject({ bytes: 2048, state: "kept" });
    expect(await world.t.run((ctx) => freshUpload(ctx, fileId, stranger, "report-pdf"))).toBeNull();
    expect(await world.t.run((ctx) => freshUpload(ctx, fileId, author, "report-cover"))).toBeNull();
  });

  it("sweeps away uploads never finished and files nothing took, and leaves held ones", async () => {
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
      expect(await world.t.mutation(internal.files.uploads.sweep, {})).toBe(2);
      const left = await world.t.run(async (ctx) => (await Promise.all([sending, unheld, kept].map(({ fileId }) => ctx.db.get("storedFiles", fileId)))).map((file) => file?.name ?? null));
      expect(left).toEqual([null, null, "c.pdf"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
