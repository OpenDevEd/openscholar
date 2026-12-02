type PdfJsModule = {
  OPS: Record<string, number>;
  getDocument: (options: Record<string, unknown>) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getTextContent: (options: Record<string, unknown>) => Promise<{
          items: Array<{ str?: string; hasEOL?: boolean }>;
        }>;
        getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
        cleanup: () => boolean;
      }>;
      destroy?: () => Promise<void> | void;
    }>;
  };
};

type PdfJsTextItem = {
  str: string;
  hasEOL?: boolean;
};

export type PdfPageText = {
  pageNumber: number;
  text: string;
  items: PdfJsTextItem[];
};

/**
 * Each page's text, from page `from` on (the first by default): `totalPages` counts them all. With `scans`, the numbers
 * of those of the first `scans` pages that are scans (`scanned`).
 */
export async function extractPdfJsTextPages(
  pdfBuffer: ArrayBuffer,
  { from = 1, scans = 0 }: { from?: number; scans?: number } = {}
): Promise<{ pages: PdfPageText[]; totalPages: number; scans: number[] }> {
  // pdf.js builds a DOMMatrix as it loads, for drawing pages, and takes the class from a canvas package a Convex
  // action doesn't have. Reading text draws nothing, so an empty stand-in is enough to let it load.
  (globalThis as { DOMMatrix?: unknown }).DOMMatrix ??= class DOMMatrix {};
  // Bundled into a Convex action, pdf.js can't find its worker's file beside it, so the worker is loaded here and
  // handed over the way pdf.js looks for it first.
  // @ts-expect-error pdf.js ships no types for its worker's file.
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as PdfJsModule;
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBuffer),
    disableWorker: true,
    isEvalSupported: false,
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;
  const pages: PdfPageText[] = [];
  const scanned: number[] = [];

  try {
    for (let pageNumber = Math.max(1, from); pageNumber <= totalPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent({
        disableNormalization: false,
        includeMarkedContent: false,
      });

      const pageTextItems: PdfJsTextItem[] = [];
      let pageText = "";

      for (const item of textContent.items) {
        const textItem = item as { str?: string; hasEOL?: boolean };
        if (typeof textItem.str !== "string") continue;
        pageTextItems.push({
          str: textItem.str,
          hasEOL: textItem.hasEOL,
        });
        pageText += textItem.str;
      }

      pages.push({
        pageNumber,
        text: pageText,
        items: pageTextItems,
      });
      if (pageNumber < from + scans && (await isScan(page, pdfjs.OPS))) scanned.push(pageNumber);
      // What pdf.js kept to draw the page goes once its text is out, so a long PDF doesn't hold every page's at once.
      page.cleanup();
    }
  } finally {
    await pdf.destroy?.();
  }

  return { pages, totalPages, scans: scanned };
}

/**
 * Whether a page is a scan: a picture of a page, with no text drawn over it or only text drawn invisibly (rendering
 * mode 3), the layer a scanner's OCR lays over its picture for search, of whatever quality it read. A page that shows
 * text of its own is not, pictures on it or not.
 */
async function isScan(page: { getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[][] }> }, OPS: Record<string, number>) {
  const shows = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);
  const paints = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObject]);
  const { fnArray, argsArray } = await page.getOperatorList();
  // The rendering mode is graphics state: a restore takes it back to what it was at its save.
  const saved: number[] = [];
  let mode = 0;
  let picture = false;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i]!;
    // A form's drawing saves and restores the state around itself, as `q` and `Q` do.
    if (fn === OPS.save || fn === OPS.paintFormXObjectBegin) saved.push(mode);
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) mode = saved.pop() ?? 0;
    else if (fn === OPS.setTextRenderingMode) mode = argsArray[i]![0] as number;
    else if (shows.has(fn) && mode !== 3) return false;
    else if (paints.has(fn)) picture = true;
  }
  return picture;
}
