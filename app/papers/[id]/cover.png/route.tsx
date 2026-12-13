import { createHash } from "node:crypto";
import { ImageResponse } from "next/og";
import { readPaperPage } from "@/lib/papers/paper-page-data";
import { paperTitle } from "@/lib/papers/paper-ref";

/** The shapes Google asks an article's images in (16:9, 4:3 and 1:1), and the one link previews use. */
const SIZES = { "16x9": [1200, 675], "4x3": [1200, 900], "1x1": [1200, 1200], share: [1200, 630] } as const;

/** Part of every picture's `ETag`. Raise it when the drawing below changes, so kept copies are fetched again. */
const LOOK = 1;
const DAY = 86_400;

/**
 * A paper's picture: its title, journal and year on the site's night blue, for link previews and for search engines,
 * which want an image for every article. Drawn from the same record the page shows.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const read = await readPaperPage((await params).id);
  // Not kept: a withdrawn report's cover comes back when it's reinstated, and Cloudflare caches a 404 on a .png address.
  if (!read) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const ratio = new URL(request.url).searchParams.get("ratio") as keyof typeof SIZES | null;
  const [width, height] = SIZES[ratio && Object.hasOwn(SIZES, ratio) ? ratio : "share"];
  const { paper, detail } = read;
  const title = paperTitle(paper);
  const meta = [detail.journal?.name, paper.publication_year].filter(Boolean).join(", ");
  const headers = {
    // A report can be corrected or withdrawn at any time, so nothing keeps its picture; any other paper's is kept 30 days.
    "Cache-Control": read.id.startsWith("R") ? "no-store" : `public, max-age=${30 * DAY}`,
    // Google's image crawler came back for 2 in 3 pictures within 15 days, and a day's `max-age` meant each was drawn
    // again. It asks with the tag it holds (developers.google.com/crawling/docs/crawlers-fetchers/overview-google-crawlers,
    // "HTTP Caching"), as Cloudflare does once its copy is old, and a picture that would come out the same isn't drawn.
    ETag: `"${createHash("sha256").update(JSON.stringify([LOOK, title, meta, width, height])).digest("base64url").slice(0, 27)}"`,
  };
  // Cloudflare marks a tag weak (`W/`) when it changes a body's encoding, and a request can name several.
  if (request.headers.get("if-none-match")?.includes(headers.ETag)) return new Response(null, { status: 304, headers });
  return new ImageResponse(
    (
      <div style={{ width, height, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(160deg, #0b1530, #091026 60%, #2a1406)", color: "#fff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 30, color: "#ff9d36", letterSpacing: 1 }}>Openscholar</div>
        <div style={{ display: "flex", fontSize: title.length > 120 ? 52 : 64, lineHeight: 1.12, fontWeight: 600, maxHeight: height - 300, overflow: "hidden" }}>{title}</div>
        <div style={{ display: "flex", fontSize: 30, color: "rgba(255,255,255,0.72)" }}>{meta}</div>
      </div>
    ),
    { width, height, headers },
  );
}
