import { PDFDocument, TextRenderingMode, popGraphicsState, pushGraphicsState, setTextRenderingMode } from "@cantoo/pdf-lib";
import { expect, test } from "vitest";
import { onlyPages } from "@/lib/reports/byline-page";
import { extractPdfJsTextPages } from "./pdfjs_extract";

/** A 1-by-1 grey PNG: the picture a scanner makes of a page, small. */
const PICTURE = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

test("a page that is a picture is a scan, with or without its scanner's invisible OCR, and one that shows text is not", async () => {
  const doc = await PDFDocument.create();
  const picture = await doc.embedPng(PICTURE);
  const scanned = (ocr: string | null) => {
    const page = doc.addPage([300, 400]);
    page.drawImage(picture, { x: 0, y: 0, width: 300, height: 400 });
    if (ocr === null) return page;
    page.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible));
    page.drawText(ocr, { x: 20, y: 300, size: 12 });
    page.pushOperators(popGraphicsState());
    return page;
  };
  scanned(null);
  scanned("Ceci est lfexpresoion de toute ma g,rati'tucie.");
  doc.addPage([300, 400]).drawText("A report typed and exported", { x: 20, y: 300, size: 12 });
  // A typed page with a picture on it, after an invisible run the graphics state takes back.
  scanned("hidden").drawText("A caption that shows", { x: 20, y: 100, size: 12 });

  const pdf = await doc.save();
  expect((await extractPdfJsTextPages(pdf.slice().buffer, { scans: 10 })).scans).toEqual([1, 2]);
  // Only the opening pages asked about are looked at.
  expect((await extractPdfJsTextPages(pdf.slice().buffer, { scans: 1 })).scans).toEqual([1]);
  // The pages a transcription is sent, cut out in order.
  const cut = await extractPdfJsTextPages((await onlyPages(pdf, [2, 3])).slice().buffer, { scans: 10 });
  expect(cut.totalPages).toBe(2);
  expect(cut.scans).toEqual([1]);
});
