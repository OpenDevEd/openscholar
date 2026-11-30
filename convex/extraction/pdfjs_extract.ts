type PdfJsModule = {
  getDocument: (options: Record<string, unknown>) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getTextContent: (options: Record<string, unknown>) => Promise<{
          items: Array<{ str?: string; hasEOL?: boolean }>;
        }>;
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

/** Each page's text, from page `from` on (the first by default): `totalPages` counts them all. */
export async function extractPdfJsTextPages(
  pdfBuffer: ArrayBuffer,
  { from = 1 }: { from?: number } = {}
): Promise<{ pages: PdfPageText[]; totalPages: number }> {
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
      // What pdf.js kept to draw the page goes once its text is out, so a long PDF doesn't hold every page's at once.
      page.cleanup();
    }
  } finally {
    await pdf.destroy?.();
  }

  return { pages, totalPages };
}
