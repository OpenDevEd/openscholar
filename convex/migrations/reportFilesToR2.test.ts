// Report files kept in Convex storage before R2 (#1695) move to R2 and take their originals' place.
import { afterEach, describe, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import { live, R2_TEST, row, setup, stubUploads } from "../reports/reports.test-support";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("report files from Convex storage to R2", () => {
  it("copies each file to R2 in its place, deletes the original, and changes nothing when run again", async () => {
    stubUploads();
    const put: string[] = [];
    vi.stubGlobal("fetch", async (input: string | Request, init: RequestInit = {}) => {
      const request = typeof input === "string" ? new Request(input, init) : input;
      if (request.url.startsWith(R2_TEST) && request.method === "PUT") put.push(new URL(request.url).pathname);
      return new Response(null, { status: request.url.startsWith(R2_TEST) ? 200 : 404 });
    });
    const world = await setup();
    const { key, reportId } = await live(world);
    const [pdf, cover] = await world.t.run(async (ctx) => {
      const files = [await ctx.storage.store(new Blob(["%PDF-1.7 from before"], { type: "application/pdf" })), await ctx.storage.store(new Blob(["jpeg"], { type: "image/jpeg" }))];
      const report = (await ctx.db.get("reports", reportId))!;
      await ctx.db.patch("reports", reportId, { pdf: { ...report.pdf!, file: files[0]!, text: undefined, original: undefined }, cover: { file: files[1]!, at: 1 } });
      await ctx.db.insert("reportFiles", { file: files[0]!, reportId });
      return files;
    });
    expect(await world.t.action(internal.migrations.reportFilesToR2.run, { dryRun: true })).toEqual({ files: 2, bytes: 24, missing: 0 });
    expect(put).toEqual([]);
    expect(await world.t.action(internal.migrations.reportFilesToR2.run, { dryRun: false })).toMatchObject({ files: 2 });
    expect(put).toHaveLength(2);
    const after = await row(world.t, key);
    const kept = await world.t.run(async (ctx) => [ctx.db.normalizeId("storedFiles", after.pdf!.file), ctx.db.normalizeId("storedFiles", after.cover!.file)]);
    expect(kept.every(Boolean)).toBe(true);
    expect(await world.t.run(async (ctx) => [await ctx.db.system.get(pdf!), await ctx.db.system.get(cover!)])).toEqual([null, null]);
    expect(await world.t.run((ctx) => ctx.db.query("reportFiles").withIndex("by_file", (q) => q.eq("file", pdf!)).unique())).toBeNull();
    expect(await world.t.action(internal.migrations.reportFilesToR2.run, { dryRun: false })).toEqual({ files: 0, bytes: 0, missing: 0 });
  });
});
