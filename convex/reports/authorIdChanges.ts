// Which of a report's authors' OpenAlex IDs to look for again, and how. Kept apart from ./authorIds.ts, whose
// functions run with the triggers this registers in (../lib/triggers.ts), so neither module loads the other's.
import type { Change } from "convex-helpers/server/triggers";
import { internal } from "../_generated/api";
import type { DataModel } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { openAlexFetch, OPENALEX_TIMEOUT_MS } from "../../lib/openalex/fetch";
import { openAlexUrl } from "../../lib/openalex/request-url";
import type { Author } from "../../lib/reports/report";

/** The OpenAlex author with this ORCID iD, by their bare ID (A5023888391); null when OpenAlex has none. */
export async function openalexAuthorOf(orcid: string): Promise<string | null> {
  const response = await openAlexFetch(openAlexUrl(`authors/orcid:${orcid}`, { select: "id" }), { timeoutMs: OPENALEX_TIMEOUT_MS });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`OpenAlex author by ORCID ${response.status}`);
  return ((await response.json()) as { id: string }).id.split("/").at(-1) ?? null;
}

const withoutIds = (authors: Author[] | undefined) => JSON.stringify(authors?.map(({ openalexId: _, ...rest }) => rest));

/**
 * Whether a change to a report's authors needs their IDs found again: anything but the IDs changed, or an ID was
 * emptied, as a form holding the authors from before their IDs were found sends. A change that only fills IDs in is
 * the lookup's own write.
 */
export function needsLookup(before: Author[] | undefined, after: Author[] | undefined) {
  if (!after) return false;
  if (withoutIds(before) !== withoutIds(after)) return true;
  return after.some((author, i) => author.openalexId === null && before![i]!.openalexId !== null);
}

/** The authors with the IDs found for their iDs; an author without an iD has none. One whose iD wasn't asked keeps theirs. */
export function withIds(authors: Author[], found: Record<string, string | null>): Author[] {
  return authors.map((author) => {
    const id = !author.orcid ? null : author.orcid in found ? found[author.orcid]! : author.openalexId;
    return id === author.openalexId ? author : { ...author, openalexId: id };
  });
}

/** Registered on `reportDetails` (../lib/triggers.ts). */
export async function lookUpAuthorIds(ctx: MutationCtx, change: Change<DataModel, "reportDetails">) {
  if (!change.newDoc || !needsLookup(change.oldDoc?.metadata?.authors, change.newDoc.metadata?.authors)) return;
  await ctx.scheduler.runAfter(0, internal.reports.authorIds.fill, { reportId: change.newDoc.reportId });
}
