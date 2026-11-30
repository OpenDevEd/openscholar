import { v } from "convex/values";
import { internalMutation } from "../lib/functions";

/** When the limits saved before limits kept their own start were set up, for AfEW 2026's Publithon. */
const SET_UP = Date.parse("2026-11-29T00:00:00Z");

/**
 * A limit on the whole time open counts from when it was added (lib/reports/intake.ts `Limit`), not from when new
 * reports were last switched on. This gives the limits saved before that their start. Run once per deployment right
 * after its Convex push, then drop this file:
 *   npx convex run migrations/limitSince:run
 * Safe to run again: a limit with a start keeps it.
 */
export const run = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const row = await ctx.db.query("reportSettings").first();
    const limits = row?.intake?.limits ?? [];
    const missing = limits.filter((limit) => limit.since === undefined).length;
    if (row?.intake && missing) await ctx.db.patch("reportSettings", row._id, { intake: { ...row.intake, limits: limits.map((limit) => ({ ...limit, since: limit.since ?? SET_UP })) }, updatedAt: Date.now() });
    console.log(JSON.stringify({ event: "report-limit-since-migration", changed: missing }));
    return null;
  },
});
