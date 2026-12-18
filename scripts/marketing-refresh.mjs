#!/usr/bin/env node
// Rebuilds the marketing site when /publithons/ is behind what Crossref and Openscholar say now, and waits until it
// has caught up. When nothing changed it deploys nothing.
//
//   node marketing/src/data/doi-activity.snapshot.mjs
//   COOLIFY_URL=… COOLIFY_TOKEN=… COOLIFY_MARKETING_APP=… node scripts/marketing-refresh.mjs
//
// The snapshot just taken here and the one the page was built with are compared by their digest
// (marketing/src/data/doi-digest.mjs), which the page carries. The site's image takes its own snapshot as it is
// built (marketing/Dockerfile). Coolify builds a commit once and keeps the image, so a plain deploy of the same
// commit builds nothing: `force=true` builds it again without its cache. This ends well only once the page carries
// the digest counted here, so a build that failed, a deploy that never ran and a Crossref that did not answer the
// build all end it badly.
// SITE and WAIT_MINUTES are for trying it against another site.
import { readFileSync } from "node:fs";
import { digestOf } from "../marketing/src/data/doi-digest.mjs";

const { COOLIFY_URL, COOLIFY_TOKEN, COOLIFY_MARKETING_APP, SITE = "https://openscholar.ai", WAIT_MINUTES = "20" } = process.env;
for (const [name, value] of Object.entries({ COOLIFY_URL, COOLIFY_TOKEN, COOLIFY_MARKETING_APP })) if (!value) throw new Error(`${name} is not set`);

const now = digestOf(JSON.parse(readFileSync(new URL("../marketing/src/data/doi-activity.json", import.meta.url), "utf8")));
// Null when the page did not answer, "" when it answered without a digest.
const shown = async () => {
  const page = await fetch(`${SITE}/publithons/?at=${Date.now()}`, { headers: { "User-Agent": "openscholar-marketing-refresh/1" }, signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? r.text() : null), () => null);
  return page === null ? null : page.match(/data-snapshot="([0-9a-f]+)"/)?.[1] ?? "";
};

const before = await shown();
// A site that is down is not rebuilt on a guess: the next night asks again.
if (before === null) throw new Error(`${SITE}/publithons/ did not answer, so nothing says whether it is behind.`);
if (before === now) { console.log(`${SITE}/publithons/ shows what Crossref and Openscholar say now (${now}): nothing to deploy.`); process.exit(0); }

const asked = await fetch(`${COOLIFY_URL}/api/v1/deploy?uuid=${COOLIFY_MARKETING_APP}&force=true`, { method: "POST", headers: { Authorization: `Bearer ${COOLIFY_TOKEN}` }, signal: AbortSignal.timeout(60_000) });
const answer = await asked.json().catch(() => ({})), deployment = answer.deployments?.[0];
// Coolify answers 200 to a token that may not deploy, with its reason and no deployment.
if (!asked.ok || !deployment?.deployment_uuid) throw new Error(`Coolify did not start a deployment (${asked.status}): ${deployment?.message ?? answer.message ?? "no reason given"}`);
console.log(`${SITE}/publithons/ is behind (${before || "no digest"}, now ${now}). ${deployment.message} Deployment ${deployment.deployment_uuid}.`);

let says;
for (const until = Date.now() + Number(WAIT_MINUTES) * 60_000; Date.now() < until; await new Promise((done) => setTimeout(done, 20_000))) {
  says = await shown();
  if (says === now) { console.log(`${SITE}/publithons/ has caught up.`); process.exit(0); }
}
throw new Error(`${SITE}/publithons/ ${says ? `still carries ${says}` : "carries no digest"} after ${WAIT_MINUTES} minutes, not ${now}: see deployment ${deployment.deployment_uuid} in Coolify. A DOI registered while it was building ends it this way too, and the next run sets it right.`);
