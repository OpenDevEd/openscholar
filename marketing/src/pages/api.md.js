import { discovery } from "../data/site.mjs";
import { permissions, agentLinks, offered } from "../../../lib/agent-access";
import { helper } from "../data/agent-helper.mjs";

// How to call the API. What each action does isn't here: the server tells it, to a connection
// through `find` and to anyone at endpoint + "/actions" (convex/access/catalogue.ts).
export function GET({ url }) {
  const run = "node ~/.openscholar/" + helper(url).folder + "/agent.mjs";
  const text = `# Openscholar API

One address takes every call. A call is a JSON object with an operation, and for
most a workspaceId and args:

    {"operation":"library/collections:createCollection","workspaceId":"WORKSPACE_ID","args":{"name":"Tutoring"},"requestId":"a-unique-id"}

With the [setup helper](${new URL("/install.md", agentLinks(url).guide).href}) the same call is

    ${run} run library/collections:createCollection --workspace WORKSPACE_ID --args '{"name":"Tutoring"}' --agent YOUR_ID

The helper handles authorization and retries, and adds the HTTP status to the answer.

For direct HTTP clients: GET ${discovery} for endpoint, and POST the JSON
to it with Content-Type: application/json, Authorization: Bearer YOUR_TOKEN and
a User-Agent that names your client, such as Research-Assistant/1.0. Keep
credentials in a secret store. A personal key and an agent's token work the same.

## What to call first

{"operation":"brief"} names no workspace. It answers with brief, a text on who
the connection acts for, what it may do, how Openscholar is laid out and how to
find an action; with workspaces, each with its workspaceId; and with connection,
its permissions and credit ceiling. Read it before anything else: the server
writes it for this connection, so it is current.

{"operation":"find","args":{"keywords":"rename collection"}} returns the actions
that match, best first. Each has name; does, which is what it does and what its
choices mean; arguments, written as a type, where a question mark means optional
and Id<"collections"> means the ID a collection was returned with; needs, its
permissions; and where they apply changes, spendsCredits, othersSee, undoable
and condition. With no args, find lists every action the connection can run,
each in a line. With names, it returns those actions whole. With missing true,
it adds the actions the connection can't run, each with the permission it lacks.

The same catalogue is open to read without a connection: GET endpoint + "/actions"
lists every action, and ?keywords= or ?names=a,b return whole definitions.

## Running an action

An action runs by its name as operation, in the workspace workspaceId names,
with args as its definition says. Put nothing else in args.

- An action that changes something takes a requestId at the top level: 1 to 128
  letters, digits, dots, underscores or hyphens of your choosing. The same ID
  sent again with the identical body returns the first answer and changes
  nothing twice, so use it for a network retry. A different body under a used ID
  is refused with 409. A change that timed out with its outcome unknown stays
  locked: read the current state before sending it under a new ID. The helper
  makes one up for each run, or sends the one --request-id gives.
- An action that spends credits takes maxCredits at the top level, a positive
  whole number: the most it may hold. It holds what the action estimates, is
  refused when that is more, and what it holds and doesn't spend is given back.
  A monthly credit ceiling on the connection covers all its workspaces and
  resets at the start of the UTC month. Publication charges are in US dollars.
  With the helper it is --max-credits.
- A page of a list starts with paginationOpts {"numItems":20,"cursor":null}
  and goes on with the continueCursor it returned until isDone.
- A change that can be undone answers with undo, a call with its operation and
  args: send it in the same workspace to put the change back.

Nothing stops to ask the person during a call. A permission they switched on is
their standing yes for what it covers, so be sure a change is what they asked
for before you make it.

## Many changes at once

    {"operation":"run_many","workspaceId":"WORKSPACE_ID","requestId":"ID","args":{"name":"library/collections:renameCollection","each":[{"collectionId":"A","name":"One"},{"collectionId":"B","name":"Two"}]}}

runs one action once for each set of arguments in each, up to 1,000, as one
call. It takes an action that makes one change and spends nothing.

    {"operation":"change_papers","workspaceId":"WORKSPACE_ID","requestId":"ID","args":{"papers":{"kind":"search","searchId":"S"},"do":"save"}}

makes one change to every paper of a set without reading the papers first.
papers is the set: {"kind":"query","query":"…","filters":{…}} with the filters
research/papers:search takes, {"kind":"search","searchId":"…"},
{"kind":"collection","collectionId":"…"}, {"kind":"saved"},
{"kind":"screening","jobId":"…"} for a screening's included papers, or
{"kind":"ids","ids":[…]}. first and last pick a range of the set, from 1. do is
"save" (with collectionId, into that collection too), "collect" or "uncollect"
with collectionId, "remove", or "rate" with rating. One call changes as many
papers as the person's plan allows, and a larger set is refused with the number.

Both answer with made, how many changes were made; failed and why when some
weren't; and noUndo, how many of the made have no undo. Where any can be put back,

    {"operation":"undo","workspaceId":"WORKSPACE_ID","args":{"change":"THE_BULK_CHANGE_REQUEST_ID"}}

puts the bulk change back, and answers with reversed and, where a change was
itself changed since, refused.

## Answers and errors

Success is {"result":…}. An error has error and usually message, which says what
to do instead. 400 means the call or its arguments don't fit: for arguments, the
answer includes action, the definition of what it takes. 401 means the credential
is gone: connect again. 403 means the connection lacks a permission, which
message names with the page where the person switches it on, or the workspace or
item is outside what it was given. 409 is a conflict: read the current state
first. 413 means a smaller request, and 429 means slow down: a credential may
make 120 calls a minute, with a burst of 60. Retry transient failures with
backoff, and never retry a charge under a new ID without checking its status.

{"operation":"workspaces"} still lists workspaces a page at a time, with
args.cursor set to the continueCursor it returned.

## Permissions

${offered(Object.keys(permissions), false).map((k) => "- " + k + " — " + permissions[k]).join("\n")}

One more, admin — ${permissions.admin}, is offered only to an admin of
Openscholar itself. Its actions are in find for a connection of theirs and never
in the open catalogue.

## Done on Openscholar's own pages

Entering keys and credentials, connecting Zotero or Zenodo, buying credits or a
plan, deleting an organization, taking a community down, and changing a
connection. Give the person the page's address.
`;
  return new Response(text, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
