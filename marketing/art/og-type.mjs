// Writes src/data/og-type.json: the outlines /publithons/'s share image is drawn with (src/pages/og-publithons.jpg.js).
// The site's image is built without fonts, so its words and its figure are kept as shapes: the digits and the comma of
// Ubuntu Medium, each with how far it advances, and the two lines the image says, all in thousandths of an em with the
// baseline at 0. Usage: npm i --no-save opentype.js && node art/og-type.mjs <Ubuntu-Medium.ttf>
import { readFileSync, writeFileSync } from "node:fs";
import opentype from "opentype.js";

const file = readFileSync(process.argv[2]), font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)), EM = 1000;
const line = (text, letterSpacing = 0) => { const path = font.getPath(text, 0, 0, EM, { letterSpacing }), box = path.getBoundingBox(); return { d: path.toPathData(1), left: Math.round(box.x1), right: Math.round(box.x2) }; };
const glyphs = Object.fromEntries([..."0123456789,"].map((c) => { const box = font.getPath(c, 0, 0, EM).getBoundingBox(); return [c, { d: font.getPath(c, 0, 0, EM).toPathData(1), advance: Math.round(font.getAdvanceWidth(c, EM)), left: Math.round(box.x1), right: Math.round(box.x2), top: Math.round(box.y1), bottom: Math.round(box.y2) }]; }));
// The page's heading and the name beside the mark, set as the page sets its headings (letter-spacing -.035em).
const out = { face: "Ubuntu Medium", glyphs, heading: line("DOIs registered with Openscholar", -.035), name: line("Openscholar", -.02) };
writeFileSync(new URL("../src/data/og-type.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(Object.keys(glyphs).join(""), JSON.stringify(out).length, "bytes");
