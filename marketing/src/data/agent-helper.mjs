import { createHash } from "node:crypto";
import source from "../scripts/agent-client.mjs?raw";
import { discovery } from "./site.mjs";
import { agentLinks, HELPER_VERSION } from "../../../lib/agent-access";

export function renderHelper(app, site) {
  return source + `\nrun(${JSON.stringify(app)}, ${JSON.stringify(site)}, ${JSON.stringify(HELPER_VERSION)}).catch(error => {
  console.error(error instanceof SyntaxError ? "Invalid JSON input or connection file." : error.message);
  process.exitCode = 1;
});\n`;
}

export function helper(url) {
  const app = new URL(discovery).origin;
  const site = new URL(agentLinks(url).guide).origin;
  const body = renderHelper(app, site);
  const sha = text => createHash("sha256").update(text).digest("hex");
  return { body, checksum: sha(body), address: site + "/skills/agent.mjs", folder: sha(app).slice(0, 16) };
}
