/**
 * A file a connection's action wrote for its person: kept an hour at an address of its own, which a plain GET
 * downloads from. An agent may wait on its person between asking for a file and fetching it, so the address
 * outlives the two minutes a page's own export link has (../exports.ts).
 */
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import { createError } from "../lib/errors";

/** How long such a file is kept for its download. */
export const FILE_KEEP_MS = 60 * 60_000;

/** Keeps `file` for that long and returns where to download it from, with its size. */
export async function keepFile(ctx: Pick<ActionCtx, "storage" | "scheduler">, file: Blob): Promise<{ url: string; bytes: number }> {
  const id = await ctx.storage.store(file);
  await ctx.scheduler.runAfter(FILE_KEEP_MS, internal.exports.dropFile, { id });
  const url = await ctx.storage.getUrl(id);
  if (!url) throw createError("INVALID_DATA", "The file couldn't be kept. Try again.");
  return { url, bytes: file.size };
}
