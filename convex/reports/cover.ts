"use node";

// The picture of a report's first page, drawn here when its PDF came without one: a connection sends a PDF from no
// browser, and the browser that uploads one draws the same picture itself (lib/reports/draw-cover.ts). pdf.js renders
// page 1 on a canvas, as a community's server does for its covers. The canvas is a native package the backend installs
// (convex.json `externalPackages`), loaded only here and only when a picture is to be drawn: a reading never waits on it.
import { loadPdfJs } from "../extraction/pdfjs_extract";
import { COVER_QUALITY, COVER_WIDTH } from "../../lib/papers/cover";
import { pdfAssets } from "../../lib/pdf-assets";

/** How long one of pdf.js's own files (a standard font, a character map) may take to arrive. */
const ASSET_MS = 15_000;

const fetched = async (url: string) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(ASSET_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return new Uint8Array(await response.arrayBuffer());
};

/** What a PDF names and doesn't embed, fetched where the browser fetches it (lib/pdf-assets.ts): a bundled pdf.js has no files of its own beside it. */
class Files {
  baseUrl: string | null;
  constructor({ baseUrl = null }: { baseUrl?: string | null }) {
    this.baseUrl = baseUrl;
  }
  fetch({ filename }: { filename: string }) {
    return fetched(`${this.baseUrl}${filename}`);
  }
}
class CharacterMaps {
  baseUrl: string | null;
  constructor({ baseUrl = null }: { baseUrl?: string | null }) {
    this.baseUrl = baseUrl;
  }
  async fetch({ name }: { name: string }) {
    return { cMapData: await fetched(`${this.baseUrl}${name}.bcmap`), isCompressed: true };
  }
}

/**
 * A PDF's first page as a JPEG with its shape (width over height), or null when it can't be drawn: the report then
 * keeps its title page, as one whose browser couldn't draw it does. Takes the bytes for its own, as pdf.js does.
 */
export async function firstPage(bytes: Uint8Array): Promise<{ picture: Uint8Array; shape: number } | null> {
  try {
    const canvases = await import("@napi-rs/canvas");
    // pdf.js draws with these, which it takes from the canvas package where it can load it. Handed over here, over
    // the stand-in a reading of text alone leaves, so the canvas it draws on and the shapes it draws are one package's.
    Object.assign(globalThis, { DOMMatrix: canvases.DOMMatrix, Path2D: canvases.Path2D, ImageData: canvases.ImageData });
    class Canvases {
      create(width: number, height: number) {
        const canvas = canvases.createCanvas(width, height);
        return { canvas, context: canvas.getContext("2d") };
      }
      reset(pair: { canvas: { width: number; height: number } }, width: number, height: number) {
        pair.canvas.width = width;
        pair.canvas.height = height;
      }
      destroy(pair: { canvas: { width: number; height: number } | null; context: unknown }) {
        if (pair.canvas) pair.canvas.width = pair.canvas.height = 0;
        pair.canvas = pair.context = null;
      }
    }
    const pdfjs = await loadPdfJs();
    const assets = pdfAssets(pdfjs.version);
    const task = pdfjs.getDocument({
      data: bytes,
      disableWorker: true,
      isEvalSupported: false,
      ...assets,
      wasmUrl: assets.standardFontDataUrl.replace(/standard_fonts\/$/, "wasm/"),
      CanvasFactory: Canvases,
      StandardFontDataFactory: Files,
      WasmFactory: Files,
      CMapReaderFactory: CharacterMaps,
    });
    try {
      const page = await (await task.promise).getPage(1);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: COVER_WIDTH / natural.width });
      const canvas = canvases.createCanvas(COVER_WIDTH, Math.max(1, Math.round(viewport.height)));
      await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
      return { picture: new Uint8Array(canvas.toBuffer("image/jpeg", Math.round(COVER_QUALITY * 100))), shape: canvas.width / canvas.height };
    } finally {
      await task.destroy?.();
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "report-cover-undrawn", error: String(error).slice(0, 300) }));
    return null;
  }
}
