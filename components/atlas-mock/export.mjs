// Run from the root with node components/atlas-mock/export.mjs [destination.html].
// Render the app's icons, search mode detection and fonts in an offline review file.
import { build } from "vite";
import sharp from "sharp";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const source = "components/atlas-mock";
const data = (name, type) => "data:" + type + ";base64," + readFileSync(name).toString("base64");

// Orthographic projection of the marketing globe's water mask, centred on Africa.
// Use density of ink, like stippling in an atlas, to model the unlit side.
async function engraving() {
  const { data: mask, info } = await sharp("marketing/public/img/earth-water.avif")
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const size = 720,
    pixels = Buffer.alloc(size * size * 4);
  let seed = 1921;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tilt = 0.29,
    lat = 0.29;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) * 2) / size - 1,
        v = 1 - ((y + 0.5) * 2) / size;
      const r = u * u + v * v;
      if (r >= 1) continue;
      const z = Math.sqrt(1 - r);
      const a = u * Math.cos(tilt) - v * Math.sin(tilt);
      const b = v * Math.cos(tilt) + u * Math.sin(tilt);
      const phi = Math.asin(b * Math.cos(lat) + z * Math.sin(lat));
      const lambda = Math.atan2(a, z * Math.cos(lat) - b * Math.sin(lat)) + 0.26;
      const i = Math.floor((lambda / (2 * Math.PI) + 0.5) * info.width);
      const j = Math.floor((0.5 - phi / Math.PI) * info.height);
      const land = mask[j * info.width + i] < 125;
      const light = Math.max(0, 0.74 * z + 0.46 * v - 0.48 * u);
      const grid = Math.min(Math.abs(Math.sin(phi * 12)), Math.abs(Math.sin(lambda * 12)) * Math.cos(phi)) < 0.055;
      const hatch = (y + Math.floor(30 * u * u - 22 * u)) % 8;
      const ink = land ? (grid ? 0.52 : 0.97 - light * 0.19) : grid ? 0.54 : 0.02;
      const shade = land ? 0.14 * light : 0.58 * (1 - light) ** 2;
      const dot = random();
      const density = land
        ? ink - (dot < shade ? 0.7 : 0)
        : Math.max(ink, hatch < 1.3 + 2 * (1 - light) ? 0.13 + shade : dot < shade * 0.38 ? 0.65 : 0);
      pixels[4 * (x + y * size) + 3] = Math.round(Math.max(0, density) * 255);
    }
  }
  const image = await sharp(pixels, { raw: { width: size, height: size, channels: 4 } })
    .png({ palette: true, colours: 32 })
    .toBuffer();
  return "data:image/png;base64," + image.toString("base64");
}
const [js] = await build({
  configFile: false,
  resolve: { alias: { "@": resolve(".") } },
  build: {
    write: false,
    lib: { entry: source + "/review.tsx", name: "Atlas", formats: ["iife"] },
  },
  define: { "process.env.NODE_ENV": '"production"' },
});
const fonts = ["Regular", "Medium"]
  .map(
    (weight, i) =>
      `@font-face{font-family:Ubuntu; font-weight:${400 + i * 100}; src:url(${data("public/assistant-branding/Ubuntu-" + weight + ".woff2", "font/woff2")})}`,
  )
  .join("");
const css =
  readFileSync("public/assistant-branding/ai-mark.css", "utf8") +
  readFileSync(source + "/paper.css", "utf8")
    .replace("EARTH_MASK", await engraving())
    .replace("HUB_MARK", data("public/icon.svg", "image/svg+xml"));
const output = resolve(process.argv[2] || ".verify/atlas.html");
mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Openscholar — Atlas</title><style>${fonts}${css}</style></head><body><div id="root"></div><script>${js.output[0].code.replaceAll("</script", "<\\/script")}</script></body></html>`,
);
console.log(output);
