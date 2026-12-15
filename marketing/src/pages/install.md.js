import { agentLinks, permissions, permissionPresets } from "../../../lib/agent-preview";
import { estimates } from "../data/agent-estimates.mjs";
import { connectionPreview } from "../data/site.mjs";
import { skills } from "../data/research-skills.mjs";

export function GET({ url }) {
  const { guide } = agentLinks(url);
  const examples = skills.map(({ name, description, permission, extra, example, verify }) =>
    `### ${name}

${description}

**Access** — ${permission}.${extra ? " " + extra : ""}

> ${example}

**What to check** — ${verify}`
  );
  const markdown = `# Openscholar setup preview

Show the user the [Codex connection preview](${connectionPreview}) and the
[setup guide](${guide}). They choose workspaces and permissions in Openscholar.
Setup ends there. Continue in chat when the user asks for something.
The preview does not issue a token. Do not ask for credentials or claim a live connection.

## Read-only estimates

With an existing authenticated developer app, use the selected workspace ID.
For a personal workspace, query \`workspaces.queries.personal\` with \`{}\`.
If the user asks for an estimate, query current prices and explain the inputs,
units and limitations in the conversation. Do not start a job to get its price.
If there is no authorized connection or a query returns null, say the estimate
is unavailable. Never quote example results as live prices.

${estimates.map(({fn, args, description, output}) =>
  "- `" + fn + "` with `" + (args ?? "{ workspaceId }").replace(/\s+/g, " ") +
  "`. " + description + " Return `" + output + "`."
).join("\n")}

## Permission presets

${Object.entries(permissionPresets).map(([name, items]) => "- **" + name + "** — " + items.join(", ")).join("\n")}

The workspace choice is independent of the preset. All workspaces share one
monthly spending limit for this connection. Reading estimates does not spend credits.

## Research skills

These are the permissions for each full workflow. Running a job that uses
credits requires **${permissions.spend}** and a monthly limit.

${examples.join("\n\n")}
`;
  return new Response(markdown, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
