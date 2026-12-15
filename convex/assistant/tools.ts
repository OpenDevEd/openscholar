/**
 * The tools the assistant works with (#327). The list is fixed (#326): the same tools, in the
 * same order, for every chat and person, so the start of each request stays cached. The
 * actions most chats use are tools of their own. Two more reach every other registered
 * action: one finds it, one runs it. Only actions import this file, since it loads the AI SDK.
 */
import { NoSuchToolError, tool, type ToolCallRepairFunction, type ToolSet } from "ai";
import { z } from "zod";
import { v, type PropertyValidators, type Validator, type VArray, type VObject, type VUnion } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { assistantTools, inputSchema, runAction } from "../lib/assistantTools";
import { USER_ACTIONS } from "../lib/userActionRegistry";
import { ASKS_FIRST, type UserAction } from "../lib/userActions";
import { toolName, variantIn, viewOf } from "../../lib/assistant/actions";
import { CHUNK, TRIED } from "./bulk";
import { readConvexErrorData } from "../lib/errors";
import { COLLIDED, messageOf } from "./failures";
import { SAVE, changeOf, changePapersSchema, papersOf, type ChangePapers } from "./paperChanges";
import { linked, pointed } from "./links";
import { partsOf } from "./bulkPapers";
import { BULK, DONE, MAX_ASKS, MODEL_READS, STEP_TEXT_MAX, UNDO_BULK, forModel } from "./steps";
import { ASKED_EACH_MAX } from "./validators";
import { UNSERVED_FILTERS, type SearchSource } from "../../lib/search/source";
import { SETTING_TEXT } from "../research/searchValidators";

/**
 * Requests in a row whose actions all failed, after which a reply's next request is its
 * answer (./turn.ts). Nothing else holds a reply to a number of requests or of actions:
 * its work decides that, and the person's credits pay for it. This stops one that goes
 * round in circles, as Cline ends a run at six mistakes in a row.
 */
export const MAX_FAILED_ROUNDS = 6;
/**
 * Characters of the description and arguments of an action that is a tool of its own,
 * about 1,000 tokens (#326): every request carries them. A longer action is reached
 * through find_action, which returns its definition whole.
 */
export const DEFINITION_MAX = 4_000;
/** Actions one search returns. As many are returned whole as the model reads at once (./steps.ts). */
const FOUND_MAX = 12;

/**
 * Why a reply's tools have stopped, as the model is told when it calls one: it then knows
 * to answer with what it has, where a model simply kept from calling tools can say nothing.
 */
/**
 * Whether a reply is going round in circles: its last three requests did the same thing,
 * or two requests have taken turns three times over. Each request is told apart by a
 * digest of its calls (`toolsFor`). The OpenHands stuck detector reads both patterns, and
 * opencode stops at three identical calls.
 */
export function circling(recent: readonly string[]) {
  const [a, b, c, d, e, f] = recent.slice(-6).reverse();
  if (a !== undefined && a === b && b === c) return true;
  return recent.length >= 6 && a === c && c === e && b === d && d === f;
}
export const CIRCLING = "Your last requests did the same thing over again. Don't call another action. Tell the person what you found, and what you couldn't get past, so they can decide what to do.";

/** A short digest of a text (FNV-1a), to tell two alike without keeping either. */
function fnv(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36);
}
export const TOO_MANY_FAILED = `Every action in your last ${MAX_FAILED_ROUNDS} requests failed. Don't call another action. Tell the person what you tried, what went wrong, and what's left, so they can decide what to do.`;

/**
 * The actions that are tools of their own, in this order. Changing the list resets every
 * chat's cache once, so it changes on purpose, in a pull request of its own.
 */
const CORE_PATHS = [
  "research/papers:search",
  "research/papers:count",
  "research/papers:get",
  "research/lookup:find",
  "research/authors:get",
  "research/records:listedSearches",
  "research/records:getSearch",
  "research/searches:create",
  "research/searches:update",
  "research/searches:results",
  "research/records:searchHistory",
  "research/records:listedShortcuts",
  "research/records:ratingsOf",
  "library/queries:papers",
  "library/queries:savedPaper",
  "library/papers:save",
  "library/mutations:setLibraryRating",
  "library/papers:collect",
  "library/collections:listCollections",
  "library/collections:createCollection",
  "screening/view:list",
  "screening/view:get",
  "screening/paperViews:list",
  "extraction/queries:listJobs",
  "research/web:search",
  "assistant/files:read",
  "research/papers:readPdf",
] as const;

/**
 * Whether the assistant runs an action without asking: it only reads, or its change can be
 * undone, stays inside the account and costs nothing. The rest ask the person first
 * (decisions 8 and 12): the reply waits for their answer (./asking.ts). One call of an
 * action that passes here can still ask first (`asksFirst` on its entry). An action that
 * spends credits asks with the most it holds, unless the person allowed that much in the
 * chat (#328); one that gives no estimate can't be asked about, and isn't offered (`REACHABLE`).
 */
export const runsWithoutAsking = (entry: UserAction) => entry.kind === "query" || (!entry.spendsCredits && !entry.outsideEffect && entry.undoable);

/**
 * An action's description and arguments, as the model is sent them. Without the schema's
 * own "$schema" line: what a tool returns is kept with the reply, and Convex keeps no
 * field whose name starts with a dollar sign, so a result that held it ended the reply.
 */
export function definition(entry: UserAction) {
  const { $schema: _dialect, ...args } = z.toJSONSchema(inputSchema(entry));
  return { does: entry.description, arguments: args };
}
/**
 * An action as the active index serves it: the search settings it can't serve (UNSERVED_FILTERS) left out of its
 * arguments and of what it says it takes, so the assistant isn't offered a filter the search would drop.
 */
export function servedBy(entry: UserAction, source: SearchSource): UserAction {
  const unserved = UNSERVED_FILTERS[source].map((filter) => filter.setting);
  if (!unserved.length) return entry;
  const description = unserved.reduce((text, setting) => text.replace(SETTING_TEXT[setting] ?? "", ""), entry.description);
  // A validator written out names its fields and literals in quotes: an action that names none of these takes none of them.
  const named = unserved.some((setting) => JSON.stringify(entry.args).includes(`"${setting}"`));
  if (!named && description === entry.description) return entry;
  const args = (without(v.object(entry.args as PropertyValidators), unserved) as VObject<unknown, PropertyValidators>).fields;
  return { ...entry, args, description } as UserAction;
}

/**
 * A validator without `names` as an object's field, at any depth. A change's `setting` keeps naming them, so a filter a
 * saved search already holds can still be taken off (unservedIn lets a change to null or nothing through).
 */
function without(validator: Validator<unknown, "required" | "optional", string>, names: readonly string[]): Validator<unknown, "required" | "optional", string> {
  const kept = (() => {
    switch (validator.kind) {
      case "object":
        return v.object(Object.fromEntries(Object.entries((validator as VObject<unknown, PropertyValidators>).fields).filter(([name]) => !names.includes(name)).map(([name, field]) => [name, without(field, names)])));
      case "array":
        return v.array(without((validator as VArray<unknown[], Validator<unknown, "required", string>>).element, names) as Validator<unknown, "required", string>);
      case "union":
        return v.union(...(validator as VUnion<unknown, Validator<unknown, "required", string>[]>).members.map((member) => without(member, names) as Validator<unknown, "required", string>));
      default:
        return validator;
    }
  })();
  return validator.isOptional === "optional" && kept !== validator ? v.optional(kept as Validator<unknown, "required", string>) : kept;
}

/** The first setting a call asks for that the active index can't serve, anywhere in its arguments: as a key, or as a change's `setting`. */
export function unservedIn(input: unknown, source: SearchSource): { setting: string; name: string } | undefined {
  const unserved = UNSERVED_FILTERS[source];
  // Taking one off asks for nothing the index can't do: a setting, or a change's value, of null or nothing.
  const off = (value: unknown) => value === null || value === undefined || (Array.isArray(value) && !value.length);
  const visit = (value: unknown): { setting: string; name: string } | undefined => {
    if (Array.isArray(value)) return value.map(visit).find(Boolean);
    if (!value || typeof value !== "object") return undefined;
    const change = value as Record<string, unknown>;
    for (const [key, inner] of Object.entries(value)) {
      const named = unserved.find((filter) => filter.setting === key || (key === "setting" && inner === filter.setting));
      if (named && !off(key === "setting" ? change.value : inner)) return named;
      const deeper = visit(inner);
      if (deeper) return deeper;
    }
    return undefined;
  };
  return visit(input);
}

/**
 * The actions the assistant can reach: every registered one, however long its description, except one that spends
 * credits and can't say how many (#328). With no figure to ask the person with, a chat could never run it, and
 * offered it the assistant picked it over its chat twin and told the person to start the job themselves
 * (extraction/mutations:startJob over extraction/start:extract).
 */
const REACHABLE = USER_ACTIONS.filter((entry) => entry.kind === "query" || !entry.spendsCredits || entry.estimate !== undefined);
const entryAt = (path: string) => REACHABLE.find((entry) => entry.path === path);

/** The core actions, as registered. */
export function core() {
  return CORE_PATHS.map((path) => {
    const entry = entryAt(path);
    // One that asks only about what it costs can be a tool of its own: a web search or reading an attached file (#648). The approval
    // reads a core tool's calls as it does run_action's (`called`), and its step is resumed by path whichever tool asked.
    const asksOnlyForCredits = entry?.kind === "action" && entry.spendsCredits && entry.estimate !== undefined && !entry.outsideEffect;
    if (!entry || !(runsWithoutAsking(entry) || asksOnlyForCredits)) throw new Error(`${path} can't be a tool of its own: it isn't registered, or it asks first for more than what it costs.`);
    return entry;
  });
}

const cut = (text: string, max: number) => (text.length > max ? text.slice(0, max) : text);

/** The action a tool call is for, with its arguments: the tool's own, or the one run_action names. Null when it names none, or its arguments don't fit. */
export function called(tool: string, input: unknown): { entry: UserAction; input: Record<string, unknown> } | null {
  const own = core().find((entry) => toolName(entry.path) === tool);
  if (own) return { entry: own, input: (input ?? {}) as Record<string, unknown> };
  if (tool !== RUN_ACTION || !input || typeof input !== "object") return null;
  const { name, arguments: given } = input as { name?: unknown; arguments?: unknown };
  const entry = typeof name === "string" ? entryAt(name) : undefined;
  const parsed = entry && inputSchema(entry).safeParse(given);
  return entry && parsed?.success ? { entry, input: parsed.data as Record<string, unknown> } : null;
}
const RUN_ACTION = "run_action";
/**
 * A call of an action by its own name, as if it were a tool, made into the run_action call it meant. The model
 * reads actions' names in its instructions and in what find_action returns: after an extraction it called
 * extraction/queries:summarizeJobResults itself, was told no such tool exists, and told the person "That summary
 * tool isn't available to me". opencode repairs a tool's name the same way (its `experimental_repairToolCall`).
 * Null for a name that is no action: the AI SDK then tells the model which tools there are.
 */
export const repairCall: ToolCallRepairFunction<ToolSet> = async ({ toolCall, error }) => {
  const entry = NoSuchToolError.isInstance(error) ? REACHABLE.find((entry) => entry.path === toolCall.toolName || toolName(entry.path) === toolCall.toolName) : undefined;
  if (!entry) return null;
  try {
    return { ...toolCall, toolName: RUN_ACTION, input: JSON.stringify({ name: entry.path, arguments: JSON.parse(toolCall.input || "{}") }) };
  } catch {
    // Arguments that aren't JSON aren't run as none, which an action with optional ones would take: the model hears it named no tool.
    return null;
  }
};
const RUN_MANY = "run_many";
const CHANGE_PAPERS = "change_papers";

/** Whether an action changes something, and so ends its step in its own transaction: a mutation, or an action whose write does. */
const changesSomething = (entry: UserAction) => entry.kind === "mutation" || (entry.kind === "action" && entry.changes === true);
/** Whether an action only reads: it changes nothing, spends nothing and reaches no one, like an OpenAlex search. */
export const onlyReads = (entry: UserAction) => entry.kind === "query" || (!changesSomething(entry) && !entry.spendsCredits && !entry.outsideEffect);
/**
 * Whether many of an action's changes can go in one bulk change: a mutation, since a bulk
 * change runs it inside its own (./bulk.ts), that spends no credits. One that would ask alone
 * makes the bulk change ask once, for all of it (`asksPlan`), as a person decided a bulk change
 * should; one that spends credits is asked about with its own estimate, one call at a time.
 */
const bulkable = (entry: UserAction) => entry.kind === "mutation" && !entry.spendsCredits;
/** What a reply is told at a change past `BULK` of its kind: the rest go in one call, which asks. */
export const BULK_FIRST = `You've made ${BULK} changes of this kind in this reply, and more than that is a bulk change the person is asked about first. Make all that is left in one call: change_papers for papers, run_many for anything else. They're asked once, and it is one change with one undo.`;

/** Changes to which papers a collection holds: counted with the papers they move, whatever tile their card has. */
const PLACES_PAPERS = new Set(["collect", "collectIn", "collectOut"]);
/**
 * What a call changes, for counting a reply's changes: papers, searches, collections, chats,
 * screenings or extractions, as its card's tile says (lib/assistant/actions.ts). Broad on
 * purpose: several actions rate a paper or put a search back, and each would have its own
 * count if they were told apart any finer. Putting a paper in a collection changes a paper:
 * a save into a collection and a paper put into one are the same ten.
 */
export const kindOf = (entry: UserAction, input: unknown) => {
  const { kind, words } = viewOf(entry.path, variantIn(entry.path, input));
  return PLACES_PAPERS.has(words) ? "paper" : kind;
};

/** Every `kind` among a call's arguments, with where it is: what tells one job of an action with several from another, however deep it sits. */
function jobs(value: unknown, path = ""): string[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, inner]) => (key === "kind" && typeof inner === "string" ? [`${path}:${inner}`] : jobs(inner, `${path}.${key}`)));
}
/**
 * Whether two calls of an action make the same change to different records: the same words on
 * the card, and the same job at every level of their arguments. A batch is all one such change,
 * so its card can say what it does: an edit that clears a search's answers is never asked about
 * as one of several ordinary edits.
 */
const sameChange = (entry: UserAction, a: unknown, b: unknown) =>
  viewOf(entry.path, variantIn(entry.path, a)).words === viewOf(entry.path, variantIn(entry.path, b)).words && jobs(a).sort().join() === jobs(b).sort().join();

/** The action a run_many call names: by its name, or by the name of its tool. */
const namedAs = (name: string) => entryAt(name) ?? core().find((entry) => toolName(entry.path) === name);

/**
 * A bulk change, ready to run: one action, and what each of its changes is given. `kept` is
 * what waits on its step while the person is asked, and what the reply runs it from once they
 * allow it. `shown` is what its card says in place of its arguments, for one over a set of
 * papers. `about` is what its changes are all given alike, which names the step.
 */
export type Plan = { tool: string; entry: UserAction; items: Record<string, unknown>[]; kept: string; shown?: string; variant?: string; about: string; subject?: string; stored?: { key: string; count: number } };

/** What every change of a batch is given alike. */
const shared = (items: Record<string, unknown>[]) => Object.fromEntries(Object.entries(items[0] ?? {}).filter(([key, value]) => items.length > 1 && items.every((item) => JSON.stringify(item[key]) === JSON.stringify(value))));

/**
 * The batch a run_many call is for: its action, and each change's arguments. A reason
 * instead when it names no action or one a bulk change can't run, lists nothing, any
 * arguments don't fit, or its changes aren't all the same change (`sameChange`): the person
 * is asked about a batch as one.
 */
export function batched(input: unknown): { entry: UserAction; each: Record<string, unknown>[] } | { error: string; entry?: UserAction; misfit?: true } {
  const { name, each } = (input && typeof input === "object" ? input : {}) as { name?: unknown; each?: unknown };
  const entry = typeof name === "string" ? namedAs(name) : undefined;
  if (!entry) return { error: `No action is named ${cut(String(name), 200)}. Look one up with find_action.` };
  if (!bulkable(entry))
    return { error: entry.kind === "action" ? "run_many can't run this action many times in one go. To save, collect, rate or remove many papers, use change_papers." : "run_many can't run an action that reads, or that spends credits: run it with its own tool or run_action, once for each." };
  if (!Array.isArray(each) || !each.length) return { error: '"each" is empty: give one set of arguments for each change.' };
  const parsed = each.map((given) => inputSchema(entry).safeParse(given));
  const wrong = parsed.findIndex((item) => !item.success);
  if (wrong !== -1) return { error: `The arguments of change ${wrong + 1} don't fit: ${cut(z.prettifyError(parsed[wrong].error!), 1_000)}`, entry, misfit: true };
  const items = parsed.map((item) => item.data as Record<string, unknown>);
  if (!items.every((item) => sameChange(entry, item, items[0]))) return { error: "These aren't all the same change. Make one run_many call for each, so the person is asked about each." };
  return { entry, each: items };
}

/** A tool call the reply asked the person about. */
export type Asked = { toolCallId: string; toolName: string; input: unknown };
/**
 * The calls a reply asked about, as the steps that wait for the person's answer. Every one
 * becomes a step, since every one needs its result written: a call that names no action
 * any more waits under its tool's name, and fails when it's run.
 */
export function askedSteps(requests: Asked[], held: (path: string, input: unknown) => number | undefined = () => undefined, planned: (toolCallId: string) => Plan | undefined = () => undefined) {
  return requests.map(({ toolCallId, toolName: tool, input }) => {
    // A bulk change waits as one step: how many changes it is, what the reply runs it from, and what its card says.
    const plan = planned(toolCallId);
    if (plan) {
      return {
        toolCallId,
        tool,
        path: plan.entry.path,
        input: plan.kept,
        batch: plan.items.length,
        ...(plan.subject ? { subject: plan.subject } : {}),
        ...(plan.shown ? { shown: plan.shown } : {}),
        ...(plan.variant ? { variant: plan.variant } : {}),
      };
    }
    const call = called(tool, input);
    const subject = call && subjectOf(call.input);
    // What a call that spends credits holds at most goes with its step, for the person asked.
    const credits = call ? held(call.entry.path, call.input) : undefined;
    // What the person is asked about, where the action says: its arguments don't all read as what it does.
    const shown = call && call.entry.kind !== "query" && call.entry.shown ? cut(JSON.stringify(call.entry.shown(call.input)), STEP_TEXT_MAX) : undefined;
    // Why it asks, for the person asked. Other people see what it does: its action always, or a call of it that asks first for that.
    const changes = call && call.entry.kind !== "query" ? call.entry : undefined;
    const outside = changes !== undefined && (changes.outsideEffect || changes.seenOutside === true);
    // And whether it can be undone. One that can and still asks is seen by others; a call of an action that asks first without being seen is one nothing puts back.
    const undoable = outside && changes?.undoable === true;
    return { toolCallId, tool, path: call?.entry.path ?? tool, input: cut(JSON.stringify(call?.input ?? input ?? {}), STEP_TEXT_MAX), ...(subject ? { subject } : {}), ...(credits === undefined ? {} : { credits }), ...(shown ? { shown } : {}), ...(outside ? { outside: true as const } : {}), ...(undoable ? { undoable: true as const } : {}) };
  });
}

/** Times a call whose write lost a race is tried. */
const WRITE_TRIES = 5;
/**
 * Runs a call, again when its write collided with another's. A model makes several calls in
 * one step, and they run together: ten saves write the same count of the library, and the
 * ones that kept losing the race failed. A write that failed this way changed nothing, so
 * it's safe to make again, a moment later.
 */
export async function written<T>(run: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await run();
    } catch (error) {
      if (tries >= WRITE_TRIES || !COLLIDED.test(String(error))) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 300 * tries));
    }
  }
}

/** What a call is about, for its step's card: a title, a name or a query among its arguments, or the query a change gives a search. */
function subjectOf(input: Record<string, unknown>) {
  const paper = input.paper && typeof input.paper === "object" ? (input.paper as Record<string, unknown>) : {};
  const requeried = Array.isArray(input.changes) ? input.changes.find((change) => change?.setting === "query")?.value : undefined;
  const named = [input.title, paper.title, input.name, input.query, input.search, requeried].find((value) => typeof value === "string" && value.trim() !== "");
  return typeof named === "string" ? cut(named.trim(), 200) : undefined;
}

/**
 * The actions whose name or description hold the most of these words, best first; an action
 * named outright comes first. As many are returned whole as the model can read at once, and
 * the rest by name alone, to be searched for by that name.
 */
export function found(keywords: string, source: SearchSource = "openalex") {
  const asked = keywords.toLowerCase();
  const words = asked.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1);
  const matches = REACHABLE
    .map((entry) => {
      const text = `${entry.path} ${entry.description}`.toLowerCase();
      return { entry, score: words.filter((word) => text.includes(word)).length + (asked.includes(entry.path.toLowerCase()) ? words.length : 0) };
    })
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, FOUND_MAX);
  const actions: Array<{ name: string; does?: string; arguments?: unknown; asksFirst?: true }> = [];
  let size = 0;
  for (const { entry } of matches) {
    const whole = { name: entry.path, ...definition(servedBy(entry, source)), ...(runsWithoutAsking(entry) ? {} : { asksFirst: true as const }) };
    const length = JSON.stringify(whole).length;
    if (size + length <= MODEL_READS) {
      actions.push(whole);
      size += length;
    } else actions.push({ name: entry.path });
  }
  return { actions };
}

/**
 * The assistant's tools for one reply. `userId` is who it acts as, and each action it runs
 * is kept as a step of exchange `order`. `attemptId` names this run of the reply: with a
 * count of its calls it makes each call's own key, since models reuse their call IDs.
 * `stopped` says why the reply's actions have stopped, once they have. `made` is how many
 * calls the reply had made in its requests before this one: each call's key counts on from there.
 *
 * `approval` is the reply's rule for asking first, which pauses it at a call the person is
 * asked about. `resume` runs a step they then allowed; its outcome is written to the model
 * with the step (./steps.ts). It's false once the reply was stopped, and nothing more runs.
 * `halted` says whether the person has stopped the reply: a bulk change ends there. `changed`
 * is how many changes of each kind the reply had called for before this request (`kindOf`).
 */
export function toolsFor(
  ctx: ActionCtx,
  {
    userId,
    workspaceId,
    threadId,
    order,
    collectionView,
    attemptId,
    stopped,
    halted = async () => false,
    made = 0,
    changed = {},
    source = "openalex",
  }: {
    userId: Id<"users">;
    /** The workspace its actions run in: the sender's own until chats belong to one (#650). */
    workspaceId: Id<"workspaces">;
    threadId: Id<"assistantThreads">;
    order: number;
    collectionView: boolean;
    attemptId: string;
    stopped: () => string | null;
    halted?: () => Promise<boolean>;
    made?: number;
    changed?: Record<string, number>;
    /** The index searches run on, whose unserved filters the tools leave out and refuse (servedBy, unservedIn). */
    source?: SearchSource;
  },
) {
  let calls = made;
  let asked = 0;
  // What this request's calls came to, an entry a call, for telling whether the reply is going round in
  // circles. A read is told apart by what it returned, so one whose result changes, such as a job's
  // progress, is never a repeat. A change is told apart by what it was asked to do, whatever came back:
  // each one makes its own revision and undo, and doing the same one over is a repeat all the same.
  const did: string[] = [];
  const note = (name: string, input: unknown, outcome: unknown) => did.push(JSON.stringify([name, input, outcome ?? null]));
  // What this request's calls that spend credits hold at most, and whether the person's allowance covers each (./asking.ts):
  // read once a call, when it's checked for asking, and kept for its step.
  // How many changes of each kind the reply has called for unasked, in all its requests: counted as each call arrives,
  // since a request's calls run together, and carried from request to request with the rest of where the reply stands.
  const changes = new Map(Object.entries(changed));
  const holds = new Map<string, { credits: number; covered: boolean } | { refused: string }>();
  const sameCall = (path: string, input: unknown) => JSON.stringify([path, input]);
  const hold = async (entry: UserAction, input: Record<string, unknown>) => {
    const key = sameCall(entry.path, input);
    if (!holds.has(key)) {
      const read = await ctx.runQuery(internal.assistant.asking.spend, { threadId, userId, workspaceId, path: entry.path, input: JSON.stringify(input) });
      if (!read) return null;
      holds.set(key, read);
    }
    return holds.get(key)!;
  };
  // The model must distinguish a general save from a forgotten collection. Strip the
  // explicit library choice here, before planning, asking or running the real action.
  const destination = <T extends Record<string, unknown>>(path: string, input: T): T | string => {
    if (path !== SAVE && path !== "library/papers:save") return input;
    if (input.collectionId === "library") {
      const clean = { ...input };
      delete clean.collectionId;
      return clean;
    }
    if (collectionView && !input.collectionId) return 'Supply collectionId from the current collection reference. If the destination is unclear, ask before saving. Use collectionId "library" only for an explicit library-only save.';
    return input;
  };
  /**
   * Runs one call, kept as a step from when it starts to how it ended. The model reads the
   * short form of the result, and an action's failure as its message, so it can say what
   * went wrong or try something else. `allowed` is the step of a call the person was asked
   * about and said yes to: it runs whatever the reply's limits are.
   */
  const call = async (entry: UserAction, input: Record<string, unknown>, toolCallId: string, allowed?: Id<"assistantSteps">, approvedFor?: number) => {
    const approved = allowed !== undefined;
    if (!approved) {
      const resolved = destination(entry.path, input);
      if (typeof resolved === "string") {
        note(entry.path, input, { error: resolved });
        return { error: resolved };
      }
      input = resolved;
    }
    // A call that spends credits and wasn't asked about runs only when the person's allowance covers what it holds.
    // What the call holds, or why it's refused, read before the person would have been asked about it (`hold`, `asks`).
    const read = approved || entry.kind === "query" ? undefined : holds.get(sameCall(entry.path, input));
    const within = read && "credits" in read ? read : undefined;
    if (!approved) {
      // One that asks first only gets here allowed. The rest is refused: an action that spends credits past what the person allowed, or a call nothing asked about.
      // An estimate that says why the call's arguments won't do is told as it said it, so the model can make the call again.
      // A filter the active index can't serve is refused with why, not dropped by the search behind the model's back.
      const unserved = unservedIn(input, source);
      let why = stopped() ?? (unserved ? `Search here can't filter by ${unserved.name}: the index papers are searched on doesn't record it. Make the call without \`${unserved.setting}\`, and tell the person it can't be used.` : null) ?? (read && "refused" in read ? read.refused : runsWithoutAsking(entry) || within?.covered ? null : ASKS_FIRST);
      if (!why && changesSomething(entry)) {
        const kind = kindOf(entry, input);
        const nth = (changes.get(kind) ?? 0) + 1;
        changes.set(kind, nth);
        if (nth > BULK) why = BULK_FIRST;
      }
      if (why) {
        note(entry.path, input, { error: why });
        return { error: why };
      }
    }
    // A call the person allowed was counted when it was asked about.
    const key = allowed ? `${attemptId}:${allowed}` : `${attemptId}:${calls++}`;
    const subject = subjectOf(input);
    const stepId =
      allowed ??
      (await ctx.runMutation(internal.assistant.steps.begin, { threadId, order, userId, workspaceId, toolCallId, path: entry.path, input: cut(JSON.stringify(input), STEP_TEXT_MAX), ...(subject ? { subject } : {}), ...(within ? { credits: within.credits } : {}), ...(onlyReads(entry) ? { reads: true as const, request: made } : {}) }));
    try {
      // A change ends its step in its own transaction, so the two are saved together. A read's step is ended here.
      const change = changesSomething(entry);
      // What the person let it hold goes with a call that spends credits: the figure they said yes to, or the one their allowance covered.
      const result = await written(() => runAction(ctx, { userId, workspaceId }, entry, input, key, stepId, approved, allowed ? approvedFor : within?.credits));
      if (!change) await ctx.runMutation(internal.assistant.steps.read, { stepId, result: JSON.stringify(result ?? null) });
      note(entry.path, input, change ? "made" : result);
      // A change that returns nothing says it was made. A read that returns nothing found nothing.
      return forModel(linked(entry.path, change ? (result ?? DONE) : pointed(entry.path, input, result)));
    } catch (error) {
      const message = messageOf(error);
      await ctx.runMutation(internal.assistant.steps.failed, { stepId, error: message });
      note(entry.path, input, { error: message });
      return { error: message };
    }
  };
  /**
   * Whether the person is asked before a call runs (decisions 8 and 12): its action reaches
   * outside the account or can't be undone, or this call of it can't (`asksFirst`).
   */
  const asks = async (entry: UserAction, input: Record<string, unknown>) => {
    if (entry.kind === "query") return false;
    if (entry.spendsCredits) {
      // Asked with the most it holds, unless they allowed that much in this chat. With no estimate there's nothing to ask with, and the call is refused.
      const held = await hold(entry, input);
      if (held === null || !("credits" in held)) return false;
      if (!held.covered) return true;
      // What the chat allows covers what it costs, not what others would see: a call that asks first asks all the same.
      return entry.asksFirst !== undefined && (await ctx.runQuery(internal.assistant.asking.first, { userId, workspaceId, path: entry.path, input: JSON.stringify(input) }));
    }
    if (runsWithoutAsking(entry) && !(await ctx.runQuery(internal.assistant.asking.first, { userId, workspaceId, path: entry.path, input: JSON.stringify(input) }))) return false;
    // A change the person would be asked about is tried first, and undone: what would refuse it is told to the model instead of asked about.
    const refused = entry.kind === "mutation" ? await tried(entry.path, [input]) : await ctx.runQuery(internal.assistant.asking.check, { userId, workspaceId, path: entry.path, input: JSON.stringify(input) });
    if (refused) {
      holds.set(sameCall(entry.path, input), { refused });
      return false;
    }
    return true;
  };
  /** Why changes would all be refused, from trying them and undoing it (./bulk.ts `tryChanges`). Null when one of them would be made, or trying says nothing. */
  const tried = async (path: string, items: unknown[]): Promise<string | null> => {
    try {
      await ctx.runMutation(internal.assistant.bulk.tryChanges, { userId, workspaceId, path, items: JSON.stringify(items) });
    } catch (error) {
      const data = readConvexErrorData(error);
      if (data?.code === TRIED && data.message) {
        const found = JSON.parse(data.message) as { tried: number; failed: number; why?: string };
        return found.tried > 0 && found.failed === found.tried ? (found.why ?? null) : null;
      }
      console.error(`[assistant] ${path} couldn't be tried before asking`, error);
    }
    return null;
  };
  /**
   * A call of run_many or change_papers as the bulk change it is. A set of papers is read
   * here, before anyone is asked: the person is asked about the papers it holds now, and
   * those are the ones changed (#341). A reason instead when it can't be planned.
   */
  const plan = async (toolName: string, input: unknown, approved = false): Promise<Plan | { error: string; arguments?: unknown }> => {
    try {
      let found: { entry: UserAction; items: Record<string, unknown>[]; kept: string; about: Record<string, unknown>; shown?: string };
      if (toolName === RUN_MANY) {
        const batch = batched(input);
        if ("error" in batch) return { error: batch.error, ...(batch.misfit && batch.entry ? { arguments: definition(batch.entry).arguments } : {}) };
        const items = [];
        for (const item of batch.each) {
          const resolved = destination(batch.entry.path, item);
          if (typeof resolved === "string") return { error: resolved };
          items.push(resolved);
        }
        found = { entry: batch.entry, items, kept: JSON.stringify(items), about: shared(items) };
      } else {
        const changeInput = input as ChangePapers;
        const given = !approved && changeInput.do === "save" ? destination(SAVE, changeInput) : changeInput;
        if (typeof given === "string") return { error: given };
        const papers = await papersOf(ctx, { userId, workspaceId }, given);
        if (!papers.length) return { error: "There are no papers there: the set holds none in that range." };
        const change = changeOf(given, papers);
        const entry = entryAt(change.path)!;
        // What it was asked with, and the papers it found: the reply runs it from these once the person allows it, on those papers and no others.
        let kept = JSON.stringify({ given, ids: papers.map((paper) => paper.paper) });
        // Too many to keep on the step: their changes wait in parts (./bulkPapers.ts), and the step keeps where.
        if (kept.length > STEP_TEXT_MAX) {
          const key = crypto.randomUUID();
          for (const part of partsOf(change.items)) await ctx.runMutation(internal.assistant.bulkPapers.keep, { userId, key, ...part });
          // Papers named by ID are in the parts already; the step keeps what to do with them.
          kept = JSON.stringify({ given: given.papers.kind === "ids" ? { ...given, papers: { kind: "ids", ids: [] } } : given, stored: key, count: change.items.length });
        }
        found = { entry, items: change.items, kept, about: change.shared, shown: JSON.stringify({ shared: change.shared, each: papers.slice(0, ASKED_EACH_MAX).map((paper) => cut(paper.title, 200)) }) };
      }
      const about = JSON.stringify(found.about);
      const subject = await ctx.runQuery(internal.assistant.steps.about, { userId, workspaceId, input: about });
      const variant = variantIn(found.entry.path, found.items[0]);
      return { tool: toolName, entry: found.entry, items: found.items, kept: found.kept, about, ...(found.shown ? { shown: found.shown } : {}), ...(variant ? { variant } : {}), ...(subject ? { subject } : {}) };
    } catch (error) {
      return { error: messageOf(error) };
    }
  };
  // The bulk changes this request's calls planned, by call: planned once, when a call is checked for asking, and run or kept from there.
  // Only this request's own calls: a step the person allowed is planned afresh, since models reuse their call IDs.
  const plans = new Map<string, ReturnType<typeof plan>>();
  const planned = new Map<string, Plan>();
  const planOf = (toolCallId: string, toolName: string, input: unknown) => {
    let made = plans.get(toolCallId);
    if (!made) {
      made = plan(toolName, input).then((ready) => {
        if (!("error" in ready)) planned.set(toolCallId, ready);
        return ready;
      });
      plans.set(toolCallId, made);
    }
    return made;
  };
  /**
   * Whether the person is asked before a bulk change runs: with the changes of its kind the
   * reply has made, it's more than `BULK`, or one of its changes would ask alone.
   */
  const asksPlan = async ({ entry, items }: Plan) => {
    // A change that asks every time asks once here, for all of them.
    if (!runsWithoutAsking(entry)) return true;
    if ((changes.get(kindOf(entry, items[0])) ?? 0) + items.length > BULK) return true;
    if (entry.kind === "query" || !entry.asksFirst) return false;
    for (const input of items) if (await ctx.runQuery(internal.assistant.asking.first, { userId, workspaceId, path: entry.path, input: JSON.stringify(input) })) return true;
    return false;
  };
  /**
   * Runs a bulk change as one step, a chunk of its changes a transaction (./bulk.ts). `asked`
   * is its step when the person was asked about it and said yes. A Stop ends it between two
   * chunks: what was made stays, and is what the step says and undoes. One that made
   * nothing fails, with why the first of its changes couldn't be made.
   */
  const runPlan = async ({ entry, items, variant, subject, stored }: Plan, toolCallId: string, asked?: Id<"assistantSteps">) => {
    const total = stored?.count ?? items.length;
    // A kept change's parts are read as the chunks reach them, one part at a time.
    let held = { first: 0, items };
    const chunkOf = async (from: number, size: number) => {
      if (!stored) return items.slice(from, from + size);
      if (from < held.first || from >= held.first + held.items.length) {
        const part: { first: number; items: string } | null = await ctx.runQuery(internal.assistant.bulkPapers.part, { userId, key: stored.key, at: from });
        held = part ? { first: part.first, items: JSON.parse(part.items) as Record<string, unknown>[] } : { first: from, items: [] };
      }
      const at = from - held.first;
      return held.items.slice(at, at + size);
    };
    const stepId =
      asked ??
      (await ctx.runMutation(internal.assistant.steps.begin, {
        threadId,
        order,
        userId,
        workspaceId,
        toolCallId,
        path: entry.path,
        // The first of them say what kind of change it is; all of them would not fit.
        input: cut(JSON.stringify(items.slice(0, 1)), STEP_TEXT_MAX),
        batch: total,
        ...(subject ? { subject } : {}),
        ...(variant ? { variant } : {}),
      }));
    const key = asked ? `${attemptId}:${asked}` : `${attemptId}:${calls++}`;
    let [made, reversible, failed, tried, size] = [0, 0, 0, 0, CHUNK];
    let stopped = false;
    // Why changes couldn't be made: the first reason of each chunk that had one.
    const why: string[] = [];
    while (tried < total) {
      if (await halted()) {
        stopped = true;
        break;
      }
      const chunk = await chunkOf(tried, size);
      // A part forgotten under it: what's left can't be made.
      if (!chunk.length) {
        failed += total - tried;
        why.push("The papers the person was asked about were forgotten: a day has passed.");
        break;
      }
      try {
        // Typed here: the generated API's types depend on this module, so inference would loop.
        const done: { took: number; made: number; reversible: number; failed: number; why?: string } = await written(() => ctx.runMutation(internal.assistant.bulk.apply, { userId, workspaceId, stepId, path: entry.path, items: JSON.stringify(chunk), approved: asked !== undefined, key: `${key}:${tried}` }));
        made += done.made;
        reversible += done.reversible;
        failed += done.failed;
        if (done.why) why.push(done.why);
        // It stops short when its transaction is full: the next chunk starts where it stopped.
        tried += done.took;
      } catch (error) {
        // A chunk that failed whole changed nothing: it's tried again at half the size. One change that fails alone is counted as failed.
        if (size > 1) {
          size = Math.ceil(size / 2);
          continue;
        }
        failed += 1;
        why.push(messageOf(error));
        tried += 1;
      }
    }
    if (made === 0) {
      const error = !total
        ? "None of the papers the person was asked about are in that set any more."
        : (why[0] ?? "The person stopped the reply before any of these were made.");
      await ctx.runMutation(internal.assistant.steps.failed, { stepId, error });
      note(entry.path, total, { error });
      return { error: total ? `None of these ${total} changes were made. ${error}` : error };
    }
    const result = {
      made,
      // A few reasons say why; a model that reads hundreds of them reads nothing else.
      ...(failed ? { failed, why: [...new Set(why)].slice(0, 5) } : {}),
      ...(stopped ? { stopped: `The person stopped the reply: ${total - tried} of these weren't made.` } : {}),
      // Some changes have no undo of their own, and an undo of the step leaves them as they are.
      ...(made > reversible ? { noUndo: made - reversible } : {}),
      ...(reversible ? { undo: { path: UNDO_BULK, args: { change: stepId } } } : {}),
    };
    await ctx.runMutation(internal.assistant.steps.read, { stepId, result: JSON.stringify(result) });
    note(entry.path, total, "made");
    return forModel(result);
  };
  /** Runs a call of run_many or change_papers that didn't have to ask. */
  const bulk = async (toolName: string, input: unknown, toolCallId: string) => {
    const refused = stopped();
    const plan = refused ? { error: refused } : await planOf(toolCallId, toolName, input);
    if ("error" in plan) {
      note(toolName, input, { error: plan.error });
      return forModel(plan);
    }
    const kind = kindOf(plan.entry, plan.items[0]);
    const over = () => (changes.get(kind) ?? 0) + plan.items.length > BULK;
    // Asked about before it got here, unless what the reply has made since tipped it over: then it's told how to ask, on its next call.
    if (over()) return { error: BULK_FIRST };
    if (await asksPlan(plan)) return { error: over() ? BULK_FIRST : ASKS_FIRST };
    // Counted here with nothing awaited between the check and the count: two small ones that arrived together don't both pass as the first.
    if (over()) return { error: BULK_FIRST };
    changes.set(kind, (changes.get(kind) ?? 0) + plan.items.length);
    return runPlan(plan, toolCallId);
  };
  const approval = async ({ toolCall }: { toolCall: { toolCallId: string; toolName: string; input: unknown } }) => {
    // A call the reply's limits refuse anyway isn't worth asking about.
    if (stopped()) return undefined;
    const many = toolCall.toolName === RUN_MANY || toolCall.toolName === CHANGE_PAPERS ? await planOf(toolCall.toolCallId, toolCall.toolName, toolCall.input) : null;
    // One that can't be planned says why when it's run.
    if (many && ("error" in many || !(await asksPlan(many)))) return undefined;
    // One whose changes would all be refused says why when it's run, instead of being asked about.
    const refused = many && many.entry.kind === "mutation" ? await tried(many.entry.path, many.items) : null;
    if (refused) {
      plans.set(toolCall.toolCallId, Promise.resolve({ error: refused }));
      planned.delete(toolCall.toolCallId);
      return undefined;
    }
    const call = many ? null : called(toolCall.toolName, toolCall.input);
    if (!many) {
      if (!call) return undefined;
      const resolved = destination(call.entry.path, call.input);
      if (typeof resolved === "string" || !(await asks(call.entry, resolved))) return undefined;
    }
    // What it's given waits on its step for the answer, so it has to fit there.
    if ((many ? many.kept : JSON.stringify(call!.input)).length > STEP_TEXT_MAX)
      return { type: "denied" as const, reason: many ? "That is too many to ask the person about in one go. Make it in two calls, each with half of them." : "Its arguments are too long to ask the person about." };
    if (asked >= MAX_ASKS) return { type: "denied" as const, reason: `A reply asks the person about at most ${MAX_ASKS} actions at a time. Ask about the rest once these are answered.` };
    asked++;
    calls++;
    // Asking counts as what the request did: a model that asks for the same thing again, each time it's declined, is going round in circles too.
    note(many ? toolCall.toolName : call!.entry.path, many ? many.kept : call!.input, "asked");
    return "user-approval" as const;
  };
  /** The bulk change a step the person allowed is, from what it kept. One over a set of papers reads the set again, for the papers' records, and changes only the ones they were asked about. */
  const kept = async (step: { toolCallId: string; input: string }): Promise<Plan | { error: string }> => {
    const { given, ids, stored } = JSON.parse(step.input) as { given: ChangePapers; ids?: string[]; stored?: string };
    if (stored) {
      // A big one runs the changes it kept, as the person was asked about them, a part at a time as it goes (`runPlan`).
      const { count } = JSON.parse(step.input) as { count: number };
      const first: { first: number; items: string } | null = await ctx.runQuery(internal.assistant.bulkPapers.part, { userId, key: stored, at: 0 });
      if (first === null) return { error: "The papers the person was asked about were forgotten: a day has passed. Ask again." };
      // Their cleanup waits while they're run.
      await ctx.runMutation(internal.assistant.bulkPapers.claim, { userId, key: stored });
      const change = changeOf(given, []);
      return { tool: CHANGE_PAPERS, entry: entryAt(change.path)!, items: JSON.parse(first.items) as Record<string, unknown>[], kept: step.input, about: JSON.stringify(change.shared), stored: { key: stored, count } };
    }
    // The approved plan already resolved its destination, including an explicit library-only save.
    const again = await plan(CHANGE_PAPERS, given, true);
    if ("error" in again) return again;
    const approved = new Set(ids ?? []);
    // Each change names its paper in `paper`; taking one out of a collection names it inside.
    const at = (item: Record<string, unknown>) => (typeof item.paper === "string" ? item.paper : String((item.paper as { paper?: unknown } | undefined)?.paper));
    return { ...again, items: again.items.filter((item) => approved.has(at(item))) };
  };
  const resume = async (step: { stepId: Id<"assistantSteps">; toolCallId: string; path: string; input: string; credits?: number; batch?: number; tool?: string }) => {
    // Claimed once, for this reply: one that died after this and is tried again doesn't run it a second time, and a stopped one runs nothing more.
    if (!(await ctx.runMutation(internal.assistant.steps.resume, { stepId: step.stepId, attemptId }))) return false;
    const entry = entryAt(step.path);
    if (!entry) await ctx.runMutation(internal.assistant.steps.failed, { stepId: step.stepId, error: "This action can't be run any more." });
    else if (step.batch === undefined) await call(entry, JSON.parse(step.input), step.toolCallId, step.stepId, step.credits);
    else {
      // A bulk change the person allowed: the same step, run from what it kept.
      const plan: Plan | { error: string } = step.tool === CHANGE_PAPERS ? await kept(step) : { tool: RUN_MANY, entry, items: JSON.parse(step.input), kept: step.input, about: "{}" };
      if ("error" in plan) await ctx.runMutation(internal.assistant.steps.failed, { stepId: step.stepId, error: plan.error });
      else await runPlan(plan, step.toolCallId, step.stepId);
    }
    return true;
  };
  const tools: ToolSet = {
    ...assistantTools(ctx, { userId, workspaceId }, core().map((entry) => servedBy(entry, source)), ({ entry, input, toolCallId }) => call(entry, input, toolCallId)),
    find_action: tool({
      description:
        "Finds what else you can do in the person's account: every action that has no tool of its own, by keywords from what you want to do, such as \"rename collection\" or \"extraction results\". " +
        "Returns each match's name, what it does and the arguments it takes. Run one with run_action.",
      inputSchema: z.object({ keywords: z.string() }),
      // Looking for more to do is refused with the rest once the reply's actions have stopped, or it could go on asking.
      execute: async ({ keywords }) => {
        const result = stopped() ? { error: stopped() } : found(keywords, source);
        note("find_action", keywords, result);
        return forModel(result);
      },
    }),
    run_action: tool({
      description: "Runs an action find_action returned, by its name, with its arguments. An undo in a result is run the same way: the action it names, with its arguments.",
      inputSchema: z.object({ name: z.string(), arguments: z.record(z.string(), z.unknown()) }),
      execute: async ({ name, arguments: given }, { toolCallId }) => {
        const entry = entryAt(name);
        const parsed = entry && inputSchema(entry).safeParse(given);
        // The arguments it takes come back with the refusal, for one more try.
        const refused =
          stopped() ??
          (!entry ? `No action is named ${cut(name, 200)}. Look one up with find_action.` : !parsed!.success ? `These arguments don't fit: ${cut(z.prettifyError(parsed!.error), 1_000)}` : null);
        if (refused) {
          note("run_action", [name, given], { error: refused });
          return entry && parsed && !parsed.success && !stopped() ? forModel({ error: refused, arguments: definition(entry).arguments }) : { error: refused };
        }
        return call(entry!, parsed!.data as Record<string, unknown>, toolCallId);
      },
    }),
    run_many: tool({
      description:
        `Makes the same change to many records in one go: one action, run once for each set of arguments in "each". Use it for more than ${BULK} changes of one kind to anything but papers, such as renaming or removing many searches. ` +
        'It is one change, with one undo. More than that many and the person is asked once, with the whole list, before any of it runs, so list every change and make none of them one by one first. "name" is an action\'s name as find_action gives it, or the name of one of your tools. For papers, use change_papers.',
      inputSchema: z.object({ name: z.string(), each: z.array(z.record(z.string(), z.unknown())) }),
      execute: (input, { toolCallId }) => bulk(RUN_MANY, input, toolCallId),
    }),
    change_papers: tool({
      description:
        "Makes one change to many papers in one go, without reading them first. `papers` is the set: what a query finds ({kind: \"query\", query, filters}, where filters are the settings research_papers_search takes, such as {minCitations: 11}), a saved search's results ({kind: \"search\", searchId}), " +
        "a collection ({kind: \"collection\", collectionId}), every saved paper ({kind: \"saved\"}), a screening's included papers ({kind: \"screening\", jobId}), or papers you name ({kind: \"ids\", ids}). " +
        `\`first\` and \`last\` say which of the set, counting from 1. Left out, it is the whole set. One change takes as many papers as the person's plan allows; a set or range past that is refused, with the number. ` +
        "`do` is what happens to each paper: \"save\" to the library (with `collectionId`, into that collection too), \"collect\" into `collectionId`, \"uncollect\" out of `collectionId`, \"remove\" from the library, or \"rate\" with `rating`. " +
        `It is one change, with one undo. More than ${BULK} papers and the person is asked once, with how many and the first titles. Use it whenever a change is to more than a few papers: never read a set page by page to change its papers one by one.`,
      inputSchema: changePapersSchema(),
      execute: (input, { toolCallId }) => bulk(CHANGE_PAPERS, input, toolCallId),
    }),
  };
  return { tools, approval, resume, planned: (toolCallId: string) => planned.get(toolCallId), made: () => calls, changes: () => Object.fromEntries(changes), digest: () => (did.length ? fnv(did.slice().sort().join("\n")) : undefined), held: (path: string, input: unknown) => { const read = holds.get(sameCall(path, input)); return read && "credits" in read ? read.credits : undefined; } };
}
