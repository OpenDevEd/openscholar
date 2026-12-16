// Files sent to R2 (#1695): the browser asks for an address here, sends the file straight to R2, and says when it is
// done. What it uploaded is then a file only it may hand to something that takes files (a report, say), for a while
// (`freshUpload`). The server keeps the files it makes the same way (`keepFile`), and reads any of them back (`keyOf`).
import { forConnections } from "../lib/userActions";
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx } from "../_generated/server";
import { refuseApps, requireAuth, requireActiveUser } from "../lib/auth";
import { createError } from "../lib/errors";
import { action, internalAction, internalMutation, internalQuery } from "../lib/functions";
import { AUTHOR_PHOTO_BYTES, LOGO_BYTES, MAX_PDF_BYTES, PHOTO_SOURCE_BYTES, SCREENING_FILE_BYTES, UPLOAD_MAX_BYTES, UPLOAD_PART_BYTES } from "../../lib/files/limits";
import { EVIDENCE_LIBRARY_UPLOAD_LIMITS } from "../../lib/evidence-libraries/configuration/uploads";
import { copy, dropParts, finishParts, headOf, partAddresses, remove, sendAddress, startParts, write } from "./r2";
import { filePurposeValidator, storagePurposeValidator, uploadPurposeValidator, uploadTargetValidator } from "./validators";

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
  args: { actingAs: v.optional(v.id("users")), purpose: uploadPurposeValidator, name: v.string(), contentType: v.string(), bytes: v.number(), key: v.string() },
  returns: v.id("storedFiles"),
  handler: async (ctx, { actingAs, purpose, name, contentType, bytes, key }) => {
    await refuseApps(ctx);
    const user = actingAs ? await requireActiveUser(ctx, actingAs) : await requireAuth(ctx);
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
const startInput = v.object({ purpose: uploadPurposeValidator, name: v.string(), contentType: v.string(), bytes: v.number() });
const startUpload = async (ctx: ActionCtx, args: typeof startInput.type, actingAs?: Id<"users">): Promise<{ fileId: Id<"storedFiles">; url?: string; partBytes?: number; parts?: string[] }> => {
    const key = keyFor(args.purpose, args.name);
    const fileId: Id<"storedFiles"> = await ctx.runMutation(internal.files.uploads.begin, { actingAs, ...args, key });
    if (args.bytes <= UPLOAD_PART_BYTES) return { fileId, url: await sendAddress(key) };
    const count = Math.ceil(args.bytes / UPLOAD_PART_BYTES);
    const uploadId = await startParts(key, args.contentType || "application/octet-stream");
    await ctx.runMutation(internal.files.uploads.sentInParts, { fileId, uploadId, count });
    return { fileId, partBytes: UPLOAD_PART_BYTES, parts: await partAddresses(key, uploadId, count) };
};
export const start = action({ args: startInput.fields, returns: uploadTargetValidator, handler: (ctx, args) => startUpload(ctx, args) });
/**
 * The most a file a connection sends to Convex's own storage may be, by what it is for. The action that takes the file
 * checks the file itself against its own limit: this only refuses one before its bytes are sent.
 */
const STORAGE_MAX_BYTES: Record<Infer<typeof storagePurposeValidator>, number> = {
  "screening-file": SCREENING_FILE_BYTES,
  "screening-pdf": MAX_PDF_BYTES,
  "extraction-pdf": MAX_PDF_BYTES,
  // A person's photo is cut to size on the server, so it may come larger than any file a community keeps.
  "community-file": Math.max(PHOTO_SOURCE_BYTES, ...Object.values(EVIDENCE_LIBRARY_UPLOAD_LIMITS)),
  "author-photo": AUTHOR_PHOTO_BYTES,
  "organization-logo": LOGO_BYTES,
};
const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toLocaleString("en", { maximumFractionDigits: 1 })} MB`;

/**
 * A connection's upload of any file an action takes. A report's files go to R2, as the Publish page sends them. Every
 * other file goes where its page sends it, Convex's own storage, at an address that takes one POST: the ID that POST
 * answers with is the file's, and only whoever sent it knows it.
 */
export const startForAccess = forConnections(
  {
    path: "files/uploads:start",
    description:
      "Opens an upload of one file and returns where to send its bytes. The helper's `upload` command does all of this from a file on disk and prints the file's ID: use it where there is one. `purpose` says what the file is, and each is taken by the action named: " +
      "\"report-pdf\" and \"report-supplement\" (reports/flow:attachPdf and the other report actions), \"report-cover\" (a picture of a report's first page, which Openscholar draws itself: rarely needed), " +
      "\"screening-file\" (a reference file, a table of records or a list of DOIs, for screening/held:look and a screening's sources), \"screening-pdf\" (a PDF to screen, for screening/files:add), \"extraction-pdf\" (a PDF to extract from, for extraction/start:extractFiles), " +
      "\"community-file\" (a community's logo, icon or sharing picture, an institution's or funder's logo, or a person's photo, for evidenceLibraries/uploads:place), \"author-photo\" (authors/photos:save) and \"organization-logo\" (organizations/manage:setLogo). " +
      "`name` is its file name, `contentType` its type (application/pdf for a PDF) and `bytes` its exact size. For every purpose but a report's, `sha256` is the file's SHA-256 checksum in hex: the action that takes the file takes only one whose bytes are the ones said here, so an ID that isn't this file's is refused. " +
      "For a report's files it returns `fileId` and either `url`, to PUT the whole file to with the same Content-Type, or for a large file `parts`, an ordered list of addresses, each taking the next `partBytes` bytes by PUT; keep each response's ETag header in order, then call files/uploads:finish. " +
      "For every other purpose it returns `post`: POST the whole file there with its Content-Type, and the `storageId` in the JSON answer is the file's ID. There is no finish call, and the address works for an hour. Send the bytes to those addresses only, never with this connection's token.",
  },
  internalAction({
  args: { ...startInput.fields, purpose: v.union(uploadPurposeValidator, storagePurposeValidator), sha256: v.optional(v.string()), userId: v.id("users"), workspaceId: v.id("workspaces") },
  returns: v.union(uploadTargetValidator, v.object({ post: v.string() })),
  handler: async (ctx, { userId, workspaceId, purpose, sha256, ...args }): Promise<Infer<typeof uploadTargetValidator> | { post: string }> => {
    await ctx.runQuery(internal.workspaces.actor.activeActor, { userId, workspaceId });
    if (purpose === "report-pdf" || purpose === "report-cover" || purpose === "report-supplement") return startUpload(ctx, { ...args, purpose }, userId);
    if (!Number.isInteger(args.bytes) || args.bytes <= 0) throw createError("VALIDATION_ERROR", "That file is empty.");
    if (args.bytes > STORAGE_MAX_BYTES[purpose]) throw createError("VALIDATION_ERROR", `A file sent as ${purpose} can be up to ${megabytes(STORAGE_MAX_BYTES[purpose])}.`);
    if (!sha256) throw createError("VALIDATION_ERROR", "Give `sha256`, the file's SHA-256 checksum in hex.");
    // Said before the address is given, so the file is there only after: ./sent.ts takes a file by that order.
    await ctx.runMutation(internal.files.sent.expect, { userId, purpose, sha256, bytes: args.bytes });
    return { post: await ctx.storage.generateUploadUrl() };
  },
}));

/** A file the signed-in person is sending, as `start` began it; null for any other. */
export const sending = internalQuery({
  args: { actingAs: v.optional(v.id("users")), fileId: v.id("storedFiles") },
  returns: v.union(v.null(), v.object({ key: v.string(), bytes: v.number(), parts: v.optional(v.object({ uploadId: v.string(), count: v.number() })) })),
  handler: async (ctx, { actingAs, fileId }) => {
    const user = actingAs ? await requireActiveUser(ctx, actingAs) : await requireAuth(ctx);
    const file = await ctx.db.get("storedFiles", fileId);
    if (!file || file.by !== user._id || file.state !== "sending") return null;
    if (actingAs && file.purpose === "report-text") return null;
    return { key: file.key, bytes: file.bytes, ...(file.parts && { parts: file.parts }) };
  },
});

export const arrived = internalMutation({
  args: { fileId: v.id("storedFiles"), contentType: v.string(), key: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { fileId, contentType, key }) => {
    const file = await ctx.db.get("storedFiles", fileId);
    if (!file || file.state !== "sending") return null;
    await ctx.db.patch("storedFiles", fileId, { state: "kept", keptAt: Date.now(), contentType, parts: undefined, ...(key && { key }) });
    // The copy it was sent as, which the address it came by can still change, goes.
    if (key && key !== file.key) await dropKey(ctx, file, file.key);
    return null;
  },
});

/** Where a file sent with one PUT is kept once it is checked: a key no address was ever signed for. */
const keptKey = (key: string) => `kept/${key}`;

/**
 * Says the browser has sent all of a file (each part's ETag, in order, for one sent in parts). Checks R2 holds all of
 * it. A file sent with one PUT is copied to a key no address was signed for, since that address works until it
 * expires: the file a report holds can't be changed after it was checked. A file sent in parts needs no copy: once
 * they are joined, their addresses write to nothing.
 */
const finishInput = v.object({ fileId: v.id("storedFiles"), etags: v.optional(v.array(v.string())) });
const finishUpload = async (ctx: ActionCtx, { fileId, etags }: typeof finishInput.type, actingAs?: Id<"users">): Promise<null> => {
    const file = await ctx.runQuery(internal.files.uploads.sending, { actingAs, fileId });
    if (!file) throw createError("NOT_FOUND", "That upload isn't one of yours, or it has already finished.");
    if (file.parts) {
      if (!etags || etags.length !== file.parts.count) throw createError("VALIDATION_ERROR", "Some parts of the file didn't arrive. Upload it again.");
      await finishParts(file.key, file.parts.uploadId, etags);
    }
    const key = file.parts ? file.key : keptKey(file.key);
    if (!file.parts && (await headOf(file.key))?.bytes === file.bytes) await copy(file.key, key);
    const held = await headOf(key);
    if (!held || held.bytes !== file.bytes) {
      console.error(JSON.stringify({ event: "upload-incomplete", fileId, expected: file.bytes, held: held?.bytes ?? null }));
      throw createError("VALIDATION_ERROR", "The file didn't arrive whole. Upload it again.");
    }
    await ctx.runMutation(internal.files.uploads.arrived, { fileId, contentType: held.contentType, ...(key !== file.key && { key }) });
    return null;
};
export const finish = action({ args: finishInput.fields, returns: v.null(), handler: (ctx, args) => finishUpload(ctx, args) });
export const finishForAccess = forConnections(
  {
    path: "files/uploads:finish",
    description:
      "Says a report's file's bytes have all been sent, by the `fileId` files/uploads:start returned. Only a report's files take this call: for any other purpose the POST's answer is the end of it. A file sent in parts gives `etags`, the ETag of each part in order. The file can then be attached, as with reports/flow:attachPdf, for an hour after this call. One nothing took is deleted after a day.",
  },
  internalAction({
  args: { ...finishInput.fields, userId: v.id("users"), workspaceId: v.id("workspaces") }, returns: v.null(),
  handler: async (ctx, { userId, workspaceId, ...args }) => {
    await ctx.runQuery(internal.workspaces.actor.activeActor, { userId, workspaceId });

    return finishUpload(ctx, args, userId);
  },
}));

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

/**
 * Deletes a file. Its row stays, `dropping`, until R2 has let the bytes go (`erase`), so a delete that fails is tried
 * again by the sweep and nothing is left in R2 that no row names.
 */
export async function dropFile(ctx: MutationCtx, fileId: Id<"storedFiles">) {
  const file = await ctx.db.get("storedFiles", fileId);
  if (!file || file.state === "dropping") return;
  await ctx.db.patch("storedFiles", fileId, { state: "dropping", droppedAt: Date.now(), heldBy: undefined });
  await ctx.scheduler.runAfter(0, internal.files.uploads.erase, { fileId });
}

/** Deletes `key`, a copy `file` no longer is, the same way: a row of its own, `dropping`, until R2 lets it go. */
async function dropKey(ctx: MutationCtx, file: Doc<"storedFiles">, key: string) {
  const fileId = await ctx.db.insert("storedFiles", { key, name: file.name, contentType: file.contentType, bytes: file.bytes, purpose: file.purpose, state: "dropping", droppedAt: Date.now() });
  await ctx.scheduler.runAfter(0, internal.files.uploads.erase, { fileId });
}

export const dropping = internalQuery({
  args: { fileId: v.id("storedFiles") },
  returns: v.union(v.null(), v.object({ key: v.string(), uploadId: v.optional(v.string()) })),
  handler: async (ctx, { fileId }) => {
    const file = await ctx.db.get("storedFiles", fileId);
    return file?.state === "dropping" ? { key: file.key, ...(file.parts && { uploadId: file.parts.uploadId }) } : null;
  },
});

export const erased = internalMutation({
  args: { fileId: v.id("storedFiles") },
  returns: v.null(),
  handler: async (ctx, { fileId }) => {
    const file = await ctx.db.get("storedFiles", fileId);
    if (file?.state === "dropping") await ctx.db.delete("storedFiles", fileId);
    return null;
  },
});

/** Lets a dropped file's bytes go in R2, then its row. A failure leaves the row for the sweep to try again. */
export const erase = internalAction({
  args: { fileId: v.id("storedFiles") },
  returns: v.null(),
  handler: async (ctx, { fileId }) => {
    const file = await ctx.runQuery(internal.files.uploads.dropping, { fileId });
    if (!file) return null;
    try {
      if (file.uploadId) await dropParts(file.key, file.uploadId);
      await remove(file.key);
    } catch (error) {
      console.error(JSON.stringify({ event: "upload-not-erased", fileId, key: file.key, error: String(error).slice(0, 300) }));
      return null;
    }
    await ctx.runMutation(internal.files.uploads.erased, { fileId });
    return null;
  },
});

export const made = internalMutation({
  args: { key: v.string(), name: v.string(), contentType: v.string(), bytes: v.number(), purpose: filePurposeValidator },
  returns: v.id("storedFiles"),
  handler: async (ctx, args) => await ctx.db.insert("storedFiles", { ...args, state: "sending" }),
});

/**
 * Keeps a file the server made. Its row comes first, so a write that fails leaves one for the sweep. Nothing holds it
 * until the function it was made for takes it (`holdFile`), so one whose maker failed before that is swept too.
 */
export async function keepFile(ctx: Pick<ActionCtx, "runMutation">, body: Blob | Uint8Array | string, { name, contentType, purpose }: { name: string; contentType: string; purpose: Purpose }) {
  const key = keyFor(purpose, name);
  const size = body instanceof Blob ? body.size : typeof body === "string" ? new TextEncoder().encode(body).length : body.length;
  const fileId: Id<"storedFiles"> = await ctx.runMutation(internal.files.uploads.made, { key, name: tidyName(name), contentType, bytes: size, purpose });
  await write(key, body, contentType);
  await ctx.runMutation(internal.files.uploads.arrived, { fileId, contentType });
  return fileId;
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

/** How long a file waits to be deleted before its delete is tried again. */
const ERASE_RETRY_MS = 60 * 60 * 1000;

/** Deletes uploads never finished and kept files nothing took, and tries again deletes that failed, a run at a time. */
export const sweep = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const stale = await ctx.db.query("storedFiles").withIndex("by_state", (q) => q.eq("state", "sending").lt("_creationTime", now - SENDING_MS)).take(SWEPT);
    const unheld = await ctx.db.query("storedFiles").withIndex("by_heldBy_and_state_and_keptAt", (q) => q.eq("heldBy", undefined).eq("state", "kept").lt("keptAt", now - UNHELD_MS)).take(SWEPT);
    for (const file of [...stale, ...unheld]) await dropFile(ctx, file._id);
    const failed = await ctx.db.query("storedFiles").withIndex("by_state_and_droppedAt", (q) => q.eq("state", "dropping").lt("droppedAt", now - ERASE_RETRY_MS)).take(SWEPT);
    for (const file of failed) {
      await ctx.db.patch("storedFiles", file._id, { droppedAt: now });
      await ctx.scheduler.runAfter(0, internal.files.uploads.erase, { fileId: file._id });
    }
    return stale.length + unheld.length + failed.length;
  },
});
