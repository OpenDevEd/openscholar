// What ./reading.ts, the action that reads an uploaded PDF, reads before it starts and saves when it's done.
import { v } from "convex/values";
import { fileRefValidator } from "../files/validators";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "../lib/functions";
import { slugPick } from "../ai/serverModel";
import { effortValidator } from "../aiModelConfig/validators";
import { byKey, changing, detailsOf, forget, keepFor, keptDetails, touch } from "./flow";
import { requireAdmin, requireAdminAs } from "../admins/access";
import { actingArg } from "../lib/userActions";
import { actorValidator } from "../workspaces/actor";
import { createError } from "../lib/errors";
import { notify } from "./mail";
import { startLookup } from "./referenceLookup";
import { onReport } from "../presence";
import { internal } from "../_generated/api";
import { PRESENCE_HEARTBEAT_MS } from "../../lib/assistant/presence";
import { reportSettings, seriesFor } from "./settings";
import { BYLINE_CHECK } from "../../lib/reports/settings";
import { register } from "./registering";
import { bylineTroubleValidator, mismatchValidator, licenceValidator, lookupTitlesValidator, metadataValidator } from "./validators";
import type { Doc, Id } from "../_generated/dataModel";
import type { FileRef } from "../files/validators";
import { licenceOf, pdfChangeableUntil, type Licence, type Metadata } from "../../lib/reports/report";
import { isCoverShape } from "../../lib/papers/cover";

/** The PDF to read and the model that reads it; null when a newer PDF replaced it or the report is past its details. */
export const begin = internalQuery({
  args: { reportId: v.id("reports"), at: v.number() },
  returns: v.union(v.null(), v.object({ file: fileRefValidator, name: v.string(), doi: v.string(), signer: v.string(), /** The report's byline, and whether its author has Openscholar add it to the PDF on a last page. */ line: v.string(), added: v.boolean(), /** Its last page is one Openscholar added before. */ stamped: v.boolean(), /** The PDF as its author uploaded it, kept beside a stamped one. */ original: v.optional(fileRefValidator), /** The series the report is published in, who publishes it, and the details it keeps, which that page prints. */ series: v.string(), publisher: v.string(), held: v.optional(metadataValidator), /** The line the byline check looks for in the PDF; null while that check is switched off. */ byline: v.union(v.string(), v.null()), modelId: v.union(v.id("models"), v.null()), effort: v.optional(effortValidator), /** The report has details already, from the PDF this one replaces: they are kept, and this one's aren't read. */ kept: v.boolean() , /** A picture of its first page came with it, drawn by the browser that uploaded it: one that came with none is drawn by the reading (./cover.ts). */ pictured: v.boolean() })),
  handler: async (ctx, { reportId, at }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report?.pdf || report.pdf.at !== at || report.step === "done") return null;
    const settings = await reportSettings(ctx, report.workspaceId);
    const pick = await slugPick(ctx, settings.metadataModelId, settings.metadataEffort, "extraction");
    const held = (await detailsOf(ctx, reportId)).metadata;
    const series = await seriesFor(ctx, report);
    const kept = held !== undefined;
    return { file: report.pdf.file, name: report.pdf.name, doi: report.doi, signer: report.signedBy.name, line: report.byline, added: !report.bylineOff && report.pdf.bylineBy === "added", stamped: !!report.pdf.stamped, ...(report.pdf.original && { original: report.pdf.original }), series: series.name, publisher: series.publisher, ...(held && { held }), byline: !report.bylineOff && settings.checks.some((check) => check.id === BYLINE_CHECK && check.enabled) ? report.byline : null, modelId: pick?.modelId ?? null, ...(pick?.effort && { effort: pick.effort }), kept, pictured: !!report.cover };
  },
});

/**
 * What an abstract is written from (./abstract.ts): the text its PDF's reading kept, the model the admin page sets for
 * reading, and the report's language. Its author, or a reviewer when no workspace is given.
 */
export const abstractSource = internalQuery({
  args: { actor: v.optional(actorValidator), key: v.string() },
  returns: v.object({ text: fileRefValidator, modelId: v.union(v.id("models"), v.null()), effort: v.optional(effortValidator) }),
  handler: async (ctx, { actor, key }) => {
    const report = actor ? await changing(ctx, actor, key) : (await requireAdmin(ctx), await byKey(ctx, key));
    // A live report's new PDF is the one its changes go live with: an abstract for them is written from it.
    const text = report?.nextPdf ? report.nextPdf.text : report?.pdf?.text;
    if (!report || !text) throw createError("CONFLICT", "This report's PDF has no text to write an abstract from. Type one instead.");
    const settings = await reportSettings(ctx, report.workspaceId);
    const pick = await slugPick(ctx, settings.metadataModelId, settings.metadataEffort, "extraction");
    return { text, modelId: pick?.modelId ?? null, ...(pick?.effort && { effort: pick.effort }) };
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
  args: { reportId: v.id("reports"), at: v.number(), pages: v.optional(v.number()), /** The size of the file read, which a PDF put back to the one uploaded (reports/ownDoi.ts) takes. */ bytes: v.optional(v.number()), text: v.optional(fileRefValidator), metadata: v.optional(metadataValidator), trouble: v.optional(v.union(v.literal("textless"), v.literal("unread"))), /** Its text doesn't carry the byline: the report stays at the upload, which says so, with the way on to its details. */ lacksByline: v.optional(v.boolean()), mismatch: v.optional(mismatchValidator), /** The details couldn't be read from it, whatever else is wrong with it. */ unread: v.optional(v.boolean()), /** The PDF with the byline's page added, which readers get in place of the one uploaded. */ withByline: v.optional(v.object({ file: fileRefValidator, bytes: v.number() })), /** Why the page asked for couldn't be added. */ bylineTrouble: v.optional(bylineTroubleValidator), /** The titles of the works its references without a DOI cite, which their lookup searches by. */ titles: v.optional(lookupTitlesValidator) },
  returns: v.null(),
  handler: async (ctx, { reportId, at, pages, bytes, text, metadata, trouble, lacksByline, mismatch, unread, withByline, bylineTrouble, titles }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report?.pdf || report.pdf.at !== at || report.step === "done") {
      await forget(ctx, text, withByline?.file);
      return null;
    }
    // The PDF with the byline's page added is the one readers get; the one uploaded is kept as its original, which
    // the page is made from again when the details change.
    const original = report.pdf.original ?? report.pdf.file;
    const pdf = withByline ? { ...report.pdf, ...withByline, stamped: true, original } : { ...report.pdf, ...(bytes !== undefined && { bytes }) };
    if (withByline) {
      if (report.pdf.file !== original) await forget(ctx, report.pdf.file);
      await keepFor(ctx, reportId, withByline.file);
    }
    const details = await detailsOf(ctx, reportId);
    // Details the report already has, from the PDF this one replaces, stay as their author left them.
    const held = details.metadata;
    // A PDF that couldn't be opened has no pages.
    if (pages === undefined || (!metadata && !held)) {
      await forget(ctx, text);
      await touch(ctx, report, { pdf: { ...pdf, trouble: "unopened" } });
      await notify(ctx, reportId, "pdf-unopened");
      return null;
    }
    if (text) await keepFor(ctx, reportId, text);
    const profile = (await ctx.db.get("users", report.ownerId))?.profile;
    // Where its DOI leads, if its author picked it on the DOI step, goes into the details made now.
    const kept = held ?? keptDetails({ ...signerFilledIn(metadata!, report.signedBy.name, profile), ...(report.landing && { landing: report.landing }) }, licenceOf(report));
    if (!held) {
      await ctx.db.patch("reportDetails", details._id, { metadata: kept });
      await startLookup(ctx, details._id, reportId, kept.citations ?? [], titles ?? []);
    }
    // An author who went back to the DOI while the PDF was being read stays there: the reading moves on only a
    // report still waiting at its upload.
    const step = report.step === "doi" ? "doi" : lacksByline ? "upload" : "details";
    await touch(ctx, report, { pdf: { ...pdf, pages, text, trouble, ...(lacksByline && { lacksByline }), ...(mismatch && { mismatch }), ...(lacksByline && bylineTrouble && { bylineTrouble }), ...(held && { kept: true }) }, step, title: kept.title.trim() || undefined });
    // The team hears of a reading that failed, of a scan's too: what its author is told first is that it has no text.
    if (unread) await notify(ctx, reportId, "pdf-unread");
    // Whoever uploaded it hears its details are ready if they have left: asked once a page closed without a word has
    // dropped out of the report's room.
    if (pdf.by) await ctx.scheduler.runAfter(AWAY_MS, internal.reports.readingState.mailIfAway, { reportId, at, ...(unread && { unread }) });
    return null;
  },
});

/**
 * Keeps the picture a reading drew of a PDF's first page (./cover.ts), for the PDF it was drawn from: the report's own,
 * or with `next` a live report's new one. A PDF replaced meanwhile, or a report that has a picture, gives it up: a
 * PDF read again keeps the picture it had (./flow.ts `readPdfAgain`).
 */
export const pictured = internalMutation({
  args: { reportId: v.id("reports"), at: v.number(), next: v.optional(v.boolean()), file: v.id("storedFiles"), shape: v.number() },
  returns: v.null(),
  handler: async (ctx, { reportId, at, next, file, shape }) => {
    const report = await ctx.db.get("reports", reportId);
    const [pdf, has] = next ? [report?.nextPdf, report?.nextCover] : [report?.pdf, report?.cover];
    if (!report || pdf?.at !== at || has) return void (await forget(ctx, file));
    const cover = { file, at, ...(isCoverShape(shape) && { shape }) };
    await keepFor(ctx, reportId, file);
    await ctx.db.patch("reports", reportId, next ? { nextCover: cover } : { cover });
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
  args: { reportId: v.id("reports"), /** The run of checks whose details the page says: an older run's page never replaces a newer one's. */ runId: v.optional(v.string()), at: v.number(), file: fileRefValidator, bytes: v.number(), /** The page is a live report's new PDF's (./nextPdf.ts), written for a reviewer's edit when no run is named. */ next: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, { reportId, runId, at, file, bytes, next }) => {
    const report = await ctx.db.get("reports", reportId);
    const pdf = next ? report?.nextPdf : report?.pdf;
    if (!report || !pdf?.stamped || pdf.at !== at || (runId === undefined ? !next || report.run : report.run?.id !== runId)) {
      await forget(ctx, file);
      return null;
    }
    await swapPage(ctx, report, file, bytes, next ? "nextPdf" : "pdf");
    return null;
  },
});

/**
 * The PDF with its page made again takes the place of the one before. Not a change its author made: the report's own
 * moment stays as it was. A published report's registrars that hold its file are sent the new one with its next
 * registration (./registrar.ts), Zenodo only while it still lets the record's file change.
 */
export async function swapPage(ctx: MutationCtx, report: Doc<"reports">, file: FileRef, bytes: number, which: "pdf" | "nextPdf" = "pdf") {
  const pdf = report[which]!;
  await forget(ctx, pdf.file);
  await keepFor(ctx, report._id, file);
  const zenodo = report.registration.zenodo && Date.now() <= (pdfChangeableUntil(report) ?? 0);
  const docid = report.registration.docid;
  const sent = which === "pdf" && report.activatedAt !== undefined && (zenodo || docid);
  await ctx.db.patch("reports", report._id, { [which]: { ...pdf, file, bytes }, ...(sent && { filePending: { ...(report.filePending?.at === pdf.at && report.filePending), at: pdf.at, ...(zenodo && { zenodo: true as const }), ...(docid && { docid: true as const }) } }) });
}

/** What a report's added page says of its details (lib/reports/byline-page.ts), to tell a page made from details that have changed since. */
const pageSays = (details: Metadata, licence: Licence) => JSON.stringify([details.title, details.subtitle, details.date, licence, details.authors.map((author) => [author.name, author.kind ?? null])]);

/** The page Openscholar added to a report's PDF, as ./checks.ts writes it again. */
const addedPageValidator = v.object({ file: fileRefValidator, original: v.optional(fileRefValidator), name: v.string(), at: v.number(), line: v.string(), series: v.string(), publisher: v.string() });

/** The page Openscholar added to a report's PDF, to write again; null for a report without one. */
async function addedPage(ctx: QueryCtx, report: Doc<"reports">) {
  if (!report.pdf?.stamped) return null;
  const series = await seriesFor(ctx, report);
  return { file: report.pdf.file, ...(report.pdf.original && { original: report.pdf.original }), name: report.pdf.name, at: report.pdf.at, line: report.byline, series: series.name, publisher: series.publisher };
}

/** A live report whose corrections just went live, with the page Openscholar added to its PDF, to make that page again with them. */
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
  args: { key: v.string(), ...actingArg },
  returns: v.union(v.null(), v.object({ page: addedPageValidator, licence: licenceValidator })),
  handler: async (ctx, { key, actingAs }) => {
    await requireAdminAs(ctx, actingAs);
    const report = await byKey(ctx, key);
    // A new PDF the edit puts live has its own page (./nextPdf.ts `reviewerPage`): the one it replaces isn't written.
    const page = report && !report.nextPdf && (await addedPage(ctx, report));
    return report && page ? { page, licence: licenceOf(report) } : null;
  },
});

/**
 * The page made again by `pageToRedo`'s answer; given up when the PDF was replaced, or the details changed again,
 * meanwhile, which answers false: what changed them has the registrars sent it.
 */
export const pageRedone = internalMutation({
  args: { reportId: v.id("reports"), at: v.number(), says: v.string(), file: fileRefValidator, bytes: v.number() },
  returns: v.boolean(),
  handler: async (ctx, { reportId, at, says, file, bytes }) => {
    const report = await ctx.db.get("reports", reportId);
    const details = report ? await detailsOf(ctx, reportId) : null;
    if (!report?.pdf?.stamped || report.pdf.at !== at || !details?.metadata || pageSays(details.metadata, licenceOf(report)) !== says) {
      await forget(ctx, file);
      return false;
    }
    await swapPage(ctx, report, file, bytes);
    return true;
  },
});

/** A page written for an edit that was then refused: nothing holds it. */
export const pageUnused = internalMutation({
  args: { file: fileRefValidator },
  returns: v.null(),
  handler: async (ctx, { file }) => {
    await forget(ctx, file);
    return null;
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
