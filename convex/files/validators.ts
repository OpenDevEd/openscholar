import { v, type Infer } from "convex/values";
import { MAX_UPLOAD_PARTS } from "../../lib/files/limits";
import { capped } from "../lib/listCaps";

/** What a file is uploaded as, which sets how large it may be (lib/files/limits.ts `UPLOAD_MAX_BYTES`). */
export const uploadPurposeValidator = v.union(v.literal("report-pdf"), v.literal("report-cover"), v.literal("report-supplement"));
/**
 * What a file sent to Convex's own storage is for. It isn't kept as one of these (./uploads.ts): the action that
 * takes it reads it there and checks what it holds, as it does for one a page sent.
 */
export const storagePurposeValidator = v.union(v.literal("screening-file"), v.literal("screening-pdf"), v.literal("extraction-pdf"), v.literal("community-file"), v.literal("author-photo"), v.literal("organization-logo"));
export type StoragePurpose = Infer<typeof storagePurposeValidator>;
/**
 * A file a connection said it would send (./sent.ts): whose it is, what for, and the checksum and size its bytes will
 * have, as Convex's storage keeps a checksum (base64). An action takes a stored file from a connection only where one
 * of these names it.
 */
export const sentFileFields = { by: v.id("users"), purpose: storagePurposeValidator, sha256: v.string(), bytes: v.number() };
/** What a file is: one uploaded, or one the server made (the text read from a report's PDF). */
export const filePurposeValidator = v.union(uploadPurposeValidator, v.literal("report-text"));

/**
 * A file kept in R2 (./r2.ts). `sending` while the browser sends it, `kept` once R2 holds all of it. `heldBy` names
 * what it belongs to once something takes it (a report's PDF, say); a kept file nothing holds a day after it was sent
 * is deleted (`sweep`), as is one never finished. A file sent with one PUT is kept under a key of its own once it is
 * checked (`finish`).
 */
export const storedFileFields = {
  key: v.string(),
  name: v.string(),
  contentType: v.string(),
  bytes: v.number(),
  purpose: filePurposeValidator,
  /** Who sent it; none for a file the server made (a PDF with its byline page added, the text read from one). */
  by: v.optional(v.id("users")),
  /** `dropping` once it is deleted, until R2 has let its bytes go. */
  state: v.union(v.literal("sending"), v.literal("kept"), v.literal("dropping")),
  /** Sent in parts: the upload R2 joins them under. */
  parts: v.optional(v.object({ uploadId: v.string(), count: v.number() })),
  keptAt: v.optional(v.number()),
  droppedAt: v.optional(v.number()),
  heldBy: v.optional(v.string()),
};

/** A file as reports keep it: in Convex storage, as every one was before R2, or in R2. */
export const fileRefValidator = v.union(v.id("_storage"), v.id("storedFiles"));
export type FileRef = Infer<typeof fileRefValidator>;

/** Where the browser sends a file: one address, or one for each part of `partBytes`. */
export const uploadTargetValidator = v.object({ fileId: v.id("storedFiles"), url: v.optional(v.string()), partBytes: v.optional(v.number()), parts: capped(v.optional(v.array(v.string())), MAX_UPLOAD_PARTS) });
