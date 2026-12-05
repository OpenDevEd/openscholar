import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import { checked, live, passed, row, setup } from "../reports/reports.test-support";

describe("reports that went live before they kept their ISSN", () => {
  it("get the one their series has now and keep it, and a draft gets none", async () => {
    const world = await setup();
    const published = await live(world);
    // In the organisation, as a plan starts one report a day.
    const draft = await checked(world, [passed("byline"), passed("harm")], world.author, world.lab);
    // As a report read before the field was kept.
    await world.t.run((ctx) => ctx.db.patch("reports", published.reportId, { issn: undefined }));
    await world.reviewer.mutation(api.reports.settings.update, { series: { issn: "2049-3630" } });

    expect(await world.t.action(internal.migrations.reportIssn.run, { dryRun: true })).toBe(1);
    expect((await row(world.t, published.key)).issn).toBeUndefined();
    expect(await world.t.action(internal.migrations.reportIssn.run, { dryRun: false })).toBe(1);
    expect((await row(world.t, published.key)).issn).toBe("2049-3630");
    expect((await row(world.t, draft.key)).issn).toBeUndefined();

    // The series' next ISSN isn't its: a second run finds nothing to do.
    await world.reviewer.mutation(api.reports.settings.update, { series: { issn: "1234-5679" } });
    expect(await world.t.action(internal.migrations.reportIssn.run, { dryRun: false })).toBe(0);
    expect((await row(world.t, published.key)).issn).toBe("2049-3630");
  });
});
