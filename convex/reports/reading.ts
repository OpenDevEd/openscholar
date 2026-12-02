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
import { blankDetails, carries, DETAILS_MAX_BYTES, DETAIL_CAPS, DETAIL_TEXT, type Metadata } from "../../lib/reports/report";
import { storedBytes } from "./pdfBytes";
import { FILE_LIMIT, SCAN_LIMIT, readDetails, type Read } from "./reader";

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
    const opened = await extractPdfJsTextPages(handed).catch((error: unknown) => {
      console.error(JSON.stringify({ event: "report-pdf-unopened", reportId, name: job.name, bytes: size, error: String(error).slice(0, 300) }));
      return null;
    });
    if (!opened) {
      await ctx.runMutation(next ? internal.reports.nextPdf.finish : internal.reports.readingState.finish, { reportId, at });
      return null;
    }
    // Built from its pieces as the extraction does, so a line break in the PDF is a break, not two words run together.
    // A page Openscholar added before is its own text, not the report's: the reader and the checks are given the rest.
    const texts = opened.pages.map((page) => buildPageTextFromItems(page.items).text);
    const read = (job.stamped ? texts.slice(0, -1) : texts).join("\n");
    // A scan holds no text: said to its author as that, whatever is added to the PDF below.
    const scanned = !read.trim();
    let metadata: Metadata | null = null;
    let details: Metadata | undefined;
    let titles: Read["titles"] = [];
    // A report that keeps the details it has is read only for its text and its pages.
    if (!job.kept) {
      try {
        if (!job.modelId) throw new Error("The model that reads PDFs is no longer offered.");
        const { model, modelSlug } = await resolveOpenRouterModel(ctx, job.modelId);
        // The page Openscholar added says details read before: the reader is given the report's own pages, the PDF as
        // its author uploaded it. A PDF too large to send is read from its text, so its bytes are never asked for; a
        // scan too large to be given whole has nothing to be read from (`SCAN_LIMIT`).
        const own = (size > FILE_LIMIT && !scanned) || size > SCAN_LIMIT ? null : job.stamped ? (job.original ? await storedBytes(ctx, job.original) : await (await import("../../lib/reports/byline-page")).withoutLastPage(await bytes())) : await bytes();
        const done = await readDetails({ pdf: own, text: read, fileName: job.name, ownDoi: job.doi, reader: { model, slug: modelSlug, effort: job.effort } });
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
    const lacksByline = (job.byline !== null && !scanned && !carries(text, job.byline)) || (job.added && !carries(text, job.line));
    // A scan holds no text for the checks to read, which matters more to its author than a reading that fell short.
    const trouble = scanned ? ("textless" as const) : details && !metadata ? ("unread" as const) : undefined;
    if (next) await ctx.runMutation(internal.reports.nextPdf.finish, { reportId, at, pages, text: textFile, ...(metadata && { metadata }), ...(trouble && { trouble }), ...(lacksByline && { lacksByline }), ...(withByline && { withByline }), ...(bylineTrouble && { bylineTrouble }) });
    else await ctx.runMutation(internal.reports.readingState.finish, { reportId, at, pages, bytes: size, text: textFile, ...(details && { metadata: details }), ...(titles.length && { titles }), ...(trouble && { trouble }), ...(lacksByline && { lacksByline }), ...(details && !metadata && { unread: true }), ...(withByline && { withByline }), ...(bylineTrouble && { bylineTrouble }) });
    return null;
  },
});
