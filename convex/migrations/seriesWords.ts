import { v } from "convex/values";
import { internalMutation } from "../lib/functions";
import { MAX_OWN_WORKSPACES, OLD_FIXES, OLD_QUESTIONS, type Check } from "../../lib/reports/settings";

/** One check with the question and the advice a shipped check had before said as they are now. */
const asNow = (check: Check): Check => ({ ...check, question: OLD_QUESTIONS[check.question] ?? check.question, ...(check.fix && { fix: OLD_FIXES[check.fix] ?? check.fix }) });
/** The checks with those words as they are now; null when none of them carries any of the old ones. */
const reworded = (checks: Check[]) => (checks.some((check) => OLD_QUESTIONS[check.question] || (check.fix && OLD_FIXES[check.fix])) ? checks.map(asNow) : null);

/**
 * An agreement's text with the blanks the pages fill in (lib/reports/agreement.ts), where the saved text says the
 * same in fixed words. Text an admin reworded there is left as they wrote it.
 */
const blanked = (text: string) =>
  text
    .replace("single work (Openscholar Reports)", "single work ([series])")
    .replace("in the series Openscholar Reports and", "in the series [series], published by [publisher], and")
    // The fee's section is found by its blank, and left out of an agreement signed for nothing.
    .replace("costs the publication fee shown on openscholar.ai when the Work is made live.", "costs [fee].")
    // The line may sit on a last page Openscholar adds, which the upload step offers: the clause said only the cover.
    .replace("[byline] on its cover or first page. Openscholar may add a cover sheet with this information.", "[byline], on its cover or first page or on a last page that Openscholar adds.");

/**
 * What a deployment saved while Openscholar Reports was the one series and every report had a price, said so a
 * workspace with a series of its own, or one that publishes for nothing, can use it. Run once per deployment right
 * after its Convex push, then drop this file:
 *   npx convex run migrations/seriesWords:run
 * - The agreement names its series and publisher through `[series]` and `[publisher]`, its fee through `[fee]`, and
 *   says the byline may sit on a last page Openscholar adds, where the saved text says otherwise in fixed words.
 * - A check's advice that names Openscholar Reports becomes the advice the check ships with now
 *   (lib/reports/settings.ts `OLD_FIXES`).
 * - A check's question a shipped check no longer asks becomes the one it asks now (`OLD_QUESTIONS`): the rights check
 *   called a PDF with no rights statement unclear, and held every report signed where no byline is asked for.
 * The series' own and each workspace's own are each saved as a new version. Safe to run again: words that are already
 * these, or were reworded by an admin, are left alone.
 */
export const run = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const row = await ctx.db.query("reportSettings").first();
    if (!row) {
      console.log(JSON.stringify({ event: "series-words-migration", agreements: 0, checks: 0 }));
      return null;
    }
    const now = Date.now();
    // Versions are numbered across the series and every workspace: one more than any there is (reports/settings.ts `nextVersion`).
    let agreementVersion = Math.max((await ctx.db.query("reportAgreementVersions").withIndex("by_version").order("desc").first())?.version ?? 0, row.agreement.version);
    let checksVersion = Math.max((await ctx.db.query("reportCheckVersions").withIndex("by_version").order("desc").first())?.version ?? 0, row.checksVersion);
    let agreements = 0;
    let checks = 0;
    const text = blanked(row.agreement.text);
    if (text !== row.agreement.text) {
      agreementVersion += 1;
      agreements += 1;
      await ctx.db.insert("reportAgreementVersions", { version: agreementVersion, text });
      await ctx.db.patch("reportSettings", row._id, { agreement: { version: agreementVersion, text, updatedAt: now }, updatedAt: now });
    }
    const series = reworded(row.checks);
    if (series) {
      checksVersion += 1;
      checks += 1;
      await ctx.db.insert("reportCheckVersions", { version: checksVersion, checks: series });
      await ctx.db.patch("reportSettings", row._id, { checks: series, checksVersion, updatedAt: now });
    }
    for (const own of await ctx.db.query("workspaceReportSettings").take(MAX_OWN_WORKSPACES)) {
      if (own.agreement) {
        const kept = await ctx.db.query("reportAgreementVersions").withIndex("by_version", (q) => q.eq("version", own.agreement!.version)).unique();
        const theirs = kept && blanked(kept.text);
        if (theirs && theirs !== kept.text) {
          agreementVersion += 1;
          agreements += 1;
          await ctx.db.insert("reportAgreementVersions", { version: agreementVersion, text: theirs });
          await ctx.db.patch("workspaceReportSettings", own._id, { agreement: { version: agreementVersion, updatedAt: now }, updatedAt: now });
        }
      }
      if (own.checks) {
        const kept = await ctx.db.query("reportCheckVersions").withIndex("by_version", (q) => q.eq("version", own.checks!.version)).unique();
        const theirs = kept && reworded(kept.checks);
        if (theirs) {
          checksVersion += 1;
          checks += 1;
          await ctx.db.insert("reportCheckVersions", { version: checksVersion, checks: theirs });
          await ctx.db.patch("workspaceReportSettings", own._id, { checks: { version: checksVersion }, updatedAt: now });
        }
      }
    }
    console.log(JSON.stringify({ event: "series-words-migration", agreements, checks }));
    return null;
  },
});
