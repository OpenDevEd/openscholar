import { PDFDocument, degrees } from "@cantoo/pdf-lib";
import { expect, test } from "vitest";
import { extractPdfJsTextPages } from "@/convex/extraction/pdfjs_extract";
import { buildPageTextFromItems } from "@/lib/extraction/pdfjs-text";
import { stampedPdf } from "@/convex/reports/stamping";
import { BylinePageError, withBylinePage } from "./byline-page";
import { carries } from "./report";

/** The original as storage gives it, a copy each time: pdf.js takes the buffer it reads. */
const fresh = (pdf: Uint8Array) => () => Promise.resolve(pdf.slice());
const bytesOf = async (made: { file: Blob }) => new Uint8Array(await made.file.arrayBuffer());

const LINE = "Published in Openscholar Reports (ISSN {pending}), https://doi.org/10.53832/openscholar-reports.r100269";
const details = (title: string) => ({ title, subtitle: "", date: "2026-11-11", licence: "CC BY 4.0" as const, authors: [{ name: "Ada Okafor" }, { name: "Ben Ruiz" }] });

/** A PDF's text as a report's reading builds it (convex/reports/reading.ts). */
async function read(pdf: Uint8Array) {
  const opened = await extractPdfJsTextPages(pdf.slice().buffer);
  return { pages: opened.totalPages, text: opened.pages.map((page) => buildPageTextFromItems(page.items).text).join("\n") };
}

test("the page added to a PDF carries the byline where the byline check looks for it, with the report's details", async () => {
  // A narrow page, so the line wraps: the check must still find it whole.
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]).drawText("A report with no byline", { x: 20, y: 300, size: 12 });
  const original = await doc.save();
  expect(carries((await read(original)).text, LINE)).toBe(false);

  const added = await read((await withBylinePage(original, { line: LINE, series: "Openscholar Reports", details: details("Shade trees and maize yields") })).bytes);
  expect(added.pages).toBe(2);
  expect(carries(added.text, LINE)).toBe(true);
  expect(added.text).toContain("A report with no byline");
  expect(added.text).toContain("Shade trees and maize yields");
  expect(added.text).toContain("Ada Okafor, Ben Ruiz");
});

test("a PDF of tiny pages still gets the whole byline", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([100, 100]);
  expect(carries((await read((await withBylinePage(await doc.save(), { line: LINE, series: "Openscholar Reports" })).bytes)).text, LINE)).toBe(true);
});

test("the page is written again with the details as they now are, in place of the one before", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const first = (await withBylinePage(await doc.save(), { line: LINE, series: "Openscholar Reports", details: details("A title read wrongly") })).bytes;
  const again = await read((await withBylinePage(first, { line: LINE, series: "Openscholar Reports", details: details("The title its author set") }, { replaceLast: true })).bytes);
  expect(again.pages).toBe(2);
  expect(again.text).toContain("The title its author set");
  expect(again.text).not.toContain("A title read wrongly");
  expect(carries(again.text, LINE)).toBe(true);
});

test("a title in Cyrillic or Greek is written, one in a script the page's font lacks is left out, and the byline is always there", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const written = await read((await withBylinePage(await doc.save(), { line: LINE, series: "Openscholar Reports", details: details("Тень и урожай кукурузы") })).bytes);
  expect(written.text).toContain("Тень и урожай кукурузы");
  const left = await read((await withBylinePage(await doc.save(), { line: LINE, series: "Openscholar Reports", details: details("遮荫树与玉米产量") })).bytes);
  expect(left.text).not.toContain("遮荫树");
  expect(carries(left.text, LINE)).toBe(true);
});

test("an ordinary PDF keeps every byte it had: the page is appended after them, and checked as a reader opens it", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]).drawText("The report's own page", { x: 50, y: 700, size: 12 });
  const original = await doc.save();
  const made = await stampedPdf(fresh(original), { line: LINE, series: "Openscholar Reports", details: details("A title") });
  expect(made.appended).toBe(true);
  const stored = await bytesOf(made);
  expect(Buffer.from(stored.subarray(0, original.length)).equals(Buffer.from(original))).toBe(true);
  expect((await read(stored)).pages).toBe(2);
  // Made again from the same original, as when the details change, it still has one page added, not two.
  const again = await stampedPdf(fresh(original), { line: LINE, series: "Openscholar Reports", details: details("Another title") });
  expect((await read(await bytesOf(again))).pages).toBe(2);
  expect((await read(await bytesOf(again))).text).toContain("Another title");
});

test("a PDF protected against changes gets the page, written again whole, with its pages' text as it was", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]).drawText("A protected report", { x: 50, y: 700, size: 12 });
  doc.encrypt({ ownerPassword: crypto.randomUUID(), permissions: { modifying: false, copying: false } });
  const original = await doc.save();
  await expect(PDFDocument.load(original)).rejects.toThrow(/encrypted/);
  const made = await stampedPdf(fresh(original), { line: LINE, series: "Openscholar Reports", details: details("A title") });
  expect(made.appended).toBe(false);
  const added = await read(await bytesOf(made));
  expect(added.pages).toBe(2);
  expect(added.text).toContain("A protected report");
  expect(carries(added.text, LINE)).toBe(true);
});

test("a file that isn't a PDF says so as damaged, one that needs a password to open says it is protected, and a byline the font can't write gives no reason", async () => {
  const said = { line: LINE, series: "Openscholar Reports" };
  await expect(withBylinePage(new TextEncoder().encode("not a PDF at all"), said)).rejects.toMatchObject({ trouble: "damaged" });
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  doc.encrypt({ userPassword: crypto.randomUUID(), ownerPassword: crypto.randomUUID() });
  const locked = await doc.save();
  const error = await withBylinePage(locked, said).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(BylinePageError);
  expect(error).toMatchObject({ trouble: "protected" });
  const plain = await PDFDocument.create();
  plain.addPage([595, 842]);
  const arabic = await withBylinePage(await plain.save(), { line: "منشور في سلسلة التقارير", series: "Openscholar Reports" }).catch((caught: unknown) => caught);
  expect(arabic).toBeInstanceOf(Error);
  expect(arabic).not.toBeInstanceOf(BylinePageError);
});

test("a name too long for one line is broken across lines and kept whole", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([420, 300]);
  const series = "Openscholar".repeat(12);
  const added = await read((await withBylinePage(await doc.save(), { line: LINE, series })).bytes);
  expect(carries(added.text, series)).toBe(true);
  expect(carries(added.text, LINE)).toBe(true);
});

test("a page stored upright and turned to read landscape gets an added page that reads landscape too", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]).setRotation(degrees(90));
  const added = (await PDFDocument.load((await withBylinePage(await doc.save(), { line: LINE, series: "Openscholar Reports" })).bytes)).getPage(1);
  expect(added.getSize()).toEqual({ width: 842, height: 595 });
  expect(added.getRotation().angle).toBe(0);
  // A page cropped to landscape reads landscape, whatever size its sheet is.
  const cropped = await PDFDocument.create();
  cropped.addPage([595, 842]).setCropBox(0, 0, 595, 300);
  const page = (await PDFDocument.load((await withBylinePage(await cropped.save(), { line: LINE, series: "Openscholar Reports" })).bytes)).getPage(1).getSize();
  expect(page.width).toBeGreaterThan(page.height);
});

test("a date is written as precisely as the report states it", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const text = async (date: string) => (await read((await withBylinePage(await doc.save(), { line: LINE, series: "Openscholar Reports", details: { ...details("A title"), date } })).bytes)).text;
  expect(await text("2026-10")).toContain("October 2026");
  expect(await text("2026-10")).not.toContain("1 October 2026");
  expect(await text("2026-10-11")).toContain("11 October 2026");
});
