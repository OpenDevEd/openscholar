"use node";

import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction } from "../_generated/server";
import { keepFile } from "../files/uploads";
import type { Part } from "./reportFilesToR2Rows";

/**
 * Copies every report's files still in Convex storage to R2 (#1695): its PDF, the one its author uploaded beside a
 * PDF with the byline page added, the text read from it, and its first page's picture. Each copy takes the original's
 * place on the report, then the original is deleted. In Node, which holds a 100 MB PDF where the default runtime
 * can't. Run once per deployment after its Convex push, first with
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
      const read: { found: Array<{ reportId: Id<"reports">; key: string; part: Part; file: Id<"_storage"> }>; next: string | null } = await ctx.runQuery(internal.migrations.reportFilesToR2Rows.page, { cursor });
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
        const copy = await keepFile(ctx, blob, { name, contentType, purpose: part === "cover" ? "report-cover" : part === "text" ? "report-text" : "report-pdf" });
        await ctx.runMutation(internal.migrations.reportFilesToR2Rows.swap, { reportId, part, from: file, to: copy });
      }
      if (read.next === null) break;
      cursor = read.next;
    }
    console.log(JSON.stringify({ event: "report-files-to-r2", dryRun, files, bytes, missing }));
    return { files, bytes, missing };
  },
});

