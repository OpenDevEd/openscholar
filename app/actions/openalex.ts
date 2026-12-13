"use server";
import { createSearchParameters } from "@/lib/utils";
import client from "@/lib/openalex";
import type { Works } from "@sickrin/openalex-sdk/dist/src/types/work";
import type { SearchFilters } from "@/lib/types";
import type { QueryErrorDetail } from "@/lib/search/search-error";
import { OQL_FIELD, worksOql } from "@/lib/openalex/oql";
import { fetchOqlWorks } from "@/lib/openalex/oql-works";
import { worksUrl } from "@/lib/openalex/works-url";
import { spendOpenAlexRequests, spendWhile } from "@/lib/openalex/spend-requests";
import { OpenAlexLimitedError } from "@/lib/openalex/limited";
import { fetchWorksPage } from "@/lib/openalex/read-works";
import { chosenSource } from "@/lib/search/active-source";
import { asKeywords, questionAsWords, SEMANTIC_FIELD, SIMILAR_NEEDS_OWN_INDEX, type SearchSource } from "@/lib/search/source";

/**
 * Result of a search action. We return a structured error instead of throwing:
 * thrown error messages are stripped by Next in production builds, so the client
 * could never see the real reason. `status` + `message` travel as plain data and
 * survive serialization. See [[SearchError]] on the client side.
 */
export type SearchActionResult =
  | { ok: true; data: Works }
  | { ok: false; status: number | null; message: string; detail?: QueryErrorDetail };

/**
 * The OpenAlex SDK swallows the response body on failure (it throws a lossy
 * `Error("Error 400: undefined")`), so the only way to recover OpenAlex's real
 * explanation is to re-issue the same query directly and read its JSON `message`.
 * This only runs on the (rare) error path.
 */
async function probeOpenAlexError(
  searchParams: ReturnType<typeof createSearchParameters>
): Promise<{ status: number | null; message: string }> {
  try {
    const res = await fetch(worksUrl({ search: searchParams.search, filter: searchParams.filter, sortBy: searchParams.sortBy }, { per_page: "1" }));
    let message = "";
    try {
      const body = (await res.json()) as { message?: string; error?: string };
      message = body?.message || body?.error || "";
    } catch {
      // Non-JSON body — fall back to a status-based message below.
    }
    return {
      status: res.status,
      message: message || `Search request failed (${res.status})`,
    };
  } catch {
    // Probe itself failed (network) — return an unstructured failure.
    return { status: null, message: "Search request failed" };
  }
}

/** The 429 the search page shows when the caller's requests ran out. */
const LIMITED_RESULT = () => ({ ok: false, status: 429, message: new OpenAlexLimitedError().message }) as const;

/** Counts one OpenAlex request against the caller, or the limit as the 429 the search page shows. */
async function spendOne(): Promise<{ ok: false; status: number; message: string } | null> {
  return (await spendOpenAlexRequests()) ? LIMITED_RESULT() : null;
}

/** Runs one search while its request is counted (spendWhile), and answers the 429 in its place when none were left. */
async function counted(run: () => Promise<SearchActionResult>): Promise<SearchActionResult> {
  const result = await spendWhile(run);
  return "openAlexLimited" in result ? LIMITED_RESULT() : result;
}

async function callOpenAlexSDK(
  asked: string,
  given: SearchFilters
): Promise<SearchActionResult> {
  if (given.similarTo?.length) return { ok: false, status: 400, message: SIMILAR_NEEDS_OWN_INDEX };
  const filters = asKeywords(given);
  const query = given.searchField === SEMANTIC_FIELD ? questionAsWords(asked) : asked;
  const searchParams = createSearchParameters(query, filters);
  if (filters.searchField === OQL_FIELD) {
    return counted(() => fetchOqlWorks(worksOql(query, searchParams.filter ?? {}), {
      perPage: searchParams.perPage,
      sort: filters.sortBy,
    }));
  }
  try {
    return await counted(async () => ({ ok: true, data: (await client.works(searchParams)) as Works }));
  } catch (error) {
    console.error("OpenAlex SDK Error:", error);
    // The probe asks OpenAlex again, so it's counted too.
    const limited = await spendOne();
    if (limited) return limited;
    const { status, message } = await probeOpenAlexError(searchParams);
    return { ok: false, status, message };
  }
}

/** The same search on our index, which the SDK can't reach. */
async function searchOwnIndex(query: string, filters: SearchFilters): Promise<SearchActionResult> {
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
  if (await spendOne()) return first;
  const second = await fetchWorksPage("openscholar", parameters, { page: 2, perPage: searchParams.perPage }, extra);
  return second.ok ? { ...first, data: { ...first.data, results: [...first.data.results, ...second.data.results] } } : first;
}

export async function getSearchResults(
  query: string,
  filters: SearchFilters,
  source?: SearchSource,
): Promise<SearchActionResult> {
  if ((await chosenSource(source)) === "openscholar") return searchOwnIndex(query, filters);
  return callOpenAlexSDK(query, filters);
}
