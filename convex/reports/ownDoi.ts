// A DOI its author chose in place of the one their report was given: one already printed on their PDF, reserved
// elsewhere under the series' prefix and never registered. The series says what they may change (lib/reports/settings.ts
// `DoiEdit`). A DOI is taken only when no report here holds it and doi.org doesn't know it; activating asks doi.org
// again (./activation.ts), since a DOI can't be taken back once registered.
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "../lib/functions";
import { refuseApps } from "../lib/auth";
import { createError } from "../lib/errors";
import { workspaceAction } from "../lib/userActions";
import { actorValidator, type Actor } from "../workspaces/actor";
import { typedDoi } from "../../lib/reports/settings";
import { MOVED_ON, byKey, changing, doiEditOf, doiHolder, forget, paymentOf, touch } from "./flow";
import { registeredAt } from "./references";
import { reportSettings } from "./settings";

/** Why a DOI wasn't taken, said at the field: what was typed, another report's, doi.org's, or doi.org not answering. */
const problemValidator = v.union(
  v.object({ problem: v.union(v.literal("empty"), v.literal("number"), v.literal("suffix"), v.literal("long"), v.literal("key")) }),
  v.object({ problem: v.literal("held"), key: v.string() }),
  v.object({ problem: v.literal("registered"), url: v.string() }),
  v.object({ problem: v.literal("unchecked") }),
);

type Problem = Infer<typeof problemValidator>;
const askedValidator = v.union(v.object({ doi: v.string(), same: v.boolean() }), problemValidator);

/** The report whose DOI is still the reserved one, or the DOI it was reserved: the DOI its author can go back to. */
export const reservedOf = (report: Pick<Doc<"reports">, "doi" | "reservedDoi">) => report.reservedDoi ?? report.doi;

/**
 * The report, while its DOI can be changed: on its DOI's page, with no checks running and no payment under way. Going
 * back to the DOI it was reserved stays open whatever its series allows now, so a DOI chosen while it allowed more is
 * never one its author is stuck with.
 */
async function changeable(ctx: QueryCtx, actor: Actor, key: string, back: boolean) {
  const report = await changing(ctx, actor, key);
  if (report.step !== "doi" || report.run) throw createError("CONFLICT", MOVED_ON);
  if (await paymentOf(ctx, report._id)) throw createError("CONFLICT", "Its payment is going through, so its DOI can't change now.");
  const edit = doiEditOf(report, (await reportSettings(ctx, report.workspaceId)).series.doiEdit);
  if (edit === "none" && !(back && report.reservedDoi && doiEditOf(report, "suffix") !== "none")) throw createError("CONFLICT", "This report's DOI can't be changed.");
  return { report, edit };
}

/** The DOI asked for, or why it can't be: typed wrong, or held by another report. Null for going back to the reserved one. */
export const asked = internalQuery({
  args: { actor: actorValidator, key: v.string(), rest: v.union(v.string(), v.null()) },
  returns: askedValidator,
  handler: async (ctx, { actor, key, rest }) => {
    const { report, edit } = await changeable(ctx, actor, key, rest === null);
    let doi = reservedOf(report);
    if (rest !== null && edit !== "none") {
      const typed = typedDoi(reservedOf(report), edit, rest);
      if ("problem" in typed) return typed;
      doi = typed.doi;
    }
    if (doi === report.doi) return { doi, same: true };
    const holder = await doiHolder(ctx, doi, report._id);
    return holder ? { problem: "held" as const, key: holder.key } : { doi, same: false };
  },
});

/** A report given a DOI: its byline prints it, and a PDF already uploaded is read again, so its byline is looked for anew. */
async function give(ctx: MutationCtx, report: Doc<"reports">, doi: string) {
  const reserved = reservedOf(report);
  const byline = report.byline.replaceAll(`https://doi.org/${report.doi}`, `https://doi.org/${doi}`);
  const { pdf } = report;
  if (!pdf) return await touch(ctx, report, { doi, reservedDoi: doi === reserved ? undefined : reserved, byline, reopened: undefined });
  // A page Openscholar added prints the DOI it had: the PDF goes back to the one uploaded, and its reading adds the page
  // again with the new line. One stamped before the upload was kept is written again by its checks (./checks.ts `restamp`).
  const restamp = pdf.stamped && pdf.original ? pdf.original : null;
  await forget(ctx, pdf.text, ...(restamp ? [pdf.file] : []));
  const at = Math.max(Date.now(), pdf.at + 1);
  const { file, name, bytes, by, bylineBy, stamped, original } = pdf;
  await touch(ctx, report, {
    doi,
    reservedDoi: doi === reserved ? undefined : reserved,
    byline,
    reopened: undefined,
    pdf: { file: restamp ?? file, name, bytes, at, by, ...(bylineBy && { bylineBy }), ...(!restamp && stamped && { stamped }), ...(!restamp && original && { original }) },
  });
  await ctx.scheduler.runAfter(0, internal.reports.reading.read, { reportId: report._id, at });
}

/** Gives the report the DOI asked, once doi.org said it doesn't know it: refused when another report took it meanwhile. */
export const take = internalMutation({
  args: { actor: actorValidator, key: v.string(), doi: v.string(), /** Back to the DOI it was reserved. */ back: v.boolean() },
  returns: v.union(v.null(), v.object({ problem: v.literal("held"), key: v.string() })),
  handler: async (ctx, { actor, key, doi, back }) => {
    const { report } = await changeable(ctx, actor, key, back);
    if (doi === report.doi) return null;
    const holder = await doiHolder(ctx, doi, report._id);
    if (holder) return { problem: "held" as const, key: holder.key };
    await give(ctx, report, doi);
    return null;
  },
});

/**
 * Changes a report's DOI to the one typed after the part its author can't change, or back to the one reserved for it
 * (`rest` null). One another report holds, or doi.org knows, is refused with why.
 */
export const change = workspaceAction({
  args: { key: v.string(), rest: v.union(v.string(), v.null()) },
  returns: v.union(v.null(), problemValidator),
  handler: async (ctx, actor, { key, rest }): Promise<Problem | null> => {
    await refuseApps(ctx);
    // Typed here: the generated API's types depend on this module, so inference would loop.
    const wanted: Infer<typeof askedValidator> = await ctx.runQuery(internal.reports.ownDoi.asked, { actor, key, rest });
    if ("problem" in wanted) return wanted;
    if (wanted.same) return null;
    // The DOI it was reserved is asked about too: one registered elsewhere since is someone else's.
    const at = await registeredAt(wanted.doi);
    if (at === null) {
      console.error(JSON.stringify({ event: "report-doi-unchecked", key, doi: wanted.doi }));
      return { problem: "unchecked" as const };
    }
    if (at !== false) return { problem: "registered" as const, url: at };
    const taken: Problem | null = await ctx.runMutation(internal.reports.ownDoi.take, { actor, key, doi: wanted.doi, back: rest === null });
    if (!taken) console.info(JSON.stringify({ event: "report-doi-changed", key, doi: wanted.doi }));
    return taken;
  },
});

/** The DOI its author chose for a report: null for a report on the DOI it was given. */
export const chosen = internalQuery({
  args: { actor: actorValidator, key: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { actor, key }) => {
    const report = await byKey(ctx, key);
    return report && report.workspaceId === actor.workspaceId && report.reservedDoi && report.activatedAt === undefined ? report.doi : null;
  },
});

/**
 * Whether doi.org has registered, since it was chosen, the DOI a report's author chose: its Checks then offers to change
 * it in place of Activate, which would refuse it. Null for a DOI doi.org doesn't know, or that it didn't answer for.
 */
export const takenSince = workspaceAction({
  args: { key: v.string() },
  returns: v.union(v.null(), v.object({ doi: v.string() })),
  handler: async (ctx, actor, { key }): Promise<{ doi: string } | null> => {
    await refuseApps(ctx);
    const doi: string | null = await ctx.runQuery(internal.reports.ownDoi.chosen, { actor, key });
    if (!doi) return null;
    const at = await registeredAt(doi);
    return at === null || at === false ? null : { doi };
  },
});
