"use server";
import { z } from "zod";
import { readOpenAlexWorks } from "@/lib/openalex/read-works";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";
import { activeSearchSource } from "@/lib/search/active-source";
import { isOwnId, paperSources, type SearchSource } from "@/lib/search/source";
import type { PaperResult } from "@/lib/types";
import { PAPERS_KEPT, LISTS_KEPT } from "@/convex/research/overviewValidators";

/**
 * The whole OpenAlex records of the papers an AI overview cites (#967), by their IDs, in that order, for focus mode
 * to open with everything a result card shows. One request, counted against the person's OpenAlex allowance.
 */
export async function readCitedPapers(ids: string[]) {
  const valid = z.array(z.string().regex(/^(?:W|OS)\d+$/)).min(1).max(PAPERS_KEPT * LISTS_KEPT).parse(ids);
  const source = valid.some(isOwnId) ? "openscholar" : await activeSearchSource();
  const limited = await spendOpenAlexRequests();
  if (limited) return limited;
  const read = async (asked: string[], from: SearchSource) =>
    (await readOpenAlexWorks({ filter: { openalex: asked.join("|") }, perPage: asked.length, cursor: "*" }, from)).results.map((work) => [work.id.split("/").at(-1)!, work as unknown as PaperResult] as const);
  const byId = new Map(await read(valid, source));
  // A paper the source lacks is read from the next one a paper is read from by its ID, as its page is: an overview of
  // a search that ran on OpenAlex cites papers our index may not hold yet.
  const missing = valid.filter((id) => !byId.has(id));
  const next = missing.length ? paperSources(missing[0]!, source)[1] : undefined;
  if (next) for (const [id, paper] of await read(missing, next)) byId.set(id, paper);
  return valid.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
}
