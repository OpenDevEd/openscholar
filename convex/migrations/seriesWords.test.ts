// Checks saved while Openscholar Reports was the one series, as the migration leaves them.
import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { OLD_FIXES, OLD_QUESTIONS } from "../../lib/reports/settings";
import { setup } from "../reports/reports.test-support";

describe("checks saved with advice a shipped check no longer gives", () => {
  it("give today's advice from a new version, the series' and a workspace's own, and a second run changes nothing", async () => {
    const world = await setup();
    const [old, now] = Object.entries(OLD_FIXES).at(-1)!;
    const [asked, asksNow] = Object.entries(OLD_QUESTIONS).at(-1)!;
    await world.t.run(async (ctx) => {
      const row = (await ctx.db.query("reportSettings").first())!;
      const checks = row.checks.map((check) => (check.fix === now ? { ...check, fix: old } : check)).map((check) => (check.question === asksNow ? { ...check, question: asked } : check));
      // The agreement as it read before its fee had a blank, and while only an author could sign it.
      const text = row.agreement.text
        .replace("costs [fee].", "costs the publication fee shown on openscholar.ai when the Work is made live.")
        .replace(/^1\. The author or authors.*$/m, "1. [Name of author(s) or organisation] (the “Author”). Where there are several authors, one of them signs on behalf of all and confirms that they have the others’ agreement; and")
        .replace("a [DOI or DOCiD] is permanent", "a DOI is permanent");
      await ctx.db.patch("reportSettings", row._id, { checks, agreement: { ...row.agreement, text } });
      await ctx.db.patch("reportCheckVersions", (await ctx.db.query("reportCheckVersions").first())!._id, { checks });
    });
    // The lab's own checks start as the series' were then.
    await world.reviewer.mutation(api.reports.settings.follow, { workspace: world.lab, sections: ["checks"], follows: false });
    const read = async (workspace?: Id<"workspaces">) => {
      const { checks, checksVersion } = await world.reviewer.query(api.reports.settings.admin, workspace ? { workspace } : {});
      return { version: checksVersion, advice: checks.map((check) => check.fix) };
    };
    const before = await read();
    expect(before.advice).toContain(old);

    await world.t.mutation(internal.migrations.seriesWords.run, {});
    const [series, lab] = [await read(), await read(world.lab)];
    for (const { advice } of [series, lab]) {
      expect(advice).toContain(now);
      expect(advice).not.toContain(old);
    }
    // The agreement's fee is a blank again, in a new version.
    const agreement = (await world.t.run((ctx) => ctx.db.query("reportSettings").first()))!.agreement;
    expect(agreement.text).toContain("costs [fee].");
    // Its signer signs for the authors, and its clauses name the identifier the report gets.
    expect(agreement.text).toContain("for whom [name of the person signing] signs.");
    expect(agreement.text).not.toContain("[Name of author(s) or organisation]");
    expect(agreement.text).toContain("a [DOI or DOCiD] is permanent");
    expect(agreement.version).toBeGreaterThan(1);
    // A question a shipped check no longer asks is today's too.
    const questions = (await world.t.run((ctx) => ctx.db.query("reportSettings").first()))!.checks.map((check) => check.question);
    expect(questions).toContain(asksNow);
    expect(questions).not.toContain(asked);
    // Each is a version of its own, numbered on from the last there was.
    expect([series.version, lab.version]).toEqual([before.version + 1, before.version + 2]);

    await world.t.mutation(internal.migrations.seriesWords.run, {});
    expect([await read(), await read(world.lab)]).toEqual([series, lab]);
  });
});
