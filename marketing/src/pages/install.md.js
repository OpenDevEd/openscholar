import { skills } from "../data/research-skills.mjs";

export function GET() {
  const examples = skills.map(([, name, description, example, verify]) =>
    `### ${name}\n\n${description}\n\n> ${example}\n\n${verify}`
  );
  const markdown = `# Openscholar setup preview

Tell the user this is a walkthrough. Do not connect an account, request
credentials, install files, call the API or change any data.

1. Explain that the user would choose a workspace and review the requested
   permissions in the [setup guide](/docs/#agents) before granting access.
2. Ask which research task they want to try. If they already named one,
   use it. Explain which permissions that task would need.
3. Show one matching example below as a suggested prompt. Explain what to
   check in the result. Do not run the example or report a successful connection.

## Research skills

${examples.join("\n\n")}
`;
  return new Response(markdown, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
