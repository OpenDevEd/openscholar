// A report's supplements (#1697): files that go with it, uploaded to R2 or linked to, kept in its details so they are
// corrected, reviewed and discarded as the rest of the details are. An uploaded one is the report's once details that
// name it are saved: until then it is its uploader's, and the sweep takes it if nothing does (convex/files/uploads.ts).
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { dropFile, freshUpload, holdFile } from "../files/uploads";
import { createError } from "../lib/errors";
import { ZENODO_RECORD_BYTES } from "../../lib/files/limits";
import { FILE_NAME_MAX, liveSupplements, type Metadata } from "../../lib/reports/report";
import { reportHolder } from "./validators";

/**
 * These details with each uploaded supplement made the report's: one it holds already, or one `userId` uploaded
 * moments ago, which it now holds. Its size and type are the upload's, whatever was sent. Refused for any other file.
 */
export async function takeSupplements(ctx: MutationCtx, report: Doc<"reports">, userId: Id<"users">, metadata: Metadata): Promise<Metadata> {
  if (!metadata.supplements?.length) return metadata;
  const holder = reportHolder(report._id);
  const supplements = [];
  for (const supplement of metadata.supplements) {
    // One removed keeps what it said of its file: the file itself is gone or going.
    if (!supplement.file || supplement.removedAt !== undefined) {
      supplements.push(supplement);
      continue;
    }
    const id = ctx.db.normalizeId("storedFiles", supplement.file.id);
    const row = id && (await ctx.db.get("storedFiles", id));
    const held = row && row.heldBy === holder && row.state === "kept" && row.purpose === "report-supplement" ? row : null;
    const fresh = !held && id ? await freshUpload(ctx, id, userId, "report-supplement") : null;
    const kept = held ?? fresh;
    if (!id || !kept) throw createError("CONFLICT", `"${supplement.file.name.slice(0, 80)}" didn't arrive. Upload it again.`);
    if (fresh) await holdFile(ctx, id, holder);
    supplements.push({ ...supplement, file: { id, name: supplement.file.name.trim().slice(-FILE_NAME_MAX) || kept.name, bytes: kept.bytes, type: kept.contentType } });
  }
  // Together within one Zenodo record, counted by the sizes the files were uploaded with.
  if (liveSupplements({ supplements }).reduce((sum, supplement) => sum + (supplement.file?.bytes ?? 0), 0) > ZENODO_RECORD_BYTES) throw createError("VALIDATION_ERROR", `A report's supplements come to at most ${ZENODO_RECORD_BYTES / 1e9} GB together.`);
  return { ...metadata, supplements };
}

/**
 * Deletes the report's uploaded supplements that none of these details name any more as one of its own: taken out
 * before it went live, or removed from it once its changes did.
 */
export async function dropUnlisted(ctx: MutationCtx, reportId: Id<"reports">, ...details: Array<Metadata | null | undefined>) {
  const named = new Set(details.flatMap((m) => (m ? liveSupplements(m).flatMap((supplement) => (supplement.file ? [supplement.file.id] : [])) : [])));
  // A report holds its PDF, cover and text too: only its supplements are looked at. At most 10 a version, and few versions are kept at once.
  const held = await ctx.db.query("storedFiles").withIndex("by_heldBy_and_state_and_keptAt", (q) => q.eq("heldBy", reportHolder(reportId)).eq("state", "kept")).take(200);
  for (const file of held) if (file.purpose === "report-supplement" && !named.has(file._id)) await dropFile(ctx, file._id);
}
