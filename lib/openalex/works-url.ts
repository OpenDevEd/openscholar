import { buildUrl } from "@sickrin/openalex-sdk/dist/src/utils/helpers";
import type { SearchParameters } from "@sickrin/openalex-sdk/dist/src/types/work";
import { UNSERVED_FILTERS, type SearchSource } from "../search/source";
import { searchUrl } from "./request-url";

const encoded = (value: unknown): unknown =>
  typeof value === "string" ? encodeURIComponent(value)
  : Array.isArray(value) ? value.map(encoded)
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, encoded(inner)]))
  : value;

/**
 * Search parameters with the search text and filter values URL-encoded. The SDK pastes
 * them into its URLs as they are, so a search for "C#" or "R&D" would cut the URL short
 * and drop the key with it. OpenAlex decodes them before reading the filter.
 */
export function withEncodedValues<T extends { search?: string; filter?: object }>(parameters: T): T {
  return { ...parameters, search: encoded(parameters.search), filter: encoded(parameters.filter) } as T;
}

/** A works search URL with OpenScholar's key, from the SDK's search parameters. */
export function worksUrl(parameters: SearchParameters, extra: Record<string, string | undefined> = {}, source: SearchSource = "openalex") {
  const { search, searchField, filter: asked, groupBy, sortBy } = withEncodedValues(parameters);
  // Without the filters this source can't serve (UNSERVED_FILTERS), which would fail the whole search.
  const unserved = new Set(UNSERVED_FILTERS[source].map((unservedFilter) => unservedFilter.key));
  const filter = asked && (Object.fromEntries(Object.entries(asked).filter(([key]) => !unserved.has(key))) as typeof asked);
  return searchUrl(source, buildUrl("", "works", search, searchField, filter, groupBy, sortBy), extra);
}
