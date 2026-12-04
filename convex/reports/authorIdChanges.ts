// Which OpenAlex ID each of a report's authors carries, and when to look one up. Kept apart from ./authorIds.ts, whose
// functions run with the trigger this registers (../lib/triggers.ts), so neither module loads the other's.
import type { Trigger } from "convex-helpers/server/triggers";
import type { Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { DataModel } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { openAlexFetch, OPENALEX_TIMEOUT_MS } from "../../lib/openalex/fetch";
import { openAlexUrl } from "../../lib/openalex/request-url";
import type { Author } from "../../lib/reports/report";
import type { authorIdValidator } from "./validators";

export type AuthorIds = Array<Infer<typeof authorIdValidator>>;

/** The OpenAlex author with this ORCID iD, by their bare ID (A5023888391); null when OpenAlex has none. */
export async function openalexAuthorOf(orcid: string): Promise<string | null> {
  const response = await openAlexFetch(openAlexUrl(`authors/orcid:${orcid}`, { select: "id" }), { timeoutMs: OPENALEX_TIMEOUT_MS });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`OpenAlex author by ORCID ${response.status}`);
  return ((await response.json()) as { id: string }).id.split("/").at(-1) ?? null;
}

/**
 * A report's authors with the IDs OpenAlex gave for their iDs (`ids`), whatever ID a write sent: a form holding the
 * authors from before an ID was found, or from before an author's iD changed, sends the wrong one. An author without
 * an iD has none. `ask` is whether an iD new to the report has yet to be asked; one the authors had before was asked
 * then, and one OpenAlex couldn't answer for is asked again by the lookup itself.
 */
export function keptIds(ids: AuthorIds, before: Author[] | undefined, after: Author[]): { authors: Author[]; ask: boolean } {
  const known = new Map(ids.map(({ orcid, openalexId }) => [orcid, openalexId]));
  const had = new Set(before?.map((author) => author.orcid));
  const authors = after.map((author) => {
    const id = (author.orcid && known.get(author.orcid)) || null;
    return id === author.openalexId ? author : { ...author, openalexId: id };
  });
  return { authors, ask: after.some((author) => author.orcid && !known.has(author.orcid) && !had.has(author.orcid)) };
}

/**
 * Registered on `reportDetails`: every write of a report's authors carries the IDs kept for them. The correction is
 * written under the triggers (`innerDb`), so it doesn't come back here.
 */
export const keepAuthorIds: Trigger<MutationCtx, DataModel, "reportDetails"> = async (ctx, change) => {
  const details = change.newDoc;
  if (!details?.metadata) return;
  const { authors, ask } = keptIds(details.authorIds ?? [], change.oldDoc?.metadata?.authors, details.metadata.authors);
  if (authors.some((author, i) => author !== details.metadata!.authors[i])) await ctx.innerDb.patch(change.id, { metadata: { ...details.metadata, authors } });
  if (ask) await ctx.scheduler.runAfter(0, internal.reports.authorIds.fill, { reportId: details.reportId });
};
