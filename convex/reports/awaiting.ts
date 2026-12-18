// How many reports each of a few named organisations has handed in that aren't live yet, for anyone who asks:
// openscholar.ai's timeline of DOIs shows them as awaiting a DOI (marketing/src/data/doi-activity.snapshot.mjs).
// Only the organisations named here are answered for, and only with a name and counts by day.
import { v } from "convex/values";
import { stageOf, waitsOnSomeone } from "../../lib/reports/report";
import { internal } from "../_generated/api";
import { httpAction } from "../_generated/server";
import { internalQuery } from "../lib/functions";
import { MAX_WORKSPACE_REPORTS } from "./flow";
import { humanReviewOf } from "./settings";

/** The organisations that agreed to be counted in public, by the address of their workspace (`/o/<slug>`). */
export const COUNTED_IN_PUBLIC = ["ebase", "getn"];

const DAY = /^\d{4}-\d{2}-\d{2}/;

/**
 * Those organisations' reports that wait on someone (lib/reports/report.ts `waitsOnSomeone`: with a reviewer, or ready
 * to activate), counted by the UTC day each was last changed. An organisation with none waiting is left out.
 */
export const counts = internalQuery({
  args: {},
  returns: v.object({ organizations: v.array(v.object({ slug: v.string(), name: v.string(), days: v.array(v.object({ day: v.string(), count: v.number() })) })) }),
  handler: async (ctx) => {
    const organizations = [];
    for (const slug of COUNTED_IN_PUBLIC) {
      const organization = await ctx.db.query("organizations").withIndex("by_slug_and_state", (q) => q.eq("slug", slug).eq("state", "active")).unique();
      const workspace = organization && (await ctx.db.query("workspaces").withIndex("by_organizationId", (q) => q.eq("organizationId", organization._id)).unique());
      if (!workspace) continue;
      const humanReview = await humanReviewOf(ctx, workspace._id);
      // Only a report that never went live can wait, and `sign` holds a workspace to MAX_WORKSPACE_REPORTS in all.
      const unlive = await ctx.db.query("reports").withIndex("by_workspaceId_and_activatedAt", (q) => q.eq("workspaceId", workspace._id).eq("activatedAt", undefined)).take(MAX_WORKSPACE_REPORTS);
      const days = new Map<string, number>();
      for (const report of unlive) {
        if (!waitsOnSomeone(stageOf(report, humanReview), report.asked)) continue;
        const day = DAY.exec(new Date(report.updatedAt).toISOString())![0];
        days.set(day, (days.get(day) ?? 0) + 1);
      }
      if (days.size > 0) organizations.push({ slug, name: organization.name, days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, count]) => ({ day, count })) });
    }
    return { organizations };
  },
});

/** `GET /reports/awaiting`, behind the app's /api/reports/awaiting. */
export const awaiting = httpAction(async (ctx) => Response.json(await ctx.runQuery(internal.reports.awaiting.counts, {}), { headers: { "Cache-Control": "public, max-age=300" } }));
