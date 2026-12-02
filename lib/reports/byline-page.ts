import fontkit from "@cantoo/fontkit";
import { EncryptedPDFError, PDFDocument, StandardFonts, rgb, type PDFFont } from "@cantoo/pdf-lib";
import { notoSans, notoSansBold } from "./byline-fonts";
import { dateMoment, licenceName, licenceUrl, dateStyleOf, isAuthor, type Metadata } from "./report";

/** What the page Openscholar adds to a report's PDF says. Everything but the byline is left out when it isn't known yet. */
export type BylinePage = {
  /** The report's byline, word for word: the line the byline check looks for. It names the series' ISSN and the DOI. */
  line: string;
  /** The series the report is published in, none for a report that carries only its publisher, and who publishes it. */
  series: string;
  publisher?: string;
  details?: Pick<Metadata, "title" | "subtitle" | "date" | "licence"> & { authors: Array<Pick<Metadata["authors"][number], "name" | "kind">> };
};

import { PUBLISHER } from "./settings";

/**
 * Why the page couldn't be added, which its author is told with what to do: the PDF is protected against changes
 * and couldn't be opened for them, or it couldn't be read or written whole (damaged, or the page came out wrong).
 */
export type BylineTrouble = "protected" | "damaged";
export class BylinePageError extends Error {
  constructor(
    readonly trouble: BylineTrouble,
    message: string,
  ) {
    super(message);
    this.name = "BylinePageError";
  }
}

/**
 * The PDF opened to have a page added. An ordinary PDF is opened to be appended to, so every byte it had stays as it
 * was. One protected against changes (encrypted with an owner's password and none to open it) is opened as any reader
 * opens it, with the empty password, and is written again whole.
 */
async function opened(pdf: Uint8Array, rewrite: boolean): Promise<{ doc: PDFDocument; appended: boolean; protectedPdf: boolean }> {
  try {
    return { doc: await PDFDocument.load(pdf, { updateMetadata: false, ...(!rewrite && { forIncrementalUpdate: true }) }), appended: !rewrite, protectedPdf: false };
  } catch (error) {
    if (!(error instanceof EncryptedPDFError)) throw new BylinePageError("damaged", String(error));
  }
  try {
    const doc = await PDFDocument.load(pdf, { updateMetadata: false, password: "" });
    // Read with its key, it is written again without one: nothing added is encrypted with a key the file no longer names.
    doc.context.security = undefined;
    doc.context.trailerInfo.Encrypt = undefined;
    return { doc, appended: false, protectedPdf: true };
  } catch (error) {
    throw new BylinePageError("protected", String(error));
  }
}
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.4, 0.4, 0.4);

/** `text` in lines no wider than `width`. A word wider than that, as a long name with no spaces, is broken where it runs out of room. */
function wrap(text: string, font: PDFFont, size: number, width: number) {
  const fits = (words: string) => font.widthOfTextAtSize(words, size) <= width;
  const lines: string[] = [];
  for (let word of text.split(/\s+/).filter(Boolean)) {
    let broken = false;
    while (word.length > 1 && !fits(word)) {
      let cut = word.length - 1;
      while (cut > 1 && !fits(word.slice(0, cut))) cut -= 1;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
      broken = true;
    }
    const tried = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    // The rest of a broken word starts its own line: a space set into it would read as two words.
    if (lines.length && !broken && fits(tried)) lines[lines.length - 1] = tried;
    else lines.push(word);
  }
  return lines;
}

/** The PDF without its last page: a report's own pages, when the last is the one Openscholar added (one from before its original was kept). */
export async function withoutLastPage(pdf: Uint8Array): Promise<Uint8Array> {
  const { doc } = await opened(pdf, true);
  if (doc.getPageCount() > 1) doc.removePage(doc.getPageCount() - 1);
  return await doc.save();
}

/** A PDF of only these pages of `pdf`, by their numbers from 1, in that order: what a scan's transcription is sent. */
export async function onlyPages(pdf: Uint8Array, numbers: number[]): Promise<Uint8Array> {
  const { doc } = await opened(pdf, true);
  const cut = await PDFDocument.create();
  for (const page of await cut.copyPages(doc, numbers.map((n) => n - 1))) cut.addPage(page);
  return await cut.save();
}

/**
 * The PDF with one more page at its end, for an author who has Openscholar add the byline: the series, the report's
 * title, authors, date, licence and publisher, and the byline itself, as text. The page takes the last page's size and
 * orientation as a reader sees it, or one large enough for what it says when that page is smaller; on a larger page
 * the text grows with it. The date is written as precisely as the report states it. Its letters are Noto Sans,
 * embedded, so the PDF needs no font of the reader's (PDF/A asks that); a title or a name in a script it lacks (as
 * Chinese) is left out, and the byline is always written. Made from the PDF its author uploaded, an ordinary PDF
 * keeps every byte it had, the page appended after them (`appended`); a protected one, or one asked to be (`rewrite`),
 * is written again whole (`opened`).
 * `replaceLast` is for a PDF whose last page is one added before its original was kept: that page is taken out and
 * the PDF written again. Throws a BylinePageError.
 */
// ponytail: appended, an ordinary PDF is parsed whole but not written again; a protected one is written whole, about
// twice the file in memory (a 100 MB PDF fits Convex cloud's 512 MB, measured 2026-11-12).
export async function withBylinePage(pdf: Uint8Array, { line, series, publisher = PUBLISHER, details }: BylinePage, { replaceLast = false, rewrite = false, standardFont = false } = {}): Promise<{ bytes: Uint8Array; appended: boolean; protectedPdf: boolean }> {
  const { doc, appended, protectedPdf } = await opened(pdf, replaceLast || rewrite);
  if (replaceLast && doc.getPageCount() > 1) doc.removePage(doc.getPageCount() - 1);
  // The last page as it shows: the part of it a reader sees (its crop box), and one stored upright and turned a quarter
  // by its rotation reads the other way round.
  const lastPage = doc.getPage(doc.getPageCount() - 1);
  const stored = lastPage.getCropBox();
  const turned = lastPage.getRotation().angle % 180 !== 0;
  const last = turned ? { width: stored.height, height: stored.width } : stored;
  // `standardFont`: Helvetica, not embedded, which writes Latin letters only, for a protected PDF an embedded font
  // came out unreadable in (./convex/reports/stamping.ts tries it second).
  if (!standardFont) doc.registerFontkit(fontkit);
  const plain = await doc.embedFont(standardFont ? StandardFonts.Helvetica : notoSans(), { subset: true });
  const bold = await doc.embedFont(standardFont ? StandardFonts.HelveticaBold : notoSansBold(), { subset: true });
  // What the font holds a letter for: one it lacks would print as an empty box.
  const letters = new Set([...plain.getCharacterSet(), ...bold.getCharacterSet()]);
  // The text keeps its size to the page: an A4 page's shorter side, 595 points, writes it at its own size, and a
  // larger page, such as a slide made at 1920 by 1080, writes it larger.
  const scale = Math.max(1, Math.min(last.width, last.height) / 595);
  // Wide enough for a DOI's address on one line.
  const width = Math.max(last.width, 420);
  const margin = Math.min(72 * scale, width / 8);
  const room = width - 2 * margin;
  const writable = (text: string) => [...text].every((char) => /\s/.test(char) || letters.has(char.codePointAt(0)!));
  // The series' own words, which no upload can change: not the PDF's fault, so no reason its author could act on.
  if (!writable(line)) throw new Error("The byline has characters this page can't write.");
  type Row = { text: string; font: PDFFont; size: number; color: typeof INK; gap: number };
  const row = (text: string | undefined, font: PDFFont, size: number, gap: number, color = INK): Row[] => (text?.trim() && writable(text) ? [{ text: text.trim(), font, size: size * scale, color, gap: gap * scale }] : []);
  // As the report states it: 2026, October 2026 or 11 October 2026, never a month or a day it doesn't give.
  const dated = details?.date ? dateMoment(details.date) : null;
  const when = dated ? new Intl.DateTimeFormat("en-GB", dateStyleOf(dated.parts)).format(dated.at) : details?.date;
  const names = details?.authors.filter(isAuthor).map((author) => author.name.trim()).filter(Boolean).join(", ");
  const rows = [
    ...row(series, bold, 14, 0),
    ...row(details?.title, bold, 12, 22),
    ...row(details?.subtitle, plain, 11, 4),
    ...row(names, plain, 11, 10),
    ...row(when, plain, 10, 4, MUTED),
    ...(details ? row(`${licenceName(details.licence)}, ${licenceUrl(details.licence)}`, plain, 10, 18, MUTED) : []),
    ...row(`Published by ${publisher}`, plain, 10, 4, MUTED),
    ...row(line, plain, 11, 22),
  ].map((r) => ({ ...r, lines: wrap(r.text, r.font, r.size, room) }));
  const tall = rows.reduce((sum, r) => sum + r.gap + r.lines.length * r.size * 1.45, 0);
  const height = Math.max(last.height, tall + 2 * margin);
  const page = doc.addPage([width, height]);
  let y = height - margin;
  for (const r of rows) {
    y -= r.gap;
    for (const text of r.lines) {
      y -= r.size * 1.45;
      page.drawText(text, { x: margin, y, size: r.size, font: r.font, color: r.color });
    }
  }
  return { bytes: await doc.save(), appended, protectedPdf };
}
