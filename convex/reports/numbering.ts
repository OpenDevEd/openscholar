// DOIs a series numbers itself (lib/reports/settings.ts `Numbering`): each takes the next number under its prefix and
// namespace, going on from the highest Crossref holds there, written as wide. Workspaces with the same prefix and
// namespace share one counter. Crossref is read before a number is given, so signing leaves the report waiting for
// its DOI for a moment (`doiUnder`), and `reserve` gives it one.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { QueryCtx } from "../_generated/server";
import { internalAction, internalMutation, internalQuery } from "../lib/functions";
import { PENDING_DOI, bylineWith, numberedDoi } from "../../lib/reports/settings";
import { doiHolder, touch } from "./flow";
import { UA, registered } from "./references";

const ROWS = 1000;
// ponytail: Crossref can't be asked for the DOIs under one namespace, so a prefix's are listed whole. Ours holds
// under a thousand; a prefix with more than these pages is refused. Read them from a kept list if one ever needs it.
const PAGES = 20;
/** Numbers in a row that may turn out registered already before a reservation gives up. */
const TRIES = 30;

const counter = (ctx: QueryCtx, under: string) => ctx.db.query("reportNumbers").withIndex("by_under", (q) => q.eq("under", under)).unique();

/** The numbers Crossref holds under a prefix and namespace: how many, the highest, and how wide that one is written. */
async function inCrossref(under: string) {
  const prefix = under.split("/")[0]!;
  const numbered = new RegExp(`^${under.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.(\\d+)$`, "i");
  let [cursor, count, highest, width] = ["*", 0, 0, 1];
  for (let page = 0; page < PAGES; page++) {
    const response = await fetch(`https://api.crossref.org/prefixes/${prefix}/works?select=DOI&rows=${ROWS}&cursor=${encodeURIComponent(cursor)}`, { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(20_000) });
    // A prefix Crossref has nothing under, as its test system's.
    if (response.status === 404) return { count, highest, width };
    if (!response.ok) throw new Error(`Crossref answered ${response.status} when asked for the DOIs under ${prefix}.`);
    const { message } = (await response.json()) as { message: { items: Array<{ DOI: string }>; "next-cursor"?: string } };
    for (const { DOI } of message.items) {
      const digits = numbered.exec(DOI)?.[1];
      if (!digits) continue;
      count += 1;
      if (Number(digits) >= highest) [highest, width] = [Number(digits), digits.length];
    }
    if (message.items.length < ROWS || !message["next-cursor"]) return { count, highest, width };
    cursor = message["next-cursor"];
  }
  throw new Error(`${prefix} holds too many DOIs to find the ones under ${under}.`);
}

/** Reads Crossref for what a namespace holds, so the settings page says where its next number starts. */
export const read = internalAction({
  args: { under: v.string() },
  returns: v.null(),
  handler: async (ctx, { under }) => {
    try {
      await ctx.runMutation(internal.reports.numbering.noted, { under, ...(await inCrossref(under)) });
    } catch (error) {
      console.error(JSON.stringify({ event: "report-numbers-unread", under, error: String(error).slice(0, 300) }));
    }
    return null;
  },
});

/**
 * Keeps what Crossref held under a namespace, and answers the number that is next there. The counter only goes on: a
 * number given to a report here stays given, whatever Crossref shows of it yet.
 */
export const noted = internalMutation({
  args: { under: v.string(), count: v.number(), highest: v.number(), width: v.number() },
  returns: v.object({ next: v.number(), width: v.number() }),
  handler: async (ctx, { under, count, highest, width }) => {
    const row = await counter(ctx, under);
    const kept = { next: Math.max(row?.next ?? 1, highest + 1), width: Math.max(row?.width ?? 1, width) };
    if (row) await ctx.db.patch("reportNumbers", row._id, { ...kept, inCrossref: count, readAt: Date.now() });
    else await ctx.db.insert("reportNumbers", { under, ...kept, inCrossref: count, readAt: Date.now() });
    return kept;
  },
});

/** What a report's DOI is waiting to be numbered under; null once it has one, or for a report that is gone. */
export const waiting = internalQuery({
  args: { reportId: v.id("reports") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { reportId }) => (await ctx.db.get("reports", reportId))?.doiUnder ?? null,
});

/**
 * Gives a waiting report the number `n` under its namespace, while that is still the next one: its DOI, and the line
 * its PDF carries with it. Answers null once given, or the number that is next now when another report took `n`.
 */
export const take = internalMutation({
  args: { reportId: v.id("reports"), under: v.string(), n: v.number() },
  returns: v.union(v.null(), v.number()),
  handler: async (ctx, { reportId, under, n }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report || report.doiUnder !== under) return null;
    const row = (await counter(ctx, under))!;
    if (row.next > n) return row.next;
    const doi = numberedDoi(under, n, row.width);
    // A report whose author typed this DOI in holds it already, though doi.org won't know it until that report is live
    // (./ownDoi.ts). It is never free again, so the counter goes past it for good.
    if (await doiHolder(ctx, doi)) {
      await ctx.db.patch("reportNumbers", row._id, { next: n + 1 });
      return n + 1;
    }
    await ctx.db.patch("reportNumbers", row._id, { next: n + 1 });
    await touch(ctx, report, { doi, doiUnder: undefined, doiError: undefined, byline: bylineWith(report.byline, PENDING_DOI, `https://doi.org/${doi}`) });
    return null;
  },
});

/** A reservation that couldn't be made: its author is told why on the report, and can ask again (flow.ts `mintAgain`). */
export const refused = internalMutation({
  args: { reportId: v.id("reports"), error: v.string() },
  returns: v.null(),
  handler: async (ctx, { reportId, error }) => {
    const report = await ctx.db.get("reports", reportId);
    if (report?.doiUnder) await ctx.db.patch("reports", reportId, { doiError: error });
    return null;
  },
});

/**
 * Reserves the DOI of a report signed where DOIs are numbered: the number after the highest Crossref holds under its
 * namespace and after any given here, skipping one doi.org already knows, which Crossref's list may not show yet.
 */
export const reserve = internalAction({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    const under = await ctx.runQuery(internal.reports.numbering.waiting, { reportId });
    if (!under) return null;
    try {
      const kept: { next: number; width: number } = await ctx.runMutation(internal.reports.numbering.noted, { under, ...(await inCrossref(under)) });
      let n = kept.next;
      for (let tries = 0; tries < TRIES; tries++) {
        const taken = await registered(numberedDoi(under, n, kept.width));
        if (taken === null) throw new Error("doi.org couldn't say whether the next DOI is free.");
        const next: number | null = taken ? n + 1 : await ctx.runMutation(internal.reports.numbering.take, { reportId, under, n });
        if (next === null) {
          console.info(JSON.stringify({ event: "report-number-reserved", reportId, doi: numberedDoi(under, n, kept.width) }));
          return null;
        }
        n = next;
      }
      throw new Error(`No free number was found under ${under}.`);
    } catch (error) {
      const said = (error instanceof Error ? error.message : String(error)).slice(0, 300);
      console.error(JSON.stringify({ event: "report-number-unreserved", reportId, under, error: said }));
      await ctx.runMutation(internal.reports.numbering.refused, { reportId, error: said });
    }
    return null;
  },
});
