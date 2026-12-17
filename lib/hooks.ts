"use client";

import { createContext, useCallback, useContext, useMemo } from "react";
import type { DateRange } from "react-day-picker";
import { calendarDay } from "./calendar-day";
import { buildShareableUrl, paramsToFilters } from "./search-params";
import type { SearchContextValue, SearchParams } from "./search/types";
import { DEFAULT_FILTERS } from "./utils";
import { useWorkspaceRouter } from "./workspaces/href";

// Both a new search from a paper and a change to the sidebar use these address fields.
const recordParams = {
  selectedRegions: "reg",
  researchAreas: "area",
  authors: "author",
  journals: "journal",
  institutions: "inst",
} as const;
type RecordField = keyof typeof recordParams;
const recordFields = Object.keys(recordParams) as RecordField[];

// Build the form once per search provider, so each name, country and filter
// can read it without subscribing to changes in the whole search history.
export function useSearchForm(params: SearchParams, updateParams: SearchContextValue["updateParams"]) {
  const updateFilter = useCallback((updates: Record<string, unknown>) => {
    const batchUpdates: Partial<SearchParams> = {};
    let shouldResetPage = false;
    const currentYearRange =
      params.yf !== null && params.yt !== null
        ? ([params.yf, params.yt] as [number, number])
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
      batchUpdates.df = range?.from ? calendarDay(range.from) : null;
      batchUpdates.dt = range?.to ? calendarDay(range.to) : null;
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
    for (const field of recordFields) {
      if (field in updates) {
        batchUpdates[recordParams[field]] = updates[field] as string[];
        shouldResetPage = true;
      }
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
    if ('doiPrefix' in updates) {
      batchUpdates.doi = updates.doiPrefix as string | null;
      shouldResetPage = true;
    }
    if ('indexedFrom' in updates) {
      batchUpdates.xf = updates.indexedFrom as string | null;
      shouldResetPage = true;
    }
    if ('indexedTo' in updates) {
      batchUpdates.xt = updates.indexedTo as string | null;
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
      updateParams(batchUpdates);
    }
  }, [params, updateParams]);

  return useMemo(() => {
    const defaults = DEFAULT_FILTERS.yearRange();
    const { searchField, ...values } = paramsToFilters(params);
    const yearRange = values.yearRange ?? defaults;
    return {
      updateFilter,
      state: {
        ...values,
        yearRange,
        currentSearchField: searchField,
        currentQuery: params.q,
        currentLanguage: params.lang ?? "",
        yearFromInput: params.yf?.toString() || defaults[0].toString(),
        yearToInput: params.yt?.toString() || defaults[1].toString(),
      },
      filters: { searchField, ...values, yearRange },
    };
  }, [params, updateFilter]);
}

export const SearchFormContext = createContext<ReturnType<typeof useSearchForm> | null>(null);

function useForm() {
  const form = useContext(SearchFormContext);
  if (!form) throw new Error("Search controls need a SearchProvider");
  return form;
}

export const useCurrentSearchFormState = () => useForm().state;
export const useUpdateSearchFilter = () => useForm().updateFilter;
export const useSearchFilters = () => useForm().filters;

export type FilterValue = { value: string; name: string };

/** Narrow the page's search, or start one from a library, a paper or a chat. */
export function useRecordFilter(field: RecordField, remember?: (names: Record<string, string>) => void) {
  const router = useWorkspaceRouter();
  // The assistant's focus view can move between pages and has no form of its own.
  const form = useContext(SearchFormContext);
  const selected = form?.state[field] ?? [];
  const toggle = ({ value, name }: FilterValue) => {
    if (form && selected.includes(value)) {
      return form.updateFilter({ [field]: selected.filter((one) => one !== value) });
    }
    remember?.({ [value]: name });
    if (form) form.updateFilter({ [field]: [...selected, value] });
    else router.push(buildShareableUrl("", { [recordParams[field]]: [value] }));
  };
  return { selected, toggle, canFilter: form !== null };
}
