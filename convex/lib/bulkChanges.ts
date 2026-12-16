/**
 * How a bulk change is made (#341), for the built-in assistant's (assistant/bulk.ts) and a
 * connection's (access/bulk.ts): one action run on many sets of arguments, a chunk of them a
 * transaction. Each change is the action's own mutation, run inside the chunk's, so it does
 * exactly what one call of it does, fails alone, and leaves what reverses it in the same
 * transaction as the change. Light: a connection's endpoint loads it on every call.
 */
import { v } from "convex/values";
import { undoOf } from "../../lib/assistant/steps";

/**
 * Changes one transaction makes at most. Most read and write a handful of rows. One that
 * reads a lot (a removal looks in each of the person's collections) can fill a transaction
 * with fewer, so a chunk that doesn't fit is tried again at half the size.
 */
export const CHUNK = 25;

/** Convex's words for a transaction that has read or written all it may. */
const FULL = /too many|limit:|too large/i;
/** Whether a change failed for want of room in its transaction: the changes before it used the room. Alone, in a fresh one, it may fit. */
export const outOfRoom = (error: unknown) => FULL.test(error instanceof Error ? error.message : String(error));

/** What reverses one change: an action's name and its arguments, as JSON. */
export type Undo = NonNullable<ReturnType<typeof undoOf>>;

/**
 * What one chunk came to: how many of its changes it got through (`took`), how many of those
 * were made, how many of the made can be undone, how many couldn't be made, and why the first
 * of those couldn't.
 */
export const chunkOutcome = v.object({ took: v.number(), made: v.number(), reversible: v.number(), failed: v.number(), why: v.optional(v.string()) });
export type ChunkOutcome = { took: number; made: number; reversible: number; failed: number; why?: string };

/**
 * Makes a chunk's changes, one after another, in the transaction that calls it. `make` runs
 * the action's mutation for one of them, and `keep` stores what reverses it, or that nothing
 * does. A change that fails has its own writes rolled back, and the rest of the chunk goes on.
 * One the transaction had no room left for ends the chunk there, to be the first of the next.
 */
export async function makeEach(each: Record<string, unknown>[], make: (item: Record<string, unknown>, at: number) => Promise<unknown>, keep: (undo: Undo | undefined) => Promise<unknown>, worded: (error: unknown) => string): Promise<ChunkOutcome> {
  let [took, made, failed, reversible] = [0, 0, 0, 0];
  let why: string | undefined;
  for (const [at, item] of each.entries()) {
    try {
      const result = await make(item, at);
      made += 1;
      const undo = undoOf(result);
      if (undo) reversible += 1;
      await keep(undo);
    } catch (error) {
      // The changes before it left it no room: it starts the next chunk. Alone in this one, it can't be made at all.
      if (at > 0 && outOfRoom(error)) break;
      failed += 1;
      why ??= worded(error);
    }
    took += 1;
  }
  return { took, made, reversible, failed, ...(why ? { why } : {}) };
}

/**
 * Makes `total` changes, a chunk a transaction. `chunkOf` reads up to `size` of them from a
 * place on; none there means the rest are gone, and count as failed for `gone`. `apply` makes
 * one chunk in one transaction. A chunk that failed whole changed nothing: it is tried again
 * at half the size, and one change that fails alone counts as failed. `halted` ends it between
 * two chunks, and what was made stays. `why` holds the first reason of each chunk that had one.
 */
export async function inChunks({ total, chunkOf, apply, halted, worded, gone }: {
  total: number;
  chunkOf: (from: number, size: number) => Promise<Record<string, unknown>[]> | Record<string, unknown>[];
  apply: (chunk: Record<string, unknown>[], from: number) => Promise<ChunkOutcome>;
  halted?: () => Promise<boolean>;
  worded: (error: unknown) => string;
  gone?: string;
}) {
  let [made, reversible, failed, tried, size] = [0, 0, 0, 0, CHUNK];
  let stopped = false;
  const why: string[] = [];
  while (tried < total) {
    if (halted && (await halted())) {
      stopped = true;
      break;
    }
    const chunk = await chunkOf(tried, size);
    if (!chunk.length) {
      failed += total - tried;
      if (gone) why.push(gone);
      break;
    }
    try {
      const done = await apply(chunk, tried);
      made += done.made;
      reversible += done.reversible;
      failed += done.failed;
      if (done.why) why.push(done.why);
      // It stops short when its transaction is full: the next chunk starts where it stopped.
      tried += done.took;
    } catch (error) {
      if (size > 1) {
        size = Math.ceil(size / 2);
        continue;
      }
      failed += 1;
      why.push(worded(error));
      tried += 1;
    }
  }
  return { made, reversible, failed, tried, stopped, why };
}
