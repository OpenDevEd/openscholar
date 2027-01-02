"use node";

import { action, internalAction, type ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { v } from "convex/values";
import { createError } from "../lib/errors";
import {
  EVIDENCE_LIBRARY_UPLOAD_LIMITS,
  checkEvidenceLibraryUploadContent,
  parseOwnedEvidenceLibraryUploadUrl,
} from "../../lib/evidence-libraries/configuration/uploads";
import { requirePlatformFileStore } from "./runtimeActionConfig";
import { deleteLibraryUpload, FileStoreError, storeLibraryUpload } from "./fileStoreClient";
import { refuseApps } from "../lib/auth";
import { PHOTO_SOURCE_BYTES } from "../../lib/files/limits";
import { PHOTO_QUALITY, PHOTO_SIZE, squareCrop } from "../../lib/evidence-libraries/configuration/home-people";

const uploadKindValidator = v.union(
  v.literal("image"),
  v.literal("icon"),
  v.literal("shareImage"),
  v.literal("legal"),
);

const uploadResultValidator = v.union(
  v.object({
    kind: v.literal("file"),
    bytes: v.number(),
    contentType: v.string(),
    name: v.string(),
    url: v.string(),
  }),
  v.object({
    kind: v.literal("text"),
    bytes: v.number(),
    name: v.string(),
    text: v.string(),
  }),
);

type UploadResult =
  | { kind: "file"; bytes: number; contentType: string; name: string; url: string }
  | { kind: "text"; bytes: number; name: string; text: string };

const fileStore = () => requirePlatformFileStore((message) => createError("INVALID_DATA", message));

function rejectUpload(
  reason: "type" | "size",
  kind: "image" | "icon" | "shareImage" | "legal",
): never {
  const limitMb = EVIDENCE_LIBRARY_UPLOAD_LIMITS[kind] / (1024 * 1024);
  const limit = limitMb >= 1 ? `${limitMb} MB` : `${Math.round(limitMb * 1024)} KB`;
  throw createError(
    "VALIDATION_ERROR",
    reason === "type"
      ? "This file type is not accepted"
      : `This file is bigger than ${limit}`,
    { reason },
  );
}

/**
 * Step two of an owner upload. Reads the temporary Convex file, checks it,
 * stores images in the communities' file store, and returns legal text as text.
 *
 * The owner check runs first, on its own. A refused caller must not cause any
 * write, so the temporary file is only cleaned up once the caller is allowed
 * to touch it. After that the cleanup runs whatever the outcome.
 */
export const upload = action({
  args: {
    libraryId: v.id("evidenceLibraries"),
    kind: uploadKindValidator,
    name: v.string(),
    storageId: v.id("_storage"),
  },
  returns: uploadResultValidator,
  handler: async (ctx, args): Promise<UploadResult> => {
    await refuseApps(ctx);
    await ctx.runQuery(internal.evidenceLibraries.uploads.requireUploadOwner, {
      libraryId: args.libraryId,
    });

    const name = args.name.trim();
    let bytes: ArrayBuffer;
    try {
      if (!name) rejectUpload("type", args.kind);
      const blob = await ctx.storage.get(args.storageId);
      if (!blob) throw createError("NOT_FOUND", "The uploaded file was not found");
      bytes = await blob.arrayBuffer();
    } finally {
      await ctx.storage.delete(args.storageId).catch(() => undefined);
    }

    const check = checkEvidenceLibraryUploadContent({
      kind: args.kind,
      name,
      content: new Uint8Array(bytes),
    });
    if (!check.ok) rejectUpload(check.reason, args.kind);

    if (args.kind === "legal") {
      return {
        kind: "text",
        bytes: bytes.byteLength,
        name,
        text: new TextDecoder("utf-8").decode(bytes),
      };
    }

    try {
      const stored = await storeLibraryUpload({
        files: fileStore(),
        libraryId: args.libraryId,
        kind: args.kind,
        extension: check.extension,
        contentType: check.contentType,
        bytes,
      });
      return {
        kind: "file",
        bytes: stored.bytes,
        contentType: stored.contentType,
        name,
        url: stored.url,
      };
    } catch (error) {
      if (error instanceof FileStoreError) {
        throw createError("INVALID_DATA", "The file could not be stored", {
          storageCode: error.code,
        });
      }
      throw error;
    }
  },
});

/** Deletes a file a community's draft no longer uses, unless a published version names it: the live site shows that one, or would once an earlier version is put back. */
async function deleteReplaced(ctx: ActionCtx, files: ReturnType<typeof fileStore>, libraryId: Id<"evidenceLibraries">, key: string) {
  let cursor: string | null = null;
  for (;;) {
    const step: { named: boolean; isDone: boolean; cursor: string } = await ctx.runQuery(internal.evidenceLibraries.uploads.publishedFile, { libraryId, key, cursor });
    if (step.named) return;
    if (step.isDone) break;
    cursor = step.cursor;
  }
  await deleteLibraryUpload({ files, key });
}

/** Lets go of a file this library uploaded (`deleteReplaced`). Called on Replace and Remove, once the draft is saved. */
export const remove = action({
  args: { libraryId: v.id("evidenceLibraries"), url: v.string() },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    await refuseApps(ctx);
    await ctx.runQuery(internal.evidenceLibraries.uploads.requireUploadOwner, {
      libraryId: args.libraryId,
    });
    const files = fileStore();
    const key = parseOwnedEvidenceLibraryUploadUrl({
      publicUrl: files.publicUrl,
      libraryId: args.libraryId,
      url: args.url,
    });
    if (!key) {
      throw createError("FORBIDDEN", "This file does not belong to the community");
    }
    try {
      await deleteReplaced(ctx, files, args.libraryId, key);
    } catch (error) {
      if (error instanceof FileStoreError) {
        throw createError("INVALID_DATA", "The file could not be removed", {
          storageCode: error.code,
        });
      }
      throw error;
    }
    return null;
  },
});

/**
 * A person's photo as the homepage keeps it, from any picture: the square the configuration page cuts
 * (components/evidence-libraries/configuration/photo-upload.ts), drawn here because a connection sends the picture from
 * no browser. The canvas is the native package the backend installs (convex.json `externalPackages`).
 */
export async function personPhoto(picture: Uint8Array): Promise<Uint8Array> {
  if (picture.length > PHOTO_SOURCE_BYTES) throw createError("VALIDATION_ERROR", `A photo can be up to ${PHOTO_SOURCE_BYTES / (1024 * 1024)} MB.`);
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const image = await loadImage(Buffer.from(picture)).catch(() => null);
  if (!image || !image.width || !image.height) throw createError("VALIDATION_ERROR", "That file couldn't be read as a picture. Send a JPEG, PNG or WebP.");
  const { side, x, y } = squareCrop(image.width, image.height);
  const size = Math.min(PHOTO_SIZE, side);
  const canvas = createCanvas(size, size);
  canvas.getContext("2d").drawImage(image, x, y, side, side, 0, 0, size, size);
  return new Uint8Array(await canvas.encode("webp", Math.round(PHOTO_QUALITY * 100)));
}

/**
 * A connection's file for a place in a community's draft, stored as the page's upload stores one: read from where the
 * connection sent it, which is emptied whatever comes of it, cut to a square where it is a person's photo, checked,
 * and kept under the community's own files. The draft is written by the caller (./uploads.ts `placeForAccess`).
 */
export const keep = internalAction({
  args: { libraryId: v.id("evidenceLibraries"), kind: v.union(v.literal("image"), v.literal("icon"), v.literal("shareImage"), v.literal("photo")), file: v.id("_storage"), name: v.string() },
  returns: v.string(),
  handler: async (ctx, { libraryId, kind: placed, file, name }): Promise<string> => {
    let content: Uint8Array;
    try {
      const blob = await ctx.storage.get(file);
      if (!blob) throw createError("NOT_FOUND", "No file is held under that ID. Send it again with purpose \"community-file\" and use the ID that returns.");
      content = new Uint8Array(await blob.arrayBuffer());
    } finally {
      await ctx.storage.delete(file).catch(() => undefined);
    }
    const kind = placed === "photo" ? "image" : placed;
    if (placed === "photo") content = await personPhoto(content);
    const check = checkEvidenceLibraryUploadContent({ kind, name: placed === "photo" ? "photo.webp" : name.trim(), content });
    if (!check.ok) rejectUpload(check.reason, kind);
    try {
      return (await storeLibraryUpload({ files: fileStore(), libraryId, kind, extension: check.extension, contentType: check.contentType, bytes: content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength) as ArrayBuffer })).url;
    } catch (error) {
      if (error instanceof FileStoreError) throw createError("INVALID_DATA", "The file could not be stored", { storageCode: error.code });
      throw error;
    }
  },
});

/** Lets go of files a community's draft pointed at and no longer does (`deleteReplaced`), as the page does once its save is through. Best effort: one left behind goes when the community is taken down. */
export const dropStale = internalAction({
  args: { libraryId: v.id("evidenceLibraries"), urls: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { libraryId, urls }) => {
    const files = fileStore();
    for (const url of urls) {
      const key = parseOwnedEvidenceLibraryUploadUrl({ publicUrl: files.publicUrl, libraryId, url });
      if (key) await deleteReplaced(ctx, files, libraryId, key).catch((error) => console.error(JSON.stringify({ event: "community-file-not-deleted", libraryId, error: String(error).slice(0, 200) })));
    }
    return null;
  },
});
