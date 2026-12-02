// Reading a file wherever it is kept: in R2 (./r2.ts), or in Convex storage, where every file was before R2 (#1695).
// A row of `storedFiles` names an R2 file; any other id is Convex storage's.
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx, QueryCtx } from "../_generated/server";
import { read } from "./r2";
import type { FileRef } from "./validators";

/** The Convex storage id a file has, when it is still there; null for one in R2. */
export const inConvex = (ctx: QueryCtx, file: FileRef) => (ctx.db.normalizeId("storedFiles", file) ? null : (file as Id<"_storage">));

/**
 * A file's whole bytes as a Blob, for an action; null when it is gone. R2 failing to answer throws, with what it
 * said, so the caller tries again rather than carry on without the file.
 */
export async function fileBlob(ctx: Pick<ActionCtx, "runQuery" | "storage">, file: FileRef): Promise<Blob | null> {
  const kept = await ctx.runQuery(internal.files.uploads.keyOf, { id: file });
  if (!kept) return await ctx.storage.get(file as Id<"_storage">);
  const response = await read(kept.key);
  if (!response) console.error(JSON.stringify({ event: "upload-missing-in-r2", file, key: kept.key }));
  return response ? new Blob([await response.arrayBuffer()], { type: kept.contentType }) : null;
}

/**
 * A file's whole bytes, for an action that works on them; null when it is gone. From R2 they are the answer's own
 * buffer, held once: a 500 MB PDF isn't copied into a Blob on the way.
 */
export async function fileBytes(ctx: Pick<ActionCtx, "runQuery" | "storage">, file: FileRef): Promise<Uint8Array | null> {
  const kept = await ctx.runQuery(internal.files.uploads.keyOf, { id: file });
  if (!kept) {
    const blob = await ctx.storage.get(file as Id<"_storage">);
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  }
  const response = await read(kept.key);
  if (!response) console.error(JSON.stringify({ event: "upload-missing-in-r2", file, key: kept.key }));
  return response ? new Uint8Array(await response.arrayBuffer()) : null;
}

/**
 * A file kept in R2 as a stream, opened afresh each time it is asked for: for one too large to hold in memory, such as
 * a report's supplement on its way to Zenodo. Null when it is gone.
 */
export async function fileSource(ctx: Pick<ActionCtx, "runQuery">, file: string) {
  const kept = await ctx.runQuery(internal.files.uploads.keyOf, { id: file });
  if (!kept) return null;
  return {
    size: kept.bytes,
    contentType: kept.contentType,
    open: async () => {
      const response = await read(kept.key);
      if (!response?.body) throw new Error(`R2 no longer holds ${kept.key}.`);
      return response.body;
    },
  };
}

/** A file's text, for an action; empty when it is gone. */
export async function fileText(ctx: Pick<ActionCtx, "runQuery" | "storage">, file: FileRef) {
  return (await (await fileBlob(ctx, file))?.text()) ?? "";
}

/**
 * The address a file is read at by whoever is given it: Convex storage's own for a file there, which lasts; for one
 * in R2, the Convex site route `path` that checks who may have it and sends them to a signed address that lasts
 * minutes (convex/reports/files.ts). Null when the file is gone.
 */
export async function fileAddress(ctx: QueryCtx, file: FileRef, path: string) {
  const stored = inConvex(ctx, file);
  if (stored) return await ctx.storage.getUrl(stored);
  return `${process.env.CONVEX_SITE_URL!.replace(/\/$/, "")}${path}`;
}
