// Each report author's OpenAlex record, found by their ORCID iD, so their name on the report's page opens their card
// and page with their papers and citations. The ID is Openscholar's to keep: whatever a form sends for it is checked
// again, here, whenever a report's authors change, by whichever function changes them.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, internalQuery } from "../lib/functions";
import { openalexAuthorOf, withIds } from "./authorIdChanges";

export const orcidsOf = internalQuery({
  args: { reportId: v.id("reports") },
  returns: v.array(v.string()),
  handler: async (ctx, { reportId }) => {
    const details = await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique();
    return [...new Set(details?.metadata?.authors.flatMap((author) => author.orcid || []) ?? [])];
  },
});

/** Finds each author's OpenAlex ID by their iD. One that can't be asked just now keeps the ID it has. */
export const fill = internalAction({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    const orcids = await ctx.runQuery(internal.reports.authorIds.orcidsOf, { reportId });
    const found = Object.fromEntries(
      (
        await Promise.all(
          orcids.map((orcid) =>
            openalexAuthorOf(orcid).then(
              (id) => [[orcid, id] as const],
              (error) => {
                console.error(JSON.stringify({ event: "report-author-id-failed", reportId, orcid, error: String(error) }));
                return [];
              },
            ),
          ),
        )
      ).flat(),
    );
    await ctx.runMutation(internal.reports.authorIds.write, { reportId, found });
    return null;
  },
});

export const write = internalMutation({
  args: { reportId: v.id("reports"), found: v.record(v.string(), v.union(v.string(), v.null())) },
  returns: v.null(),
  handler: async (ctx, { reportId, found }) => {
    const details = await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique();
    const metadata = details?.metadata;
    if (!metadata) return null;
    // The authors as they are now: one added since the lookup started has a lookup of its own coming.
    const authors = withIds(metadata.authors, found);
    if (authors.every((author, i) => author === metadata.authors[i])) return null;
    await ctx.db.patch("reportDetails", details._id, { metadata: { ...metadata, authors } });
    // A published report's saved copies name its authors with their IDs too (./saved.ts).
    const report = await ctx.db.get("reports", reportId);
    if (report && (report.status === "live" || report.withdrawnAt !== undefined)) await ctx.scheduler.runAfter(0, internal.reports.saved.follow, { reportId });
    return null;
  },
});
