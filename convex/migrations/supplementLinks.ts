import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation } from "../lib/functions";
import type { Metadata, Supplement } from "../../lib/reports/report";

/**
 * A report's details listed a supplement as a link of the kind "Supplement" until supplements were their own (#1697).
 * This makes each such link a supplement given by its address, out of the links, in the details, the changes being
 * typed and the changes waiting, so the form, the page and the registrars say it once, as a supplement. The kind is
 * dropped from the details' validator once this has run on every deployment (widen, migrate, narrow). Run once per
 * deployment, after the functions that read supplements are deployed:
 *   npx convex run migrations/supplementLinks:run
 * Safe to run again: details with no such link are left as they are.
 */

/**
 * The same id for the same address wherever it is converted, so the details and the changes over them name one
 * supplement: two 32-bit FNV-1a hashes from different starts, 64 bits, so two addresses of one report never share one.
 */
export function linkId(target: string) {
  const fnv = (start: number) => {
    let hash = start;
    for (const char of target.trim()) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
    return hash.toString(16).padStart(8, "0");
  };
  return `link-${fnv(0x811c9dc5)}${fnv(0x01000193)}`;
}

/** Details with each supplement link a supplement; null when they had none. */
export function withSupplements(metadata: Metadata | undefined): Metadata | null {
  const links = metadata?.relations.filter((relation) => relation.kind === "supplement") ?? [];
  if (!metadata || !links.length) return null;
  // One supplement an address, however often it was listed.
  const had = new Set(metadata.supplements?.map((supplement) => supplement.id));
  const added: Supplement[] = [];
  for (const link of links) {
    const id = linkId(link.target);
    if (had.has(id)) continue;
    had.add(id);
    added.push({ id, title: link.target.trim(), description: "", url: link.target.trim() });
  }
  return { ...metadata, relations: metadata.relations.filter((relation) => relation.kind !== "supplement"), supplements: [...(metadata.supplements ?? []), ...added] };
}

/** Rows read in one step: a report's details may hold up to 300 KB four times over, and a step reads at most 16 MiB. */
const ROWS = 5;

export const step = internalMutation({
  args: { cursor: v.union(v.string(), v.null()), dryRun: v.boolean() },
  returns: v.object({ changed: v.number(), next: v.union(v.string(), v.null()) }),
  handler: async (ctx, { cursor, dryRun }) => {
    const page = await ctx.db.query("reportDetails").paginate({ cursor, numItems: ROWS });
    let changed = 0;
    for (const row of page.page) {
      const [metadata, trying, correction, nextRead] = [row.metadata, row.trying, row.correction?.metadata, row.nextRead].map((m) => withSupplements(m ?? undefined));
      if (!metadata && !trying && !correction && !nextRead) continue;
      changed++;
      if (dryRun) continue;
      await ctx.db.patch("reportDetails", row._id, {
        ...(metadata && { metadata }),
        ...(trying && { trying }),
        ...(correction && row.correction && { correction: { ...row.correction, metadata: correction } }),
        ...(nextRead && { nextRead }),
      });
    }
    return { changed, next: page.isDone ? null : page.continueCursor };
  },
});

export const run = internalAction({
  args: { dryRun: v.optional(v.boolean()) },
  returns: v.object({ changed: v.number() }),
  handler: async (ctx, { dryRun = false }): Promise<{ changed: number }> => {
    let changed = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: { changed: number; next: string | null } = await ctx.runMutation(internal.migrations.supplementLinks.step, { cursor, dryRun });
      changed += page.changed;
      if (page.next === null) break;
      cursor = page.next;
    }
    console.log(JSON.stringify({ event: "report-supplement-links-migration", changed, dryRun }));
    return { changed };
  },
});
