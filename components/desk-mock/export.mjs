// Run from the root with node components/desk-mock/export.mjs [destination.html].
// Render the app's icons, search mode detection and fonts in an offline review file.
import { build } from "vite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const source = "components/desk-mock";
const data = (name, type) => "data:" + type + ";base64," + readFileSync(name).toString("base64");

const [js] = await build({
  configFile: false,
  resolve: { alias: { "@": resolve(".") } },
  build: {
    write: false,
    lib: { entry: source + "/review.tsx", name: "Desk", formats: ["iife"] },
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
  readFileSync(source + "/desk.css", "utf8")
    .replace("HUB_MARK", data("public/icon.svg", "image/svg+xml"))
    .replace("PROFILE", data("public/mock/people/amina.jpg", "image/jpeg"));
// Fit the entire desktop workspace in a narrow review pane without invoking phone styles.
const output = resolve(process.argv[2] || ".verify/desk.html");
mkdirSync(dirname(output), { recursive: true });
for (const width of [0, 1440, 390]) {
  const fit = width
    ? `const host=document.getElementById("root");host.style.width="${width}px";host.style.maxHeight="${width === 390 ? 844 : 1024}px";host.style.overflow="auto";const resize=()=>host.style.zoom=Math.min(1,document.body.clientWidth/${width});resize();new ResizeObserver(resize).observe(document.body)`
    : "";
  const name = width ? output.replace(/\.html$/, "-" + width + ".html") : output;
  writeFileSync(
    name,
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Openscholar — Library</title><style>${fonts}${css}</style></head><body><div id="root"></div><script>${fit}</script><script>${js.output[0].code.replaceAll("</script", "<\\/script")}</script></body></html>`,
  );
  console.log(name);
}
