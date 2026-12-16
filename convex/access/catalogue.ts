/**
 * What a connection can do, as it is told it: every action lib/access-operations.ts lets it run,
 * with what the action's own definition says of it. Registered actions say it in their registry
 * entry, the ones only connections run on their function (convex/lib/connectionActions.ts).
 * Apart from ./calls.ts and ./http.ts because it loads both lists: only `find`, an estimate
 * and a refused call's arguments read it, never an ordinary call.
 */
import { v } from "convex/values";
import { mayHold, CHANGE_PAPERS_NEEDS, MANY_MAX, UNDO_DAYS, administers, conditions, operations, retryKeys, type Operation } from "../../lib/access-operations";
import { permissions, type Permission } from "../../lib/agent-access";
import { ranked, toolName } from "../../lib/assistant/actions";
import { CHANGE_PAPERS_ARGUMENTS, changePapersTakes } from "../assistant/paperChanges";
import { argumentsOf, jsonOf } from "../lib/actionSchema";
import { CONNECTION_ACTIONS } from "../lib/connectionActions";
import { createError } from "../lib/errors";
import { internalQuery } from "../lib/functions";
import { USER_ACTIONS } from "../lib/userActionRegistry";
import { actingAs } from "../lib/userActions";

/** The built-in assistant's name for each registered action's tool, which its descriptions use for each other. */
const TOOLS = new Map(USER_ACTIONS.map((entry) => [toolName(entry.path), entry.path]));

/**
 * A registered action's description as a connection reads it. They are written for the
 * built-in assistant, which stops to ask the person before some calls, acts in the workspace
 * of its chat, is handed files inside a reply, and names other actions by its tools. A
 * connection's permission is the person's standing yes, it names the workspace and the
 * action, and what it spends is held to the call's maxCredits.
 */
export const told = (description: string) =>
  description
    .replace(/;\s*asks the person first\./gi, ".")
    .replace(/\s*(?:So t|T)he person is asked first[^.]*\./g, "")
    .replace(/\s*Asks the person first\./g, "")
    .replace(/, which the person is asked about first/g, ", and no more than the call's maxCredits")
    .replace(/, which asks the person with what it may hold/g, ", which takes maxCredits")
    .replace(/, which the person is shown when asked/g, "")
    .replace(/, which [a-zA-Z/]+:[a-zA-Z]+ puts in the chat to read/g, "")
    .replace(/that a chat started and paused, under the credits approved when it started/g, "that was started with credits held for it, by a chat or a connection, and paused: it goes on under those credits")
    .replace(/one a chat started and paused goes on under the credits approved then/g, "one started with credits held for it, by a chat or a connection, goes on under those")
    .replace(/\s*A report is started, signed and published on the Publish page, never here\./g, "")
    .replace(/which runs after the reply/g, "which goes on running after the call returns")
    .replace(/Uploaded files \(logos, photos, documents\) are changed on the page: a change can't replace a value holding one or write one in\./g, "A change can't replace a value holding an uploaded picture (a logo, an icon, a photo) or write one in: evidenceLibraries/uploads:place puts a picture in and evidenceLibraries/uploads:clear takes one out.")
    .replace(/The rest of it is filled in on its page\./g, "The rest of it, and its photo, is filled in with authors/photos:save.")
    .replace(/Nothing is public until the draft is put live, on the community's page\./g, "Nothing is public until the draft is put live with evidenceLibraries/assistant:putLive, which launches it.")
    .replace(/Puts a running Evidence Community's saved draft settings live/g, "Puts an Evidence Community's saved draft settings live")
    .replace(/A community not yet live is set up on its own page\./g, "On a community not yet live this is its launch: its site is built at the address its draft reserved, which takes a few minutes, and evidenceLibraries/assistant:draft shows it as `underway`, then `state` active once it answers.")
    .replace(/the workspace the reply runs in/g, "the workspace the call names")
    .replace(/\b[a-z]+(?:_[a-zA-Z]+)+\b/g, (word) => TOOLS.get(word) ?? word)
    .trim();

/** What in a description only the built-in assistant can make sense of. A description served to a connection has none of it (scripts/access-reference.ts). */
export const ASSISTANT_ONLY = /\basks? the person\b|\bperson is (?:asked|shown)\b|\bin the chat to read\b|\bthe reply\b|\brun_action\b|\bfind_action\b|\bchange_papers tool\b|\bnever here\b/i;

/** What a connection reads after a registered action's description: where the actions only it runs pick up from it. */
const ALSO: Record<string, string> = {
  "library/mutations:saveToLibrary": "With a paper's ID and no more of its record, library/papers:save does the same.",
  "library/mutations:setPaperInCollection": "With a paper's ID and no more of its record, library/papers:save with `collectionId` saves it into a collection, and library/papers:collect puts a saved one in or takes it out.",
  "library/collections:addToCollection": "library/papers:collect does the same by the paper's ID or key, with no library item ID to find first.",
  "evidenceLibraries/assistant:addPapers": "A report of the person's own whose PDF only Openscholar's readers may get goes without its PDF until reports/communityPdf:answer says yes for that community.",
  "evidenceLibraries/assistant:draft":
    "A setting that is switched off or was never given can be left out of what is read: evidenceLibraries/assistant:shape says everything a section takes. " +
    "`state` provisioning is a community that isn't live yet, launched or not: `underway` says whether a launch is running. `underway` is what is being done to it now, with the step it is at. A `failed` one that is `retryable` is tried again, as on its page, with evidenceLibraries/mutations:retrySetup when its `kind` is setup, and otherwise with evidenceLibraries/configurationDeployment:retryConfigurationDeployment by its `operationId`.",
  "evidenceLibraries/assistant:putLive":
    "A community's site answers people's browsers and turns a script's request away with 403 and the header `x-ode-library-shield`, which says nothing is wrong with it: `state` active in evidenceLibraries/assistant:draft is what says it is up, at `liveAddress`. " +
    "A site with no sources connected is live and empty, which nothing flags.",
  "evidenceLibraries/assistant:startLibrary": "Where the workspace can't have one it is refused with nothing reserved: communities come with a workspace's plan, or are switched on for it by Openscholar.",
  "evidenceLibraries/assistant:team": "A community is shared with a whole organization by evidenceLibraries/organizationGrants:grant, or by evidenceLibraries/invitationActions:inviteOrganization where the person isn't an admin of it.",
  "reports/flow:get": "`activates` on a ready report says the person may pay for it and put it live. With `paying`, reports/activation:terms gives the page that payment waits on, and reports/activation:cancelPayment gives up one still unpaid, which opens the report again.",
};

type Listed = { path: string; description: string; operation: Pick<Operation, "needs" | "write" | "policy">; args: () => string; spends: boolean; othersSee: boolean; undo: boolean; condition?: string };

/**
 * The endpoint's own calls that change many things at once (./http.ts), told where actions are:
 * the brief names them, and find answers with what each takes, as it does for an action.
 */
const BULK_CALLS: Listed[] = [
  {
    path: "change_papers",
    description:
      `Makes one change to many papers in one call, without reading them first. ${changePapersTakes("research/papers:search")} ` +
      "Answers with `papers`, how many the set held, and `made`, how many changes were made, with `failed` and `why` where some weren't. `undo` in the answer is a call that puts them all back. " +
      "Use it whenever a change is to more than a few papers: never read a set page by page to change its papers one by one. For one or two, library/papers:save and library/papers:collect do as well.",
    operation: { needs: CHANGE_PAPERS_NEEDS, write: true },
    args: () => CHANGE_PAPERS_ARGUMENTS,
    spends: false,
    othersSee: false,
    undo: true,
  },
  {
    path: "run_many",
    description:
      `Makes the same change to many records in one call: one action, run once for each set of arguments in \`each\`, up to ${MANY_MAX.toLocaleString("en")} of them. ` +
      "`name` is the action's name, as find gives it: one that makes a single change and spends nothing, such as renaming or removing many searches. For papers, use change_papers. " +
      "Answers with `made`, how many changes were made, with `failed` and `why` where some weren't, and `noUndo`, how many of the made have no undo of their own. `undo` in the answer is a call that puts the rest back.",
    operation: { needs: [], write: true },
    args: () => "{ name: string, each: Record<string, any>[] }",
    spends: false,
    othersSee: false,
    undo: true,
    condition: "It needs the permissions of the action it runs.",
  },
  {
    path: "undo",
    description:
      `Puts back a bulk change that change_papers or run_many made, by the requestId that call was sent with, given as \`change\`: its changes are reversed newest first, for ${UNDO_DAYS} days after it was made. ` +
      "Answers with `reversed`, how many were put back, and `refused` with `why` for the ones changed again since, which stay as they are. A single change is put back by the `undo` its own answer carries, not by this.",
    operation: { needs: [], write: true },
    args: () => "{ change: string }",
    spends: false,
    othersSee: false,
    undo: false,
    condition: "It needs the permissions of the change it puts back.",
  },
];

/** Every action a connection may run, in the table's order, after the calls that change many at once. One the table names that neither list describes is left out, and CI says so. */
function listed(): Listed[] {
  const registered = new Map(USER_ACTIONS.map((entry) => [entry.path, entry]));
  const connection = new Map(CONNECTION_ACTIONS.map((entry) => [entry.path, entry]));
  const all: Listed[] = [...BULK_CALLS];
  for (const [path, operation] of operations) {
    const entry = registered.get(path);
    const only = connection.get(path);
    if (entry) {
      const labels = entry.kind === "query" ? null : entry;
      all.push({ path, operation, description: told(entry.description) + (ALSO[path] ? " " + ALSO[path] : ""), args: () => argumentsOf(jsonOf(entry.args), retryKeys.get(path)), spends: !!labels?.spendsCredits, othersSee: !!labels?.outsideEffect, undo: operation.write && !!labels?.undoable });
    } else if (only) {
      all.push({ path, operation, description: only.description, args: () => argumentsOf(only.args()), spends: operation.needs.includes("spend") || mayHold(operation.policy), othersSee: !!only.outsideEffect, undo: false });
    }
  }
  return all;
}

/**
 * The actions that exist for a connection: site administration only where its person is one of Openscholar's admins
 * (./calls.ts `authorize`). Anyone else, and the public catalogue, is told nothing of it under any search or name.
 */
const listedFor = (admin: boolean | undefined) => (admin ? listed() : listed().filter((entry) => !administers(entry.operation)));

/** The names the catalogue has nothing to say about: for the check that every operation is described. */
export const undescribed = () => {
  const known = new Set(listed().map((entry) => entry.path));
  return [...operations.keys()].filter((path) => !known.has(path));
};
/** The actions whose description still speaks to the built-in assistant, each with the words: for the same check. */
export const misworded = () => listed().flatMap((entry) => { const found = entry.description.match(ASSISTANT_ONLY); return found ? [`${entry.path} ("${found[0]}")`] : []; });

const actionOut = v.object({
  name: v.string(),
  does: v.string(),
  /** The arguments it takes, written as a type. */
  arguments: v.string(),
  /** The permissions it needs, as Settings names them. */
  needs: v.array(v.string()),
  /** It changes something: the call takes a requestId. */
  changes: v.optional(v.literal(true)),
  spendsCredits: v.optional(v.literal(true)),
  othersSee: v.optional(v.literal(true)),
  /** Its answer carries `undo` when the change can be put back. */
  undoable: v.optional(v.literal(true)),
  condition: v.optional(v.string()),
  /** The permissions this connection lacks for it, when asked for the ones it can't run. */
  missing: v.optional(v.array(v.string())),
});
const lineOut = v.object({ name: v.string(), does: v.string(), missing: v.optional(v.array(v.string())) });

/** Definitions one answer holds whole, and how much they may weigh together, in characters. */
const WHOLE = 8;
const WHOLE_CHARS = 24_000;
/** Further matches an answer names. */
const NAMED = 24;

const lacking = (held: readonly string[], needs: readonly Permission[]) => needs.filter((key) => !held.includes(key)).map((key) => permissions[key]);
/** What an action does, in the first sentence of its description. */
const opening = (description: string) => {
  const end = description.search(/[.:](?:\s|$)/);
  const first = end < 0 ? description : description.slice(0, end);
  return first.length > 200 ? first.slice(0, 197) + "…" : first;
};

function whole(entry: Listed, held: readonly string[]) {
  const missing = lacking(held, entry.operation.needs);
  return {
    name: entry.path,
    does: entry.description,
    arguments: entry.args(),
    needs: entry.operation.needs.map((key) => permissions[key]),
    ...(entry.operation.write ? { changes: true as const } : {}),
    ...(entry.spends ? { spendsCredits: true as const } : {}),
    ...(entry.othersSee ? { othersSee: true as const } : {}),
    ...(entry.undo ? { undoable: true as const } : {}),
    ...(entry.condition ? { condition: entry.condition } : entry.operation.policy ? { condition: conditions[entry.operation.policy] } : {}),
    ...(missing.length ? { missing } : {}),
  };
}

/**
 * Finds what a connection can do. With `keywords`, the actions that match best, whole, and the
 * names of further matches. With `names`, those actions whole. With neither, every action it
 * can run, each in a line, to read the whole of what there is. `missing` adds the actions its
 * permissions don't reach, each with what it would need.
 */
export const find = internalQuery({
  args: { permissions: v.array(v.string()), /** The person is an admin (./calls.ts `authorize`). */ admin: v.optional(v.boolean()), keywords: v.optional(v.string()), names: v.optional(v.array(v.string())), missing: v.optional(v.boolean()) },
  returns: v.object({ actions: v.optional(v.array(actionOut)), more: v.optional(v.array(v.string())), unknown: v.optional(v.array(v.string())), index: v.optional(v.array(lineOut)) }),
  handler: async (_ctx, { permissions: held, admin, keywords, names, missing }) => {
    const all = listedFor(admin);
    const open = missing ? all : all.filter((entry) => !lacking(held, entry.operation.needs).length);
    // Words that are each an action's own name ask for those actions, and get them alone: a search by them would bring others whole too.
    const words = keywords?.trim().split(/[\s,]+/).filter(Boolean) ?? [];
    const named = names?.length ? names : words.length && words.every((word) => all.some((entry) => entry.path === word)) ? words : [];
    if (named.length) {
      const asked = named.slice(0, NAMED);
      const found = asked.flatMap((name) => all.find((entry) => entry.path === name) ?? []);
      return { actions: found.map((entry) => whole(entry, held)), ...(found.length < asked.length ? { unknown: asked.filter((name) => !found.some((entry) => entry.path === name)) } : {}) };
    }
    if (keywords?.trim()) {
      const matches = ranked(open, keywords);
      const actions: ReturnType<typeof whole>[] = [];
      let size = 0;
      for (const entry of matches.slice(0, WHOLE)) {
        const one = whole(entry, held);
        size += JSON.stringify(one).length;
        if (actions.length && size > WHOLE_CHARS) break;
        actions.push(one);
      }
      const more = matches.slice(actions.length, actions.length + NAMED).map((entry) => entry.path);
      return { actions, ...(more.length ? { more } : {}) };
    }
    return {
      index: open.map((entry) => {
        const lacks = lacking(held, entry.operation.needs);
        return { name: entry.path, does: opening(entry.description), ...(lacks.length ? { missing: lacks } : {}) };
      }),
    };
  },
});

/** One action whole, for a call it refused: what it takes comes back with the refusal. Null for a name that isn't an action's. */
export const describe = internalQuery({
  args: { permissions: v.array(v.string()), admin: v.optional(v.boolean()), name: v.string() },
  returns: v.union(v.null(), actionOut),
  handler: async (_ctx, { permissions: held, admin, name }) => {
    const entry = listedFor(admin).find((candidate) => candidate.path === name);
    return entry ? whole(entry, held) : null;
  },
});

/**
 * The most a call of an action that spends credits may hold, from the action's own estimate:
 * what the endpoint reserves against the connection before it runs. `input` is the call's
 * arguments, as JSON. An action with no estimate can't be held to a figure, and isn't run.
 */
export const estimate = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), path: v.string(), input: v.string() },
  returns: v.number(),
  handler: async (ctx, { userId, workspaceId, path, input }) => {
    const entry = USER_ACTIONS.find((candidate) => candidate.path === path);
    const figure = entry ? (entry.kind === "query" ? undefined : entry.estimate) : CONNECTION_ACTIONS.find((candidate) => candidate.path === path)?.estimate;
    if (!figure) throw createError("VALIDATION_ERROR", "This action's cost can't be worked out before it runs, so a connection doesn't run it.");
    const credits = Math.ceil(await figure(ctx, await actingAs(ctx, userId, workspaceId, "assistant"), JSON.parse(input)));
    if (!Number.isFinite(credits) || credits < 0) throw createError("VALIDATION_ERROR", "This call's cost can't be worked out. Check its arguments.");
    return credits;
  },
});
