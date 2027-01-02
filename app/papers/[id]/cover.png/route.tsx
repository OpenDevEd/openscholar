import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// Next 16.5's own copy fails on every title in Arabic script and sets Hebrew backwards, so this is the same package's
// newer release under another name, as Next swaps in its copy for the real one. Back to "next/og" once Next has it (16.6).
import { ImageResponse } from "vercel-og";
import { readPaperPage } from "@/lib/papers/paper-page-data";
import { paperTitle } from "@/lib/papers/paper-ref";
import { lineDirection } from "@/lib/search/word-runs";

/** The shapes Google asks an article's images in (16:9, 4:3 and 1:1), and the one link previews use. */
const SIZES = { "16x9": [1200, 675], "4x3": [1200, 900], "1x1": [1200, 1200], share: [1200, 630] } as const;

/** Part of every picture's `ETag`. Raise it when the drawing below changes, so kept copies are fetched again. */
const LOOK = 2;
const DAY = 86_400;
/** The title's line height. A title with more lines than fit ends in an ellipsis. */
const LINE = 1.12;

/**
 * What the picture is set in. The library fetches a font for any other script, but joins Arabic letters only in one it
 * has whole, and misplaces the dots of those that keep them apart from their letters (Noto Sans Arabic). Vazirmatn has
 * them as one, for Arabic, Persian, Urdu, Pashto and Kurdish. Both fonts are under the SIL Open Font License.
 */
const FONTS = [
  { name: "Geist", data: readFileSync(join(process.cwd(), "node_modules/vercel-og/dist/Geist-Regular.ttf")) },
  { name: "Vazirmatn", data: readFileSync(join(process.cwd(), "app/papers/[id]/cover.png/Vazirmatn-Regular.ttf")) },
];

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
    // In lower case, as the library's own is, which keeps a picture for a year: it replaces that one only when written alike.
    // A report can be corrected or withdrawn at any time, so nothing keeps its picture; any other paper's is kept 30 days.
    "cache-control": read.id.startsWith("R") ? "no-store" : `public, max-age=${30 * DAY}`,
    // Google's image crawler came back for 2 in 3 pictures within 15 days, and a day's `max-age` meant each was drawn
    // again. It asks with the tag it holds (developers.google.com/crawling/docs/crawlers-fetchers/overview-google-crawlers,
    // "HTTP Caching"), as Cloudflare does once its copy is old, and a picture that would come out the same isn't drawn.
    ETag: `"${createHash("sha256").update(JSON.stringify([LOOK, title, meta, width, height])).digest("base64url").slice(0, 27)}"`,
  };
  // Cloudflare marks a tag weak (`W/`) when it changes a body's encoding, and a request can name several.
  if (request.headers.get("if-none-match")?.includes(headers.ETag)) return new Response(null, { status: 304, headers });
  const fontSize = title.length > 120 ? 52 : 64;
  return new ImageResponse(
    (
      <div style={{ width, height, boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(160deg, #0b1530, #091026 60%, #2a1406)", color: "#fff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 30, color: "#ff9d36", letterSpacing: 1 }}>Openscholar</div>
        <div style={{ display: "block", direction: lineDirection(title), textAlign: "left", fontSize, lineHeight: LINE, lineClamp: Math.floor((height - 300) / (fontSize * LINE)) }}>{title}</div>
        <div style={{ display: "flex", fontSize: 30, color: "rgba(255,255,255,0.72)" }}>{meta}</div>
      </div>
    ),
    { width, height, headers, fonts: FONTS },
  );
}
