"use server";

import { fetchOpenAlexCount, fetchOpenAlexQueryCounts } from "@/lib/openalex/count";
import type { OpenAlexWorksQuery } from "@/lib/openalex/search-params";
import type { SearchRequestFilters } from "@/lib/types";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";
import type { OpenAlexLimited } from "@/lib/openalex/limited";
import { chosenSource } from "@/lib/search/active-source";
import type { SearchSource } from "@/lib/search/source";

/**
 * Server-side wrapper around `fetchOpenAlexCount`. Exists as a Server
 * Action so the polite-pool mailto header stays on the server and the
 * SDK's retry config isn't shipped to the client.
 */
export async function searchOpenAlexCount(
  query: string,
  filters: SearchRequestFilters,
  source?: SearchSource,
): Promise<{ count: number } | OpenAlexLimited> {
  return (await spendOpenAlexRequests()) ?? (await fetchOpenAlexCount(query, filters, await chosenSource(source)));
}

/** Counts of a community's approved source queries, in one call. These are what it imports from OpenAlex, so OpenAlex counts them. */
export async function countOpenAlexQueries(
  queries: OpenAlexWorksQuery[],
): Promise<(number | null)[] | OpenAlexLimited> {
  const counted = queries.slice(0, 100);
  return (await spendOpenAlexRequests(counted.length)) ?? (await fetchOpenAlexQueryCounts(counted));
}
