// A report's files as readers reach them (plans/publish-reports). A file in R2 (convex/files) is never handed out by
// its own address: these routes check who may have it each time and send them to a signed address that lasts minutes.
// A file still in Convex storage, from before R2, keeps one address for as long as it exists, and a live report's PDF
// and cover were handed to everyone who read its page: when the report is withdrawn each is stored again under a new
// address and the old file is deleted, so the addresses already out stop working.
import { v } from "convex/values";
import { fileDisposition } from "../../lib/files/disposition";
import { fileOut } from "../../lib/reports/report";
import { internal } from "../_generated/api";
import { httpAction, type ActionCtx } from "../_generated/server";
import type { FileRef } from "../files/validators";
import { readConvexErrorData } from "../lib/errors";
import type { Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "../lib/functions";
import { inConvex } from "../files/read";
import { readAddress } from "../files/r2";

const pairValidator = v.object({ from: v.id("_storage"), to: v.id("_storage") });

/** The files a report not out for everyone holds (withdrawn, private, embargoed, or not live yet), under the addresses they were read by. */
export const held = internalQuery({
  args: { reportId: v.id("reports") },
  returns: v.union(v.null(), v.object({ pdf: v.optional(v.id("_storage")), cover: v.optional(v.id("_storage")) })),
  handler: async (ctx, { reportId }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report || fileOut(report)) return null;
    // Only a file in Convex storage has an address that outlasts the moment: one in R2 is never handed out.
    const pdf = report.pdf && inConvex(ctx, report.pdf.file);
    const cover = report.cover && inConvex(ctx, report.cover.file);
    return { ...(pdf && { pdf }), ...(cover && { cover }) };
  },
});

/** Puts the copies in the report's place and deletes what they replace. A file changed meanwhile keeps its own, and its copy is deleted instead. */
export const swap = internalMutation({
  args: { reportId: v.id("reports"), pdf: v.optional(pairValidator), cover: v.optional(pairValidator) },
  returns: v.null(),
  handler: async (ctx, { reportId, pdf, cover }) => {
    const report = await ctx.db.get("reports", reportId);
    const take = async (pair: { from: Id<"_storage">; to: Id<"_storage"> } | undefined, held: Id<"_storage"> | undefined) => {
      if (!pair) return false;
      if (!report || held !== pair.from) return void (await ctx.storage.delete(pair.to)), false;
      const claim = await ctx.db.query("reportFiles").withIndex("by_file", (q) => q.eq("file", pair.from)).unique();
      if (claim) await ctx.db.patch("reportFiles", claim._id, { file: pair.to });
      await ctx.storage.delete(pair.from);
      return true;
    };
    const newPdf = await take(pdf, report?.pdf ? (inConvex(ctx, report.pdf.file) ?? undefined) : undefined);
    const newCover = await take(cover, report?.cover ? (inConvex(ctx, report.cover.file) ?? undefined) : undefined);
    if (report && (newPdf || newCover)) {
      await ctx.db.patch("reports", reportId, {
        ...(newPdf && report.pdf && { pdf: { ...report.pdf, file: pdf!.to } }),
        ...(newCover && report.cover && { cover: { ...report.cover, file: cover!.to } }),
      });
    }
    return null;
  },
});

/** Stores a withdrawn report's PDF and cover again, so the addresses they were read by stop working. */
export const rotate = internalAction({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    const files = await ctx.runQuery(internal.reports.files.held, { reportId });
    if (!files) return null;
    const copy = async (from: Id<"_storage"> | undefined) => {
      const blob = from && (await ctx.storage.get(from));
      return from && blob ? { from, to: await ctx.storage.store(blob) } : undefined;
    };
    const [pdf, cover] = [await copy(files.pdf), await copy(files.cover)];
    await ctx.runMutation(internal.reports.files.swap, { reportId, ...(pdf && { pdf }), ...(cover && { cover }) });
    return null;
  },
});

/**
 * `GET /reports/file?key=…&part=pdf|cover|next`, as the person whose token it carries: a report's file for its workspace and
 * the reviewers before its readers may have it (convex/reports/paper.ts `keptFile`), as its bytes. Called by
 * app/api/reports/files, which reads who is signed in. Not found for anyone else.
 */
export const kept = httpAction(async (ctx, request) => {
  const params = new URL(request.url).searchParams;
  if (params.get("part") === "supplement") return await answerSupplement(ctx, params, false);
  const part = params.get("part") === "cover" ? "cover" : params.get("part") === "next" ? "next" : "pdf";
  // A token that no longer counts (an app since deleted or disconnected) is refused as anyone else is.
  const file = await ctx.runQuery(internal.reports.paper.keptFile, { key: params.get("key") ?? "", part }).catch((error: unknown) => {
    if (readConvexErrorData(error)?.code === "UNAUTHENTICATED") return null;
    throw error;
  });
  return await answerWith(ctx, file, part === "next" ? "pdf" : part);
});

const NOT_FOUND = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * A report's file as these routes answer it: one in R2 by a redirect to a signed address that lasts minutes, which
 * the app's route follows and passes on (lib/reports/pass-file.ts); one in Convex storage by its bytes.
 */
/** A supplement's file (`part=supplement&id=…`), as these routes answer one: out for everyone, or kept. */
async function answerSupplement(ctx: Pick<ActionCtx, "runQuery" | "storage">, params: URLSearchParams, out: boolean) {
  const found = await ctx.runQuery(internal.reports.paper.supplementFile, { key: params.get("key") ?? "", id: params.get("id") ?? "", out }).catch((error: unknown) => {
    if (readConvexErrorData(error)?.code === "UNAUTHENTICATED") return null;
    throw error;
  });
  const kept = found && (await ctx.runQuery(internal.files.uploads.keyOf, { id: found.file }));
  if (!found || !kept) return NOT_FOUND();
  // Shown in the browser only as a PDF or a picture: anything else, whatever it says it is, is saved as a file.
  const shown = found.type === "application/pdf" || /^image\/(png|jpeg|gif|webp)$/.test(found.type);
  const location = await readAddress(kept.key, { filename: found.name, inline: shown, contentType: shown ? found.type : "application/octet-stream" });
  return new Response(null, { status: 307, headers: { Location: location, "Cache-Control": "no-store" } });
}

async function answerWith(ctx: Pick<ActionCtx, "runQuery" | "storage">, found: { file: FileRef; name: string } | null, part: "pdf" | "cover") {
  if (!found) return NOT_FOUND();
  const { file, name } = found;
  const kept = await ctx.runQuery(internal.files.uploads.keyOf, { id: file });
  if (kept) {
    const location = await readAddress(kept.key, { filename: name, inline: true, contentType: part === "pdf" ? "application/pdf" : "image/jpeg" });
    return new Response(null, { status: 307, headers: { Location: location, "Cache-Control": "no-store" } });
  }
  const blob = await ctx.storage.get(file as Id<"_storage">);
  if (!blob) return NOT_FOUND();
  return new Response(blob, { headers: { "Content-Disposition": fileDisposition(name, true), "Content-Type": blob.type || (part === "pdf" ? "application/pdf" : "image/jpeg"), "Content-Length": String(blob.size), "Cache-Control": "no-store" } });
}

/**
 * `GET /reports/open?key=…&part=pdf|cover`: a report's file while it is out for everyone, kept in R2
 * (lib/reports/report.ts `openFilePath`). Its page hands out this address, never R2's own, so the file is gone from
 * here the moment the report is withdrawn or its file is made private.
 */
export const open = httpAction(async (ctx, request) => {
  const params = new URL(request.url).searchParams;
  if (params.get("part") === "supplement") return await answerSupplement(ctx, params, true);
  const part = params.get("part") === "cover" ? "cover" : "pdf";
  const key = params.get("key") ?? "";
  return await answerWith(ctx, await ctx.runQuery(internal.reports.paper.outFile, { key, part }), part);
});
