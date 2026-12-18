#!/usr/bin/env node
// Rebuilds the marketing site so /publithons/ shows today's count, and waits until it does.
//
//   COOLIFY_URL=… COOLIFY_TOKEN=… COOLIFY_MARKETING_APP=… node scripts/marketing-refresh.mjs
//
// The site's image counts DOIs from Crossref as it is built (marketing/Dockerfile). Coolify builds a commit once and
// keeps the image, so a plain deploy of the same commit builds nothing: `force=true` builds it again without its
// cache. The page says which day it was counted on, and this ends well only once that is today, so a build that
// failed, a deploy that never ran and a Crossref that did not answer all end it badly.
// SITE and WAIT_MINUTES are for trying it against another site.
const { COOLIFY_URL, COOLIFY_TOKEN, COOLIFY_MARKETING_APP, SITE = "https://openscholar.ai", WAIT_MINUTES = "20" } = process.env;
for (const [name, value] of Object.entries({ COOLIFY_URL, COOLIFY_TOKEN, COOLIFY_MARKETING_APP })) if (!value) throw new Error(`${name} is not set`);

// The date as the page writes it (marketing/src/data/publithons.mjs): "18 Dec 2026".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const now = new Date(), today = `${now.getUTCDate()} ${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`;
const counted = async () => {
  const page = await fetch(`${SITE}/publithons/?at=${Date.now()}`, { headers: { "User-Agent": "openscholar-marketing-refresh/1" }, signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? r.text() : ""), () => "");
  return page.match(/Counted from Crossref on <span[^>]*>([^<]+)</)?.[1];
};

const asked = await fetch(`${COOLIFY_URL}/api/v1/deploy?uuid=${COOLIFY_MARKETING_APP}&force=true`, { headers: { Authorization: `Bearer ${COOLIFY_TOKEN}` }, signal: AbortSignal.timeout(60_000) });
const answer = await asked.json().catch(() => ({})), deployment = answer.deployments?.[0];
// Coolify answers 200 to a token that may not deploy, with its reason and no deployment.
if (!asked.ok || !deployment?.deployment_uuid) throw new Error(`Coolify did not start a deployment (${asked.status}): ${deployment?.message ?? answer.message ?? "no reason given"}`);
console.log(`${deployment.message} Deployment ${deployment.deployment_uuid}.`);

let says;
for (const until = Date.now() + Number(WAIT_MINUTES) * 60_000; Date.now() < until; await new Promise((done) => setTimeout(done, 20_000))) {
  says = await counted();
  if (says === today) { console.log(`${SITE}/publithons/ was counted on ${says}.`); process.exit(0); }
}
throw new Error(`${SITE}/publithons/ ${says ? `still says ${says}` : "has no count"} after ${WAIT_MINUTES} minutes, not ${today}: see deployment ${deployment.deployment_uuid} in Coolify.`);
