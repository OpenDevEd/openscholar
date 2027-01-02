#!/usr/bin/env node
/**
 * Put the canonical OpenScholar logo and browser icons into the communities'
 * public R2 bucket so libraries without their own uploads can use the full icon set.
 *
 * Run from the integration checkout after generating the icons, then set the
 * four values it prints
 * on every Convex deployment that creates or updates libraries:
 *
 *   EL_FILES_ENDPOINT=... EL_FILES_ACCESS_KEY_ID=... EL_FILES_SECRET_ACCESS_KEY=... \
 *   EL_FILES_PUBLIC_BUCKET=... EL_FILES_URL=... node scripts/upload-platform-brand-assets.mjs
 *
 * Read the inputs with `npx convex env get <name>`. The files go under
 * `openscholar/platform/` in the bucket, next to the per-library folders
 * (`lib/evidence-libraries/configuration/uploads.ts`). The addresses
 * are plain https, have no query string and use formats supported by the
 * Evidence Library runtime, which knows OpenScholar's own logo by
 * `/openscholar/platform/` in its address.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AwsClient } from "aws4fetch";

const FOLDER = "openscholar";
const ASSETS = [
  {
    env: "EL_DEFAULT_LOGO_URL",
    file: "public/icon.svg",
    // The files are cached as immutable, so a new version of the brand takes new names.
    key: "platform/openscholar-logo-lit-light.svg",
    contentType: "image/svg+xml",
  },
  {
    env: "EL_DEFAULT_LOGO_DARK_URL",
    file: "public/icon-black.svg",
    key: "platform/openscholar-logo-lit-dark.svg",
    contentType: "image/svg+xml",
  },
  {
    env: "EL_DEFAULT_FAVICON_URL",
    file: "app/favicon.ico",
    key: "platform/openscholar-favicon-lit.ico",
    contentType: "image/x-icon",
  },
  {
    runtimeIcon: true,
    file: "app/icon0.svg",
    key: "platform/openscholar-icon-lit.svg",
    contentType: "image/svg+xml",
  },
  {
    runtimeIcon: true,
    file: "app/icon1.png",
    key: "platform/openscholar-icon-lit-96.png",
    contentType: "image/png",
  },
];

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`${name} is not set.`);
    process.exit(1);
  }
  return value;
}

const store = `${new URL(requireEnv("EL_FILES_ENDPOINT")).origin}/${requireEnv("EL_FILES_PUBLIC_BUCKET")}/${FOLDER}`;
const publicOrigin = new URL(requireEnv("EL_FILES_URL")).origin;
const client = new AwsClient({ accessKeyId: requireEnv("EL_FILES_ACCESS_KEY_ID"), secretAccessKey: requireEnv("EL_FILES_SECRET_ACCESS_KEY"), service: "s3", region: "auto" });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const lines = [];
const iconUrls = [];
for (const asset of ASSETS) {
  const body = await readFile(path.join(root, asset.file));
  const response = await client.fetch(`${store}/${asset.key}`, {
    method: "PUT",
    headers: { "Cache-Control": "public, max-age=31536000, immutable", "Content-Type": asset.contentType },
    body,
  });
  if (!response.ok) {
    console.error(
      `Upload of ${asset.file} failed: ${response.status} ${await response.text()}`,
    );
    process.exit(1);
  }
  const url = `${publicOrigin}/${FOLDER}/${asset.key}`;
  if (asset.env) lines.push(`npx convex env set ${asset.env} ${url}`);
  if (asset.runtimeIcon) iconUrls.push(url);
  console.log(`${asset.file} -> ${url}`);
}
lines.push(
  `npx convex env set EL_DEFAULT_ICON_URLS_JSON '${JSON.stringify(iconUrls)}'`,
);

console.log("\nSet these on each Convex deployment that creates or updates libraries:");
for (const line of lines) console.log(`  ${line}`);
