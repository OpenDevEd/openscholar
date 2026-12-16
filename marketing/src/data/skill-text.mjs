import { agentLinks } from "../../../lib/agent-access";
import { helper } from "./agent-helper.mjs";
import { skill } from "./research-skills.mjs";

const front = (name, description) => `---
name: ${name}
description: ${JSON.stringify(description)}
---
`;

/** The guide the helper installs. */
export function skillText(url) {
  const { guide } = agentLinks(url);
  const run = "node ~/.openscholar/" + helper(url).folder + "/agent.mjs";
  return `${front(skill.slug, skill.description)}
# Openscholar

You act for a person in their Openscholar account, through a connection they approved.

Start with the brief. It comes from the server, so it is current: who you act for, the workspaces
this connection reaches, what it may do, how Openscholar is laid out, and how to find an action.

    ${run} brief --agent YOUR_ID

YOUR_ID is the agent ID your connection was set up with. A command without \`--agent\` names the
IDs set up on this machine. Never read the connection file beside the helper: it holds the key.
The same helper does the rest:

- \`find <a few words>\` returns the actions that match, each with what it does, its arguments and
  what its choices mean. With no words it lists every action this connection can run.
- \`run <action> --workspace <id> --args '<json>'\` runs one and prints its answer. It sends a
  change under a retry ID, so a retry changes nothing twice: its own, or the one \`--request-id\`
  gives. An action that spends credits takes \`--max-credits\`.
- \`upload <file> --for <purpose> --workspace <id>\` sends a file from this machine and prints its ID,
  for the action that takes it. The purpose is what the file is for: \`find upload\` names them all.
- \`watch <action> --workspace <id> --args '<json>'\` reads again until the answer changes.

Nothing else is kept in this file. If the helper is missing or the connection is gone, follow
${new URL("/install.md", guide).href}.
`;
}

/**
 * What an older installation gets for a guide it still asks for by its old name. Its helper only
 * has \`call\`, which sends any request, so the connection can still tell it everything.
 */
export function legacyText(url, task) {
  const { guide } = agentLinks(url);
  return `${front(task.slug, "Use Openscholar to " + task.name.toLowerCase() + ". " + task.description)}
# ${task.name}

You act for a person in their Openscholar account, through a connection they approved.

The connection tells you what it can do, from the server, so it is current. Send
{"operation":"brief"} through the helper's call command (the JSON on stdin, with your original
agent ID), or as a request of your own if you connected without the helper. The answer says who
you act for, the workspaces this connection reaches, what it may do, how Openscholar is laid out,
and how to find an action: {"operation":"find","args":{"keywords":"a few words"}} returns the
actions that match, each with what it does and what its choices mean.

The helper on this machine is an older one. The current one has commands for all of this and
replaces this guide with one that stays current: update it with step 1 of
${new URL("/install.md", guide).href}.
`;
}
