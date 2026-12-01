// The rows side of migrations/reportFilesToR2: which report files are still in Convex storage, and putting their copies in place.
import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, internalQuery } from "../lib/functions";
import { dropFile, holdFile } from "../files/uploads";
import { inConvex } from "../files/read";
import { reportHolder } from "../reports/validators";

/** A report's files, by where each sits on the report. */
export const PARTS = ["pdf", "original", "text", "cover"] as const;
export type Part = (typeof PARTS)[number];
export const partValidator = v.union(v.literal("pdf"), v.literal("original"), v.literal("text"), v.literal("cover"));

const fileAt = (report: Doc<"reports">, part: Part) => (part === "cover" ? report.cover?.file : part === "pdf" ? report.pdf?.file : report.pdf?.[part]);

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
      await dropFile(ctx, to);
      return null;
    }
    await holdFile(ctx, to, reportHolder(reportId));
    // Not a change anyone made: the report's own moment stays as it was.
    if (part === "cover") await ctx.db.patch("reports", reportId, { cover: { ...report.cover!, file: to } });
    else await ctx.db.patch("reports", reportId, { pdf: { ...report.pdf!, [part === "pdf" ? "file" : part]: to } });
    const claim = await ctx.db.query("reportFiles").withIndex("by_file", (q) => q.eq("file", from)).unique();
    if (claim) await ctx.db.delete("reportFiles", claim._id);
    if (await ctx.db.system.get(from)) await ctx.storage.delete(from);
    return null;
  },
});
