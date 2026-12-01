// Files sent to R2 (#1695): the browser asks for an address here, sends the file straight to R2, and says when it is
// done. What it uploaded is then a file only it may hand to something that takes files (a report, say), for a while
// (`freshUpload`). The server keeps the files it makes the same way (`keepFile`), and reads any of them back (`keyOf`).
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx } from "../_generated/server";
import { refuseApps, requireAuth } from "../lib/auth";
import { createError } from "../lib/errors";
import { action, internalAction, internalMutation, internalQuery } from "../lib/functions";
import { UPLOAD_MAX_BYTES, UPLOAD_PART_BYTES } from "../../lib/files/limits";
import { dropParts, finishParts, headOf, partAddresses, remove, sendAddress, startParts, write } from "./r2";
import { filePurposeValidator, uploadPurposeValidator, uploadTargetValidator } from "./validators";

type Purpose = Doc<"storedFiles">["purpose"];

/** The longest name a file keeps. */
const NAME_MAX = 200;
/** How long after it arrived a file can still be handed to something. */
const FRESH_MS = 60 * 60 * 1000;
/** A file still being sent this long after it was asked for is given up. */
const SENDING_MS = 2 * 24 * 60 * 60 * 1000;
/** A kept file nothing took is deleted this long after it arrived. */
const UNHELD_MS = 24 * 60 * 60 * 1000;
/** Files looked at a run of `sweep`. */
const SWEPT = 100;

/** Where a file is kept: by what it is, the month, and an id no one can guess, under the name it came with. */
function keyFor(purpose: Purpose, name: string) {
  const month = new Date().toISOString().slice(0, 7);
  const safe = name.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(-120) || "file";
  return `${purpose}/${month}/${crypto.randomUUID()}/${safe}`;
}

const tidyName = (name: string) => name.trim().slice(-NAME_MAX) || "file";

export const begin = internalMutation({
  args: { purpose: uploadPurposeValidator, name: v.string(), contentType: v.string(), bytes: v.number(), key: v.string() },
  returns: v.id("storedFiles"),
  handler: async (ctx, { purpose, name, contentType, bytes, key }) => {
    await refuseApps(ctx);
    const user = await requireAuth(ctx);
    if (!Number.isInteger(bytes) || bytes <= 0) throw createError("VALIDATION_ERROR", "That file is empty.");
    if (bytes > UPLOAD_MAX_BYTES[purpose]) throw createError("VALIDATION_ERROR", "That file is too large.");
    return await ctx.db.insert("storedFiles", { key, name: tidyName(name), contentType: contentType.slice(0, 200) || "application/octet-stream", bytes, purpose, by: user._id, state: "sending" });
  },
});

export const sentInParts = internalMutation({
  args: { fileId: v.id("storedFiles"), uploadId: v.string(), count: v.number() },
  returns: v.null(),
  handler: async (ctx, { fileId, uploadId, count }) => {
    await ctx.db.patch("storedFiles", fileId, { parts: { uploadId, count } });
    return null;
  },
});

/**
 * Where the browser sends a file: one address, or one for each part of `partBytes` when it is larger. It says when
 * it is done with `finish`.
 */
export const start = action({
  args: { purpose: uploadPurposeValidator, name: v.string(), contentType: v.string(), bytes: v.number() },
  returns: uploadTargetValidator,
  handler: async (ctx, args): Promise<{ fileId: Id<"storedFiles">; url?: string; partBytes?: number; parts?: string[] }> => {
    const key = keyFor(args.purpose, args.name);
    const fileId: Id<"storedFiles"> = await ctx.runMutation(internal.files.uploads.begin, { ...args, key });
    if (args.bytes <= UPLOAD_PART_BYTES) return { fileId, url: await sendAddress(key) };
    const count = Math.ceil(args.bytes / UPLOAD_PART_BYTES);
    const uploadId = await startParts(key, args.contentType || "application/octet-stream");
    await ctx.runMutation(internal.files.uploads.sentInParts, { fileId, uploadId, count });
    return { fileId, partBytes: UPLOAD_PART_BYTES, parts: await partAddresses(key, uploadId, count) };
  },
});

/** A file the signed-in person is sending, as `start` began it; null for any other. */
export const sending = internalQuery({
  args: { fileId: v.id("storedFiles") },
  returns: v.union(v.null(), v.object({ key: v.string(), bytes: v.number(), parts: v.optional(v.object({ uploadId: v.string(), count: v.number() })) })),
  handler: async (ctx, { fileId }) => {
    const user = await requireAuth(ctx);
    const file = await ctx.db.get("storedFiles", fileId);
    if (!file || file.by !== user._id || file.state !== "sending") return null;
    return { key: file.key, bytes: file.bytes, ...(file.parts && { parts: file.parts }) };
  },
});

export const arrived = internalMutation({
  args: { fileId: v.id("storedFiles"), contentType: v.string() },
  returns: v.null(),
  handler: async (ctx, { fileId, contentType }) => {
    await ctx.db.patch("storedFiles", fileId, { state: "kept", keptAt: Date.now(), contentType, parts: undefined });
    return null;
  },
});

/** Says the browser has sent all of a file (each part's ETag, in order, for one sent in parts). Checks R2 holds all of it. */
export const finish = action({
  args: { fileId: v.id("storedFiles"), etags: v.optional(v.array(v.string())) },
  returns: v.null(),
  handler: async (ctx, { fileId, etags }): Promise<null> => {
    const file = await ctx.runQuery(internal.files.uploads.sending, { fileId });
    if (!file) throw createError("NOT_FOUND", "That upload isn't one of yours, or it has already finished.");
    if (file.parts) {
      if (!etags || etags.length !== file.parts.count) throw createError("VALIDATION_ERROR", "Some parts of the file didn't arrive. Upload it again.");
      await finishParts(file.key, file.parts.uploadId, etags);
    }
    const held = await headOf(file.key);
    if (!held || held.bytes !== file.bytes) {
      console.error(JSON.stringify({ event: "upload-incomplete", fileId, expected: file.bytes, held: held?.bytes ?? null }));
      throw createError("VALIDATION_ERROR", "The file didn't arrive whole. Upload it again.");
    }
    await ctx.runMutation(internal.files.uploads.arrived, { fileId, contentType: held.contentType });
    return null;
  },
});

/**
 * A file the person `userId` uploaded moments ago and nothing has taken yet, which they may now hand to something;
 * null for any other. Its id is only known to the browser that sent it.
 */
export async function freshUpload(ctx: MutationCtx, fileId: Id<"storedFiles">, userId: Id<"users">, purpose: Purpose) {
  const file = await ctx.db.get("storedFiles", fileId);
  if (!file || file.by !== userId || file.state !== "kept" || file.heldBy !== undefined || file.purpose !== purpose) return null;
  return Date.now() - (file.keptAt ?? 0) > FRESH_MS ? null : file;
}

/** Marks a file as `holder`'s, so it is kept. */
export const holdFile = (ctx: MutationCtx, fileId: Id<"storedFiles">, holder: string) => ctx.db.patch("storedFiles", fileId, { heldBy: holder });

/** Deletes a file: its row now, its bytes in R2 a moment later. */
export async function dropFile(ctx: MutationCtx, fileId: Id<"storedFiles">) {
  const file = await ctx.db.get("storedFiles", fileId);
  if (!file) return;
  await ctx.db.delete("storedFiles", fileId);
  await ctx.scheduler.runAfter(0, internal.files.uploads.erase, { key: file.key, ...(file.state === "sending" && file.parts && { uploadId: file.parts.uploadId }) });
}

export const erase = internalAction({
  args: { key: v.string(), uploadId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (_ctx, { key, uploadId }) => {
    if (uploadId) await dropParts(key, uploadId);
    await remove(key);
    return null;
  },
});

export const recorded = internalMutation({
  args: { key: v.string(), name: v.string(), contentType: v.string(), bytes: v.number(), purpose: filePurposeValidator, heldBy: v.string() },
  returns: v.id("storedFiles"),
  handler: async (ctx, args) => await ctx.db.insert("storedFiles", { ...args, state: "kept", keptAt: Date.now() }),
});

/** Keeps a file the server made, already `heldBy` what it is for. */
export async function keepFile(ctx: Pick<ActionCtx, "runMutation">, body: Blob | Uint8Array | string, { name, contentType, purpose, heldBy }: { name: string; contentType: string; purpose: Purpose; heldBy: string }) {
  const key = keyFor(purpose, name);
  const bytes = await write(key, body, contentType);
  return await ctx.runMutation(internal.files.uploads.recorded, { key, name: tidyName(name), contentType, bytes, purpose, heldBy });
}

/** Where a file is in R2, for an action that reads it; null when `id` names no kept file there (a file in Convex storage, say). */
export const keyOf = internalQuery({
  args: { id: v.string() },
  returns: v.union(v.null(), v.object({ key: v.string(), name: v.string(), contentType: v.string(), bytes: v.number() })),
  handler: async (ctx, { id }) => {
    const fileId = ctx.db.normalizeId("storedFiles", id);
    const file = fileId ? await ctx.db.get("storedFiles", fileId) : null;
    return file?.state === "kept" ? { key: file.key, name: file.name, contentType: file.contentType, bytes: file.bytes } : null;
  },
});

/** Deletes uploads never finished, and kept files nothing took, a run at a time. */
export const sweep = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const stale = await ctx.db.query("storedFiles").withIndex("by_state", (q) => q.eq("state", "sending").lt("_creationTime", now - SENDING_MS)).take(SWEPT);
    const unheld = await ctx.db.query("storedFiles").withIndex("by_heldBy_and_state", (q) => q.eq("heldBy", undefined).eq("state", "kept").lt("_creationTime", now - UNHELD_MS)).take(SWEPT);
    for (const file of [...stale, ...unheld]) await dropFile(ctx, file._id);
    return stale.length + unheld.length;
  },
});
