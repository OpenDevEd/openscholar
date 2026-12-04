import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation } from "../lib/functions";

/**
 * Report authors are linked to their OpenAlex record by their ORCID iD since ../reports/authorIds.ts. Details saved
 * before then never had the ID filled in, so their authors showed as names with no record. This asks for each report
 * with an author who has an iD. Run once per deployment, after the functions are deployed:
 *   npx convex run migrations/reportAuthorIds:run
 * Safe to run again: a report whose IDs are already right is left as it is.
 */

/** Rows read in one step: a report's details may hold up to 300 KB three times over, and a step reads at most 16 MiB. */
const ROWS = 5;

export const step = internalMutation({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ asked: v.number(), next: v.union(v.string(), v.null()) }),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("reportDetails").paginate({ cursor, numItems: ROWS });
    let asked = 0;
    for (const row of page.page) {
      if (!row.metadata?.authors.some((author) => author.orcid)) continue;
      await ctx.scheduler.runAfter(0, internal.reports.authorIds.fill, { reportId: row.reportId });
      asked++;
    }
    return { asked, next: page.isDone ? null : page.continueCursor };
  },
});

export const run = internalAction({
  args: {},
  returns: v.object({ asked: v.number() }),
  handler: async (ctx): Promise<{ asked: number }> => {
    let asked = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: { asked: number; next: string | null } = await ctx.runMutation(internal.migrations.reportAuthorIds.step, { cursor });
      asked += page.asked;
      if (page.next === null) break;
      cursor = page.next;
    }
    console.log(JSON.stringify({ event: "report-author-ids-migration", asked }));
    return { asked };
  },
});
