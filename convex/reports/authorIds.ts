// Each report author's OpenAlex record, found by their ORCID iD, so their name on the report's page opens their card
// and page with their papers and citations. The IDs found are kept beside the authors (`authorIds`), and every write
// of the authors carries them (./authorIdChanges.ts), whatever ID a form sent.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, internalQuery } from "../lib/functions";
import { keptIds, openalexAuthorOf } from "./authorIdChanges";

export const orcidsOf = internalQuery({
  args: { reportId: v.id("reports") },
  returns: v.array(v.string()),
  handler: async (ctx, { reportId }) => {
    const details = await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique();
    return [...new Set(details?.metadata?.authors.flatMap((author) => author.orcid || []) ?? [])];
  },
});

/** Waits before asking OpenAlex again for the iDs it couldn't answer for: one per try after the first. */
const RETRY_MS = [5 * 60_000, 60 * 60_000];

/** Finds each author's OpenAlex ID by their iD. One OpenAlex couldn't answer for keeps the ID it has and is asked again later. */
export const fill = internalAction({
  args: { reportId: v.id("reports"), tries: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, { reportId, tries = 0 }) => {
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
    if (Object.keys(found).length < orcids.length && tries < RETRY_MS.length) await ctx.scheduler.runAfter(RETRY_MS[tries]!, internal.reports.authorIds.fill, { reportId, tries: tries + 1 });
    return null;
  },
});

/**
 * Keeps the IDs found for the iDs the authors have now, and gives the authors them. An iD added since the lookup
 * started has a lookup of its own coming; one OpenAlex couldn't answer for keeps what was kept for it.
 */
export const write = internalMutation({
  args: { reportId: v.id("reports"), found: v.record(v.string(), v.union(v.string(), v.null())) },
  returns: v.null(),
  handler: async (ctx, { reportId, found }) => {
    const details = await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique();
    const metadata = details?.metadata;
    if (!metadata) return null;
    const kept = new Map((details.authorIds ?? []).map(({ orcid, openalexId }) => [orcid, openalexId]));
    const orcids = [...new Set(metadata.authors.flatMap((author) => author.orcid || []))];
    const authorIds = orcids.flatMap((orcid) => (orcid in found ? [{ orcid, openalexId: found[orcid]! }] : kept.has(orcid) ? [{ orcid, openalexId: kept.get(orcid)! }] : []));
    const { authors } = keptIds(authorIds, metadata.authors, metadata.authors);
    const changed = authors.some((author, i) => author !== metadata.authors[i]);
    if (!changed && JSON.stringify(authorIds) === JSON.stringify(details.authorIds ?? [])) return null;
    await ctx.db.patch("reportDetails", details._id, { authorIds, authorIdsAt: Date.now(), metadata: { ...metadata, authors } });
    // A published report's saved copies name its authors with their IDs too (./saved.ts).
    const report = await ctx.db.get("reports", reportId);
    if (changed && report && (report.status === "live" || report.withdrawnAt !== undefined)) await ctx.scheduler.runAfter(0, internal.reports.saved.follow, { reportId });
    return null;
  },
});
