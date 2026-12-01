import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "../lib/functions";
import { keepFile } from "../files/uploads";
import { inConvex } from "../files/read";
import { reportHolder } from "../reports/validators";

/** A report's files, by where each sits on the report. */
const PARTS = ["pdf", "original", "text", "cover"] as const;
type Part = (typeof PARTS)[number];
const partValidator = v.union(v.literal("pdf"), v.literal("original"), v.literal("text"), v.literal("cover"));

const fileAt = (report: Doc<"reports">, part: Part) => (part === "cover" ? report.cover?.file : part === "pdf" ? report.pdf?.file : report.pdf?.[part]);

/**
 * Copies every report's files still in Convex storage to R2 (#1695): its PDF, the one its author uploaded beside a
 * PDF with the byline page added, the text read from it, and its first page's picture. Each copy takes the original's
 * place on the report, then the original is deleted. Run once per deployment after its Convex push, first with
 * `dryRun` for the count:
 *   npx convex run migrations/reportFilesToR2:run '{"dryRun":true}'
 *   npx convex run migrations/reportFilesToR2:run '{"dryRun":false}'
 * Safe to run again: a file already in R2 is left alone, and so is a copy whose report changed the file meanwhile
 * (the copy is deleted instead).
 */
export const run = internalAction({
  args: { dryRun: v.boolean() },
  returns: v.object({ files: v.number(), bytes: v.number(), missing: v.number() }),
  handler: async (ctx, { dryRun }): Promise<{ files: number; bytes: number; missing: number }> => {
    let files = 0;
    let bytes = 0;
    let missing = 0;
    let cursor: string | null = null;
    for (;;) {
      const read: { found: Array<{ reportId: Id<"reports">; key: string; part: Part; file: Id<"_storage"> }>; next: string | null } = await ctx.runQuery(internal.migrations.reportFilesToR2.page, { cursor });
      for (const { reportId, key, part, file } of read.found) {
        const blob = await ctx.storage.get(file);
        if (!blob) {
          missing++;
          console.error(JSON.stringify({ event: "report-file-missing", reportId, key, part, file }));
          continue;
        }
        files++;
        bytes += blob.size;
        if (dryRun) continue;
        const name = part === "cover" ? `${key}-page-1.jpg` : part === "text" ? `${key}.txt` : `${key}${part === "original" ? "-original" : ""}.pdf`;
        const contentType = blob.type || (part === "cover" ? "image/jpeg" : part === "text" ? "text/plain; charset=utf-8" : "application/pdf");
        const copy = await keepFile(ctx, blob, { name, contentType, purpose: part === "cover" ? "report-cover" : part === "text" ? "report-text" : "report-pdf", heldBy: reportHolder(reportId) });
        await ctx.runMutation(internal.migrations.reportFilesToR2.swap, { reportId, part, from: file, to: copy });
      }
      if (read.next === null) break;
      cursor = read.next;
    }
    console.log(JSON.stringify({ event: "report-files-to-r2", dryRun, files, bytes, missing }));
    return { files, bytes, missing };
  },
});

/** One page of reports, with each of their files still in Convex storage. */
export const page = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ found: v.array(v.object({ reportId: v.id("reports"), key: v.string(), part: partValidator, file: v.id("_storage") })), next: v.union(v.string(), v.null()) }),
  handler: async (ctx, { cursor }) => {
    const read = await ctx.db.query("reports").paginate({ cursor, numItems: 50 });
    const found = read.page.flatMap((report) =>
      PARTS.flatMap((part) => {
        const file = fileAt(report, part);
        const stored = file ? inConvex(ctx, file) : null;
        return stored ? [{ reportId: report._id, key: report.key, part, file: stored }] : [];
      }),
    );
    return { found, next: read.isDone ? null : read.continueCursor };
  },
});

/** Puts the copy in R2 in the original's place and deletes the original, unless the report's file changed meanwhile: then the copy goes. */
export const swap = internalMutation({
  args: { reportId: v.id("reports"), part: partValidator, from: v.id("_storage"), to: v.id("storedFiles") },
  returns: v.null(),
  handler: async (ctx, { reportId, part, from, to }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report || fileAt(report, part) !== from) {
      const copy = await ctx.db.get("storedFiles", to);
      if (copy) {
        await ctx.db.delete("storedFiles", to);
        await ctx.scheduler.runAfter(0, internal.files.uploads.erase, { key: copy.key });
      }
      return null;
    }
    // Not a change anyone made: the report's own moment stays as it was.
    if (part === "cover") await ctx.db.patch("reports", reportId, { cover: { ...report.cover!, file: to } });
    else await ctx.db.patch("reports", reportId, { pdf: { ...report.pdf!, [part === "pdf" ? "file" : part]: to } });
    const claim = await ctx.db.query("reportFiles").withIndex("by_file", (q) => q.eq("file", from)).unique();
    if (claim) await ctx.db.delete("reportFiles", claim._id);
    if (await ctx.db.system.get(from)) await ctx.storage.delete(from);
    return null;
  },
});
