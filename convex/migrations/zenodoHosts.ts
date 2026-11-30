import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation } from "../lib/functions";
import { reportSettings } from "../reports/settings";
import type { ZenodoHost } from "../reports/validators";

/**
 * Gives each report archived on Zenodo before reports kept where (`zenodoHost`) the host it was archived to: zenodo.org
 * for its author's own account, else Zenodo's sandbox while the publishing settings archive there, as the registrar
 * chose it. Its page names the record only once it has one. Run once per deployment, after the functions that keep it
 * are deployed, first with `dryRun` to see the counts:
 *   npx convex run migrations/zenodoHosts:run '{"dryRun":true}'
 *   npx convex run migrations/zenodoHosts:run '{"dryRun":false}'
 * Safe to run again: a report with a host is left alone.
 */
export const run = internalAction({
  args: { dryRun: v.boolean() },
  returns: v.object({ zenodo: v.number(), sandbox: v.number() }),
  handler: async (ctx, { dryRun }): Promise<{ zenodo: number; sandbox: number }> => {
    const totals = { zenodo: 0, sandbox: 0 };
    let cursor: string | null = null;
    for (;;) {
      const page: { zenodo: number; sandbox: number; next: string | null } = await ctx.runMutation(internal.migrations.zenodoHosts.page, { cursor, dryRun });
      totals.zenodo += page.zenodo;
      totals.sandbox += page.sandbox;
      if (page.next === null) break;
      cursor = page.next;
    }
    console.log(JSON.stringify({ event: "zenodo-hosts", dryRun, ...totals }));
    return totals;
  },
});

/** One page of reports: each with a Zenodo record and no host gets the one it was archived to. */
export const page = internalMutation({
  args: { cursor: v.union(v.string(), v.null()), dryRun: v.boolean() },
  returns: v.object({ zenodo: v.number(), sandbox: v.number(), next: v.union(v.string(), v.null()) }),
  handler: async (ctx, { cursor, dryRun }) => {
    const sandboxed = (await reportSettings(ctx)).publication.zenodo.mode === "sandbox";
    const read = await ctx.db.query("reports").paginate({ cursor, numItems: 100 });
    const counts = { zenodo: 0, sandbox: 0 };
    for (const report of read.page) {
      if (!report.zenodoRecordId || report.zenodoHost) continue;
      const host: ZenodoHost = report.archiveOwnerId === undefined && sandboxed ? "sandbox.zenodo.org" : "zenodo.org";
      counts[host === "zenodo.org" ? "zenodo" : "sandbox"]++;
      if (!dryRun) await ctx.db.patch("reports", report._id, { zenodoHost: host });
    }
    return { ...counts, next: read.isDone ? null : read.continueCursor };
  },
});
