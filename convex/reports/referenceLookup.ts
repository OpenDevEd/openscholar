// The DOIs of the references read from a report's PDF that print none, looked up once the reading has saved its
// details (./readingState.ts `finish`), so the details show at once and fill in as DOIs are found (./references.ts).
// Each chunk's DOIs go onto the references still as read: one the author edited or removed meanwhile stays as they left
// it. The report's registration waits for the lookup (./registering.ts).
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx } from "../lib/functions";
import type { Reference } from "../../lib/reports/report";
import { lookUpDois } from "./references";
import { register } from "./registering";

/** The longest a lookup goes on: a list of a few hundred references gets this far. */
const LOOKUP_MS = 4 * 60_000;

/** Starts looking up the DOIs of the references a reading just saved that print none. A lookup started before for the report stops. */
export async function startLookup(ctx: MutationCtx, detailsId: Id<"reportDetails">, reportId: Id<"reports">, citations: Reference[]) {
  const texts = citations.flatMap((c) => (c.doi || !c.text.trim() ? [] : [c.text]));
  // With none to look up, a lookup of the details these replace is over too: its progress isn't theirs.
  if (!texts.length) return void (await ctx.db.patch("reportDetails", detailsId, { lookup: undefined }));
  const at = Date.now();
  await ctx.db.patch("reportDetails", detailsId, { lookup: { at, until: at + LOOKUP_MS, total: texts.length, checked: 0, found: 0, checking: [] } });
  // The references as read go with it: one the author changes before it starts is theirs, not looked up.
  await ctx.scheduler.runAfter(0, internal.reports.referenceLookup.run, { reportId, at, texts });
}

/** The report's own DOI and when the lookup must end; null once another lookup took this one's place. */
export const begin = internalQuery({
  args: { reportId: v.id("reports"), at: v.number() },
  returns: v.union(v.null(), v.object({ doi: v.string(), until: v.number() })),
  handler: async (ctx, { reportId, at }) => {
    const report = await ctx.db.get("reports", reportId);
    const lookup = (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())?.lookup;
    return report && lookup?.at === at ? { doi: report.doi, until: lookup.until } : null;
  },
});

/**
 * Writes a chunk's DOIs onto the report's references and says how far the lookup got. A DOI goes only onto a reference
 * still as it was read: the same words and no DOI. Nothing is written past the lookup's end, which a registration
 * waiting for it is sent at. Answers whether the lookup goes on.
 */
export const save = internalMutation({
  args: { reportId: v.id("reports"), at: v.number(), found: v.array(v.object({ text: v.string(), doi: v.string() })), checked: v.number(), checking: v.array(v.string()), done: v.optional(v.boolean()) },
  returns: v.boolean(),
  handler: async (ctx, { reportId, at, found, checked, checking, done }) => {
    const details = await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique();
    const lookup = details?.lookup;
    if (!details || lookup?.at !== at || Date.now() > lookup.until) return false;
    const metadata = details.metadata;
    let written = 0;
    if (metadata?.citations && found.length) {
      const dois = new Map(found.map((r) => [r.text, r.doi]));
      const citations = metadata.citations.map((c) => {
        const doi = c.doi ? undefined : dois.get(c.text);
        if (doi) written++;
        return doi ? { ...c, doi } : c;
      });
      await ctx.db.patch("reportDetails", details._id, { metadata: { ...metadata, citations, references: [...new Set(citations.flatMap((c) => c.doi ?? []))] } });
    }
    const over = done || checked >= lookup.total;
    await ctx.db.patch("reportDetails", details._id, { lookup: { ...lookup, checked, found: lookup.found + written, checking: over ? [] : checking.slice(0, 9), ...(over && { until: Date.now(), held: undefined }) } });
    // A registration that waited for it goes now.
    const report = over && lookup.held ? await ctx.db.get("reports", reportId) : null;
    if (report) await register(ctx, report);
    return !over;
  },
});

export const run = internalAction({
  args: { reportId: v.id("reports"), at: v.number(), texts: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { reportId, at, texts }) => {
    const job = await ctx.runQuery(internal.reports.referenceLookup.begin, { reportId, at });
    if (!job) return null;
    let checked = 0;
    try {
      await lookUpDois(texts, job.doi, job.until, async (chunk) => {
        checked = chunk.checked;
        return await ctx.runMutation(internal.reports.referenceLookup.save, { reportId, at, ...chunk });
      });
    } catch (error) {
      console.error(JSON.stringify({ event: "report-reference-lookup-stopped", reportId, error: String(error).slice(0, 300) }));
    }
    // Finished, or stopped by an error: the page stops saying it is looking. One past its end stopped by itself.
    await ctx.runMutation(internal.reports.referenceLookup.save, { reportId, at, found: [], checked, checking: [], done: true });
    return null;
  },
});
