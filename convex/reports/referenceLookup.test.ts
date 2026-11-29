import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { details, row, setup, sign } from "./reports.test-support";
import { register } from "./registering";

// The scheduled lookup itself asks doi.org, Crossref and Jev, so it never runs here: the tests give its findings to `save`.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the lookup of a report's references' DOIs", () => {
  it("writes what it finds onto the references still as read, keeps a found DOI from a form made before it, and the registration waits until it is over", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    const file = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.7 a report"], { type: "application/pdf" })));
    expect(await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file, name: "report.pdf" })).toBeNull();
    const { _id: reportId, pdf } = await row(world.t, key);
    // The reading checked the printed DOI; the other three are looked up after it.
    const citations = [{ text: "Barro 1991" }, { text: "Gemmell 1996" }, { text: "Teal 1999", doi: "10.1080/00220389908422614" }, { text: "Teal 2000" }];
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdf!.at, pages: 3, metadata: { ...details(), citations, references: ["10.1080/00220389908422614"] } });
    const detailsRow = () => world.t.run(async (ctx) => (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!);
    const lookup = (await detailsRow()).lookup!;
    expect(lookup).toMatchObject({ total: 3, checked: 0, found: 0 });
    const registeredAt = async (asked = true) => {
      if (asked) await world.t.run(async (ctx) => register(ctx, (await ctx.db.get("reports", reportId))!));
      const jobs = await world.t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((job) => job.name.includes("registrar")));
      return jobs.at(-1)!.scheduledTime;
    };
    expect(await registeredAt()).toBe(lookup.until);

    // While it is looked up, the author corrects the second reference's words and gives the fourth a DOI of their own.
    const corrected = [citations[0]!, { text: "Gemmell, N. (1996)" }, citations[2]!, { text: "Teal 2000", doi: "10.1016/s0304-3878(00)00064-x" }];
    const save = (list: typeof corrected) => world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key, changes: { citations: list, references: list.flatMap((c) => c.doi ?? []) }, pdfAt: pdf!.at });
    await save(corrected);
    const found = [{ text: "Barro 1991", doi: "10.2307/2937943" }, { text: "Gemmell 1996", doi: "10.1111/j.1468-0084.1996.mp58001002.x" }, { text: "Teal 2000", doi: "10.1000/other" }];
    await world.t.mutation(internal.reports.referenceLookup.save, { reportId, at: lookup.at, found, texts: ["Barro 1991", "Gemmell 1996", "Teal 2000"] });
    const expected = [{ text: "Barro 1991", doi: "10.2307/2937943" }, { text: "Gemmell, N. (1996)" }, citations[2], { text: "Teal 2000", doi: "10.1016/s0304-3878(00)00064-x" }];
    expect((await detailsRow()).metadata!.citations).toEqual(expected);
    expect((await detailsRow()).lookup).toMatchObject({ checked: 3, found: 1, checking: [] });
    // The registration that waited for it is sent as it ends.
    expect(await registeredAt(false)).toBe(Date.now());

    // A form whose list was made before that DOI was found sends it without; the DOI stays.
    await save(corrected);
    expect((await detailsRow()).metadata!.citations).toEqual(expected);
    expect((await detailsRow()).metadata!.references).toEqual(["10.2307/2937943", "10.1080/00220389908422614", "10.1016/s0304-3878(00)00064-x"]);

    // Read again from a PDF whose references all print their DOIs, the report has no lookup.
    const { _id: detailsId } = await detailsRow();
    await world.t.run((ctx) => ctx.db.patch("reportDetails", detailsId, { metadata: undefined, lookup: { ...lookup, until: Date.now() + 60_000 } }));
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdf!.at, pages: 3, metadata: { ...details(), citations: [citations[2]!], references: ["10.1080/00220389908422614"] } });
    expect((await detailsRow()).lookup).toBeUndefined();
  });

  it("takes a long list a chunk at a time, queuing the next as one is searched, and ends when time runs out before the last", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    const file = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.7 a report"], { type: "application/pdf" })));
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file, name: "report.pdf" });
    const { _id: reportId, pdf } = await row(world.t, key);
    const citations = Array.from({ length: 20 }, (_, n) => ({ text: `Reference ${n}` }));
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdf!.at, pages: 3, metadata: { ...details(), citations, references: [] } });
    const state = () =>
      world.t.run(async (ctx) => ({
        lookup: (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!.lookup!,
        chunks: await ctx.db.query("reportLookupChunks").collect(),
      }));
    const first = await state();
    expect(first.chunks.map((c) => c.texts.length)).toEqual([9, 9, 2]);

    // The first chunk searched (Crossref answering nothing), the second is queued and the first counted.
    await world.t.mutation(internal.reports.referenceLookup.next, { chunkId: first.chunks[0]!._id, records: null });
    const second = await state();
    expect(second.chunks.map((c) => c.n)).toEqual([1, 2]);
    expect(second.lookup).toMatchObject({ checked: 9, total: 20, checking: first.chunks[1]!.texts });

    // The second searched too late for another: the last isn't looked up and the lookup ends.
    vi.setSystemTime(first.lookup.until - 5_000);
    await world.t.mutation(internal.reports.referenceLookup.next, { chunkId: first.chunks[1]!._id, records: null });
    const last = await state();
    expect(last.chunks).toEqual([]);
    expect(last.lookup).toMatchObject({ checked: 18, total: 18, checking: [], until: Date.now() });

    // Read again with no details kept, its lookup waits in the queue past its end: the chunks it never searched go with it.
    await world.t.run(async (ctx) => ctx.db.patch("reportDetails", (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!._id, { metadata: undefined }));
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdf!.at, pages: 3, metadata: { ...details(), citations, references: [] } });
    const waited = await state();
    expect(waited.chunks).toHaveLength(3);
    vi.setSystemTime(waited.lookup.until + 1);
    await world.t.mutation(internal.reports.referenceLookup.next, { chunkId: waited.chunks[0]!._id, records: null });
    expect((await state()).chunks).toEqual([]);
  });
});
