import reference from "../data/access-reference.json";
import { discovery } from "../data/site.mjs";
import { permissions, agentLinks } from "../../../lib/agent-access";
import { helper } from "../data/agent-helper.mjs";

export function GET({ url }) {
  const text = `# Openscholar API

If you used the [setup helper](${new URL("/install.md", agentLinks(url).guide).href}),
pass one JSON body on stdin to node ~/.openscholar/${helper(url).folder}/agent.mjs call --agent YOUR_ID.
Use the same agent ID as setup. The helper handles authorization and adds status to the JSON response.

For direct HTTP clients, send a descriptive User-Agent such as Openscholar-Agent/1.0.
GET ${discovery} for endpoint. POST JSON directly to that address.
Send Content-Type: application/json and Authorization: Bearer YOUR_TOKEN.
Keep credentials in a secret store. Use either a personal key or an agent token.

First send {"operation":"workspaces"}. Read result.page for workspaceId values
and result.permissions for access. While isDone is false, send the same request
with args.cursor set to continueCursor. A filtered page can be empty.

Example read:
    {"operation":"reports/flow:counts","workspaceId":"WORKSPACE_ID","args":{}}

Example write:
    {"operation":"library/collections:createCollection","workspaceId":"WORKSPACE_ID","args":{"name":"Tutoring"},"requestId":"a-unique-uuid"}

Each write needs a fresh requestId (1–128 letters, digits, dots, underscores or hyphens).
For a network retry use the same ID and identical body, including field order.
Completed responses are replayed. A timed-out write with an unknown outcome stays locked to avoid duplicate charges. For a 409 inspect current state before changing anything.
All other operations below require workspaceId at the top level. Put only the listed
fields in args. Id<T> means the string ID returned by the named resource.
Optional arguments have a question mark. For paginationOpts start with
{"numItems":20,"cursor":null} and continue using continueCursor until isDone.

Send a positive whole maxCredits at the top level for extraction and model screening.
A screening with models also needs spend. Saving its results requires organize.
For a model screening first call screening/screenings:sync with sources, then screening/screenings:estimate with draft set to its jobId and the models. Pass the same draft and sources to create. A connection limit pauses the models. Resume in the app to fund the remaining readings directly or use screening/screenings:resume with a new ceiling. Revocation blocks new requests and leaves accepted jobs running.
Agent screenings run once with workspace reviewers. Omit guests, hold, living and
prune. For saveTo use none, new or collection. An optional monthly credit ceiling
covers the connection across workspaces and resets at the start of the UTC month.
Organize includes edits to collections visible to other people.
Publication charges are in USD. For activation, expect is the maximum payable now.
Use zero if fully covered. A positive expect requires card unless otherCard is true
for hosted checkout. A changed price can require a new estimate.

Success is {"result":...}. Errors have error and may have message or retryAt.
400 means invalid arguments or a rejected operation, 401 means renew the credential,
403 means check scope or role, 409 means a conflict, 413 means reduce the request,
and 429 means slow down. Budget 120 calls/minute per credential with a burst of 60.
Use exponential backoff on transient failures. Never retry a charge with a new ID
without checking payment status.

## Permissions

${Object.entries(permissions).map(([k,v]) => "- " + k + " — " + v).join("\n")}

## Operations

${reference.map(r => "### " + r.operation + "\n\n" + (r.write ? "Write" : "Read") + " · " + r.needs.join(" + ") + (r.condition ? "\n\n" + r.condition : "") + "\n\n    " + r.args).join("\n\n")}
`;
  return new Response(text, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
