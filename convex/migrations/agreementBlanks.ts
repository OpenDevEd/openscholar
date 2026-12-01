import { v } from "convex/values";
import { internalMutation } from "../lib/functions";

/**
 * The agreement names its series and publisher through `[series]` and `[publisher]`, so a workspace with a series of
 * its own signs for that one (lib/reports/agreement.ts). The text a deployment saved before names Openscholar Reports
 * in words: this saves a new version of it with the blanks. Run once per deployment right after its Convex push, then
 * drop this file:
 *   npx convex run migrations/agreementBlanks:run
 * Safe to run again: a text that has the blanks, or was reworded past them, is left as it is.
 */
export const run = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const row = await ctx.db.query("reportSettings").first();
    const text = row?.agreement.text.replace("single work (Openscholar Reports)", "single work ([series])").replace("in the series Openscholar Reports and", "in the series [series], published by [publisher], and");
    if (!row || !text || text === row.agreement.text) {
      console.log(JSON.stringify({ event: "agreement-blanks-migration", changed: false }));
      return null;
    }
    // One more than any version there is, a workspace's own included (reports/settings.ts `nextVersion`).
    const latest = await ctx.db.query("reportAgreementVersions").withIndex("by_version").order("desc").first();
    const version = Math.max(latest?.version ?? 0, row.agreement.version) + 1;
    await ctx.db.insert("reportAgreementVersions", { version, text });
    await ctx.db.patch("reportSettings", row._id, { agreement: { version, text, updatedAt: Date.now() }, updatedAt: Date.now() });
    console.log(JSON.stringify({ event: "agreement-blanks-migration", changed: true, version }));
    return null;
  },
});
