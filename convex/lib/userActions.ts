/**
 * The action registry: every user action is defined once, as a core that takes the
 * acting user, and both the public function the UI calls and the assistant's tool
 * come from that one entry. `scripts/check-user-actions.ts` fails CI when a public
 * function is neither registered in `userActionRegistry.ts` nor exempt with a reason.
 * The assistant's tools are built from the same entries in `assistantTools.ts`, which
 * only actions import, so queries and mutations never bundle the AI SDK. Actions that
 * call outside services (OpenAlex, AI providers, Autumn) are entries too.
 */
import { v, type GenericValidator, type Infer, type ObjectType, type PropertyValidators } from "convex/values";
import { action, internalAction, internalMutation, internalQuery, mutation, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./functions";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { UserIdentity } from "convex/server";
import { getCurrentUser, requireActiveUser, requireAuth } from "./auth";
import { jsonOf } from "./actionSchema";
import { createError } from "./errors";
import { DONE } from "../../lib/assistant/steps";
import { actorFor, type Actor } from "../workspaces/actor";
import { noteActivity } from "../activity/notes";
import type { Note } from "../activity/validators";

/** Who made a change: the person themselves, or the assistant acting for them. */
export type Author = "user" | "assistant";
/**
 * Who an action runs as (#650): the person, the workspace they act in and their role there,
 * and whether the assistant acts for them. Every wrapper resolves it once, with `actorFor`.
 * `approved`: the assistant's call is one the person said yes to, or pressed themselves, as Undo.
 * `accessCall`: the call of a connection a change is made for, which a hold of credits it
 * starts is counted against (billing/charge.ts `hold`).
 */
export type Acting = Actor & { author: Author; approved?: true; accessCall?: Id<"accessCalls"> };

/** `userId` acting in `workspaceId` as `author`, for a call that names its person: refuses an account no longer active, or a workspace they aren't in. */
export async function actingAs(ctx: QueryCtx, userId: Id<"users">, workspaceId: Id<"workspaces">, author: Author): Promise<Acting> {
  return { ...(await actorFor(ctx, await requireActiveUser(ctx, userId), workspaceId)), author };
}

type Common<Args extends PropertyValidators, Returns extends GenericValidator> = {
  /** The public function's path, such as "research/records:change". The tool is named after it. */
  path: string;
  /** What the assistant reads to decide when to call it. */
  description: string;
  args: Args;
  returns: Returns;
};

export type UserQuery<Args extends PropertyValidators, Returns extends GenericValidator> = Common<Args, Returns> & {
  kind: "query";
  run: (ctx: QueryCtx, actor: Acting, args: ObjectType<Args>) => Promise<Infer<Returns>>;
};

/** Decision 12: three separate labels. Credits and outside effects ask first; undoable writes offer undo. */
type Labels<Key extends string = string> = {
  spendsCredits: boolean;
  outsideEffect: boolean;
  undoable: boolean;
  /** The argument the tool fills with its tool call's ID, so a retried call applies once. */
  retryKey?: Key;
};

/**
 * What reverses a change (#342), as an undoable action returns it under `undo`: the registered
 * action to run and the arguments to run it with. The same shape on every action, so a step
 * the assistant took can be undone without knowing which action made it. Left out when the
 * change changed nothing or can't be put back.
 */
export const reversedBy = <Path extends string, Args extends PropertyValidators>(path: Path, args: Args) => v.optional(reversal(path, args));
/** One way a change is reversed, for an action that has more than one: `v.optional(v.union(reversal(…), reversal(…)))`. */
export const reversal = <Path extends string, Args extends PropertyValidators>(path: Path, args: Args) =>
  v.object({ path: v.literal(path), args: v.object(args) });

/**
 * Whether one call asks the person first although its action as a whole doesn't. The assistant
 * reads it before it runs the call. An action asks this way for one of two reasons, and the
 * person asked is told which: other people would see the change, such as one to a collection
 * a library follows (decision 12), which `seenOutside` says; or nothing puts this call's change
 * back, such as clearing every search.
 * ponytail: the reason is the action's, not the call's. Have `asksFirst` return it when one action asks for both.
 */
type AsksFirst<Args extends PropertyValidators> = { asksFirst?(ctx: QueryCtx, actor: Acting, args: ObjectType<Args>): Promise<boolean>; seenOutside?: true };

/**
 * The most one call of an action that spends credits holds (#328): an upper estimate, read
 * before the call runs. The assistant asks the person with it, unless they allowed that much
 * in the chat. An action that spends credits and gives none can't be asked about, so the
 * assistant doesn't run it. Asked in a chat, it's told which, for an estimate that depends on the chat's model.
 */
type Estimates<Args extends PropertyValidators> = { estimate?(ctx: QueryCtx, actor: Acting, args: ObjectType<Args>, chat?: { threadId: Id<"assistantThreads"> }): Promise<number> };

/**
 * What an action that calls an outside service refuses that can be read before the person is
 * asked about it, thrown as it would throw it: a change in a mutation is tried and undone
 * before it's asked about (convex/assistant/bulk.ts `tryChanges`), but an action can't be.
 * The assistant tells the model instead of asking, so a yes is never followed by a refusal.
 */
type Checks<Args extends PropertyValidators> = { check?(ctx: QueryCtx, actor: Acting, args: ObjectType<Args>): Promise<void> };

/**
 * What of a call's arguments the person is shown when they're asked about it, for an action
 * whose arguments, one by one, don't read as what it does: a screening is its papers and its
 * questions to them, not the points each answer scores. IDs stay IDs here, and are shown by
 * the name of what they name (convex/assistant/details.ts).
 */
type Shows<Args extends PropertyValidators> = { shown?(args: ObjectType<Args>): Record<string, unknown> };

/**
 * What a change did to an item, for its Activity (#656): the wrapper writes it in the change's
 * own transaction, as the person or as the assistant for them, from what the change was given
 * and what it returned. A change that left things as they were declares nothing. An action
 * notes what it did in the mutation that writes it (../activity/notes.ts).
 */
type Records<Args extends PropertyValidators, Returns extends GenericValidator> = {
  activity?(args: ObjectType<Args>, result: Infer<Returns>): Note | Note[] | null | undefined;
  /** The workspace whose item the change was to, where that can be another than the one the person acts in: a guest's change to an item shared with them (#653). */
  activityIn?(ctx: QueryCtx, actor: Acting, args: ObjectType<Args>): Promise<Id<"workspaces">>;
};

export type UserMutation<Args extends PropertyValidators, Returns extends GenericValidator> = Common<Args, Returns> &
  Labels<keyof Args & string> &
  AsksFirst<Args> &
  Estimates<Args> &
  Shows<Args> &
  Records<Args, Returns> & {
    kind: "mutation";
    run: (ctx: MutationCtx, actor: Acting, args: ObjectType<Args>) => Promise<Infer<Returns>>;
  };

/**
 * What the assistant's side passes a change an action makes (`changes`): the step of the
 * reply the call is, and whether the person was asked about it and said yes. The action
 * hands both to the mutation that writes, which checks `asksFirst` again unless approved and
 * ends the step, in the write's own transaction, as a change that is a mutation does.
 */
export type ChangeCall = {
  accessCall?: Id<"accessCalls">;
  stepId?: Id<"assistantSteps">;
  /** The step of the reply this call is, on any action: a job it starts keeps it, so its chat hears when the job ends (#328). */
  from?: Id<"assistantSteps">;
  approved: boolean;
  /** On a call that spends credits: the most the person let it hold, by a yes to its question or by what they allow in the chat (#328). */
  credits?: number;
};

/** A user action that calls an outside service (OpenAlex, an AI provider, Autumn), reading and writing through queries and mutations. */
export type UserActionEntry<Args extends PropertyValidators, Returns extends GenericValidator> = Common<Args, Returns> &
  Labels<keyof Args & string> &
  AsksFirst<Args> &
  Estimates<Args> &
  Checks<Args> &
  Shows<Args> & {
    kind: "action";
    /** It writes, after reading from outside: its write ends the step and rechecks approval (see ChangeCall). One without this only reads. */
    changes?: true;
    run: (ctx: ActionCtx, actor: Acting, args: ObjectType<Args>, call?: ChangeCall) => Promise<Infer<Returns>>;
  };

/** What the registry list and the assistant's tools read from an entry. */
export type UserAction =
  | { kind: "query"; path: string; description: string; args: PropertyValidators }
  | ({ kind: "mutation" | "action"; path: string; description: string; args: PropertyValidators; changes?: true } & Labels & AsksFirst<PropertyValidators> & Estimates<PropertyValidators> & Checks<PropertyValidators> & Shows<PropertyValidators>);

/**
 * An entry's own arguments, refused when one has a name the assistant's twin takes for itself (`changeArgs`): the twin
 * would overwrite it with the sender's, as it did a member's `userId` on organizations/manage:setRole.
 */
function ownArgs<Entry extends { path: string; args: PropertyValidators }>(entry: Entry) {
  const taken = Object.keys(entry.args).filter((name) => name in changeArgs);
  if (taken.length) throw new Error(`${entry.path} takes ${taken.join(", ")}, which the assistant's twin of every action takes for itself: name it something else.`);
  return entry;
}

/** Entries are written with these so their argument and result types are inferred. */
export const defineUserQuery = <Args extends PropertyValidators, Returns extends GenericValidator>(
  entry: Omit<UserQuery<Args, Returns>, "kind">,
): UserQuery<Args, Returns> => ({ kind: "query", ...ownArgs(entry) });
export const defineUserMutation = <Args extends PropertyValidators, Returns extends GenericValidator>(
  entry: Omit<UserMutation<Args, Returns>, "kind">,
): UserMutation<Args, Returns> => ({ kind: "mutation", ...ownArgs(entry) });
export const defineUserAction = <Args extends PropertyValidators, Returns extends GenericValidator>(
  entry: Omit<UserActionEntry<Args, Returns>, "kind">,
): UserActionEntry<Args, Returns> => ({ kind: "action", ...ownArgs(entry) });

/**
 * An action that changes something outside, such as Clerk or Autumn, and keeps the change here:
 * the assistant's step for it ends once the change is kept, with what the action returned, or
 * that it was made.
 */
export const defineChangingAction = <Args extends PropertyValidators, Returns extends GenericValidator>(entry: Omit<UserActionEntry<Args, Returns>, "kind" | "changes">) =>
  defineUserAction<Args, Returns>({
    ...entry,
    changes: true,
    run: async (ctx, actor, args, call) => {
      const result = await entry.run(ctx, actor, args, call);
      if (call?.stepId) await ctx.runMutation(internal.assistant.steps.read, { stepId: call.stepId, result: JSON.stringify(result ?? DONE), action: true });
      return result;
    },
  });

/**
 * `ctx` as it would be with the acting person signed in: for a page's own function whose access
 * reads the session (`ctx.auth`), such as an Evidence Library's, run by a registered action for
 * the person it acts as. Its identity is theirs, read from their account by the wrapper that
 * already checked them, never from anything a call was given.
 */
export async function asSignedIn<Ctx extends { auth: { getUserIdentity(): Promise<UserIdentity | null> } }>(ctx: Ctx, person: Pick<Doc<"users">, "clerkId" | "email">): Promise<Ctx> {
  const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN ?? "";
  const identity: UserIdentity = { subject: person.clerkId, issuer, tokenIdentifier: `${issuer}|${person.clerkId}`, email: person.email };
  return { ...ctx, auth: { ...ctx.auth, getUserIdentity: async () => identity } };
}

/**
 * The argument an internal function takes for the person an action of the assistant's runs it
 * for, when the function's access reads the session: internal, so only this app's own code
 * gives it, from a person the calling action already checked.
 */
export const actingArg = { actingAs: v.optional(v.id("users")) };
/** `ctx` signed in as `userId` when one is given (`actingArg`), and as the caller is otherwise. */
export async function signedInAs<Ctx extends QueryCtx>(ctx: Ctx, userId: Id<"users"> | undefined): Promise<Ctx> {
  if (!userId) return ctx;
  const person = await ctx.db.get("users", userId);
  if (!person) throw createError("UNAUTHENTICATED", "Authentication required");
  return await asSignedIn(ctx, person);
}

/** The internal twin of a public function, which the assistant's tools call with the sender's user ID. */
export const assistantPath = (path: string) => `${path}ForAssistant`;

/** Marks a Convex function as built from the registry entry at `path`; the gate reads this at runtime. */
function tagged<Fn extends object>(fn: Fn, path: string): Fn {
  return Object.assign(fn, { userActionPath: path });
}

const accountArg = { accountId: v.string() };
const userArg = { userId: v.id("users") };
/** The workspace a call acts in (#650): every user action names it, and it's checked before the action runs. */
const workspaceArg = { workspaceId: v.id("workspaces") };
/**
 * What only the assistant's side passes a change: `stepId`, the step of the reply this call
 * is, which the change ends in its own transaction; `fromStep`, that step on an action that
 * doesn't end it; and `approved`, set when the person themselves asked for it, as when they
 * press Undo.
 */
const changeArgs = { accessCall: v.optional(v.id("accessCalls")), ...userArg, ...workspaceArg, stepId: v.optional(v.id("assistantSteps")), fromStep: v.optional(v.id("assistantSteps")), approved: v.optional(v.boolean()), approvedCredits: v.optional(v.number()) };
/** What the assistant is told when a call asks the person first. */
export const ASKS_FIRST = "This needs the person's say first, and it can't be asked for here. Tell them what you would have done, so they can do it themselves.";

/** The workspace a call names, and the action's own arguments. */
function inWorkspace<Args extends PropertyValidators>(args: ObjectType<Args & typeof workspaceArg>) {
  const { workspaceId, ...rest } = args as unknown as ObjectType<typeof workspaceArg> & Record<string, unknown>;
  return { workspaceId, rest: rest as ObjectType<Args> };
}

/** The session's user, refusing when the session has changed account since the page loaded for `accountId`. */
async function accountUser(ctx: QueryCtx | MutationCtx, accountId: string) {
  const user = await requireAuth(ctx);
  if (user.clerkId !== accountId) throw new Error("Account changed. Retry after signing in.");
  return user;
}

/**
 * A public mutation that changes a workspace's records but isn't a user action, so the assistant
 * has no tool for it, such as importing this browser's records at sign-in. It takes the page's
 * account and workspace and checks both, as `accountMutation` does, before `handler` runs.
 * `check:user-actions` reads its mark: a module whose records are in workspaces may have no other
 * kind of public function.
 */
export function accountWorkspaceMutation<Args extends PropertyValidators, Returns extends GenericValidator>(fn: { args: Args; returns: Returns; handler: (ctx: MutationCtx, actor: Actor, args: ObjectType<Args>) => Promise<Infer<Returns>> }) {
  const built = mutation<Args & typeof accountArg & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...accountArg, ...workspaceArg },
    returns: fn.returns,
    handler: async (ctx, args) => {
      const { accountId, workspaceId, ...rest } = args as unknown as ObjectType<typeof accountArg & typeof workspaceArg> & Record<string, unknown>;
      return fn.handler(ctx, await actorFor(ctx, await accountUser(ctx, accountId), workspaceId), rest as ObjectType<Args>);
    },
  });
  return Object.assign(built, { checksWorkspace: true }) as typeof built;
}

/**
 * A public query that reads a workspace's records but isn't a user action yet, so the assistant
 * has no tool for it, such as the library page's own reads. It takes the workspace and checks it
 * for the signed-in person before `handler` runs, and carries the mark `check:user-actions` reads.
 */
export function workspaceQuery<Args extends PropertyValidators, Returns extends GenericValidator>(fn: { args: Args; returns: Returns; handler: (ctx: QueryCtx, actor: Actor, args: ObjectType<Args>) => Promise<Infer<Returns>>; signedOut?: Infer<Returns> }) {
  const built = query<Args & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...workspaceArg },
    returns: fn.returns,
    handler: async (ctx, args) => {
      const { workspaceId, rest } = inWorkspace<Args>(args);
      // A page that also shows signed out gets `signedOut` then, as `userQuery` gives it.
      const user = "signedOut" in fn ? await getCurrentUser(ctx) : await requireAuth(ctx);
      if (!user) return fn.signedOut as Infer<Returns>;
      return fn.handler(ctx, await actorFor(ctx, user, workspaceId), rest);
    },
  });
  return Object.assign(built, { checksWorkspace: true }) as typeof built;
}

/**
 * What a connection is told about an action only connections run, kept on the internal
 * function its call reaches (lib/access-operations.ts). The built-in assistant has no tool for
 * these, for the reason scripts/user-actions-exempt.json gives each, so none has a registry
 * entry: convex/lib/connectionActions.ts lists them, and `find` reads this beside the registry.
 * Written as a registry entry's description is: what it does, what each choice means, what it
 * costs, who else sees it, and what comes back that isn't obvious.
 */
export type ConnectionAction = {
  path: string;
  description: string;
  /** Other people see what it does: a reviewer, a team, the public site. */
  outsideEffect?: true;
  /** The most a call may hold, for one that spends credits under a figure of its own (lib/access-operations.ts policy "spend"). `args` are the call's own. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each action reads the arguments its own validator takes
  estimate?: (ctx: QueryCtx, actor: Actor, args: any) => Promise<number>;
};
export type ForConnections = { connection: ConnectionAction };
export function forConnections<Fn extends object>(about: ConnectionAction, fn: Fn): Fn & ForConnections {
  return Object.assign(fn, { connection: about });
}
const told = <Fn extends object>(fn: Fn, about: ConnectionAction | undefined) => (about ? forConnections(about, fn) : fn);

/**
 * Who a shared change runs as. Through a connection it may carry the call that made it (`accessCall`), which only the
 * endpoint sets (lib/access-operations.ts `injected`): what the change sets models to read is held to what that call
 * may hold (screening/access.ts `payer`). A page's own call has none.
 */
export type Calling = Actor & { accessCall?: Id<"accessCalls">; /** The call came through a connection: a stored file it names is taken only where that person sent it (../files/sent.ts). */ delegated?: true };
const callArg = { accessCall: v.optional(v.id("accessCalls")) };

export function sharedQuery<Args extends PropertyValidators, Returns extends GenericValidator>(fn: { connection?: ConnectionAction; args: Args; returns: Returns; handler: (ctx: QueryCtx, actor: Actor, args: ObjectType<Args>) => Promise<Infer<Returns>>; signedOut?: Infer<Returns> }) {
  // Only the explicitly exported siblings below are callable by the credential gateway.
  // They use the page's argument and result validators and resolve membership again.
  const delegated = internalQuery<Args & typeof userArg & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...userArg, ...workspaceArg },
    returns: fn.returns,
    handler: async (ctx, args) => {
      const { userId, workspaceId, ...rest } = args as unknown as ObjectType<typeof userArg & typeof workspaceArg> & Record<string, unknown>;
      const user = await requireActiveUser(ctx, userId);
      return fn.handler(await asSignedIn(ctx, user), await actorFor(ctx, user, workspaceId), rest as ObjectType<Args>);
    },
  });
  return { browser: workspaceQuery(fn), delegated: told(delegated, fn.connection) };
}

/** `workspaceQuery`'s mutation: a page's own change to a workspace's records that isn't a user action yet. */
export function workspaceMutation<Args extends PropertyValidators, Returns extends GenericValidator>(fn: { args: Args; returns: Returns; handler: (ctx: MutationCtx, actor: Actor, args: ObjectType<Args>) => Promise<Infer<Returns>> }) {
  const built = mutation<Args & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...workspaceArg },
    returns: fn.returns,
    handler: async (ctx, args) => {
      const { workspaceId, rest } = inWorkspace<Args>(args);
      return fn.handler(ctx, await actorFor(ctx, await requireAuth(ctx), workspaceId), rest);
    },
  });
  return Object.assign(built, { checksWorkspace: true }) as typeof built;
}

export function sharedMutation<Args extends PropertyValidators, Returns extends GenericValidator>(fn: { connection?: ConnectionAction; args: Args; returns: Returns; handler: (ctx: MutationCtx, actor: Calling, args: ObjectType<Args>) => Promise<Infer<Returns>> }) {
  // Only the explicitly exported siblings below are callable by the credential gateway.
  // They use the page's argument and result validators and resolve membership again.
  const delegated = internalMutation<Args & typeof userArg & typeof workspaceArg & typeof callArg, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...userArg, ...workspaceArg, ...callArg },
    returns: fn.returns,
    handler: async (ctx, args) => {
      const { userId, workspaceId, accessCall, ...rest } = args as unknown as ObjectType<typeof userArg & typeof workspaceArg & typeof callArg> & Record<string, unknown>;
      const user = await requireActiveUser(ctx, userId);
      return fn.handler(await asSignedIn(ctx, user), { ...(await actorFor(ctx, user, workspaceId)), delegated: true, ...(accessCall && { accessCall }) }, rest as ObjectType<Args>);
    },
  });
  return { browser: workspaceMutation(fn), delegated: told(delegated, fn.connection) };
}

/** `workspaceQuery`'s action: a page's own work in a workspace that isn't a user action. */
export function workspaceAction<Args extends PropertyValidators, Returns extends GenericValidator>(fn: { args: Args; returns: Returns; handler: (ctx: ActionCtx, actor: Actor, args: ObjectType<Args>) => Promise<Infer<Returns>> }) {
  const built = action<Args & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...workspaceArg },
    returns: fn.returns,
    handler: async (ctx, args) => {
      const { workspaceId, rest } = inWorkspace<Args>(args);
      // Typed here: the generated API's types depend on every module built with this, so inference would loop.
      const actor: Actor = await ctx.runQuery(internal.workspaces.actor.signedInActor, { workspaceId });
      return fn.handler(ctx, actor, rest);
    },
  });
  return Object.assign(built, { checksWorkspace: true }) as typeof built;
}

/** Run the same workspace action for a grant. No browser session is inherited by an HTTP call. */
export function sharedAction<Args extends PropertyValidators, Returns extends GenericValidator>(fn: { connection?: ConnectionAction; args: Args; returns: Returns; handler: (ctx: ActionCtx, actor: Calling, args: ObjectType<Args>) => Promise<Infer<Returns>> }) {
  const delegated = internalAction<Args & typeof userArg & typeof workspaceArg & typeof callArg, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...userArg, ...workspaceArg, ...callArg },
    returns: fn.returns,
    handler: async (ctx, args) => {
      const { userId, workspaceId, accessCall, ...rest } = args as unknown as ObjectType<typeof userArg & typeof workspaceArg & typeof callArg> & Record<string, unknown>;
      const actor: Actor = await ctx.runQuery(internal.workspaces.actor.activeActor, { workspaceId, userId });
      return fn.handler(ctx, { ...actor, delegated: true, ...(accessCall && { accessCall }) }, rest as ObjectType<Args>);
    },
  });
  return { browser: workspaceAction(fn), delegated: told(delegated, fn.connection) };
}

/**
 * A page's own function that isn't a workspace's: it acts on what it names, such as an Evidence Community, and its
 * access reads the session for who acts. The page calls it as it always has; a connection's twin runs the same
 * handler signed in as the person it acts for (`asSignedIn`), from a workspace of theirs the call named. Which of the
 * things named a limited connection reaches is settled before it runs (convex/access/calls.ts `authorize`).
 */
type OfSession<Ctx, Args extends PropertyValidators, Returns extends GenericValidator, Out extends Infer<Returns>> = { connection: ConnectionAction; args: Args; returns: Returns; handler: (ctx: Ctx, args: ObjectType<Args>) => Promise<Out> };
const whoArgs = { ...userArg, ...workspaceArg };
/** `ctx` signed in as the person a connection's call acts for, and the action's own arguments. */
async function delegatedSession<Ctx extends QueryCtx, Args extends PropertyValidators>(ctx: Ctx, args: ObjectType<Args & typeof whoArgs>) {
  const { userId, workspaceId, ...rest } = args as unknown as ObjectType<typeof whoArgs> & Record<string, unknown>;
  const user = await requireActiveUser(ctx, userId);
  await actorFor(ctx, user, workspaceId);
  return { ctx: await asSignedIn(ctx, user), rest: rest as ObjectType<Args> };
}

export function sessionQuery<Args extends PropertyValidators, Returns extends GenericValidator, Out extends Infer<Returns>>(fn: OfSession<QueryCtx, Args, Returns, Out>) {
  const delegated = internalQuery<Args & typeof whoArgs, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...whoArgs },
    returns: fn.returns,
    handler: async (caller, args) => {
      const { ctx, rest } = await delegatedSession<QueryCtx, Args>(caller, args);
      return fn.handler(ctx, rest);
    },
  });
  // The page's function answers with what the handler does, as it did when the handler was its own.
  return { browser: query<Args, Returns, Promise<Out>>({ args: fn.args, returns: fn.returns, handler: (ctx, args) => fn.handler(ctx, args as ObjectType<Args>) }), delegated: forConnections(fn.connection, delegated) };
}

export function sessionMutation<Args extends PropertyValidators, Returns extends GenericValidator, Out extends Infer<Returns>>(fn: OfSession<MutationCtx, Args, Returns, Out>) {
  const delegated = internalMutation<Args & typeof whoArgs, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...whoArgs },
    returns: fn.returns,
    handler: async (caller, args) => {
      const { ctx, rest } = await delegatedSession<MutationCtx, Args>(caller, args);
      return fn.handler(ctx, rest);
    },
  });
  return { browser: mutation<Args, Returns, Promise<Out>>({ args: fn.args, returns: fn.returns, handler: (ctx, args) => fn.handler(ctx, args as ObjectType<Args>) }), delegated: forConnections(fn.connection, delegated) };
}

/**
 * The same for an action, which reads no session itself: the functions it calls do, so `handler` is handed the person
 * a connection acts for and passes it to each as `actingAs` (`actingArg`). The page's own call has none.
 */
export function sessionAction<Args extends PropertyValidators, Returns extends GenericValidator, Out extends Infer<Returns>>(fn: { connection: ConnectionAction; args: Args; returns: Returns; handler: (ctx: ActionCtx, args: ObjectType<Args>, acting: Acted) => Promise<Out> }) {
  const delegated = internalAction<Args & typeof whoArgs, Returns, Promise<Infer<Returns>>>({
    args: { ...fn.args, ...whoArgs },
    returns: fn.returns,
    handler: async (ctx, args) => {
      const { userId, workspaceId, ...rest } = args as unknown as ObjectType<typeof whoArgs> & Record<string, unknown>;
      await ctx.runQuery(internal.workspaces.actor.activeActor, { workspaceId, userId });
      // A connection's call has no session: the endpoint's request carries the connection's own key where a session's
      // token would be, which outside Node fails to read as one. The handler is told nobody is signed in, as is true.
      const unsigned: ActionCtx = { ...ctx, auth: { ...ctx.auth, getUserIdentity: async () => null } };
      return fn.handler(unsigned, rest as ObjectType<Args>, { actingAs: userId });
    },
  });
  return { browser: action<Args, Returns, Promise<Out>>({ args: fn.args, returns: fn.returns, handler: (ctx, args) => fn.handler(ctx, args as ObjectType<Args>, {}) }), delegated: forConnections(fn.connection, delegated) };
}
/** What an action spreads into each call of a function that takes `actingArg`: the person a connection acts for, or nothing for the page's own call. */
export type Acted = { actingAs?: Id<"users"> };

/**
 * A connection's action as the catalogue lists it, apart from its function: what a connection is told of it, and the
 * arguments it takes. For an action whose module runs in Node, which the catalogue's modules can't load: its module
 * defines it from this (`sessionAction({ ...listed, returns, handler })`), and `connectionActions.ts` lists this.
 */
export function listing<Args extends PropertyValidators>(connection: ConnectionAction, args: Args) {
  return { connection, args, exportArgs: () => JSON.stringify(jsonOf({ ...args, ...whoArgs })) };
}

/** The public query the UI calls, for the signed-in user. */
export function userQuery<Args extends PropertyValidators, Returns extends GenericValidator>(entry: UserQuery<Args, Returns>, options?: { signedOut: Infer<Returns> }) {
  return tagged(
    query<Args & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
      args: { ...entry.args, ...workspaceArg },
      returns: entry.returns,
      handler: async (ctx, args) => {
        const { workspaceId, rest } = inWorkspace<Args>(args);
        const user = options ? await getCurrentUser(ctx) : await requireAuth(ctx);
        if (!user) return options!.signedOut;
        return entry.run(ctx, { ...(await actorFor(ctx, user, workspaceId)), author: "user" }, rest);
      },
    }),
    entry.path,
  );
}

/**
 * The public query for pages that load for one account: it also takes that account's
 * Clerk ID, so a tab left open after switching account can't read the other one.
 */
export function accountQuery<Args extends PropertyValidators, Returns extends GenericValidator>(entry: UserQuery<Args, Returns>) {
  return tagged(
    query<Args & typeof accountArg & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
      args: { ...entry.args, ...accountArg, ...workspaceArg },
      returns: entry.returns,
      handler: async (ctx, args) => {
        const { accountId, workspaceId, ...rest } = args as unknown as ObjectType<typeof accountArg & typeof workspaceArg> & Record<string, unknown>;
        const actor = await actorFor(ctx, await accountUser(ctx, accountId), workspaceId);
        return entry.run(ctx, { ...actor, author: "user" }, rest as ObjectType<Args>);
      },
    }),
    entry.path,
  );
}

/** The same query for the assistant, run as the user who sent the message. */
export function assistantQuery<Args extends PropertyValidators, Returns extends GenericValidator>(entry: UserQuery<Args, Returns>) {
  return tagged(
    internalQuery<Args & typeof userArg & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
      args: { ...entry.args, ...userArg, ...workspaceArg },
      returns: entry.returns,
      handler: async (ctx, args) => {
        const { userId, workspaceId, ...rest } = args as unknown as ObjectType<typeof userArg & typeof workspaceArg> & Record<string, unknown>;
        // The sender may have been suspended or deleted since the turn began.
        return entry.run(ctx, await actingAs(ctx, userId, workspaceId, "assistant"), rest as ObjectType<Args>);
      },
    }),
    entry.path,
  );
}

/** Runs a change and writes what it did to its items' Activity, in the change's own transaction. */
async function changed<Args extends PropertyValidators, Returns extends GenericValidator>(ctx: MutationCtx, entry: UserMutation<Args, Returns>, actor: Acting, args: ObjectType<Args>) {
  const result = await entry.run(ctx, actor, args);
  if (entry.activity) {
    const workspaceId = entry.activityIn ? await entry.activityIn(ctx, actor, args) : actor.workspaceId;
    await noteActivity(ctx, { workspaceId, by: actor.userId, viaAssistant: actor.author === "assistant", viaConnection: actor.accessCall !== undefined }, entry.activity(args, result));
  }
  return result;
}

/** The public mutation the UI calls, for the signed-in user. */
export function userMutation<Args extends PropertyValidators, Returns extends GenericValidator>(entry: UserMutation<Args, Returns>) {
  return tagged(
    mutation<Args & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
      args: { ...entry.args, ...workspaceArg },
      returns: entry.returns,
      handler: async (ctx, args) => {
        const { workspaceId, rest } = inWorkspace<Args>(args);
        return changed(ctx, entry, { ...(await actorFor(ctx, await requireAuth(ctx), workspaceId)), author: "user" }, rest);
      },
    }),
    entry.path,
  );
}

/** The public mutation for pages that load for one account; see `accountQuery`. */
export function accountMutation<Args extends PropertyValidators, Returns extends GenericValidator>(entry: UserMutation<Args, Returns>) {
  return tagged(
    mutation<Args & typeof accountArg & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
      args: { ...entry.args, ...accountArg, ...workspaceArg },
      returns: entry.returns,
      handler: async (ctx, args) => {
        const { accountId, workspaceId, ...rest } = args as unknown as ObjectType<typeof accountArg & typeof workspaceArg> & Record<string, unknown>;
        const actor = await actorFor(ctx, await accountUser(ctx, accountId), workspaceId);
        return changed(ctx, entry, { ...actor, author: "user" }, rest as ObjectType<Args>);
      },
    }),
    entry.path,
  );
}

/** The same mutation for the assistant: it runs as the sender and records the assistant as the author. */
export function assistantMutation<Args extends PropertyValidators, Returns extends GenericValidator>(entry: UserMutation<Args, Returns>) {
  return tagged(
    internalMutation<Args & typeof changeArgs, Returns, Promise<Infer<Returns>>>({
      args: { ...entry.args, ...changeArgs },
      returns: entry.returns,
      handler: async (ctx, args) => {
        const { userId, workspaceId, stepId, accessCall, approved, approvedCredits, ...own } = args as unknown as ObjectType<typeof changeArgs> & Record<string, unknown>;
        const rest = own as ObjectType<Args>;
        // The sender may have been suspended or deleted since the turn began.
        const actor: Acting = { ...(await actingAs(ctx, userId, workspaceId, "assistant")), ...(approved ? { approved: true as const } : {}), ...(accessCall ? { accessCall } : {}) };
        // Read here, in the change's own transaction: what was true before the call may not be now.
        if (!approved && entry.asksFirst && (await entry.asksFirst(ctx, actor, rest))) throw createError("FORBIDDEN", ASKS_FIRST);
        // A change that spends credits holds no more than the person let it (#328): by a yes to its question, by what they allow
        // in the chat, or by pressing it themselves, as Undo does. What it would hold is read again here: a retry whose failures
        // grew while it waited for the answer is asked about again, not run past the figure the person said yes to.
        if (entry.spendsCredits && approvedCredits === undefined && !approved) throw createError("FORBIDDEN", ASKS_FIRST);
        if (entry.spendsCredits && entry.estimate && approvedCredits !== undefined && (await entry.estimate(ctx, actor, rest)) > approvedCredits) {
          throw createError("CONFLICT", "This would cost more now than was allowed. Ask again with what it costs now.");
        }
        const result = await changed(ctx, entry, actor, rest);
        // The step, and through it the model, is told a change that returns nothing was made.
        // Called by reference, in this transaction: importing the steps module would load the assistant's agent with every action defined here.
        if (stepId) await ctx.runMutation(internal.assistant.steps.read, { stepId, result: JSON.stringify(result ?? DONE) });
        return result;
      },
    }),
    entry.path,
  );
}

/** The public action the UI calls, for the signed-in user. */
export function userAction<Args extends PropertyValidators, Returns extends GenericValidator>(entry: UserActionEntry<Args, Returns>) {
  return tagged(
    action<Args & typeof workspaceArg, Returns, Promise<Infer<Returns>>>({
      args: { ...entry.args, ...workspaceArg },
      returns: entry.returns,
      handler: async (ctx, args) => {
        const { workspaceId, rest } = inWorkspace<Args>(args);
        // Typed here: the generated API's types depend on every module built with this, so inference would loop.
        const actor: Actor = await ctx.runQuery(internal.workspaces.actor.signedInActor, { workspaceId });
        return entry.run(ctx, { ...actor, author: "user" }, rest);
      },
    }),
    entry.path,
  );
}

/** The same action for the assistant: it runs as the sender and records the assistant as the author. */
export function assistantAction<Args extends PropertyValidators, Returns extends GenericValidator>(entry: UserActionEntry<Args, Returns>) {
  return tagged(
    internalAction<Args & typeof changeArgs, Returns, Promise<Infer<Returns>>>({
      args: { ...entry.args, ...changeArgs },
      returns: entry.returns,
      handler: async (ctx, args) => {
        const { userId, workspaceId, stepId, fromStep, accessCall, approved, approvedCredits, ...own } = args as unknown as ObjectType<typeof changeArgs> & Record<string, unknown>;
        // The sender may have been suspended or deleted since the turn began.
        const actor: Actor = await ctx.runQuery(internal.workspaces.actor.activeActor, { userId, workspaceId });
        const from = stepId ?? fromStep;
        return entry.run(ctx, { ...actor, author: "assistant" }, own as ObjectType<Args>, { ...(accessCall && { accessCall }), ...(stepId ? { stepId } : {}), ...(from ? { from } : {}), approved: approved === true, ...(approvedCredits === undefined ? {} : { credits: approvedCredits }) });
      },
    }),
    entry.path,
  );
}
