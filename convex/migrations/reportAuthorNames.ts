import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation } from "../lib/functions";
import type { Author, Metadata } from "../../lib/reports/report";

/**
 * A report's authors now say themselves whether each is an organisation, and the given and family names each person is
 * cited by (lib/reports/report.ts `personName`). Details saved before then said neither: registrars and citations took
 * a name with a word such as University or Ministry, or one of a few acronyms, as an organisation's, and the last word
 * of any other as its family name. This writes that same reading onto them, so nothing already published changes, then
 * has every live report's saved copies follow. Run once per deployment, after the functions that read it are deployed:
 *   npx convex run migrations/reportAuthorNames:run
 * Safe to run again: an author that says either is left as it is.
 */

/** The old reading of a name, kept only to carry it over. */
const BODY = /\b(organi[sz]ation|universit[yé]|institut[eo]?|minist(ry|ère|erio)|foundation|bank|agency|council|committee|commission|department|cent(er|re)|network|association|society|programme|consortium|collaboration|authority|ltd|inc|gmbh|llc)\b/i;
const ACRONYM = /\b(WHO|UNICEF|UNESCO|OECD|FAO|UNDP|IMF)\b/;

/** An author as the old reading took them; one that already says either is returned as it is. */
export function carriedOver(author: Author): Author {
  if (author.organisation !== undefined || author.family !== undefined) return author;
  // An ORCID iD was a person's, whatever words the name had ("John Bank").
  if (!author.orcid && (BODY.test(author.name) || ACRONYM.test(author.name))) return { ...author, organisation: true };
  const words = author.name.trim().split(/\s+/);
  return words.length > 1 ? { ...author, given: words.slice(0, -1).join(" "), family: words.at(-1)! } : { ...author, given: "", family: words[0] ?? "" };
}

const carried = (metadata: Metadata | undefined) => {
  if (!metadata) return { metadata, changed: false };
  const authors = metadata.authors.map(carriedOver);
  const changed = authors.some((a, i) => a !== metadata.authors[i]);
  return { metadata: changed ? { ...metadata, authors } : metadata, changed };
};

/** Rows read in one step: a report's details may hold up to 300 KB three times over (its details, a run's and a correction's), and a step reads at most 16 MiB. */
const ROWS = 5;

export const step = internalMutation({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ changed: v.number(), next: v.union(v.string(), v.null()) }),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("reportDetails").paginate({ cursor, numItems: ROWS });
    let changed = 0;
    for (const row of page.page) {
      const metadata = carried(row.metadata);
      const trying = carried(row.trying);
      const correction = carried(row.correction?.metadata);
      if (!metadata.changed && !trying.changed && !correction.changed) continue;
      await ctx.db.patch("reportDetails", row._id, {
        ...(metadata.changed && { metadata: metadata.metadata }),
        ...(trying.changed && { trying: trying.metadata }),
        ...(correction.changed && row.correction && { correction: { ...row.correction, metadata: correction.metadata! } }),
      });
      changed++;
    }
    return { changed, next: page.isDone ? null : page.continueCursor };
  },
});

export const run = internalAction({
  args: {},
  returns: v.object({ changed: v.number() }),
  handler: async (ctx): Promise<{ changed: number }> => {
    let changed = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: { changed: number; next: string | null } = await ctx.runMutation(internal.migrations.reportAuthorNames.step, { cursor });
      changed += page.changed;
      if (page.next === null) break;
      cursor = page.next;
    }
    // Every live report's saved copies take its authors' names as their citations now read them.
    await ctx.runMutation(internal.reports.saved.followAll, {});
    console.log(JSON.stringify({ event: "report-author-names-migration", changed }));
    return { changed };
  },
});
