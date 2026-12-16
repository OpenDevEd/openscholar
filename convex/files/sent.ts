import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { createError } from "../lib/errors";
import { internalMutation } from "../lib/functions";
import { storagePurposeValidator, type StoragePurpose } from "./validators";

// Whose a file in Convex's own storage is, for a connection. A page sends a file and names it in the same breath, to
// functions only its own session reaches. A connection names a file by an ID in a call of its own, and an ID is no
// proof: a profile's photo has one anyone can read. So a connection says what it will send before it sends it (its
// checksum and size, ./uploads.ts `startForAccess`), and an action takes a stored file from a connection only where
// the file's own checksum and size are ones that person said, said before the file was there.

/** How long what a connection said it would send stands: the upload address works for an hour, and the action that takes the file may come well after. */
const SENT_KEEP_MS = 24 * 60 * 60_000;

/** A SHA-256 in hex, as a connection gives it, in base64, as storage keeps it. */
const base64Of = (hex: string) => btoa(String.fromCharCode(...(hex.match(/../g) ?? []).map((byte) => parseInt(byte, 16))));

/** Notes a file someone is about to send, or one the server is about to make for them (a pasted list of DOIs, kept as a file). */
export const expect = internalMutation({
  args: { userId: v.id("users"), purpose: storagePurposeValidator, sha256: v.string(), bytes: v.number() },
  returns: v.null(),
  handler: async (ctx, { userId, purpose, sha256, bytes }) => {
    if (!/^[0-9a-f]{64}$/i.test(sha256)) throw createError("VALIDATION_ERROR", "`sha256` is the file's SHA-256 checksum in hex, 64 characters.");
    const id = await ctx.db.insert("sentFiles", { by: userId, purpose, sha256: base64Of(sha256), bytes });
    await ctx.scheduler.runAfter(SENT_KEEP_MS, internal.files.sent.forget, { id });
    return null;
  },
});

export const forget = internalMutation({
  args: { id: v.id("sentFiles") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    if (await ctx.db.get("sentFiles", id)) await ctx.db.delete("sentFiles", id);
    return null;
  },
});

/** The few times one person may have said the same bytes: the same file sent again, or for another purpose. */
const SAME_FILE_ROWS = 20;

/** What a connection is told of a file it named that isn't one it sent, or is gone since. */
export const notSent = (purpose: StoragePurpose, file: Id<"_storage">) => createError("NOT_FOUND", `No file sent as "${purpose}" is held as ${file}. Send it with that purpose and use the ID that returns.`);

/**
 * Refuses a stored file the person didn't send for this purpose. One that isn't there and one that is someone else's
 * are refused alike, so an ID can't be tried to learn whether it names a file.
 */
export async function sentFile(ctx: Pick<QueryCtx, "db">, userId: Id<"users">, file: Id<"_storage">, purpose: StoragePurpose) {
  const held = await ctx.db.system.get("_storage", file);
  const said = held ? await ctx.db.query("sentFiles").withIndex("by_by_and_sha256", (q) => q.eq("by", userId).eq("sha256", held.sha256)).take(SAME_FILE_ROWS) : [];
  if (!held || !said.some((one) => one.purpose === purpose && one.bytes === held.size && one._creationTime <= held._creationTime)) throw notSent(purpose, file);
  return held;
}

/** `sentFile`, for an action. */
export const sent = internalQuery({
  args: { userId: v.id("users"), file: v.id("_storage"), purpose: storagePurposeValidator },
  returns: v.null(),
  handler: async (ctx, { userId, file, purpose }) => {
    await sentFile(ctx, userId, file, purpose);
    return null;
  },
});
