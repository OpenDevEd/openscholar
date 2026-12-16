/**
 * A bulk change a connection makes: one action run on many sets of arguments as one call,
 * with one undo. Made as the built-in assistant's is (lib/bulkChanges.ts), a chunk of changes
 * a transaction, but kept on the connection's call instead of a chat's step: what reverses
 * each change waits in `accessUndos` under the call, and `undo` runs those back, newest first.
 * Light, because the endpoint loads it: it reads the permission table, never the registries.
 */
import { makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import { bulkable, retryKeys, standingYes } from "../../lib/access-operations";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { CHUNK, chunkOutcome, inChunks, makeEach, outOfRoom, type ChunkOutcome } from "../lib/bulkChanges";
import { createError, readConvexErrorData } from "../lib/errors";
import { internalMutation } from "../lib/functions";
import { retryOnConflict } from "../lib/retryOnConflict";

/** How long what reverses a bulk change is kept: after that it can't be undone as one. */
const KEPT_MS = 30 * 24 * 60 * 60_000;
/** Rows one cleanup deletes. */
const FORGET_BATCH = 500;

/** Why a change couldn't be made, as its action said it. One the action didn't write is cut to its first line. */
export const worded = (error: unknown) => {
  const told = readConvexErrorData(error)?.message;
  if (told) return told.slice(0, 1_000);
  const raw = error instanceof Error ? error.message : String(error);
  return raw.split("\n")[0].replace(/^(?:\[Request ID: \w+\] Server Error\s*)?(?:Uncaught \w*Error: )?/, "").slice(0, 300);
};

const acting = { call: v.id("accessCalls"), userId: v.id("users"), workspaceId: v.id("workspaces") };
const mutationOf = (path: string) => {
  const action = bulkable(path);
  return action ? { ref: makeFunctionReference<"mutation">(action.target), retryKey: retryKeys.get(path) } : null;
};

/**
 * Makes one chunk of a bulk change's changes, as `userId`. `items` is what each is given, as
 * JSON. `key` names the chunk, and with a change's place in it fills the action's retry key.
 * Every change runs approved, the connection's permission being the person's standing yes, but one whose own check of
 * that yes guards credits (lib/access-operations.ts `standingYes`).
 */
export const apply = internalMutation({
  args: { ...acting, path: v.string(), items: v.string(), key: v.string() },
  returns: chunkOutcome,
  handler: async (ctx, { call, userId, workspaceId, path, items, key }) => {
    const action = mutationOf(path);
    const each = (JSON.parse(items) as Record<string, unknown>[]).slice(0, CHUNK);
    if (!action) return { took: each.length, made: 0, reversible: 0, failed: each.length, why: "This action can't be run many times in one call." };
    const kept = await ctx.db.query("accessUndos").withIndex("by_call", (q) => q.eq("call", call)).first();
    const outcome = await makeEach(
      each,
      (item, at) => ctx.runMutation(action.ref, { ...item, ...(action.retryKey ? { [action.retryKey]: `${key}:${at}` } : {}), userId, workspaceId, ...standingYes(path) }),
      async (undo) => undo && (await ctx.db.insert("accessUndos", { call, path: undo.path, args: undo.args })),
      worded,
    );
    // The first of them schedules their cleanup.
    if (!kept && outcome.reversible) await ctx.scheduler.runAfter(KEPT_MS, internal.access.bulk.forget, { call });
    return outcome;
  },
});

/**
 * Puts back the newest of a bulk change's changes still kept, up to `size` of them in one
 * transaction, each by the action that reverses it. A change that was itself changed since
 * refuses its undo, as it would alone, and stays as it is. One the transaction had no room
 * left for waits for the next. `refuse` is why the newest couldn't be put back in a transaction
 * of its own: it is counted as refused and forgotten, so the rest can go on.
 */
export const revert = internalMutation({
  args: { ...acting, size: v.number(), refuse: v.optional(v.string()) },
  returns: v.object({ reversed: v.number(), refused: v.number(), why: v.optional(v.string()), left: v.boolean() }),
  handler: async (ctx, { call, userId, workspaceId, size, refuse }) => {
    const take = Math.min(refuse === undefined ? Math.max(1, size) : 1, CHUNK);
    const rows = await ctx.db.query("accessUndos").withIndex("by_call", (q) => q.eq("call", call)).order("desc").take(take + 1);
    let [took, reversed, refused] = [0, 0, 0];
    let why: string | undefined;
    for (const [at, row] of rows.slice(0, take).entries()) {
      try {
        if (refuse !== undefined) throw createError("CONFLICT", refuse);
        const action = mutationOf(row.path);
        if (!action) throw createError("CONFLICT", "This change has no undo a connection can run.");
        await ctx.runMutation(action.ref, { ...JSON.parse(row.args), ...(action.retryKey ? { [action.retryKey]: `undo:${row._id}` } : {}), userId, workspaceId, ...standingYes(row.path) });
        reversed += 1;
      } catch (error) {
        if (at > 0 && outOfRoom(error)) break;
        refused += 1;
        why ??= worded(error);
      }
      await ctx.db.delete("accessUndos", row._id);
      took += 1;
    }
    return { reversed, refused, ...(why ? { why } : {}), left: rows.length > took };
  },
});

/** Forgets what reverses a bulk change, a batch at a time, once it has been kept long enough. */
export const forget = internalMutation({
  args: { call: v.id("accessCalls") },
  returns: v.null(),
  handler: async (ctx, { call }) => {
    const rows = await ctx.db.query("accessUndos").withIndex("by_call", (q) => q.eq("call", call)).take(FORGET_BATCH + 1);
    for (const row of rows.slice(0, FORGET_BATCH)) await ctx.db.delete("accessUndos", row._id);
    if (rows.length > FORGET_BATCH) await ctx.scheduler.runAfter(0, internal.access.bulk.forget, { call });
    return null;
  },
});

type Acting = { call: Id<"accessCalls">; userId: Id<"users">; workspaceId: Id<"workspaces"> };

/**
 * Runs a bulk change: `path` on each of `items`. Answers with how many changes were made, how
 * many failed and why, how many of the made can't be undone, and whether `undo` puts the rest
 * back. One that made nothing fails, with why the first of its changes couldn't be made.
 */
export async function runBulk(ctx: ActionCtx, who: Acting, path: string, items: Record<string, unknown>[], requestId: string) {
  const { made, reversible, failed, why } = await inChunks({
    total: items.length,
    chunkOf: (from, size) => items.slice(from, from + size),
    // Typed here: the generated API's types depend on this module, so inference would loop.
    apply: (chunk, from): Promise<ChunkOutcome> => retryOnConflict(() => ctx.runMutation(internal.access.bulk.apply, { ...who, path, items: JSON.stringify(chunk), key: `${requestId}:${from}` })),
    worded,
  });
  if (!made) throw createError("CONFLICT", `None of these ${items.length.toLocaleString("en")} changes were made. ${why[0] ?? ""}`.trim());
  return {
    made,
    // A few reasons say why; hundreds of them would be all an agent reads.
    ...(failed ? { failed, why: [...new Set(why)].slice(0, 5) } : {}),
    // Some changes have no undo of their own, and undoing the call leaves them as they are.
    ...(made > reversible ? { noUndo: made - reversible } : {}),
    ...(reversible ? { undo: { operation: "undo", args: { change: requestId } } } : {}),
  };
}

/**
 * Undoes what is still kept of a bulk change, newest first, and answers with how many changes
 * were put back and how many refused. A transaction that fails whole is tried again at half
 * the size, and a change that fails alone is counted as refused. Called again, it goes on with
 * whatever an earlier call left.
 */
export async function undoBulk(ctx: ActionCtx, who: Acting) {
  let [reversed, refused, size] = [0, 0, CHUNK];
  const why: string[] = [];
  for (let left = true; left; ) {
    let done: { reversed: number; refused: number; why?: string; left: boolean };
    try {
      done = await retryOnConflict(() => ctx.runMutation(internal.access.bulk.revert, { ...who, size }));
    } catch (error) {
      if (size > 1) {
        size = Math.ceil(size / 2);
        continue;
      }
      done = await ctx.runMutation(internal.access.bulk.revert, { ...who, size: 1, refuse: worded(error) });
    }
    reversed += done.reversed;
    refused += done.refused;
    if (done.why) why.push(done.why);
    left = done.left;
  }
  return { reversed, ...(refused ? { refused, why: [...new Set(why)].slice(0, 5) } : {}) };
}
