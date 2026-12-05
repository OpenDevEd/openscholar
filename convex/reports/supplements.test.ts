// A report's supplements (#1697): an uploaded file is the report's once details naming it are saved, by whoever
// uploaded it moments ago; one taken out of a draft goes; one a live report carried stays listed, removed, once its
// changes go live, and its file goes with it. Its file is given out while the report's readers get its files.
import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import type { Supplement } from "../../lib/reports/report";
import { activate, atDetails, details, fileRow, live, passed, refused, row, setReview, setup, uploaded, type World } from "./reports.test-support";

const dataFile = (world: World, by = world.author) => uploaded(world, { by, bytes: 500, purpose: "report-supplement", contentType: "text/csv" });
const named = (id: string, file: string): Supplement => ({ id, title: "Survey data", description: "Household survey, 2025", file: { id: file, name: "survey.csv", bytes: 1, type: "image/png" } });
const supplementsOf = (world: World, reportId: Awaited<ReturnType<typeof atDetails>>["reportId"]) => world.t.run(async (ctx) => (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!.metadata!.supplements);

describe("a report's supplements", () => {
  it("are the report's once saved by whoever uploaded them, as uploaded, and go when taken out of a draft", async () => {
    const world = await setup();
    const { key, reportId, pdfAt } = await atDetails(world);
    const save = (supplements: Supplement[]) => world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key, pdfAt, changes: { supplements } });
    // Someone else's upload is never taken, whatever id is sent.
    await expect(save([named("s1", await dataFile(world, world.stranger))])).rejects.toMatchObject(refused("CONFLICT"));
    const file = await dataFile(world);
    await save([named("s1", file)]);
    // Its size and type are the upload's, not what the form sent.
    expect(await supplementsOf(world, reportId)).toEqual([{ ...named("s1", file), file: { id: file, name: "survey.csv", bytes: 500, type: "text/csv" } }]);
    expect(await fileRow(world, file)).toMatchObject({ heldBy: `report:${reportId}` });
    await save([]);
    expect(await fileRow(world, file)).toBeNull();
  });

  it("are given out while the report's files are, and one a live report's changes leave out stays listed, removed, its file gone", async () => {
    const world = await setup();
    const { key, reportId, pdfAt } = await atDetails(world);
    const file = await dataFile(world);
    await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key, pdfAt, changes: { supplements: [named("s1", file)] } });
    const checked = { ...details(), supplements: await supplementsOf(world, reportId) };
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: checked, runId: "run-1", from: { pdfAt } });
    await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "run-1", results: [passed("byline"), passed("harm")], version: 1 });
    await activate(world, key);
    expect(await world.t.query(internal.reports.paper.supplementFile, { key, id: "s1", out: true })).toMatchObject({ file, name: "survey.csv", type: "text/csv" });
    // Corrected without it: it goes live listed, removed, and its file is no longer the report's or anyone's.
    const since = (await row(world.t, key)).activatedAt!;
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: { ...checked, supplements: [] }, runId: "run-2", from: { changesSince: since } });
    await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "run-2", results: [passed("byline"), passed("harm")], version: 1, metadata: { ...checked, supplements: [] } });
    expect(await supplementsOf(world, reportId)).toEqual([{ ...checked.supplements![0]!, removedAt: expect.any(Number) }]);
    expect(await fileRow(world, file)).toBeNull();
    expect(await world.t.query(internal.reports.paper.supplementFile, { key, id: "s1", out: true })).toBeNull();
  });

  it("wait for a reviewer as they were uploaded, whatever the run was sent, and the files of changes replaced go", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await setReview(world, true);
    const correctionOf = () => world.t.run(async (ctx) => (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!.correction);
    const send = async (runId: string, supplements: Supplement[]) => {
      const since = (await correctionOf())?.at ?? (await row(world.t, key)).activatedAt!;
      const metadata = { ...details(), supplements };
      await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata, runId, from: { changesSince: since } });
      // The run hands back what it was sent: a file said to be one byte of picture.
      await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId, results: [passed("byline"), passed("harm")], version: 1, metadata });
    };
    const first = await dataFile(world);
    await send("run-1", [named("s1", first)]);
    expect((await correctionOf())!.metadata.supplements).toEqual([{ ...named("s1", first), file: { id: first, name: "survey.csv", bytes: 500, type: "text/csv" } }]);
    const second = await dataFile(world);
    await send("run-2", [named("s2", second)]);
    expect(await fileRow(world, first)).toBeNull();
    expect(await fileRow(world, second)).toMatchObject({ heldBy: `report:${reportId}` });
  });
});
