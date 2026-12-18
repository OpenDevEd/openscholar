/**
 * Pure projection from a stored `SearchResult` history entry to the
 * `SearchFilters` shape consumed by `createSearchParameters`.
 *
 * Lives in its own file (rather than alongside `fetchOpenAlexCount`)
 * because the count helper imports the OpenAlex SDK (which depends on
 * Node's `fs`) and cannot be pulled into a client bundle. This
 * mapper is client-safe — called from `useHistoryCount` to build the
 * server-action payload.
 */
import { publicationRange } from "@/lib/search-params/dates";
import { dateRangeDays } from "@/lib/calendar-day";
import type { SearchRequestFilters, SearchResult } from "@/lib/types";

export function toSearchFilters(entry: SearchResult): SearchRequestFilters {
  const { dateRange, yearRange } = publicationRange(entry);
  return {
    searchField: entry.field,
    sortBy: entry.sortBy ?? "relevance_score:desc",
    filterType: entry.filterType ?? "year",
    yearRange,
    isYearRangeEnabled: !!yearRange,
    dateRange: dateRange && dateRangeDays(dateRange),
    ratingRange: entry.ratingRange,
    onlyRatedPapers: entry.onlyRatedPapers,
    selectedRegions: entry.selectedRegions ?? [],
    selectedCountryFocus: entry.selectedCountryFocus ?? [],
    citesItemId: entry.citesItemId ?? "",
    citedByItemId: entry.citedByItemId ?? "",
    relatedToItemId: entry.relatedToItemId ?? "",
    similarTo: entry.similarTo ?? [],
    reviewFilter: entry.reviewFilter ?? false,
    researchAreas: entry.researchAreas ?? [],
    sdgs: entry.sdgs ?? [],
    openAccessOnly: entry.openAccessOnly ?? false,
    workTypes: entry.workTypes ?? [],
    workLanguages: entry.workLanguages ?? [],
    institutionTypes: entry.institutionTypes ?? [],
    funders: entry.funders ?? [],
    authors: entry.authors ?? [],
    journals: entry.journals ?? [],
    institutions: entry.institutions ?? [],
    studyDesigns: entry.studyDesigns ?? [],
    topCitedOnly: entry.topCitedOnly ?? false,
    venuesOnly: entry.venuesOnly ?? false,
    minCitations: entry.minCitations ?? null,
    doiPrefix: entry.doiPrefix ?? null,
    indexedFrom: entry.indexedFrom ?? null,
    indexedTo: entry.indexedTo ?? null,
    hasAbstract: entry.hasAbstract ?? false,
    includeRetracted: entry.includeRetracted ?? false,
  };
}
