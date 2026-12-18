// /publithons/'s share image, drawn as the site is built, so it says the count the page says: the page's heading and
// its figure in one dot for every DOI, each in the colour of the organisation that registered it, as the page opens
// (DoiHero.astro, scripts/doi-dots.ts). The site's image is built without fonts, so the words and the digits are
// outlines kept as data (data/og-type.json, art/og-type.mjs).
import sharp from "sharp";
import TYPE from "../data/og-type.json";
import markFile from "../data/mark.svg?raw";
import { BURUNDI, ORGS, PERIODS, TOTAL, num } from "../data/publithons.mjs";

const W = 1200, H = 630, EDGE = 64, GROUND = "#070b1a", EM = 1000;
// The mark and the name, the heading under them, and the figure in what is left, kept clear of the foot.
const NAME = { top: 44, size: 30 }, HEAD = { baseline: 156, size: 52 }, FIGURE = { top: 204, foot: 44 };
const MARK = markFile.replace(/<\/?svg[^>]*>/g, "");
// The same scatter in every build (scripts/doi-dots.ts).
function random(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export async function GET() {
  // The figure as it is written: each digit after the last by its advance, and its ink from the first's left edge to
  // the last's right one. It fills the image from edge to edge, or stands as tall as there is room for.
  let pen = 0; const set = [...num(TOTAL)].map((c) => { const glyph = TYPE.glyphs[c], at = pen; pen += glyph.advance; return { glyph, at }; });
  const left = set[0].glyph.left, right = set.at(-1).at + set.at(-1).glyph.right, top = Math.min(...set.map((s) => s.glyph.top)), bottom = Math.max(...set.map((s) => s.glyph.bottom));
  const scale = Math.min((W - 2 * EDGE) / (right - left), (H - FIGURE.foot - FIGURE.top) / (bottom - top));
  const written = `<g transform="translate(${EDGE - left * scale} ${FIGURE.top - top * scale}) scale(${scale})">${set.map((s) => `<path transform="translate(${s.at} 0)" d="${s.glyph.d}"/>`).join("")}</g>`;
  const { data: ink } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" fill="#fff">${written}</svg>`)).ensureAlpha().extractChannel("alpha").raw().toBuffer({ resolveWithObject: true });

  // A seat for every DOI on a honeycomb over the ink, as fine as gives that many: the ink's area says nearly how far
  // apart they are and the search settles it. The few too many, the faintest at the figure's edges, are given up.
  let area = 0; for (const a of ink) if (a > 110) area++;
  const seats = (pitch) => { const found = []; for (let row = 0, y = pitch / 2; y < H; row++, y += pitch * .866) for (let x = row % 2 ? pitch : pitch / 2; x < W; x += pitch) { const a = ink[Math.floor(y) * W + Math.floor(x)]; if (a > 110) found.push([x, y, a]); } return found; };
  const guess = Math.sqrt(area / (TOTAL * .866)); let fine = guess * .94, coarse = guess * 1.06;
  while (seats(fine).length < TOTAL && fine > .5) fine *= .94;
  for (let n = 0; n < 14; n++) { const mid = (fine + coarse) / 2; if (seats(mid).length >= TOTAL) fine = mid; else coarse = mid; }
  const taken = seats(fine).sort((a, b) => b[2] - a[2]).slice(0, TOTAL);

  // Whose each dot is, scattered so every organisation shows across the whole figure.
  const whose = [...ORGS.flatMap((org) => Array(PERIODS.reduce((a, p) => a + p.counts[org.id], 0)).fill(org.color)), ...Array(BURUNDI.total).fill(BURUNDI.color)], next = random(TOTAL);
  for (let i = whose.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [whose[i], whose[j]] = [whose[j], whose[i]]; }
  const by = new Map(); taken.forEach(([x, y], i) => by.set(whose[i], `${by.get(whose[i]) ?? ""}<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(fine * .4).toFixed(2)}"/>`));

  const line = (type, size, x, baseline, fill) => `<path fill="${fill}" transform="translate(${x - type.left * size / EM} ${baseline}) scale(${size / EM})" d="${type.d}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><filter id="glow" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${(fine * 1.6).toFixed(1)}"/></filter><g id="dots">${[...by].map(([color, dots]) => `<g fill="${color}">${dots}</g>`).join("")}</g></defs>
    <rect width="${W}" height="${H}" fill="${GROUND}"/>
    <svg x="${EDGE}" y="${NAME.top}" width="40" height="40" viewBox="0 0 64 64">${MARK}</svg>
    ${line(TYPE.name, NAME.size, EDGE + 52, NAME.top + 31, "#fff")}
    ${line(TYPE.heading, HEAD.size, EDGE, HEAD.baseline, "#fff")}
    <use href="#dots" filter="url(#glow)" opacity=".6"/><use href="#dots"/>
  </svg>`;
  return new Response(await sharp(Buffer.from(svg)).jpeg({ quality: 88, mozjpeg: true }).toBuffer(), { headers: { "Content-Type": "image/jpeg" } });
}
