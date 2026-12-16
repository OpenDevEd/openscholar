// A DOI its author chose in place of the one their report was given: one already printed on their PDF, reserved
// elsewhere under the series' prefix and never registered. The series says what they may change (lib/reports/settings.ts
// `DoiEdit`). A DOI is taken only when no report holds it and doi.org doesn't know it. Before a report goes live
// doi.org is asked again (./activation.ts), since a DOI can't be taken back once registered; what it says is kept on
// the report (`doiTaken`), so going live refuses it however the report was paid for, and the page shows why.
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "../lib/functions";
import { refuseApps } from "../lib/auth";
import { createError } from "../lib/errors";
import { sharedAction } from "../lib/userActions";
import { actorValidator, type Actor } from "../workspaces/actor";
import { typedDoi } from "../../lib/reports/settings";
import { MOVED_ON, changing, doiBackOf, doiEditOf, doiHolder, changeByline, paymentOf } from "./flow";
import { doiStanding, type DoiStanding } from "./references";
import { reportSettings } from "./settings";

/**
 * Why a DOI wasn't taken, said at the field: what was typed; another report's (named only when it is the workspace's
 * own); doi.org's; doi.org not answering; or the series changing what may be changed while it was asked.
 */
const problemValidator = v.union(
  v.object({ problem: v.union(v.literal("empty"), v.literal("number"), v.literal("suffix"), v.literal("long"), v.literal("key"), v.literal("unchecked"), v.literal("changed")) }),
  v.object({ problem: v.literal("held"), key: v.optional(v.string()) }),
  v.object({ problem: v.literal("registered"), url: v.string() }),
);
type Problem = Infer<typeof problemValidator>;
const askedValidator = v.union(v.object({ doi: v.string(), same: v.boolean() }), problemValidator);

/** The DOI a report was reserved: the one it has, or the one its author can go back to. */
export const reservedOf = (report: Pick<Doc<"reports">, "doi" | "reservedDoi">) => report.reservedDoi ?? report.doi;

/**
 * The report, while its DOI can be changed: on its DOI's page, with no checks running and no payment under way. Going
 * back to the DOI it was reserved stays open whatever its series allows now (`doiBackOf`).
 */
async function changeable(ctx: QueryCtx, actor: Actor, key: string, back: boolean) {
  const report = await changing(ctx, actor, key);
  if (report.step !== "doi" || report.run) throw createError("CONFLICT", MOVED_ON);
  if (await paymentOf(ctx, report._id)) throw createError("CONFLICT", "Its payment is going through, so its DOI can't change now.");
  const edit = doiEditOf(report, (await reportSettings(ctx, report.workspaceId)).series.doiEdit);
  if (edit === "none" && !(back && doiBackOf(report))) throw createError("CONFLICT", "This report's DOI can't be changed.");
  return { report, edit };
}

/**
 * The DOI `rest` asks for under the series as it is now (null: back to the one reserved), or why it can't be: typed
 * wrong, or another report's. Asked before doi.org is, and again when the report takes it.
 */
async function wantedOf(ctx: QueryCtx, actor: Actor, key: string, rest: string | null): Promise<Problem | { report: Doc<"reports">; doi: string; same: boolean }> {
  const { report, edit } = await changeable(ctx, actor, key, rest === null);
  let doi = reservedOf(report);
  if (rest !== null && edit !== "none") {
    const typed = typedDoi(reservedOf(report), edit, rest);
    if ("problem" in typed) return typed;
    doi = typed.doi;
  }
  if (doi === report.doi) return { report, doi, same: true };
  const holder = await doiHolder(ctx, doi, report._id);
  if (holder) return { problem: "held", ...(holder.workspaceId === report.workspaceId && { key: holder.key }) };
  return { report, doi, same: false };
}

export const asked = internalQuery({
  args: { actor: actorValidator, key: v.string(), rest: v.union(v.string(), v.null()) },
  returns: askedValidator,
  handler: async (ctx, { actor, key, rest }) => {
    const wanted = await wantedOf(ctx, actor, key, rest);
    return "problem" in wanted ? wanted : { doi: wanted.doi, same: wanted.same };
  },
});

/** A report given a DOI: its byline prints it, and a PDF already uploaded is read again, so its byline is looked for anew. */
async function give(ctx: MutationCtx, report: Doc<"reports">, doi: string) {
  const reserved = reservedOf(report);
  const patch = { doi, reservedDoi: doi === reserved ? undefined : reserved, doiTaken: undefined, byline: report.byline.replaceAll(`https://doi.org/${report.doi}`, `https://doi.org/${doi}`) };
  await changeByline(ctx, report, patch);
}

/**
 * Gives the report the DOI asked, once doi.org said it doesn't know it: asked again under the series as it is now, so
 * one another report took meanwhile, or one the series stopped allowing, is refused.
 */
export const take = internalMutation({
  args: { actor: actorValidator, key: v.string(), rest: v.union(v.string(), v.null()), /** The DOI doi.org was asked about. */ doi: v.string() },
  returns: v.union(v.null(), problemValidator),
  handler: async (ctx, { actor, key, rest, doi }) => {
    const wanted = await wantedOf(ctx, actor, key, rest);
    if ("problem" in wanted) return wanted;
    if (wanted.doi !== doi) return { problem: "changed" as const };
    if (!wanted.same) await give(ctx, wanted.report, doi);
    return null;
  },
});

/**
 * Changes a report's DOI to the one typed after the part its author can't change, or back to the one reserved for it
 * (`rest` null). One another report holds, or doi.org knows, is refused with why.
 */
export const { browser: change, delegated: changeForAccess } = sharedAction({
  connection: {
    path: "reports/ownDoi:change",
    description:
      "Changes a report's DOI to one of the author's choosing: `rest` is what comes after the part of the DOI an author can't change, and null goes back to the one reserved for it. Returns null when it is changed, or a problem that says why it can't be: a DOI another report holds, or one doi.org already knows, is refused.",
  },
  args: { key: v.string(), rest: v.union(v.string(), v.null()) },
  returns: v.union(v.null(), problemValidator),
  handler: async (ctx, actor, { key, rest }): Promise<Problem | null> => {
    await refuseApps(ctx);
    // Typed here: the generated API's types depend on this module, so inference would loop.
    const wanted: Infer<typeof askedValidator> = await ctx.runQuery(internal.reports.ownDoi.asked, { actor, key, rest });
    if ("problem" in wanted) return wanted;
    if (wanted.same) return null;
    // The DOI it was reserved is asked about too: one registered elsewhere since is someone else's.
    const standing = await doiStanding(wanted.doi);
    if (standing.state === "unknown") {
      console.error(JSON.stringify({ event: "report-doi-unchecked", key, doi: wanted.doi }));
      return { problem: "unchecked" as const };
    }
    if (standing.state === "taken") return { problem: "registered" as const, url: standing.url };
    const taken: Problem | null = await ctx.runMutation(internal.reports.ownDoi.take, { actor, key, rest, doi: wanted.doi });
    if (!taken) console.info(JSON.stringify({ event: "report-doi-changed", key, doi: wanted.doi }));
    return taken;
  },
});

/** Keeps on a report that doi.org has its DOI registered elsewhere: it can't go live with it, and its page says why. */
export const noteTaken = internalMutation({
  args: { reportId: v.id("reports"), doi: v.string() },
  returns: v.null(),
  handler: async (ctx, { reportId, doi }) => {
    const report = await ctx.db.get("reports", reportId);
    // Not a change its author made: the report's own moment stays as it was.
    if (report && report.doi === doi && report.doiTaken !== doi) await ctx.db.patch("reports", reportId, { doiTaken: doi });
    return null;
  },
});

/** Asks doi.org about the DOI a report is about to go live with, and keeps on the report that it is taken when it is. */
export async function standingFor(ctx: ActionCtx, reportId: Id<"reports">, doi: string): Promise<DoiStanding> {
  const standing = await doiStanding(doi);
  if (standing.state === "taken") await ctx.runMutation(internal.reports.ownDoi.noteTaken, { reportId, doi });
  return standing;
}

/** The report and its Crossref DOI, for someone who may change it, before it has gone live; null for any other. */
export const beforeLive = internalQuery({
  args: { actor: actorValidator, key: v.string() },
  returns: v.union(v.null(), v.object({ reportId: v.id("reports"), doi: v.string() })),
  handler: async (ctx, { actor, key }) => {
    const report = await changing(ctx, actor, key).catch(() => null);
    return report && report.registration.crossref && report.doi && report.activatedAt === undefined ? { reportId: report._id, doi: report.doi } : null;
  },
});

/**
 * Asks doi.org whether a ready report's DOI was registered elsewhere since, so its Checks offers to change it in place
 * of Activate, which would refuse it (the page reads `doiTaken`).
 */
export const { browser: recheck, delegated: recheckForAccess } = sharedAction({
  connection: {
    path: "reports/ownDoi:recheck",
    description:
      "Asks doi.org whether a ready report's own DOI was registered somewhere else since it was chosen. Activating would refuse a DOI that was; after this, reports/flow:get says so in `doiTaken`, and reports/ownDoi:change picks another.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }): Promise<null> => {
    await refuseApps(ctx);
    const found: { reportId: Id<"reports">; doi: string } | null = await ctx.runQuery(internal.reports.ownDoi.beforeLive, { actor, key });
    if (found) await standingFor(ctx, found.reportId, found.doi);
    return null;
  },
});
