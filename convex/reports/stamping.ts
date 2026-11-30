// The page Openscholar adds to a report's PDF (lib/reports/byline-page.ts), checked as a reader opens the PDF before
// it takes the uploaded one's place: one page more, every page of the report with the text it had, and the byline on
// the last. The Node actions that add the page (./reading.ts) and write it again (./checks.ts) load it when they do:
// it brings a PDF library and its fonts with it.
import { extractPdfJsTextPages } from "../extraction/pdfjs_extract";
import { buildPageTextFromItems } from "../../lib/extraction/pdfjs-text";
import { BylinePageError, withBylinePage, type BylinePage } from "../../lib/reports/byline-page";
import { carries } from "../../lib/reports/report";

/** Each page's text as pdf.js reads it, from page `from` on, with how many pages it has. pdf.js takes the buffer it is given, so `pdf` can't be used after. */
export async function readPdf(pdf: Uint8Array, from = 1) {
  const own = pdf.byteOffset === 0 && pdf.byteLength === pdf.buffer.byteLength ? pdf.buffer : pdf.slice().buffer;
  const opened = await extractPdfJsTextPages(own as ArrayBuffer, { from });
  return { pages: opened.totalPages, texts: opened.pages.map((page) => buildPageTextFromItems(page.items).text) };
}
export const pageTexts = async (pdf: Uint8Array) => (await readPdf(pdf)).texts;

/**
 * What is wrong with the PDF made, as pdf.js opens it; null when it has the page and every other page as it was.
 * Appended, the PDF keeps every byte its pages had, so only the page added is read: the rest of a large PDF would
 * take as much memory again (a 94 MB PDF, 200 MB more, 2026-11-30).
 */
async function wrongWith(made: Uint8Array, appended: boolean, before: string[], line: string, replaceLast: boolean) {
  const kept = replaceLast ? before.slice(0, -1) : before;
  const after = await readPdf(made, appended ? kept.length + 1 : 1).catch((error: unknown) => `It couldn't be opened: ${String(error).slice(0, 200)}`);
  if (typeof after === "string") return after;
  if (after.pages !== kept.length + 1) return `It has ${after.pages} pages, not ${kept.length + 1}.`;
  const changed = appended ? -1 : kept.findIndex((text, i) => text !== after.texts[i]);
  if (changed >= 0) return `Page ${changed + 1}'s text changed when the page was added.`;
  return carries(after.texts.at(-1) ?? "", line) ? null : "The added page doesn't carry the byline.";
}

/**
 * The PDF `read` gives (as its author uploaded it) with the page added, opened again to be sure of it, as the file to
 * store. `before` is its pages' text when the caller has read it already. With `replaceLast` (a PDF stamped before its
 * original was kept) the last page is the one that goes.
 * Throws a BylinePageError: "protected" when such a PDF still came out wrong, "damaged" when the PDF couldn't be read
 * or written whole; any other error (a byline the font can't write) has no reason an author could act on.
 */
// ponytail: the original is read again for each try and let go once the page is added, and pdf.js is given the PDF
// made, not a copy. Adding the page to a 94 MB PDF took about 360 MB on top of reading it (2026-11-30): fine on our
// self-hosted backends, whose containers have no memory limit, past Convex cloud's 512 MB if it ever moves there.
export async function stampedPdf(read: () => Promise<Uint8Array>, page: BylinePage, { before, replaceLast = false }: { before?: string[]; replaceLast?: boolean } = {}) {
  const texts = before ?? (await pageTexts(await read()));
  // Appended first; a PDF whose own structure didn't take the page that way (one of 316 on 2026-11-30 lost 7 of its 9
  // pages) is written again whole; then with Helvetica, which came out readable in some an embedded font didn't.
  let wrong = "";
  let protectedPdf = false;
  for (const how of [{}, { rewrite: true }, { rewrite: true, standardFont: true }]) {
    const made = await withBylinePage(await read(), page, { replaceLast, ...how });
    protectedPdf = made.protectedPdf;
    const file = new Blob([made.bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
    const bytes = made.bytes.byteLength;
    wrong = (await wrongWith(made.bytes, made.appended, texts, page.line, replaceLast)) ?? "";
    if (!wrong) return { file, bytes, appended: made.appended };
  }
  throw new BylinePageError(protectedPdf ? "protected" : "damaged", wrong);
}
