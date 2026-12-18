"use server";
import { createSearchParameters, doiSearched } from "@/lib/utils";
import { fetchNumberedWorks } from "@/lib/openalex";
import type { Works } from "@sickrin/openalex-sdk/dist/src/types/work";
import type { SearchRequestFilters } from "@/lib/types";
import type { QueryErrorDetail } from "@/lib/search/search-error";
import { OQL_FIELD, worksOql } from "@/lib/openalex/oql";
import { fetchOqlWorks } from "@/lib/openalex/oql-works";
import { spendOpenAlexRequests, spendWhile } from "@/lib/openalex/spend-requests";
import { OpenAlexLimitedError } from "@/lib/openalex/limited";
import { fetchWorksPage } from "@/lib/openalex/read-works";
import { chosenSource } from "@/lib/search/active-source";
import { asKeywords, questionAsWords, SEMANTIC_FIELD, SIMILAR_NEEDS_OWN_INDEX, sourceAskedNext, sourceForFilters, type SearchSource } from "@/lib/search/source";
import { filtersOnOpenAlex } from "@/lib/openalex/paired-ids";

/**
 * Result of a search action. We return a structured error instead of throwing:
 * thrown error messages are stripped by Next in production builds, so the client
 * could never see the real reason. `status` + `message` travel as plain data and
 * survive serialization. See [[SearchError]] on the client side.
 */
export type SearchActionResult =
  | { ok: true; data: Works }
  | { ok: false; status: number | null; message: string; detail?: QueryErrorDetail };

/** The 429 the search page shows when the caller's requests ran out. */
const LIMITED_RESULT = () => ({ ok: false, status: 429, message: new OpenAlexLimitedError().message }) as const;

/** Runs one search while its request is counted (spendWhile), and answers the 429 in its place when none were left. */
async function counted(run: () => Promise<SearchActionResult>): Promise<SearchActionResult> {
  const result = await spendWhile(run);
  return "openAlexLimited" in result ? LIMITED_RESULT() : result;
}

async function callOpenAlexSDK(
  asked: string,
  given: SearchRequestFilters
): Promise<SearchActionResult> {
  if (given.similarTo?.length) return { ok: false, status: 400, message: SIMILAR_NEEDS_OWN_INDEX };
  // Counted from the first request: asking our index for the OpenAlex records of its own is one of them.
  return counted(async () => {
    const filters = asKeywords(await filtersOnOpenAlex(given));
    const query = given.searchField === SEMANTIC_FIELD ? questionAsWords(asked) : asked;
    const searchParams = createSearchParameters(query, filters);
    if (filters.searchField === OQL_FIELD) return fetchOqlWorks(worksOql(query, searchParams.filter ?? {}), { perPage: searchParams.perPage, sort: filters.sortBy });
    return fetchNumberedWorks(searchParams);
  });
}

/** The same search on our index, which the SDK can't reach. */
async function searchOwnIndex(query: string, filters: SearchRequestFilters): Promise<SearchActionResult> {
  const searchParams = createSearchParameters(query, filters);
  if (filters.searchField === OQL_FIELD) {
    return counted(() => fetchOqlWorks(worksOql(query, searchParams.filter ?? {}), { perPage: searchParams.perPage, sort: filters.sortBy }, "openscholar"));
  }
  const parameters = { search: searchParams.search, filter: searchParams.filter as never };
  const extra = { "search.semantic": searchParams.semantic, similar_to: searchParams.similar };
  if (!searchParams.semantic && !searchParams.similar) return counted(() => fetchWorksPage("openscholar", { ...parameters, sortBy: searchParams.sortBy }, { perPage: searchParams.perPage }, extra));
  // These find at most 300, more than a page holds, so all of them are read: they're the whole of what the search found.
  const first = await counted(() => fetchWorksPage("openscholar", parameters, { page: 1, perPage: searchParams.perPage }, extra));
  if (!first.ok || first.data.meta.count <= searchParams.perPage) return first;
  if (await spendOpenAlexRequests()) return first;
  const second = await fetchWorksPage("openscholar", parameters, { page: 2, perPage: searchParams.perPage }, extra);
  return second.ok ? { ...first, data: { ...first.data, results: [...first.data.results, ...second.data.results] } } : first;
}

export async function getSearchResults(
  query: string,
  filters: SearchRequestFilters,
  source?: SearchSource,
): Promise<SearchActionResult> {
  if (sourceForFilters(filters, await chosenSource(source), query) !== "openscholar") return callOpenAlexSDK(query, filters);
  const found = await searchOwnIndex(query, filters);
  // A DOI our index has no paper for is looked for on OpenAlex before the search says there is none.
  return found.ok && sourceAskedNext(found.data.meta.count, "openscholar", !!doiSearched(query, filters)) ? callOpenAlexSDK(query, filters) : found;
}
