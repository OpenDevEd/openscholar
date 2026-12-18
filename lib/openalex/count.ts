import { createSearchParameters, doiSearched } from "@/lib/utils";
import type { SearchFilters, SearchRequestFilters } from "@/lib/types";
import { OQL_FIELD, worksOql } from "./oql";
import { OPENALEX_SEARCH_GET, OPENALEX_TIMEOUT_MS, openAlexFetch } from "./fetch";
import { fetchOqlWorks } from "./oql-works";
import { openAlexUrl } from "./request-url";
import { worksUrl } from "./works-url";
import type { OpenAlexWorksQuery } from "./search-params";
import { fetchWorksPage } from "./read-works";
import { asKeywords, questionAsWords, SEMANTIC_FIELD, SIMILAR_NEEDS_OWN_INDEX, sourceAskedNext, sourceForFilters, type SearchSource } from "../search/source";
import { filtersOnOpenAlex, requestOnOpenAlex } from "./paired-ids";

/** Count the same matches as the results page, asking for one ID and no paper details. */
const countView = { perPage: 1, select: "id" };
const countParameters = { "per-page": String(countView.perPage), select: countView.select };

async function oqlCount(oql: string, source: SearchSource = "openalex") {
  const result = await fetchOqlWorks(oql, countView, source);
  if (!result.ok) throw new Error(`OpenAlex API error: ${result.message}`);
  return { count: result.data.meta.count };
}

async function openAlexCount(url: () => URL, options: Parameters<typeof openAlexFetch>[1]) {
  try {
    const response = await openAlexFetch(url(), options);
    if (!response.ok) throw new Error(`Error ${response.status}: ${response.statusText}`);
    const body = (await response.json()) as { meta: { count: number } };
    return { count: body.meta.count };
  } catch (error) {
    throw new Error(`OpenAlex API error: ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}

export async function fetchOpenAlexCount(
  query: string,
  filters: SearchFilters | SearchRequestFilters,
  active: SearchSource = "openalex",
): Promise<{ count: number }> {
  const source = sourceForFilters(filters, active, query);
  if (source === "openalex" && filters.similarTo?.length) throw new Error(`OpenAlex API error: ${SIMILAR_NEEDS_OWN_INDEX}`);
  const words = source === "openalex" && filters.searchField === SEMANTIC_FIELD ? questionAsWords(query) : query;
  const params = createSearchParameters(words, source === "openalex" ? asKeywords(await filtersOnOpenAlex(filters)) : filters);
  if (filters.searchField === OQL_FIELD) return oqlCount(worksOql(query, params.filter ?? {}), source);
  if (source === "openscholar") {
    // Without its sort: a count has no order, and our index refuses a relevance sort where no text is searched.
    const result = await fetchWorksPage(source, { search: params.search, filter: params.filter }, countView, {
      select: countView.select,
      "search.semantic": params.semantic,
      similar_to: params.similar,
    });
    if (!result.ok) throw new Error(`Search error: ${result.message}`);
    // Counted where the search itself then looks.
    const next = sourceAskedNext(result.data.meta.count, source, !!doiSearched(query, filters));
    return next ? fetchOpenAlexCount(query, filters, next) : { count: result.data.meta.count };
  }
  return openAlexCount(() => worksUrl(params, { ...countParameters, cursor: "*" }), OPENALEX_SEARCH_GET);
}

/**
 * How many works a stored OpenAlex request finds, asked as stored, as a library source imports it: with OpenAlex's
 * record for each of our index's it names.
 */
async function fetchOpenAlexQueryCount(
  stored: OpenAlexWorksQuery,
): Promise<{ count: number }> {
  const query = await requestOnOpenAlex(stored);
  if (query.oql) return oqlCount(query.oql);
  return openAlexCount(
    () => openAlexUrl("works", { filter: query.filter || undefined, search: query.search || undefined, ...countParameters }),
    { timeoutMs: OPENALEX_TIMEOUT_MS },
  );
}

/**
 * How far apart a list's counts are asked for: OpenAlex refuses searches with more than 5
 * boolean operators that arrive together. Measured on 2026-10-05, five counts of one were
 * refused 3 times in 5 at once and 1 time in 15 at 0.1 s apart, which the retry takes up.
 * Counts overlap, so each has a timeout: a list never waits on OpenAlex for longer than one.
 */
const COUNT_GAP_MS = 100;

/** Counts for several stored requests; a count that fails is null so the others still show. */
export async function fetchOpenAlexQueryCounts(
  queries: readonly OpenAlexWorksQuery[],
): Promise<(number | null)[]> {
  return Promise.all(
    queries.map(async (query, i) => {
      await new Promise((resolve) => setTimeout(resolve, i * COUNT_GAP_MS));
      try {
        return (await fetchOpenAlexQueryCount(query)).count;
      } catch (error) {
        console.warn("OpenAlex count failed:", error instanceof Error ? error.message : error);
        return null;
      }
    }),
  );
}
