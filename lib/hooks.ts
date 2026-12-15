"use client";

import { useCallback } from "react";
import { usePathname } from "next/navigation";
import { format } from "date-fns";
import { getEffectiveSearchId, DEFAULT_FILTERS } from "@/lib/utils";
import { useSearchHistoryStore } from "@/lib/store";
import { DateRange } from "react-day-picker";
import type { SearchField, SearchFilters } from '@/lib/types';

import { useSearchOptional } from './search/context';
import type { SearchParams } from './search/types';

// Custom hook to handle query changes without keyword expansion
// The keyword expansion and setSuggestedQuery is now handled centrally by QuerySyncProvider
export function useQueryChangeHandler(setQuery: (query: string) => void) {
  return (newQuery: string) => {
    setQuery(newQuery);
  };
}

/**
 * Custom hook to get the effective search ID.
 * Combines the store's currentSearchId with route-based fallback.
 * 
 * This is useful when components need the search ID but the store might not be populated yet
 * (e.g., when users land directly on a results page through a URL).
 * 
 * @returns The effective search ID or undefined if not on a results page
 * 
 * @example
 * ```tsx
 * function MyComponent() {
 *   const pathname = usePathname();
 *   const effectiveSearchId = useEffectiveSearchId();
 *   const isOnResultsPage = pathname?.startsWith('/results');
 *   
 *   const keywordPageUrl = isOnResultsPage && effectiveSearchId 
 *     ? `/results/${effectiveSearchId}/keyword-expansion` 
 *     : '/keyword-expansion';
 *   
 *   return <Link href={keywordPageUrl}>Keywords</Link>;
 * }
 * ```
 */
export function useEffectiveSearchId(): string | undefined {
  const pathname = usePathname();
  // A search running away from the results page names itself.
  const search = useSearchOptional();

  return getEffectiveSearchId(pathname, search?.searchId || undefined);
}

/**
 * The current search's form state: from the search provider's address when there is one
 * (it reads nuqs, which needs a Suspense boundary), otherwise from the store.
 */
export function useCurrentSearchFormState() {
  // Every hook runs on every render, whatever the page: a component kept across pages, such
  // as focus mode in the assistant's panel, moves between results pages and the rest. A search
  // provider, on the results page or mounted elsewhere, owns the state; without one, the store.
  const search = useSearchOptional();
  const fromStore = useCurrentSearchFormStateFromStore();
  return search ? formStateOf(search.params) : fromStore;
}

/** A search provider's address state in the form's shape. */
function formStateOf(params: NonNullable<ReturnType<typeof useSearchOptional>>["params"]) {
  const defaultYearRange = DEFAULT_FILTERS.yearRange();
  return {
    currentSearchField: params.field as SearchField,
    currentQuery: params.q,
    currentLanguage: params.lang ?? '',
    dateRange: params.df || params.dt ? {
      from: params.df ? new Date(params.df) : undefined,
      to: params.dt ? new Date(params.dt) : undefined,
    } : DEFAULT_FILTERS.dateRange,
    sortBy: params.sort,
    filterType: params.ft as 'date' | 'year',
    yearRange: params.yf && params.yt
      ? [params.yf, params.yt] as [number, number]
      : defaultYearRange,
    isYearRangeEnabled: !!(params.yf || params.yt),
    yearFromInput: params.yf?.toString() || defaultYearRange[0].toString(),
    yearToInput: params.yt?.toString() || defaultYearRange[1].toString(),
    ratingRange: [params.rmin, params.rmax] as [number, number],
    onlyRatedPapers: params.rated,
    selectedRegions: params.reg,
    selectedCountryFocus: params.focus,
    citesItemId: params.cites,
    citedByItemId: params.citedBy,
    relatedToItemId: params.rel,
    similarTo: params.like,
    reviewFilter: params.review,
    researchAreas: params.area,
    sdgs: params.sdg,
    openAccessOnly: params.oa,
    workTypes: params.type,
    workLanguages: params.wlang,
    institutionTypes: params.itype,
    funders: params.funder,
    authors: params.author,
    journals: params.journal,
    institutions: params.inst,
    studyDesigns: params.design,
    topCitedOnly: params.top10,
    venuesOnly: params.venue,
    minCitations: params.mincite,
    hasAbstract: params.abs,
    includeRetracted: params.retracted,
  };
}

/**
 * Internal hook that uses store-based state (for non-results pages)
 */
function useCurrentSearchFormStateFromStore() {
  const effectiveSearchId = useEffectiveSearchId();
  const { getSearchResult } = useSearchHistoryStore();
  const searchResult = effectiveSearchId ? getSearchResult(effectiveSearchId) : null;
  
  const defaultYearRange = DEFAULT_FILTERS.yearRange();
  
  return {
    currentSearchField: (searchResult?.field || 'title_and_abstract') as SearchField,
    currentQuery: searchResult?.query ?? '',
    currentLanguage: searchResult?.language ?? '',
    dateRange: searchResult?.dateRange || DEFAULT_FILTERS.dateRange,
    sortBy: searchResult?.sortBy || 'relevance_score:desc',
    filterType: (searchResult?.filterType || 'year') as 'date' | 'year',
    yearRange: searchResult?.yearRange || defaultYearRange,
    isYearRangeEnabled: searchResult?.isYearRangeEnabled || false,
    yearFromInput: searchResult?.yearRange?.[0]?.toString() || defaultYearRange[0].toString(),
    yearToInput: searchResult?.yearRange?.[1]?.toString() || defaultYearRange[1].toString(),
    ratingRange: (searchResult?.ratingRange || [0, 5]) as [number, number],
    onlyRatedPapers: searchResult?.onlyRatedPapers || false,
    selectedRegions: searchResult?.selectedRegions || [],
    selectedCountryFocus: searchResult?.selectedCountryFocus || [],
    citesItemId: searchResult?.citesItemId || '',
    citedByItemId: searchResult?.citedByItemId || '',
    relatedToItemId: searchResult?.relatedToItemId || '',
    similarTo: searchResult?.similarTo ?? [],
    reviewFilter: searchResult?.reviewFilter || false,
    researchAreas: searchResult?.researchAreas ?? [],
    sdgs: searchResult?.sdgs ?? [],
    openAccessOnly: searchResult?.openAccessOnly ?? false,
    workTypes: searchResult?.workTypes ?? [],
    workLanguages: searchResult?.workLanguages ?? [],
    institutionTypes: searchResult?.institutionTypes ?? [],
    funders: searchResult?.funders ?? [],
    authors: searchResult?.authors ?? [],
    journals: searchResult?.journals ?? [],
    institutions: searchResult?.institutions ?? [],
    studyDesigns: searchResult?.studyDesigns ?? [],
    topCitedOnly: searchResult?.topCitedOnly ?? false,
    venuesOnly: searchResult?.venuesOnly ?? false,
    minCitations: searchResult?.minCitations ?? null,
    hasAbstract: searchResult?.hasAbstract ?? false,
    includeRetracted: searchResult?.includeRetracted ?? false,
  };
}

/** Updates the search provider's filters in its address. Without a search provider it changes nothing. */
export function useUpdateSearchFilter() {
  // The same hooks on every page, so a component kept across pages keeps its hook order.
  return useUpdateSearchFilterFromUrl();
}

/**
 * Internal hook that uses URL-based state updates
 */
function useUpdateSearchFilterFromUrl() {
  const search = useSearchOptional();
  
  const updateFilter = useCallback((updates: Record<string, unknown>) => {
    // If not inside SearchProvider, do nothing
    if (!search) {
      console.warn('useUpdateSearchFilter called outside of SearchProvider - no-op');
      return;
    }

    const batchUpdates: Partial<SearchParams> = {};
    let shouldResetPage = false;
    const currentYearRange =
      search.params.yf !== null && search.params.yt !== null
        ? ([search.params.yf, search.params.yt] as [number, number])
        : null;

    if ('currentSearchField' in updates || 'field' in updates) {
      batchUpdates.field = (updates.currentSearchField || updates.field) as SearchParams['field'];
    }
    if ('sortBy' in updates) {
      batchUpdates.sort = updates.sortBy as string;
    }
    if ('filterType' in updates) {
      batchUpdates.ft = updates.filterType as SearchParams['ft'];
    }
    if ('yearRange' in updates) {
      const range = updates.yearRange as [number, number] | undefined;
      batchUpdates.yf = range?.[0] ?? null;
      batchUpdates.yt = range?.[1] ?? null;
      batchUpdates.ft = 'year';
      shouldResetPage = true;
    }
    if ('isYearRangeEnabled' in updates) {
      const enabled = Boolean(updates.isYearRangeEnabled);

      if (enabled) {
        const requestedRange =
          (updates.yearRange as [number, number] | undefined) ??
          currentYearRange ??
          DEFAULT_FILTERS.yearRange();

        batchUpdates.yf = requestedRange[0];
        batchUpdates.yt = requestedRange[1];
        batchUpdates.ft = 'year';
        shouldResetPage = true;
      } else {
        // If disabling year range, clear the values
        batchUpdates.yf = null;
        batchUpdates.yt = null;
        batchUpdates.ft = 'year';
        shouldResetPage = true;
      }
    }
    if ('dateRange' in updates) {
      const range = updates.dateRange as DateRange | undefined;
      batchUpdates.df = range?.from ? format(range.from, 'yyyy-MM-dd') : null;
      batchUpdates.dt = range?.to ? format(range.to, 'yyyy-MM-dd') : null;
      batchUpdates.ft = 'date';
      shouldResetPage = true;
    }
    if ('ratingRange' in updates) {
      const range = updates.ratingRange as [number, number] | undefined;
      batchUpdates.rmin = range?.[0] ?? DEFAULT_FILTERS.ratingRange[0];
      batchUpdates.rmax = range?.[1] ?? DEFAULT_FILTERS.ratingRange[1];
      shouldResetPage = true;
    }
    if ('onlyRatedPapers' in updates) {
      batchUpdates.rated = updates.onlyRatedPapers as boolean;
      shouldResetPage = true;
    }
    if ('selectedRegions' in updates) {
      batchUpdates.reg = updates.selectedRegions as string[];
      shouldResetPage = true;
    }
    if ('selectedCountryFocus' in updates) {
      batchUpdates.focus = updates.selectedCountryFocus as string[];
      shouldResetPage = true;
    }
    if ('citesItemId' in updates) {
      batchUpdates.cites = updates.citesItemId as string;
      shouldResetPage = true;
    }
    if ('citedByItemId' in updates) {
      batchUpdates.citedBy = updates.citedByItemId as string;
      shouldResetPage = true;
    }
    if ('similarTo' in updates) {
      batchUpdates.like = updates.similarTo as string[];
    }
    if ('relatedToItemId' in updates) {
      batchUpdates.rel = updates.relatedToItemId as string;
      shouldResetPage = true;
    }
    if ('reviewFilter' in updates) {
      batchUpdates.review = updates.reviewFilter as boolean;
      shouldResetPage = true;
    }
    if ('researchAreas' in updates) {
      batchUpdates.area = updates.researchAreas as string[];
      shouldResetPage = true;
    }
    if ('sdgs' in updates) {
      batchUpdates.sdg = updates.sdgs as string[];
      shouldResetPage = true;
    }
    if ('openAccessOnly' in updates) {
      batchUpdates.oa = updates.openAccessOnly as boolean;
      shouldResetPage = true;
    }
    if ('workTypes' in updates) {
      batchUpdates.type = updates.workTypes as string[];
      shouldResetPage = true;
    }
    if ('workLanguages' in updates) {
      batchUpdates.wlang = updates.workLanguages as string[];
      shouldResetPage = true;
    }
    if ('institutionTypes' in updates) {
      batchUpdates.itype = updates.institutionTypes as string[];
      shouldResetPage = true;
    }
    if ('funders' in updates) {
      batchUpdates.funder = updates.funders as string[];
      shouldResetPage = true;
    }
    if ('authors' in updates) {
      batchUpdates.author = updates.authors as string[];
      shouldResetPage = true;
    }
    if ('journals' in updates) {
      batchUpdates.journal = updates.journals as string[];
      shouldResetPage = true;
    }
    if ('institutions' in updates) {
      batchUpdates.inst = updates.institutions as string[];
      shouldResetPage = true;
    }
    if ('studyDesigns' in updates) {
      batchUpdates.design = updates.studyDesigns as string[];
      shouldResetPage = true;
    }
    if ('topCitedOnly' in updates) {
      batchUpdates.top10 = updates.topCitedOnly as boolean;
      shouldResetPage = true;
    }
    if ('venuesOnly' in updates) {
      batchUpdates.venue = updates.venuesOnly as boolean;
      shouldResetPage = true;
    }
    if ('minCitations' in updates) {
      batchUpdates.mincite = updates.minCitations as number | null;
      shouldResetPage = true;
    }
    if ('hasAbstract' in updates) {
      batchUpdates.abs = updates.hasAbstract as boolean;
      shouldResetPage = true;
    }
    if ('includeRetracted' in updates) {
      batchUpdates.retracted = updates.includeRetracted as boolean;
      shouldResetPage = true;
    }
    if ('language' in updates || 'lang' in updates) {
      batchUpdates.lang = ((updates.language as string | null | undefined) ?? updates.lang ?? null) as string | null;
      shouldResetPage = true;
    }

    if (shouldResetPage) {
      batchUpdates.page = 1;
    }

    if (Object.keys(batchUpdates).length > 0) {
      search.updateParams(batchUpdates);
    }
  }, [search]);
  
  return updateFilter;
}

/**
 * Create a SearchFilters object from current form state with optional overrides
 */
export function useCreateSearchFilters() {
  const {
    currentSearchField,
    dateRange,
    sortBy,
    filterType,
    yearRange,
    isYearRangeEnabled,
    selectedRegions,
    selectedCountryFocus,
    ratingRange,
    onlyRatedPapers,
    citesItemId,
    citedByItemId,
    relatedToItemId,
    similarTo,
    reviewFilter,
    researchAreas,
    sdgs,
    openAccessOnly,
    workTypes,
    workLanguages,
    institutionTypes,
    funders,
    authors,
    journals,
    institutions,
    studyDesigns,
    topCitedOnly,
    venuesOnly,
    minCitations,
    hasAbstract,
    includeRetracted,
  } = useCurrentSearchFormState();

  return (overrides: Partial<SearchFilters> = {}): SearchFilters => ({
    searchField: currentSearchField,
    sortBy: sortBy || 'relevance_score:desc',
    filterType: filterType || 'year',
    dateRange,
    yearRange,
    isYearRangeEnabled,
    ratingRange,
    onlyRatedPapers,
    selectedRegions: selectedRegions || [],
    selectedCountryFocus: selectedCountryFocus || [],
    citesItemId: citesItemId || '',
    citedByItemId: citedByItemId || '',
    relatedToItemId: relatedToItemId || '',
    similarTo: similarTo ?? [],
    reviewFilter: reviewFilter || false,
    researchAreas,
    sdgs,
    openAccessOnly,
    workTypes,
    workLanguages,
    institutionTypes,
    funders,
    authors,
    journals,
    institutions,
    studyDesigns,
    topCitedOnly,
    venuesOnly,
    minCitations,
    hasAbstract,
    includeRetracted,
    ...overrides, // Override any fields passed in
  });
} 
