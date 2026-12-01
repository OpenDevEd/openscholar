// What ./reading.ts, the action that reads an uploaded PDF, reads before it starts and saves when it's done.
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../lib/functions";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { slugPick } from "../ai/serverModel";
import { effortValidator } from "../aiModelConfig/validators";
import { byKey, changing, detailsOf, forget, keptDetails, touch } from "./flow";
import { requireAdmin } from "../admins/access";
import { actorValidator } from "../workspaces/actor";
import { createError } from "../lib/errors";
import { notify } from "./mail";
import { startLookup } from "./referenceLookup";
import { onReport } from "../presence";
import { internal } from "../_generated/api";
import { PRESENCE_HEARTBEAT_MS } from "../../lib/assistant/presence";
import { reportSettings } from "./settings";
import { register } from "./registering";
import { seriesOf } from "../../lib/reports/settings";
import { bylineTroubleValidator, licenceValidator, lookupTitlesValidator, metadataValidator } from "./validators";
import type { Doc, Id } from "../_generated/dataModel";
import { licenceOf, type Licence, type Metadata } from "../../lib/reports/report";

/** The PDF to read and the model that reads it; null when a newer PDF replaced it or the report is past its details. */
export const begin = internalQuery({
  args: { reportId: v.id("reports"), at: v.number() },
  returns: v.union(v.null(), v.object({ file: v.id("_storage"), name: v.string(), doi: v.string(), signer: v.string(), /** The report's byline, and whether its author has Openscholar add it to the PDF on a last page. */ line: v.string(), added: v.boolean(), /** Its last page is one Openscholar added before. */ stamped: v.boolean(), /** The PDF as its author uploaded it, kept beside a stamped one. */ original: v.optional(v.id("_storage")), /** The series the report is published in, and the details it keeps, which that page prints. */ series: v.string(), held: v.optional(metadataValidator), /** The line the byline check looks for in the PDF; null while that check is switched off. */ byline: v.union(v.string(), v.null()), modelId: v.union(v.id("models"), v.null()), effort: v.optional(effortValidator), /** The report has details already, from the PDF this one replaces: they are kept, and this one's aren't read. */ kept: v.boolean() })),
  handler: async (ctx, { reportId, at }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report?.pdf || report.pdf.at !== at || report.step === "done") return null;
    const settings = await reportSettings(ctx);
    const pick = await slugPick(ctx, settings.metadataModelId, settings.metadataEffort, "extraction");
    const held = (await detailsOf(ctx, reportId)).metadata;
    const kept = held !== undefined;
    return { file: report.pdf.file, name: report.pdf.name, doi: report.doi, signer: report.signedBy.name, line: report.byline, added: report.pdf.bylineBy === "added", stamped: !!report.pdf.stamped, ...(report.pdf.original && { original: report.pdf.original }), series: seriesOf(report, settings.series).name, ...(held && { held }), byline: settings.checks.some((check) => check.id === "byline" && check.enabled) ? report.byline : null, modelId: pick?.modelId ?? null, ...(pick?.effort && { effort: pick.effort }), kept };
  },
});

/**
 * What an abstract is written from (./abstract.ts): the text its PDF's reading kept, the model the admin page sets for
 * reading, and the report's language. Its author, or a reviewer when no workspace is given.
 */
export const abstractSource = internalQuery({
  args: { actor: v.optional(actorValidator), key: v.string() },
  returns: v.object({ text: v.id("_storage"), modelId: v.union(v.id("models"), v.null()), effort: v.optional(effortValidator) }),
  handler: async (ctx, { actor, key }) => {
    const report = actor ? await changing(ctx, actor, key) : (await requireAdmin(ctx), await byKey(ctx, key));
    if (!report?.pdf?.text) throw createError("CONFLICT", "This report's PDF has no text to write an abstract from. Type one instead.");
    const settings = await reportSettings(ctx);
    const pick = await slugPick(ctx, settings.metadataModelId, settings.metadataEffort, "extraction");
    return { text: report.pdf.text, modelId: pick?.modelId ?? null, ...(pick?.effort && { effort: pick.effort }) };
  },
});

/**
 * What a reading found: the PDF's pages and text, and its details for the author to correct. A PDF that couldn't be
 * opened stays at the upload step with its trouble said; one with no text in it, or whose details couldn't be read,
 * opens them to be filled in and says so. A reading of a PDF replaced meanwhile saves nothing, and its text is given up.
 */
const sameName = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The signer's own author row, matched by the name they signed with, takes the ORCID iD and institutions their profile
 * holds where the PDF gave none: their own iD also comes before one ORCID's search found (`orcidFound`). Nothing the PDF
 * printed is changed, nor anyone else's row, and the author can still edit both.
 */
function signerFilledIn(metadata: Metadata, signer: string, profile: Doc<"users">["profile"]): Metadata {
  if (!profile) return metadata;
  const at = metadata.authors.findIndex((author) => sameName(author.name) === sameName(signer));
  if (at < 0) return metadata;
  const authors = metadata.authors.map((author, index) =>
    index !== at
      ? author
      : {
          ...author,
          ...((!author.orcid || author.orcidFound) && profile.orcid && { orcid: profile.orcid, orcidFound: undefined }),
          ...(!author.affiliations.length && profile.affiliations.length && { affiliations: profile.affiliations }),
        },
  );
  return { ...metadata, authors };
}

export const finish = internalMutation({
  args: { reportId: v.id("reports"), at: v.number(), pages: v.optional(v.number()), text: v.optional(v.id("_storage")), metadata: v.optional(metadataValidator), trouble: v.optional(v.union(v.literal("textless"), v.literal("unread"))), /** Its text doesn't carry the byline: the report stays at the upload, which says so, with the way on to its details. */ lacksByline: v.optional(v.boolean()), /** The details couldn't be read from it, whatever else is wrong with it. */ unread: v.optional(v.boolean()), /** The PDF with the byline's page added, which readers get in place of the one uploaded. */ withByline: v.optional(v.object({ file: v.id("_storage"), bytes: v.number() })), /** Why the page asked for couldn't be added. */ bylineTrouble: v.optional(bylineTroubleValidator), /** The titles of the works its references without a DOI cite, which their lookup searches by. */ titles: v.optional(lookupTitlesValidator) },
  returns: v.null(),
  handler: async (ctx, { reportId, at, pages, text, metadata, trouble, lacksByline, unread, withByline, bylineTrouble, titles }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report?.pdf || report.pdf.at !== at || report.step === "done") {
      if (text) await ctx.storage.delete(text);
      if (withByline) await ctx.storage.delete(withByline.file);
      return null;
    }
    // The PDF with the byline's page added is the one readers get; the one uploaded is kept as its original, which
    // the page is made from again when the details change.
    const original = report.pdf.original ?? report.pdf.file;
    const pdf = withByline ? { ...report.pdf, ...withByline, stamped: true, original } : report.pdf;
    if (withByline) {
      if (report.pdf.file !== original) await forget(ctx, report.pdf.file);
      await ctx.db.insert("reportFiles", { file: withByline.file, reportId });
    }
    const details = await detailsOf(ctx, reportId);
    // Details the report already has, from the PDF this one replaces, stay as their author left them.
    const held = details.metadata;
    // A PDF that couldn't be opened has no pages.
    if (pages === undefined || (!metadata && !held)) {
      await touch(ctx, report, { pdf: { ...pdf, trouble: "unopened" } });
      await notify(ctx, reportId, "pdf-unopened");
      return null;
    }
    if (text) await ctx.db.insert("reportFiles", { file: text, reportId });
    const profile = (await ctx.db.get("users", report.ownerId))?.profile;
    const kept = held ?? keptDetails(signerFilledIn(metadata!, report.signedBy.name, profile), licenceOf(report));
    if (!held) {
      await ctx.db.patch("reportDetails", details._id, { metadata: kept });
      await startLookup(ctx, details._id, reportId, kept.citations ?? [], titles ?? []);
    }
    // An author who went back to the DOI while the PDF was being read stays there: the reading moves on only a
    // report still waiting at its upload.
    const step = report.step === "doi" ? "doi" : lacksByline ? "upload" : "details";
    await touch(ctx, report, { pdf: { ...pdf, pages, text, trouble, ...(lacksByline && { lacksByline }), ...(lacksByline && bylineTrouble && { bylineTrouble }), ...(held && { kept: true }) }, step, title: kept.title.trim() || undefined });
    // The team hears of a reading that failed, of a scan's too: what its author is told first is that it has no text.
    if (unread) await notify(ctx, reportId, "pdf-unread");
    // Whoever uploaded it hears its details are ready if they have left: asked once a page closed without a word has
    // dropped out of the report's room.
    if (pdf.by) await ctx.scheduler.runAfter(AWAY_MS, internal.reports.readingState.mailIfAway, { reportId, at, ...(unread && { unread }) });
    return null;
  },
});

/** How long a page that closed without a word stays in a room: 2.5 heartbeats (lib/hooks/use-room-heartbeat.ts), and a little more. */
const AWAY_MS = PRESENCE_HEARTBEAT_MS * 3;

/** Tells whoever uploaded a report's PDF that its details are ready, when they don't have its page open. */
export const mailIfAway = internalMutation({
  args: { reportId: v.id("reports"), at: v.number(), /** Its details couldn't be read, so they are left to fill in. */ unread: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, { reportId, at, unread }) => {
    const report = await ctx.db.get("reports", reportId);
    const by = report?.pdf?.by;
    // A PDF replaced since, or a report that went on, was seen; so was one whose page was open once it was read.
    if (!report?.pdf || !by || report.pdf.at !== at || report.step === "done" || report.pdf.seen) return null;
    if (await onReport(ctx, report.workspaceId, report.key, by)) return null;
    await notify(ctx, reportId, "details-ready", { to: by, unread });
    return null;
  },
});

/**
 * The page Openscholar added to a report's PDF, written again with the details its checks read: the new file takes
 * the place of the one before. One made for a PDF replaced meanwhile, or by a run that is no longer the report's, is
 * given up.
 */
export const restamped = internalMutation({
  args: { reportId: v.id("reports"), /** The run of checks whose details the page says: an older run's page never replaces a newer one's. */ runId: v.string(), at: v.number(), file: v.id("_storage"), bytes: v.number() },
  returns: v.null(),
  handler: async (ctx, { reportId, runId, at, file, bytes }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report?.pdf?.stamped || report.pdf.at !== at || report.run?.id !== runId) {
      await ctx.storage.delete(file);
      return null;
    }
    await swapPage(ctx, reportId, report.pdf, file, bytes);
    return null;
  },
});

/** The PDF with its page made again takes the place of the one before. Not a change its author made: the report's own moment stays as it was. */
export async function swapPage(ctx: MutationCtx, reportId: Id<"reports">, pdf: NonNullable<Doc<"reports">["pdf"]>, file: Id<"_storage">, bytes: number) {
  await forget(ctx, pdf.file);
  await ctx.db.insert("reportFiles", { file, reportId });
  await ctx.db.patch("reports", reportId, { pdf: { ...pdf, file, bytes } });
}

/** What a report's added page says of its details, to tell a page made from details that have changed since. */
const pageSays = (details: Metadata, licence: Licence) => JSON.stringify([details.title, details.subtitle, details.date, licence, details.authors.map((author) => [author.name, author.kind ?? null])]);

/**
 * A report whose details changed after its checks (a reviewer's edit, or a live report's corrections), with the page
 * Openscholar added to its PDF, to make that page again with them; null for a report without one.
 */
const addedPageValidator = v.object({ file: v.id("_storage"), original: v.optional(v.id("_storage")), at: v.number(), line: v.string(), series: v.string() });

/** The page Openscholar added to a report's PDF, as it is written again; null for a report without one. */
async function addedPage(ctx: QueryCtx, report: Doc<"reports">) {
  if (!report.pdf?.stamped) return null;
  return { file: report.pdf.file, ...(report.pdf.original && { original: report.pdf.original }), at: report.pdf.at, line: report.byline, series: seriesOf(report, (await reportSettings(ctx)).series).name };
}

export const pageToRedo = internalQuery({
  args: { reportId: v.id("reports") },
  returns: v.union(v.null(), v.object({ page: addedPageValidator, details: metadataValidator, says: v.string() })),
  handler: async (ctx, { reportId }) => {
    const report = await ctx.db.get("reports", reportId);
    const details = report ? await detailsOf(ctx, reportId) : null;
    const page = report && (await addedPage(ctx, report));
    if (!report || !page || !details?.metadata) return null;
    const licence = licenceOf(report);
    return { page, details: { ...details.metadata, licence }, says: pageSays(details.metadata, licence) };
  },
});

/** For a reviewer's edit: the page Openscholar added to the report's PDF, to write with the edit before it is saved, and its licence. */
export const pageForEdit = internalQuery({
  args: { key: v.string() },
  returns: v.union(v.null(), v.object({ page: addedPageValidator, licence: licenceValidator })),
  handler: async (ctx, { key }) => {
    await requireAdmin(ctx);
    const report = await byKey(ctx, key);
    const page = report && (await addedPage(ctx, report));
    return report && page ? { page, licence: licenceOf(report) } : null;
  },
});

/** A live report's registrars take it again, once the page Openscholar added to its PDF says its corrected details. */
export const registerAgain = internalMutation({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    const report = await ctx.db.get("reports", reportId);
    if (report?.status === "live") await register(ctx, report);
    return null;
  },
});

/** The page made again by `pageToRedo`'s answer; given up when the PDF was replaced, or the details changed again, meanwhile. */
export const pageRedone = internalMutation({
  args: { reportId: v.id("reports"), at: v.number(), says: v.string(), file: v.id("_storage"), bytes: v.number() },
  returns: v.null(),
  handler: async (ctx, { reportId, at, says, file, bytes }) => {
    const report = await ctx.db.get("reports", reportId);
    const details = report ? await detailsOf(ctx, reportId) : null;
    if (!report?.pdf?.stamped || report.pdf.at !== at || !details?.metadata || pageSays(details.metadata, licenceOf(report)) !== says) {
      await ctx.storage.delete(file);
      return null;
    }
    await swapPage(ctx, reportId, report.pdf, file, bytes);
    return null;
  },
});
