#!/usr/bin/env node

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { MARK_PATHS, MARK_SHADE, MARK_VIEW_BOX } from "../lib/brand-mark.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lightNetwork = "#141414";
const darkNetwork = "#f5f5f5";

function icon(network, adaptive = false) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEW_BOX}" width="120" height="120">`,
    adaptive ? `<style>@media (prefers-color-scheme: dark){.network{fill:${darkNetwork}}}</style>` : "",
    `<path fill="#ff6b35" fill-rule="evenodd" d="${MARK_PATHS.sea}"/>`,
    `<path fill="#fff1e0" fill-rule="evenodd" d="${MARK_PATHS.land}"/>`,
    `<path fill="${MARK_SHADE.fill}" fill-opacity="${MARK_SHADE.fillOpacity}" fill-rule="evenodd" d="${MARK_PATHS.shade}"/>`,
    `<path ${adaptive ? 'class="network" ' : ""}fill="${network}" fill-rule="evenodd" d="${MARK_PATHS.network}"/>`,
    "</svg>\n",
  ].join("");
}

const source = Buffer.from(icon(lightNetwork));
const dark = icon(darkNetwork);

async function transparentPng(size) {
  return sharp(source).resize(size, size, { fit: "contain" }).png().toBuffer();
}

async function whiteCanvasPng(size) {
  const innerSize = Math.round(size * 0.75);
  const inset = Math.floor((size - innerSize) / 2);
  const icon = await transparentPng(innerSize);
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: "#ffffff",
    },
  })
    .composite([{ input: icon, left: inset, top: inset }])
    .png()
    .toBuffer();
}

function ico(frames) {
  const directorySize = 6 + frames.length * 16;
  const header = Buffer.alloc(directorySize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  let offset = directorySize;
  frames.forEach(({ size, data }, index) => {
    const entry = 6 + index * 16;
    header.writeUInt8(size === 256 ? 0 : size, entry);
    header.writeUInt8(size === 256 ? 0 : size, entry + 1);
    header.writeUInt8(0, entry + 2);
    header.writeUInt8(0, entry + 3);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });

  return Buffer.concat([header, ...frames.map(({ data }) => data)]);
}

const faviconFrames = await Promise.all(
  [16, 32, 48].map(async (size) => ({ size, data: await transparentPng(size) })),
);

const outputs = [
  ["public/icon.svg", source],
  ["public/icon-black.svg", dark],
  ["marketing/public/favicon.svg", source],
  ["marketing/public/favicon-dark.svg", dark],
  ["marketing/src/data/mark.svg", dark],
  ["app/icon0.svg", icon(lightNetwork, true)],
  ["app/icon1.png", await transparentPng(96)],
  ["app/favicon.ico", ico(faviconFrames)],
  ["app/apple-icon.png", await whiteCanvasPng(180)],
  ["public/web-app-manifest-192x192.png", await whiteCanvasPng(192)],
  ["public/web-app-manifest-512x512.png", await whiteCanvasPng(512)],
];

for (const [relativePath, data] of outputs) {
  await writeFile(path.join(root, relativePath), data);
  console.log(`Generated ${relativePath}`);
}
