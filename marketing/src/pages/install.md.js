import { agentLinks, permissions } from "../../../lib/agent-preview";
import { skills } from "../data/research-skills.mjs";

export function GET({ url }) {
  const { guide } = agentLinks(url);
  const examples = skills.map(({ name, description, permission, extra, example, verify }) =>
    `### ${name}

${description}

**Permission** — ${permission}.${extra ? " " + extra : ""}

> ${example}

**What to check** — ${verify}`
  );
  const markdown = `# Openscholar setup preview

Tell the user this is a walkthrough. Do not connect an account, request
credentials, install files, call the API or change any data.

1. Point the user to the [setup guide](${guide}). The approval preview
   shows where they would choose a workspace and review permissions.
2. Ask which research task they want to try. If they already named one,
   use it. Explain which permissions that task would need.
3. Show one matching example below as a suggested prompt. Explain what to
   check in the result. Do not run the example or report a successful connection.

## Research skills

Use the permission names below when explaining a task. For paid actions,
the user would also enable **${permissions.spend}** and set a monthly limit.
Showing an estimate does not authorize spending.

${examples.join("\n\n")}
`;
  return new Response(markdown, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
