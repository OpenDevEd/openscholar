import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation } from "../lib/functions";
import { reportSettings, seriesReader } from "../reports/settings";

/**
 * Gives each report that went live before reports kept their ISSN (`issn`) the one its series has now, empty for none,
 * which is what its page and its registrations show today. From then on an ISSN the series gets never reaches it. Run
 * once per deployment right after its Convex push, and before any series is given an ISSN, first with `dryRun` for
 * the count:
 *   npx convex run migrations/reportIssn:run '{"dryRun":true}'
 *   npx convex run migrations/reportIssn:run '{"dryRun":false}'
 * Safe to run again: a report that keeps one is left alone, and so is one that never went live.
 */
export const run = internalAction({
  args: { dryRun: v.boolean() },
  returns: v.number(),
  handler: async (ctx, { dryRun }): Promise<number> => {
    let kept = 0;
    let cursor: string | null = null;
    for (;;) {
      const read: { kept: number; next: string | null } = await ctx.runMutation(internal.migrations.reportIssn.page, { cursor, dryRun });
      kept += read.kept;
      if (read.next === null) break;
      cursor = read.next;
    }
    console.log(JSON.stringify({ event: "report-issn", dryRun, kept }));
    return kept;
  },
});

/** One page of reports: each that went live and keeps no ISSN gets its series' as it is now. Its `updatedAt` stays, since nothing it shows changes. */
export const page = internalMutation({
  args: { cursor: v.union(v.string(), v.null()), dryRun: v.boolean() },
  returns: v.object({ kept: v.number(), next: v.union(v.string(), v.null()) }),
  handler: async (ctx, { cursor, dryRun }) => {
    const seriesOf = seriesReader(ctx, (await reportSettings(ctx)).series);
    const read = await ctx.db.query("reports").paginate({ cursor, numItems: 100 });
    let kept = 0;
    for (const report of read.page) {
      if (report.activatedAt === undefined || report.issn !== undefined) continue;
      kept++;
      if (!dryRun) await ctx.db.patch("reports", report._id, { issn: (await seriesOf(report)).issn });
    }
    return { kept, next: read.isDone ? null : read.continueCursor };
  },
});
