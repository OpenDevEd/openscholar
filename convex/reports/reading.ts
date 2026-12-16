"use node";

// Reads a report's PDF once it's uploaded (./flow.ts `attachPdf`): its pages and text, which the checks read, and
// its details, which the model set on the admin page reads for the author to correct.
import { keepFile } from "../files/uploads";
import { v } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction } from "../_generated/server";
import { resolveOpenRouterModel } from "../ai/provider";
import { extractPdfJsTextPages } from "../extraction/pdfjs_extract";
import { buildPageTextFromItems } from "../../lib/extraction/pdfjs-text";
import type { BylineTrouble } from "../../lib/reports/byline-page";
import { blankDetails, bylineMismatch, carries, DETAILS_MAX_BYTES, DETAIL_CAPS, DETAIL_TEXT, type Metadata } from "../../lib/reports/report";
import { storedBytes } from "./pdfBytes";
import { FILE_LIMIT, SCAN_LIMIT, SCAN_PAGES, readDetails, transcribe, type Read, type Reader } from "./reader";

/** What the model read, held to what a report keeps: a PDF with more references than that keeps the first of them,
 * a title, keyword or grant number longer than a report holds is cut to fit, and a date still to come is today,
 * each for its author to put right. Nothing a PDF says keeps its details from being saved (`keptDetails`). */
function capped(metadata: Metadata): Metadata {
  const cut = <T,>(list: T[], cap: number) => list.slice(0, cap);
  const word = (text: string) => text.slice(0, DETAIL_TEXT.keyword);
  const today = new Date().toISOString().slice(0, 10);
  return {
    ...metadata,
    title: metadata.title.slice(0, DETAIL_TEXT.title),
    subtitle: metadata.subtitle.slice(0, DETAIL_TEXT.subtitle),
    abstract: metadata.abstract.slice(0, DETAIL_TEXT.abstract),
    date: metadata.date > today ? today : metadata.date,
    authors: cut(metadata.authors, DETAIL_CAPS.authors).map((author) => ({ ...author, affiliations: cut(author.affiliations, DETAIL_CAPS.affiliations), roles: cut(author.roles, DETAIL_CAPS.roles) })),
    topics: cut(metadata.topics, DETAIL_CAPS.topics),
    keywords: cut(metadata.keywords, DETAIL_CAPS.keywords).map(word),
    studyDesigns: cut(metadata.studyDesigns, DETAIL_CAPS.studyDesigns),
    countries: cut(metadata.countries, DETAIL_CAPS.countries),
    funding: cut(metadata.funding, DETAIL_CAPS.funding).map((funding) => ({ ...funding, awards: cut(funding.awards, DETAIL_CAPS.awards).map(word) })),
    references: cut(metadata.references, DETAIL_CAPS.references),
    ...(metadata.citations && { citations: cut(metadata.citations, DETAIL_CAPS.references).map((c) => ({ ...c, text: c.text.slice(0, DETAIL_TEXT.citation) })) }),
    relations: cut(metadata.relations, DETAIL_CAPS.relations),
  };
}

/** The code that adds Openscholar's page, loaded only by a reading that needs it: it brings a PDF library and fonts with it. */
const stamping = () => import("./stamping");

export const read = internalAction({
  args: { reportId: v.id("reports"), at: v.number(), /** A live report's new PDF (./nextPdf.ts), whose details are only offered. */ next: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, { reportId, at, next }) => {
    const job: FunctionReturnType<typeof internal.reports.readingState.begin> = next ? await ctx.runQuery(internal.reports.nextPdf.begin, { reportId, at }) : await ctx.runQuery(internal.reports.readingState.begin, { reportId, at });
    if (!job) return null;
    // The PDF is held once at a time. pdf.js takes the buffer it is given for its own, so whatever needs the bytes
    // after it (the reader of a small PDF, the page that is added) reads them again from storage. Held five times
    // over, as it was, a 100 MB PDF took 563 MB beside the action's own (measured 2026-11-12), past Convex cloud's 512.
    const handed = (await storedBytes(ctx, job.file).catch((error: unknown) => {
      console.error(JSON.stringify({ event: "report-pdf-unread", reportId, name: job.name, error: String(error).slice(0, 300) }));
      return null;
    }))?.buffer as ArrayBuffer | undefined;
    // A file that can't be had is one that couldn't be opened: said so, so its author uploads it again rather than wait.
    if (!handed) {
      await ctx.runMutation(next ? internal.reports.nextPdf.finish : internal.reports.readingState.finish, { reportId, at });
      return null;
    }
    const size = handed.byteLength;
    const bytes = () => storedBytes(ctx, job.file);
    const opened = await extractPdfJsTextPages(handed, { scans: SCAN_PAGES }).catch((error: unknown) => {
      console.error(JSON.stringify({ event: "report-pdf-unopened", reportId, name: job.name, bytes: size, error: String(error).slice(0, 300) }));
      return null;
    });
    if (!opened) {
      await ctx.runMutation(next ? internal.reports.nextPdf.finish : internal.reports.readingState.finish, { reportId, at });
      return null;
    }
    // A PDF that came without a picture of its first page, as a connection's does, gets one drawn here, before the
    // reading that takes a while, so its card shows it soon. One that can't be drawn or kept leaves the report its
    // title page, and the reading goes on.
    if (!job.pictured) {
      try {
        const drawn = await (await import("./cover")).firstPage(await bytes());
        if (drawn) {
          const file = await keepFile(ctx, drawn.picture, { name: `${job.name.replace(/\.pdf$/i, "")}-page-1.jpg`, contentType: "image/jpeg", purpose: "report-cover" });
          await ctx.runMutation(internal.reports.readingState.pictured, { reportId, at, file, shape: drawn.shape, ...(next && { next }) });
        }
      } catch (error) {
        console.error(JSON.stringify({ event: "report-cover-unkept", reportId, error: String(error).slice(0, 300) }));
      }
    }
    // Built from its pieces as the extraction does, so a line break in the PDF is a break, not two words run together.
    // A page Openscholar added before is its own text, not the report's: the reader and the checks are given the rest.
    const texts = opened.pages.map((page) => buildPageTextFromItems(page.items).text);
    const ownTexts = job.stamped ? texts.slice(0, -1) : texts;
    const plain = ownTexts.join("\n");
    // Its opening pages that are scans, never the page Openscholar added. When they all are, it is a scan: its own text
    // is none, or an OCR layer, which the reader is never given (it reads the pictures) and its size is a scan's.
    const scans = opened.scans.filter((n) => n <= ownTexts.length);
    const scanned = !plain.trim() || scans.length === Math.min(SCAN_PAGES, ownTexts.length);
    let reader: Reader | null = null;
    if (job.modelId) {
      try {
        const { model, modelSlug } = await resolveOpenRouterModel(ctx, job.modelId);
        reader = { model, slug: modelSlug, effort: job.effort };
      } catch (error) {
        console.error(JSON.stringify({ event: "report-reader-unresolved", reportId, error: String(error).slice(0, 300) }));
      }
    }
    // Its scanned pages as the model reads them, in place of the text pdf.js finds there, transcribed beside the
    // reading; the text as it is when that fails. They are cut out first, so the whole PDF isn't held while it's read.
    // ponytail: a scan past SCAN_LIMIT isn't cut, which would hold it twice over; it's filled in by hand, as before.
    let transcribing: Promise<string | null> | undefined;
    if (scans.length && reader && size <= SCAN_LIMIT) {
      try {
        const cut = await (await import("../../lib/reports/byline-page")).onlyPages(await bytes(), scans);
        transcribing = transcribe(cut, scans, reader).then(
          (found) => ownTexts.map((text, i) => found.get(i + 1) ?? text).join("\n"),
          (error: unknown) => {
            console.error(JSON.stringify({ event: "report-scan-untranscribed", reportId, pages: scans.length, error: String(error).slice(0, 300) }));
            return null;
          },
        );
      } catch (error) {
        console.error(JSON.stringify({ event: "report-scan-uncut", reportId, error: String(error).slice(0, 300) }));
      }
    }
    let metadata: Metadata | null = null;
    let details: Metadata | undefined;
    let titles: Read["titles"] = [];
    // A report that keeps the details it has is read only for its text and its pages.
    if (!job.kept) {
      try {
        if (!reader) throw new Error("The model that reads PDFs is no longer offered.");
        // The page Openscholar added says details read before: the reader is given the report's own pages, the PDF as
        // its author uploaded it. A PDF too large to send is read from its text, so its bytes are never asked for; a
        // scan too large to be given whole has nothing to be read from (`SCAN_LIMIT`).
        const own = (size > FILE_LIMIT && !scanned) || size > SCAN_LIMIT ? null : job.stamped ? (job.original ? await storedBytes(ctx, job.original) : await (await import("../../lib/reports/byline-page")).withoutLastPage(await bytes())) : await bytes();
        const done = await readDetails({ pdf: own, text: plain, scanned, transcribed: transcribing, fileName: job.name, ownDoi: job.doi, reader });
        const found = capped(done.metadata);
        // A reading that found neither a title nor an abstract read nothing: the author fills the details in, as for one that failed.
        if (!found.title.trim() && !found.abstract.trim()) throw new Error("The reading found no title and no abstract.");
        // Each list within its cap can still add up to more than a report holds: such a reading is filled in by hand too.
        if (JSON.stringify(found).length > DETAILS_MAX_BYTES) throw new Error("The reading is longer than a report holds.");
        metadata = found;
        titles = done.titles.slice(0, DETAIL_CAPS.references);
      } catch (error) {
        console.error(JSON.stringify({ event: "report-details-unread", reportId, error: String(error).slice(0, 600) }));
      }
      details = metadata ?? blankDetails(job.name, "");
      // A PDF that names no author is its signer's until they say otherwise.
      if (!details.authors.length) details.authors = [{ name: job.signer, orcid: "", openalexId: null, affiliations: [], corresponding: true, roles: [] }];
    }
    const read = (await transcribing) ?? plain;
    // No text, even transcribed: said to its author as that, whatever is added to the PDF below.
    const textless = !read.trim();
    // An author who has Openscholar add the byline gets it on a last page, with the report's details as they stand,
    // unless the PDF carries the line already. A page that can't be added leaves the PDF as it was, without the line, which the upload then says.
    let text = job.stamped ? `${read}\n${job.line}` : read;
    let pages = opened.totalPages;
    let withByline: { file: Id<"storedFiles">; bytes: number } | undefined;
    let bylineTrouble: BylineTrouble | undefined;
    if (job.added && !carries(text, job.line)) {
      try {
        // Details a reading couldn't find are a file name and today's date: the page waits for the author's own.
        const known = job.held ?? metadata ?? undefined;
        const added = await (await stamping()).stampedPdf(bytes, { line: job.line, series: job.series, publisher: job.publisher, ...(known && { details: known }) }, { before: texts });
        withByline = { file: await keepFile(ctx, added.file, { name: job.name, contentType: "application/pdf", purpose: "report-pdf" }), bytes: added.bytes };
        text = `${text}\n${job.line}`;
        pages += 1;
      } catch (error) {
        // Its author is told why and what to do: protected against changes, or not a PDF the page can be added to whole;
        // anything else (a byline the page's font can't write) gets the general message.
        bylineTrouble = (error as { trouble?: BylineTrouble }).trouble;
        console.error(JSON.stringify({ event: "report-byline-page-failed", reportId, name: job.name, bytes: size, trouble: bylineTrouble, error: String(error).slice(0, 300) }));
      }
    }
    const textFile = await keepFile(ctx, text, { name: `${job.name}.txt`, contentType: "text/plain; charset=utf-8", purpose: "report-text" });
    // The byline is text the PDF has or hasn't, so its author hears now, at the upload, not after the checks. A scan
    // has no text to look in, and says that instead.
    // An author who asked for the page and didn't get it is told so whether or not the byline check is on.
    const lacksByline = (job.byline !== null && !textless && !carries(text, job.byline)) || (job.added && !carries(text, job.line));
    // A scan holds no text for the checks to read, which matters more to its author than a reading that fell short.
    const trouble = textless ? ("textless" as const) : details && !metadata ? ("unread" as const) : undefined;
    const mismatch = lacksByline && !job.added ? bylineMismatch(text, job.line) : undefined;
    if (next) await ctx.runMutation(internal.reports.nextPdf.finish, { reportId, at, pages, text: textFile, ...(metadata && { metadata }), ...(trouble && { trouble }), ...(lacksByline && { lacksByline }), ...(mismatch && { mismatch }), ...(withByline && { withByline }), ...(bylineTrouble && { bylineTrouble }) });
    else await ctx.runMutation(internal.reports.readingState.finish, { reportId, at, pages, bytes: size, text: textFile, ...(details && { metadata: details }), ...(titles.length && { titles }), ...(trouble && { trouble }), ...(lacksByline && { lacksByline }), ...(mismatch && { mismatch }), ...(details && !metadata && { unread: true }), ...(withByline && { withByline }), ...(bylineTrouble && { bylineTrouble }) });
    return null;
  },
});
