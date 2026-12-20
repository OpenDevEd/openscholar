// Whether shared dev's Convex can take this push's functions now (.github/workflows/deploy-shared-dev.yml).
//
// The dev app (dev.openscholar.ai) is deployed by Coolify on every push to dev, and its old pages call the backend
// until the new ones are live. Functions pushed first would meet pages that send their old arguments, so this waits
// for Coolify to finish the app at this commit. It answers `deploy=true` once that is live, `deploy=false` when dev
// has moved past this commit (the newer push's own run deploys it), and fails when the app's deployment failed or
// never came.
//
//   COOLIFY_URL=… COOLIFY_TOKEN=… COOLIFY_DEV_APP=… SHA=… node scripts/shared-dev-ready.mjs

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const { COOLIFY_URL, COOLIFY_TOKEN, COOLIFY_DEV_APP, SHA, WAIT_MINUTES = "30", GITHUB_OUTPUT } = process.env;
for (const [name, value] of Object.entries({ COOLIFY_URL, COOLIFY_TOKEN, COOLIFY_DEV_APP, SHA })) if (!value) throw new Error(`${name} is not set`);

const answer = (deploy) => {
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `deploy=${deploy}\n`);
  process.exit(0);
};
const devTip = () => execFileSync("git", ["ls-remote", "origin", "refs/heads/dev"], { encoding: "utf8" }).split(/\s/)[0];
const deploymentOf = async () => {
  const res = await fetch(`${COOLIFY_URL.replace(/\/$/, "")}/api/v1/deployments/applications/${COOLIFY_DEV_APP}?skip=0&take=20`, {
    headers: { Authorization: `Bearer ${COOLIFY_TOKEN}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Coolify refused the dev app's deployments (${res.status}): check COOLIFY_TOKEN can read app ${COOLIFY_DEV_APP}`);
  const { deployments = [] } = await res.json();
  return deployments.find((deployment) => deployment.commit === SHA);
};

const until = Date.now() + Number(WAIT_MINUTES) * 60_000;
for (;;) {
  const tip = devTip();
  if (tip !== SHA) {
    console.log(`dev is at ${tip} now, past ${SHA}: that push's run deploys the functions.`);
    answer(false);
  }
  const deployment = await deploymentOf();
  if (deployment?.status === "finished") {
    console.log(`The dev app runs ${SHA} (Coolify deployment ${deployment.deployment_uuid}, finished ${deployment.finished_at}).`);
    answer(true);
  }
  if (deployment && ["failed", "cancelled-by-user", "cancelled"].includes(deployment.status)) {
    throw new Error(`Coolify's deployment of the dev app at ${SHA} ended "${deployment.status}" (${deployment.deployment_uuid}), so its functions stay off shared dev. Fix the app's deployment, then rerun this job.`);
  }
  if (Date.now() > until) {
    throw new Error(`The dev app hasn't finished deploying ${SHA} after ${WAIT_MINUTES} minutes (${deployment ? `deployment ${deployment.deployment_uuid} is "${deployment.status}"` : "Coolify has no deployment of it"}). Rerun this job once it has.`);
  }
  console.log(deployment ? `The dev app's deployment of ${SHA} is "${deployment.status}"; waiting.` : `Coolify hasn't started the dev app at ${SHA} yet; waiting.`);
  await new Promise((resolve) => setTimeout(resolve, 20_000));
}
