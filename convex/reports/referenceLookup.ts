// The DOIs of the references read from a report's PDF that print none, looked up once the reading has saved its
// details (./readingState.ts `finish`), so the details show at once and fill in as DOIs are found (./references.ts).
// Every report's lookup takes turns on Crossref through one worker (../workpool.ts `crossrefPool`), a chunk at a time:
// a chunk searched queues its lookup's next one and goes to Jev, who picks while the next is searched.
// Each chunk's DOIs go onto the references still as read: one the author edited or removed meanwhile stays as they left
// it. The report's registration waits for the lookup (./registering.ts).
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "../lib/functions";
import { DETAIL_CAPS, type Reference } from "../../lib/reports/report";
import { crossrefPool } from "../workpool";
import { pickDois, PICKING_MS, searchCrossref, type LookedUp } from "./references";
import { register } from "./registering";
import { LOOKUP_CHUNK } from "./validators";

/** The longest a lookup goes on. Lookups share Crossref, about a reference a second, so this is room for a few dozen at once. */
const LOOKUP_MS = 10 * 60_000;
/** The most chunks a reference list makes. */
const MOST_CHUNKS = Math.ceil(DETAIL_CAPS.references / LOOKUP_CHUNK);

const recordsValidator = v.array(v.union(v.null(), v.array(v.object({ doi: v.string(), label: v.string() }))));
const foundValidator = v.array(v.object({ text: v.string(), doi: v.string() }));

const detailsOf = (ctx: QueryCtx, reportId: Id<"reports">) => ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique();
const chunksOf = (ctx: QueryCtx, reportId: Id<"reports">, at: number) => ctx.db.query("reportLookupChunks").withIndex("by_report_at_n", (q) => q.eq("reportId", reportId).eq("at", at)).take(MOST_CHUNKS);
const queue = (ctx: MutationCtx, chunkId: Id<"reportLookupChunks">) =>
  crossrefPool.enqueueAction(ctx, internal.reports.referenceLookup.search, { chunkId }, { onComplete: internal.reports.referenceLookup.searched, context: { chunkId } });

/** Starts looking up the DOIs of the references a reading just saved that print none. A lookup started before for the report stops. */
export async function startLookup(ctx: MutationCtx, detailsId: Id<"reportDetails">, reportId: Id<"reports">, citations: Reference[]) {
  const before = (await ctx.db.get("reportDetails", detailsId))?.lookup;
  if (before) for (const chunk of await chunksOf(ctx, reportId, before.at)) await ctx.db.delete("reportLookupChunks", chunk._id);
  const texts = citations.flatMap((c) => (c.doi || !c.text.trim() ? [] : [c.text])).slice(0, MOST_CHUNKS * LOOKUP_CHUNK);
  // With none to look up, a lookup of the details these replace is over too: its progress isn't theirs.
  if (!texts.length) return void (await ctx.db.patch("reportDetails", detailsId, { lookup: undefined }));
  const at = Date.now();
  // The references as read are kept for it: one the author changes before its chunk is searched is theirs, not looked up.
  const chunks = Array.from({ length: Math.ceil(texts.length / LOOKUP_CHUNK) }, (_, n) => texts.slice(n * LOOKUP_CHUNK, (n + 1) * LOOKUP_CHUNK));
  const first = await ctx.db.insert("reportLookupChunks", { reportId, at, n: 0, texts: chunks[0]! });
  for (const [n, chunk] of chunks.entries()) if (n) await ctx.db.insert("reportLookupChunks", { reportId, at, n, texts: chunk });
  await ctx.db.patch("reportDetails", detailsId, { lookup: { at, until: at + LOOKUP_MS, total: texts.length, checked: 0, found: 0, checking: chunks[0]! } });
  await queue(ctx, first);
}

/** A chunk's references and when its search must end; null once its lookup is over or another took its place. */
export const chunk = internalQuery({
  args: { chunkId: v.id("reportLookupChunks") },
  returns: v.union(v.null(), v.object({ texts: v.array(v.string()), until: v.number() })),
  handler: async (ctx, { chunkId }) => {
    const row = await ctx.db.get("reportLookupChunks", chunkId);
    const lookup = row && (await detailsOf(ctx, row.reportId))?.lookup;
    const until = (lookup?.until ?? 0) - PICKING_MS;
    return row && lookup?.at === row.at && Date.now() < until ? { texts: row.texts, until } : null;
  },
});

/** The pool's one worker: Crossref's records for a chunk's references, null for a chunk it no longer needs. */
export const search = internalAction({
  args: { chunkId: v.id("reportLookupChunks") },
  returns: v.union(v.null(), recordsValidator),
  handler: async (ctx, { chunkId }): Promise<typeof recordsValidator.type | null> => {
    const job: { texts: string[]; until: number } | null = await ctx.runQuery(internal.reports.referenceLookup.chunk, { chunkId });
    return job && (await searchCrossref(job.texts, job.until));
  },
});

/** The pool's callback for a chunk searched. The pool's own context has no triggers, so the lookup is written by `next`. */
export const searched = crossrefPool.defineOnComplete({
  context: v.object({ chunkId: v.id("reportLookupChunks") }),
  handler: async (ctx, { context: { chunkId }, result }) => {
    const records = result.kind === "success" ? (result.returnValue as typeof recordsValidator.type | null) : null;
    await ctx.runMutation(internal.reports.referenceLookup.next, { chunkId, records });
  },
});

/** A chunk searched: the lookup's next chunk is queued while Jev picks from this one's records, if there is time for it. */
export const next = internalMutation({
  args: { chunkId: v.id("reportLookupChunks"), records: v.union(v.null(), recordsValidator) },
  returns: v.null(),
  handler: async (ctx, { chunkId, records }) => {
    const row = await ctx.db.get("reportLookupChunks", chunkId);
    if (!row) return null;
    await ctx.db.delete("reportLookupChunks", chunkId);
    const details = await detailsOf(ctx, row.reportId);
    const lookup = details?.lookup;
    const report = await ctx.db.get("reports", row.reportId);
    const rest = await chunksOf(ctx, row.reportId, row.at);
    // A lookup that is over, or whose report is gone, searches no more: its chunks go.
    if (!details || !lookup || !report || lookup.at !== row.at || Date.now() > lookup.until) {
      for (const c of rest) await ctx.db.delete("reportLookupChunks", c._id);
      return null;
    }
    const after = Date.now() < lookup.until - PICKING_MS ? rest.find((c) => c.n === row.n + 1) : undefined;
    if (after) await queue(ctx, after._id);
    // Out of time, the references not reached aren't looked up: the lookup ends once this chunk is picked from.
    else for (const c of rest) await ctx.db.delete("reportLookupChunks", c._id);
    const unreached = after ? 0 : rest.reduce((sum, c) => sum + c.texts.length, 0);
    await ctx.db.patch("reportDetails", details._id, { lookup: { ...lookup, total: lookup.total - unreached, checking: [...row.texts, ...(after?.texts ?? [])] } });
    if (records) await ctx.scheduler.runAfter(0, internal.reports.referenceLookup.pick, { reportId: row.reportId, at: row.at, texts: row.texts, records, ownDoi: report.doi, until: lookup.until });
    else await saveChunk(ctx, { reportId: row.reportId, at: row.at, found: [], texts: row.texts });
    return null;
  },
});

/** Jev says which of a chunk's records its references cite, and the chunk is saved. */
export const pick = internalAction({
  args: { reportId: v.id("reports"), at: v.number(), texts: v.array(v.string()), records: recordsValidator, ownDoi: v.string(), until: v.number() },
  returns: v.null(),
  handler: async (ctx, { reportId, at, texts, records, ownDoi, until }): Promise<null> => {
    const found = await pickDois(texts, records, ownDoi, until).catch((error: unknown) => {
      console.error(JSON.stringify({ event: "report-reference-picks-stopped", reportId, error: String(error).slice(0, 300) }));
      return [];
    });
    await ctx.runMutation(internal.reports.referenceLookup.save, { reportId, at, found, texts });
    return null;
  },
});

/**
 * Writes a chunk's DOIs onto the report's references and counts the chunk's references checked. A DOI goes only onto a
 * reference still as it was read: the same words and no DOI. Nothing is written past the lookup's end, which a
 * registration waiting for it is sent at.
 */
async function saveChunk(ctx: MutationCtx, { reportId, at, found, texts }: { reportId: Id<"reports">; at: number; found: LookedUp[]; texts: string[] }) {
  const details = await detailsOf(ctx, reportId);
  const lookup = details?.lookup;
  if (!details || lookup?.at !== at || Date.now() > lookup.until) return;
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
  const checked = lookup.checked + texts.length;
  const over = checked >= lookup.total;
  const done = new Set(texts);
  await ctx.db.patch("reportDetails", details._id, { lookup: { ...lookup, checked, found: lookup.found + written, checking: over ? [] : lookup.checking.filter((t) => !done.has(t)), ...(over && { until: Date.now(), held: undefined }) } });
  if (over) console.info(JSON.stringify({ event: "report-references-matched", reportId, references: lookup.total, found: lookup.found + written, ms: Date.now() - at }));
  // A registration that waited for it goes now.
  const report = over && lookup.held ? await ctx.db.get("reports", reportId) : null;
  if (report) await register(ctx, report);
}

export const save = internalMutation({
  args: { reportId: v.id("reports"), at: v.number(), found: foundValidator, texts: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await saveChunk(ctx, args);
    return null;
  },
});
