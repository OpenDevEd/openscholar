import { v } from "convex/values";
import { internalMutation } from "../lib/functions";
import { MAX_OWN_WORKSPACES, OLD_FIXES, OLD_QUESTIONS, type Check } from "../../lib/reports/settings";

/** One check with the question and the advice a shipped check had before said as they are now. */
const now = (check: Check): Check => ({ ...check, question: OLD_QUESTIONS[check.question] ?? check.question, ...(check.fix && { fix: OLD_FIXES[check.fix] ?? check.fix }) });
/** The checks with those words as they are now; null when none of them carries any of the old ones. */
const reworded = (checks: Check[]) => (checks.some((check) => OLD_QUESTIONS[check.question] || (check.fix && OLD_FIXES[check.fix])) ? checks.map(now) : null);

/**
 * What a deployment saved while Openscholar Reports was the one series, said so a workspace with a series of its own
 * can use it. Run once per deployment right after its Convex push, then drop this file:
 *   npx convex run migrations/seriesWords:run
 * - The agreement names its series and publisher through `[series]` and `[publisher]` (lib/reports/agreement.ts),
 *   where the saved text names Openscholar Reports in words.
 * - A check's advice that names Openscholar Reports becomes the advice the check ships with now
 *   (lib/reports/settings.ts `OLD_FIXES`), in the series' checks and in each workspace's own.
 * - A check's question a shipped check no longer asks becomes the one it asks now (`OLD_QUESTIONS`): the rights check
 *   called a PDF with no rights statement unclear, and held every report signed where no byline is asked for.
 * Each is saved as a new version. Safe to run again: words that are already these, or were reworded, are left alone.
 */
export const run = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const row = await ctx.db.query("reportSettings").first();
    if (!row) {
      console.log(JSON.stringify({ event: "series-words-migration", agreement: false, checks: 0 }));
      return null;
    }
    const now = Date.now();
    const text = row.agreement.text.replace("single work (Openscholar Reports)", "single work ([series])").replace("in the series Openscholar Reports and", "in the series [series], published by [publisher], and");
    const agreement = text !== row.agreement.text;
    if (agreement) {
      // One more than any version there is, a workspace's own included (reports/settings.ts `nextVersion`).
      const latest = await ctx.db.query("reportAgreementVersions").withIndex("by_version").order("desc").first();
      const version = Math.max(latest?.version ?? 0, row.agreement.version) + 1;
      await ctx.db.insert("reportAgreementVersions", { version, text });
      await ctx.db.patch("reportSettings", row._id, { agreement: { version, text, updatedAt: now }, updatedAt: now });
    }
    // The checks' versions are numbered the same way, across the series and every workspace.
    let version = Math.max((await ctx.db.query("reportCheckVersions").withIndex("by_version").order("desc").first())?.version ?? 0, row.checksVersion);
    let checks = 0;
    const series = reworded(row.checks);
    if (series) {
      version += 1;
      checks += 1;
      await ctx.db.insert("reportCheckVersions", { version, checks: series });
      await ctx.db.patch("reportSettings", row._id, { checks: series, checksVersion: version, updatedAt: now });
    }
    for (const own of await ctx.db.query("workspaceReportSettings").take(MAX_OWN_WORKSPACES)) {
      if (!own.checks) continue;
      const kept = await ctx.db.query("reportCheckVersions").withIndex("by_version", (q) => q.eq("version", own.checks!.version)).unique();
      const theirs = kept && reworded(kept.checks);
      if (!theirs) continue;
      version += 1;
      checks += 1;
      await ctx.db.insert("reportCheckVersions", { version, checks: theirs });
      await ctx.db.patch("workspaceReportSettings", own._id, { checks: { version }, updatedAt: now });
    }
    console.log(JSON.stringify({ event: "series-words-migration", agreement, checks }));
    return null;
  },
});
