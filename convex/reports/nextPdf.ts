// A new PDF for a live report (#1696). Its author uploads it with their corrections, or a reviewer with theirs, while
// Zenodo still lets the file under the report's DOI change (`pdfChangeableUntil`): 30 days after it published the
// record. It is read as an upload is, and the details read from it are offered, never put over the form's
// (`nextRead`). The checks read it with the changes, and once they go live it is the report's PDF and its registrars
// are sent it (./corrections.ts `applyChanges`).
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { slugPick } from "../ai/serverModel";
import { effortValidator } from "../aiModelConfig/validators";
import { requireAdmin, requireAdminAs } from "../admins/access";
import { freshUpload } from "../files/uploads";
import { fileRefValidator } from "../files/validators";
import { refuseApps } from "../lib/auth";
import { createError } from "../lib/errors";
import { internalMutation, internalQuery } from "../lib/functions";
import { actingArg, sessionMutation, sharedMutation } from "../lib/userActions";
import { isCoverShape } from "../../lib/papers/cover";
import { REPORT_PDF_BYTES, REPORT_PDF_MB } from "../../lib/files/limits";
import { FILE_NAME_MAX, keptFileAddress, licenceOf, pdfChangeableUntil } from "../../lib/reports/report";
import { BYLINE_CHECK } from "../../lib/reports/settings";
import { byKey, changing, COVER_MAX_BYTES, detailsOf, forget, keepFor } from "./flow";
import { reportSettings, seriesFor } from "./settings";
import { bylineByValidator, bylineTroubleValidator, mismatchValidator, licenceValidator, metadataValidator } from "./validators";

/** Why a live report can't take a new PDF now; null when it can. */
function refusal(report: Doc<"reports">) {
  const until = pdfChangeableUntil(report);
  if (report.status !== "live" || report.step !== "done" || until === null) return "Only a live report's PDF can be replaced here.";
  if (Date.now() > until) return "This report's PDF can't be replaced any more: Zenodo lets a record's file change only for 30 days after it is published.";
  if (report.run) return "This report's checks are running right now. Try again once they are done.";
  if (report.doiUnder) return "This report's DOI is still being registered. Try again once it is.";
  return null;
}

/** A new PDF as those who may change the report see it, with the address it opens at for them (./paper.ts `keptFile`). */
export const nextPdfOut = (key: string, pdf: NonNullable<Doc<"reports">["nextPdf"]>) => ({
  name: pdf.name,
  bytes: pdf.bytes,
  at: pdf.at,
  ...(pdf.pages !== undefined && { pages: pdf.pages }),
  ...(pdf.trouble && { trouble: pdf.trouble }),
  ...(pdf.lacksByline && { lacksByline: true }), ...(pdf.mismatch && { mismatch: pdf.mismatch }),
  ...(pdf.bylineBy && { bylineBy: pdf.bylineBy }),
  ...(pdf.bylineTrouble && { bylineTrouble: pdf.bylineTrouble }),
  url: keptFileAddress(key, "next", pdf.at),
});

/**
 * Changes sent to wait for a reviewer are decided as they were sent, PDF and all: the author's new PDF doesn't change
 * under them. Discarding them frees it.
 */
async function waiting(ctx: MutationCtx, report: Doc<"reports">) {
  if ((await detailsOf(ctx, report._id)).correction) throw createError("CONFLICT", "Your changes are waiting for a reviewer with the PDF they were sent with. Discard them to change it.");
}

/** Whether a live report takes a new PDF now, asked before the browser sends one, so a refusal comes before the upload. */
export const { browser: startNextUpload, delegated: startNextUploadForAccess } = sharedMutation({
  connection: {
    path: "reports/nextPdf:startNextUpload",
    description:
      "Says whether a live report takes a new PDF now, before one is sent: refused once the time for replacing it has passed (`pdfUntil` in reports/flow:get, 30 days after Zenodo published the record), while its checks run and while its DOI is still being registered. Changes nothing.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    const refused = refusal(report);
    if (refused) throw createError("CONFLICT", refused);
    await waiting(ctx, report);
    return null;
  },
});

const attachArgs = { key: v.string(), file: v.id("storedFiles"), name: v.string(), cover: v.optional(v.id("storedFiles")), coverShape: v.optional(v.number()), bylineBy: v.optional(bylineByValidator) };

/** Makes the uploaded file the report's new PDF, in place of one uploaded before, and reads it. Why not, in words, or null. */
async function attach(ctx: MutationCtx, report: Doc<"reports">, userId: Id<"users">, { file, name, cover, coverShape, bylineBy }: { file: Id<"storedFiles">; name: string; cover?: Id<"storedFiles">; coverShape?: number; bylineBy?: Infer<typeof bylineByValidator> }) {
  const stored = await freshUpload(ctx, file, userId, "report-pdf");
  if (!stored) return "The upload didn't arrive. Upload the PDF again.";
  const picture = cover ? await freshUpload(ctx, cover, userId, "report-cover") : null;
  const refused =
    refusal(report) ??
    (!/\.pdf$/i.test(name.trim()) ? "Choose a PDF." : stored.bytes === 0 ? "That file is empty. Choose the PDF again." : stored.bytes > REPORT_PDF_BYTES ? `A report's PDF is at most ${REPORT_PDF_MB} MB.` : null);
  if (refused) {
    await forget(ctx, file, picture ? cover : undefined);
    return refused;
  }
  // One uploaded before for these corrections goes, with what was read from it.
  await forget(ctx, report.nextPdf?.file, report.nextPdf?.original, report.nextPdf?.text, report.nextCover?.file);
  const at = Math.max(Date.now(), (report.nextPdf?.at ?? 0) + 1, (report.pdf?.at ?? 0) + 1);
  const pictured = !!picture && picture.bytes <= COVER_MAX_BYTES && picture.contentType.startsWith("image/");
  if (picture && !pictured) await forget(ctx, cover);
  await keepFor(ctx, report._id, file);
  if (pictured) await keepFor(ctx, report._id, cover!);
  await ctx.db.patch("reportDetails", (await detailsOf(ctx, report._id))._id, { nextRead: undefined });
  // Not a change to the live report: its own moment stays, so its page and communities see nothing until the corrections go live.
  await ctx.db.patch("reports", report._id, {
    nextPdf: { file, name: name.trim().slice(-FILE_NAME_MAX), bytes: stored.bytes, at, by: userId, ...(bylineBy && !report.bylineOff && { bylineBy }) },
    nextCover: pictured ? { file: cover!, at, ...(coverShape !== undefined && isCoverShape(coverShape) && { shape: coverShape }) } : undefined,
  });
  await ctx.scheduler.runAfter(0, internal.reports.reading.read, { reportId: report._id, at, next: true });
  return null;
}

/** Gives up a live report's new PDF, with what was read from it: the report keeps the PDF it has. */
async function drop(ctx: MutationCtx, report: Doc<"reports">) {
  if (!report.nextPdf) return;
  await forget(ctx, report.nextPdf.file, report.nextPdf.original, report.nextPdf.text, report.nextCover?.file);
  await ctx.db.patch("reportDetails", (await detailsOf(ctx, report._id))._id, { nextRead: undefined });
  await ctx.db.patch("reports", report._id, { nextPdf: undefined, nextCover: undefined });
}
export { drop as dropNextPdf };

/** The author, or an admin of its workspace, gives a live report a new PDF with their corrections. */
export const { browser: attachNextPdf, delegated: attachNextPdfForAccess } = sharedMutation({
  connection: {
    path: "reports/nextPdf:attachNextPdf",
    description:
      "Gives a live report a corrected PDF, by the file ID an upload returned, for its author or an admin of its workspace. It is read as the first was, and reports/flow:get shows it under `nextPdf`, with the details read from it under `nextRead`. `bylineBy`, `cover` and `coverShape` mean what they do on reports/flow:attachPdf. " +
      "The public record keeps the old PDF until the corrections are checked with reports/checks:run and go live. Returns null when it took the file, or the reason it didn't, as text.",
  },
  args: attachArgs,
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, actor, { key, ...upload }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    await waiting(ctx, report);
    return await attach(ctx, report, actor.userId, upload);
  },
});

/** An Openscholar reviewer gives a live report a new PDF, to put live with their own edit (./review.ts `editDetails`). */
export const { browser: attachNextPdfAsReviewer, delegated: attachNextPdfAsReviewerForAccess } = sessionMutation({
  connection: {
    path: "reports/nextPdf:attachNextPdfAsReviewer",
    description:
      "Gives a live report a new PDF, as a reviewer, to put live with the reviewer's own edit of its details (reports/checks:editDetails): `file` is the file ID an upload returned, sent with files/uploads:start as purpose report-pdf, which this permission covers, and `name` the file's name, ending in .pdf. `cover`, `coverShape` and `bylineBy` mean what they do on reports/flow:attachPdf. " +
      "It is read as the first was, and reports/review:get then shows it under `nextPdf`, with the details read from it under `nextRead`. Nothing public changes until the edit is saved. Refused while the author's own changes wait (decide them first), and once the time for replacing the PDF has passed (`pdfUntil`). Returns null when it took the file, or the reason it didn't, as text.",
  },
  args: attachArgs,
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { key, ...upload }) => {
    await refuseApps(ctx);
    const reviewer = await requireAdmin(ctx);
    const report = await byKey(ctx, key);
    if (!report) throw createError("NOT_FOUND", "This report was discarded.");
    if ((await detailsOf(ctx, report._id)).correction) throw createError("CONFLICT", "The author's changes to this report are waiting. Approve or decline them first.");
    return await attach(ctx, report, reviewer._id, upload);
  },
});

export const { browser: dropNextPdfFor, delegated: dropNextPdfForForAccess } = sharedMutation({
  connection: {
    path: "reports/nextPdf:dropNextPdfFor",
    description:
      "Takes back a new PDF sent for a live report (reports/nextPdf:attachNextPdf) before it has gone live: the report keeps the PDF it has. Refused while the report's changes are being checked, and once changes wait for a reviewer with that PDF: those are given up whole with reports/flow:discardChanges.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    if (report.run?.changes) throw createError("CONFLICT", "Your changes are being checked right now. Try again once they are done.");
    await waiting(ctx, report);
    await drop(ctx, report);
    return null;
  },
});

export const { browser: dropNextPdfAsReviewer, delegated: dropNextPdfAsReviewerForAccess } = sessionMutation({
  connection: {
    path: "reports/nextPdf:dropNextPdfAsReviewer",
    description: "Takes back a new PDF given to a live report before it has gone live, as a reviewer: the report keeps the PDF it has. Does nothing while changes with that PDF are being checked.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, { key }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const report = await byKey(ctx, key);
    if (report && !report.run?.changes) await drop(ctx, report);
    return null;
  },
});

/**
 * The page Openscholar added to a reviewer's new PDF, to be written again with the details of their edit before it
 * goes live (./checks.ts `editDetails`); null when it has none.
 */
export const reviewerPage = internalQuery({
  args: { key: v.string(), ...actingArg },
  returns: v.union(v.null(), v.object({ reportId: v.id("reports"), licence: licenceValidator, page: v.object({ file: fileRefValidator, name: v.string(), at: v.number(), line: v.string(), series: v.string(), publisher: v.string(), original: v.optional(fileRefValidator), next: v.literal(true) }) })),
  handler: async (ctx, { key, actingAs }) => {
    await requireAdminAs(ctx, actingAs);
    const report = await byKey(ctx, key);
    const pdf = report?.nextPdf;
    if (!report || !pdf?.stamped || pdf.pages === undefined) return null;
    const series = await seriesFor(ctx, report);
    return { reportId: report._id, licence: licenceOf(report), page: { file: pdf.file, name: pdf.name, ...(pdf.original && { original: pdf.original }), at: pdf.at, line: report.byline, series: series.name, publisher: series.publisher, next: true as const } };
  },
});

/** The new PDF to read, as ./readingState.ts `begin` gives one; null once another replaced it or it was given up. */
export const begin = internalQuery({
  args: { reportId: v.id("reports"), at: v.number() },
  returns: v.union(v.null(), v.object({ file: fileRefValidator, name: v.string(), doi: v.string(), signer: v.string(), line: v.string(), added: v.boolean(), stamped: v.boolean(), original: v.optional(fileRefValidator), series: v.string(), publisher: v.string(), held: v.optional(metadataValidator), byline: v.union(v.string(), v.null()), modelId: v.union(v.id("models"), v.null()), effort: v.optional(effortValidator), kept: v.boolean() , pictured: v.boolean() })),
  handler: async (ctx, { reportId, at }) => {
    const report = await ctx.db.get("reports", reportId);
    const pdf = report?.nextPdf;
    if (!report || !pdf || pdf.at !== at || report.status !== "live") return null;
    const settings = await reportSettings(ctx, report.workspaceId);
    const pick = await slugPick(ctx, settings.metadataModelId, settings.metadataEffort, "extraction");
    const series = await seriesFor(ctx, report);
    // The page Openscholar adds prints the details the report has; the ones read from the new PDF are only offered.
    const held = (await detailsOf(ctx, reportId)).metadata;
    return { file: pdf.file, name: pdf.name, doi: report.doi, signer: report.signedBy.name, line: report.byline, added: !report.bylineOff && pdf.bylineBy === "added", stamped: false, series: series.name, publisher: series.publisher, ...(held && { held }), byline: !report.bylineOff && settings.checks.some((check) => check.id === BYLINE_CHECK && check.enabled) ? report.byline : null, modelId: pick?.modelId ?? null, ...(pick?.effort && { effort: pick.effort }), kept: false, pictured: !!report.nextCover };
  },
});

/**
 * What reading the new PDF found: its pages and text, the page Openscholar added to it, and the details read from it,
 * kept to be offered. A reading of a PDF replaced or given up meanwhile saves nothing.
 */
export const finish = internalMutation({
  args: { reportId: v.id("reports"), at: v.number(), pages: v.optional(v.number()), text: v.optional(fileRefValidator), metadata: v.optional(metadataValidator), trouble: v.optional(v.union(v.literal("textless"), v.literal("unread"))), lacksByline: v.optional(v.boolean()), mismatch: v.optional(mismatchValidator), withByline: v.optional(v.object({ file: fileRefValidator, bytes: v.number() })), bylineTrouble: v.optional(bylineTroubleValidator) },
  returns: v.null(),
  handler: async (ctx, { reportId, at, pages, text, metadata, trouble, lacksByline, mismatch, withByline, bylineTrouble }) => {
    const report = await ctx.db.get("reports", reportId);
    const next = report?.nextPdf;
    if (!report || !next || next.at !== at || report.status !== "live") {
      await forget(ctx, text, withByline?.file);
      return null;
    }
    const pdf = withByline ? { ...next, ...withByline, stamped: true, original: next.file } : next;
    if (withByline) await keepFor(ctx, reportId, withByline.file);
    if (pages === undefined) {
      await forget(ctx, text);
      await ctx.db.patch("reports", reportId, { nextPdf: { ...pdf, trouble: "unopened" } });
      return null;
    }
    if (text) await keepFor(ctx, reportId, text);
    if (metadata) await ctx.db.patch("reportDetails", (await detailsOf(ctx, reportId))._id, { nextRead: metadata });
    await ctx.db.patch("reports", reportId, { nextPdf: { ...pdf, pages, text, trouble, ...(lacksByline && { lacksByline }), ...(mismatch && { mismatch }), ...(lacksByline && bylineTrouble && { bylineTrouble }) } });
    return null;
  },
});
