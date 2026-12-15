import { agentLinks, permissions, permissionPresets } from "../../../lib/agent-preview";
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

Tell the user this is a walkthrough. Do not connect an account, request
credentials, install files, call the API or change any data.

1. Point the user to the [setup guide](${guide}). The approval preview
   shows how to select one workspace or all workspaces, choose a preset and adjust each permission.
2. Ask which research task they want to try. If they already named one,
   use it. Explain which permissions that task would need.
3. Show one matching example below as a suggested prompt. Explain what to
   check in the result. Do not run the example or report a successful connection.

## Permission presets

${Object.entries(permissionPresets).map(([name, items]) => "- **" + name + "** — " + items.join(", ")).join("\n")}

The workspace choice is independent of the preset. All workspaces share one
monthly spending limit for this connection. A user still reviews paid jobs
and publication requests separately.

## Research skills

These are the permissions for each full workflow. For paid actions,
the user must enable **${permissions.spend}** and set a monthly limit.
Showing an estimate does not authorize spending.

${examples.join("\n\n")}
`;
  return new Response(markdown, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
