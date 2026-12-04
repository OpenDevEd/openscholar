'use client';

/**
 * SearchProvider - Single Source of Truth for Search State
 * 
 * This provider:
 * 1. Reads account records for signed-in searches and URL params for local searches
 * 2. Provides a single SWR instance for data fetching
 * 3. Shares search state with all child components via context
 * 
 * SWR handles result fetching and caching.
 */

import { createContext, useContext, useMemo, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { getEffectiveSearchId } from '../utils';
import { useQueryStates } from 'nuqs';
import { format, parseISO } from 'date-fns';
import useSWR from 'swr';
import { useTranslations } from 'next-intl';
import { useAppToast } from '@/lib/toast';

import { searchParamsParsers, DEFAULT_SEARCH_PARAMS } from '../search-params/parsers';
import { buildShareableUrl, effectiveSort } from '../search-params';
import { sanitizeSelection } from '../search-params/sanitize';
import type { SearchWithFiltersParams } from '../search-utils';
import { getSearchResultsWithFilters } from './search-results';
import { paramsAsRun, SEMANTIC_FIELD, type SearchSource } from './source';
import { useSearchSource } from './use-search-source';
import { SearchError, rejectedQuery } from './search-error';
import { PassNotEarned } from '@/lib/visitor-pass';
import { OQL_FIELD } from '../openalex/oql';
import { buildOpenAlexWorksQuery } from '../openalex/works-query';
import { useSearchHistoryStore, useKeywordExpansionStore } from '../store';
import { ResearchContext } from '../research/binding';
import { paramsToSearchResult, searchResultToParams } from '../search-params/converters';
import { browserExpand, validateAndExpandKeywordsSilently } from '../keyword-validation-browser';
import { useQueryShortcuts, useSearchAccess } from '../research/reads';
import type { SearchFilters, SearchField, PaperResult } from '../types';
import type { SearchContextValue, SearchParams, SetQueryOptions } from './types';
import {
  SEARCH_EVENT_SCHEMA_VERSION,
  SEARCH_FETCH_PARAM_KEYS,
  buildSearchFilterSnapshot,
  captureSearchExecuted,
  captureSearchFailed,
  captureSearchSucceeded,
  createSearchRequestId,
  deriveSearchTrigger,
  getChangedParamKeys,
  type SearchBaseEventPayload,
  type SearchParamKey,
} from '../posthog-search';

// Create context with undefined default (must be used within provider)
const SearchContext = createContext<SearchContextValue | undefined>(undefined);

/**
 * Runs the search away from the results page: the caller owns the id and the
 * params that the URL would otherwise hold.
 */
interface LocalSearchState {
  searchId: string;
  params: SearchParams;
  onParamsChange: (updates: Partial<SearchParams>) => void;
  /** Filters for a search not made yet, as on the home page: nothing is fetched. */
  idle?: boolean;
}

interface SearchProviderProps {
  local?: LocalSearchState;
  /** Fetches nothing while true: a results page that hasn't yet learned which search it shows (search-frame.tsx). */
  idle?: boolean;
  children: ReactNode;
}

const SEARCH_FETCH_PARAM_KEY_SET = new Set<SearchParamKey>(SEARCH_FETCH_PARAM_KEYS);

/** Where a history entry keeps the search it showed, in `history.state`. */
const ENTRY_SEARCH = 'openScholarSearch';
/** What an entry keeps: the search's parameters and how many works it found. */
type KeptSearch = SearchParams & { count: number };

/** Whether the address is this search's results page, with or without a trailing slash. */
const onSearchRoute = (searchId: string) => getEffectiveSearchId(window.location.pathname) === searchId;

/** The tab's storage, which lasts as long as its Back and Forward list; a browser may refuse it. */
function tabStorage<T>(use: (storage: Storage) => T): T | null {
  try {
    return use(window.sessionStorage);
  } catch {
    return null;
  }
}

// Module-level cache for params snapshots (avoids ref access during render)
const paramsSnapshotByKey = new Map<string, SearchParams>();

function parseSearchErrorType(message: string): string {
  const statusMatch = message.match(/\b(\d{3})\b/);
  if (statusMatch) {
    const status = statusMatch[1];
    return status.startsWith('4') ? 'http_4xx' : status.startsWith('5') ? 'http_5xx' : `http_${status}`;
  }

  if (/network|failed to fetch|timeout/i.test(message)) {
    return 'network';
  }

  return 'unknown';
}

function cloneSearchParams(params: SearchParams): SearchParams {
  return {
    ...params,
    reg: [...params.reg],
    focus: [...params.focus],
    area: [...params.area],
    sdg: [...params.sdg],
    type: [...params.type],
    wlang: [...params.wlang],
    itype: [...params.itype],
    funder: [...params.funder],
    author: [...params.author],
    journal: [...params.journal],
    inst: [...params.inst],
    design: [...params.design],
  };
}

/**
 * SearchProvider - Wrap your results pages with this
 */
export function SearchProvider({ children, local, idle: waiting = false }: SearchProviderProps) {
  const toast = useAppToast();
  const tValidation = useTranslations("validation");
  const source = useSearchSource();
  const searchId = getEffectiveSearchId(usePathname(), local?.searchId) ?? '';
  // A boolean for the context: the object a dialog passes is new on each of its renders.
  const inPlace = local !== undefined;
  
  const account = useContext(ResearchContext);
  // The ID a link to it carries (#653): its document's, which a guest's page already goes by.
  const access = useSearchAccess(account && !local && searchId ? searchId : undefined);
  const shareId = access?.guest ? searchId : access?.shareId;
  const [routeUrlParams, setRouteUrlParams] = useQueryStates(searchParamsParsers, {
    history: 'push',
    shallow: false,
  });
  // An OQL query can outgrow a URL, so an OQL search keeps it only in its history entry.
  const storedSearch = useSearchHistoryStore(
    (state) => state.searchHistory.find((entry) => entry.id === searchId),
  );
  const storedQuery = storedSearch?.query ?? '';
  const savedParams = useMemo(() => account && storedSearch ? { ...DEFAULT_SEARCH_PARAMS, ...searchResultToParams(storedSearch), q: storedQuery } : null, [account, storedSearch, storedQuery, routeUrlParams.field, routeUrlParams.like]);
  const routeIsOql = (savedParams ?? routeUrlParams).field === OQL_FIELD;
  const routeSearchParams = useMemo(
    () => savedParams ?? (routeIsOql ? { ...routeUrlParams, q: storedQuery } : routeUrlParams),
    [savedParams, routeIsOql, routeUrlParams, storedQuery],
  );
  const urlParams = local ? local.params : routeSearchParams;
  const onLocalParamsChange = local?.onParamsChange;

  // Back and Forward. The address cannot say what a history entry showed: an OQL query is not in
  // it, an account's page shows the saved search and not the address, and a search opened from the
  // history list has a bare address. So each entry keeps the search it showed, in the browser's
  // own history state, written as a change leaves it and read when Back or Forward lands on it.
  // The newest entry is never left by a change, and Next rewrites the state of the entry it is
  // on, so its search is kept in the tab's storage when Back leaves it. An entry with neither
  // changes nothing.
  const newestKey = `${ENTRY_SEARCH}:newest:${searchId}`;
  const shownNow = useCallback((): KeptSearch | null => {
    if (local || !searchId || !onSearchRoute(searchId)) return null;
    const saved = useSearchHistoryStore.getState().getSearchResult(searchId);
    return saved ? { ...DEFAULT_SEARCH_PARAMS, ...searchResultToParams(saved), q: saved.query, count: saved.count } : null;
  }, [local, searchId]);
  const keepInEntry = useCallback(() => {
    const shown = shownNow();
    if (!shown) return;
    tabStorage((storage) => storage.removeItem(newestKey));
    // Once per entry: several changes can share one new entry (a slider being dragged), and by the
    // second the saved search is already ahead of what this entry showed.
    if (window.history.state?.[ENTRY_SEARCH]) return;
    // The browser's own method, not `history.replaceState`: nuqs and Next both wrap that one, and
    // nuqs drops its pending address update when anything else calls it. The address is not changed.
    History.prototype.replaceState.call(window.history, { ...window.history.state, [ENTRY_SEARCH]: shown }, '');
  }, [shownNow, newestKey]);
  useEffect(() => {
    if (local || !searchId) return;
    const takeEntry = (event: PopStateEvent) => {
      if (!onSearchRoute(searchId)) return;
      // Still the search of the entry just left: the saved search has not changed yet.
      const leaving = shownNow();
      const newest = tabStorage((storage) => {
        if (leaving && !storage.getItem(newestKey)) storage.setItem(newestKey, JSON.stringify(leaving));
        return JSON.parse(storage.getItem(newestKey) ?? 'null') as KeptSearch | null;
      });
      const entry = (event.state as { [ENTRY_SEARCH]?: KeptSearch } | null)?.[ENTRY_SEARCH];
      const kept = entry ?? newest;
      if (!kept) return;
      const { count, ...params } = kept;
      // The count goes back too: results still in the cache are not fetched again, so nothing else would set it.
      useSearchHistoryStore.getState().updateSearchResult(searchId, { ...paramsToSearchResult({ ...DEFAULT_SEARCH_PARAMS, ...params }), count });
      // Back on the newest entry, its kept copy is spent: what changes it from here without a new entry (the assistant,
      // another tab) is kept afresh when Back next leaves it, instead of the next Forward putting back this older copy.
      if (!entry) tabStorage((storage) => storage.removeItem(newestKey));
    };
    window.addEventListener('popstate', takeEntry);
    return () => window.removeEventListener('popstate', takeEntry);
  }, [local, searchId, shownNow, newestKey]);
  const setUrlParams = useCallback(
    (updates: Partial<SearchParams>, options?: { scroll?: boolean }) => {
      const fromOql = (local ? local.params.field : routeSearchParams.field) === OQL_FIELD;
      const toOql = (updates.field ?? (local ? local.params.field : routeSearchParams.field)) === OQL_FIELD;
      // Switching between keywords and OQL without a query starts an empty one,
      // since neither reads the other. The old query stays in the query history.
      const switching = toOql !== fromOql;
      if (onLocalParamsChange) {
        return onLocalParamsChange(switching && updates.q === undefined ? { ...updates, q: '' } : updates);
      }
      // The entry this change leaves keeps the search as it was.
      keepInEntry();
      if (switching && updates.q === undefined && searchId) {
        useSearchHistoryStore.getState().updateSearchResult(searchId, { query: '' });
      }
      const q = toOql ? '' : updates.q ?? (switching ? '' : undefined);
      void setRouteUrlParams(
        { ...updates, ...(q === undefined ? {} : { q }) } as Parameters<typeof setRouteUrlParams>[0],
        options,
      );
    },
    [onLocalParamsChange, setRouteUrlParams, routeSearchParams.field, local, searchId, keepInEntry],
  );

  const currentParams = urlParams as SearchParams;
  const previousTrackedParamsRef = useRef<SearchParams | null>(null);
  
  // Get store methods for updating history entry
  const updateSearchResult = useSearchHistoryStore((state) => state.updateSearchResult);
  const getSearchResult = useSearchHistoryStore((state) => state.getSearchResult);
  const addQueryToHistory = useSearchHistoryStore((state) => state.addQueryToHistory);
  
  // Get expandQuery function for keyword expansion in shareable links
  const expandQuery = useKeywordExpansionStore((state) => state.expandQuery);
  // An account's shortcuts are read by name: the ones this search's query names, while it's open.
  const shortcutsRead = useQueryShortcuts(routeUrlParams.q, local?.params.q, storedQuery);
  
  // Helper to sync filter changes to store for history persistence
  // This ensures that when users change filters, the changes persist when navigating
  // between history entries. Each setter updates both URL (nuqs) and store (Zustand).
  const syncToStore = useCallback((storeUpdates: Record<string, unknown>) => {
    if (searchId) {
      updateSearchResult(searchId, storeUpdates);
    }
  }, [searchId, updateSearchResult]);
  
  // Create stable params object for debouncing
  // We serialize to string first to get stable reference
  const paramsKey = useMemo(() => {
    const key = JSON.stringify({
      q: urlParams.q,
      field: urlParams.field,
      sort: urlParams.sort,
      yf: urlParams.yf,
      yt: urlParams.yt,
      df: urlParams.df,
      dt: urlParams.dt,
      ft: urlParams.ft,
      reg: urlParams.reg,
      focus: urlParams.focus,
      cites: urlParams.cites,
      citedBy: urlParams.citedBy,
      rel: urlParams.rel,
      like: urlParams.like,
      review: urlParams.review,
      area: urlParams.area,
      sdg: urlParams.sdg,
      oa: urlParams.oa,
      type: urlParams.type,
      wlang: urlParams.wlang,
      itype: urlParams.itype,
      funder: urlParams.funder,
      author: urlParams.author,
      journal: urlParams.journal,
      inst: urlParams.inst,
      design: urlParams.design,
      top10: urlParams.top10,
      venue: urlParams.venue,
      mincite: urlParams.mincite,
      abs: urlParams.abs,
      retracted: urlParams.retracted,
    });

    paramsSnapshotByKey.set(key, cloneSearchParams(currentParams));

    if (paramsSnapshotByKey.size > 40) {
      const oldestKey = paramsSnapshotByKey.keys().next().value;
      if (oldestKey) {
        paramsSnapshotByKey.delete(oldestKey);
      }
    }

    return key;
  }, [
    currentParams,
    urlParams.q,
    urlParams.field,
    urlParams.sort,
    urlParams.yf,
    urlParams.yt,
    urlParams.df,
    urlParams.dt,
    urlParams.ft,
    urlParams.reg,
    urlParams.focus,
    urlParams.cites,
    urlParams.citedBy,
    urlParams.rel,
    urlParams.like,
    urlParams.review,
    urlParams.area,
    urlParams.sdg,
    urlParams.oa,
    urlParams.type,
    urlParams.wlang,
    urlParams.itype,
    urlParams.funder,
    urlParams.author,
    urlParams.journal,
    urlParams.inst,
    urlParams.design,
    urlParams.top10,
    urlParams.venue,
    urlParams.mincite,
    urlParams.abs,
    urlParams.retracted,
    urlParams.page,
    urlParams.rmin,
    urlParams.rmax,
    urlParams.rated,
    urlParams.lang,
  ]);
  
  // Build SWR key - null means don't fetch
  const idle = local?.idle === true || waiting;
  const swrKey = useMemo(() => {
    if (!paramsKey || idle) return null;
    
    return ['search', paramsKey, source] as const;
  }, [paramsKey, source, idle]);
  
  // Single SWR fetcher - all data comes from the key
  const fetcher = useCallback(async ([, paramsJson, searched]: readonly [string, string, SearchSource]) => {
    const parsedParams = JSON.parse(paramsJson) as Partial<SearchParams>;
    const snapshotParams = paramsSnapshotByKey.get(paramsJson);
    const saved: SearchParams = snapshotParams
      ? cloneSearchParams(snapshotParams)
      : {
          ...DEFAULT_SEARCH_PARAMS,
          ...parsedParams,
          reg: parsedParams.reg ? [...parsedParams.reg] : [],
          focus: parsedParams.focus ? [...parsedParams.focus] : [],
          area: parsedParams.area ? [...parsedParams.area] : [],
          sdg: parsedParams.sdg ? [...parsedParams.sdg] : [],
          type: parsedParams.type ? [...parsedParams.type] : [],
          wlang: parsedParams.wlang ? [...parsedParams.wlang] : [],
          itype: parsedParams.itype ? [...parsedParams.itype] : [],
          funder: parsedParams.funder ? [...parsedParams.funder] : [],
          author: parsedParams.author ? [...parsedParams.author] : [],
          journal: parsedParams.journal ? [...parsedParams.journal] : [],
          inst: parsedParams.inst ? [...parsedParams.inst] : [],
          design: parsedParams.design ? [...parsedParams.design] : [],
          page: DEFAULT_SEARCH_PARAMS.page,
          rmin: DEFAULT_SEARCH_PARAMS.rmin,
          rmax: DEFAULT_SEARCH_PARAMS.rmax,
          rated: DEFAULT_SEARCH_PARAMS.rated,
          lang: DEFAULT_SEARCH_PARAMS.lang,
        };
    const params = paramsAsRun(saved, searched);

    const previousParams = previousTrackedParamsRef.current;
    const changedParamKeys = getChangedParamKeys(previousParams, params);
    const trigger = deriveSearchTrigger(previousParams, params, changedParamKeys);
    const requestId = createSearchRequestId();
    const searchResult = searchId ? getSearchResult(searchId) : undefined;
    const fallbackQuerySource = searchResult?.query || params.q || '';
    const fallbackResearchQuestion = fallbackQuerySource
      ? validateAndExpandKeywordsSilently(fallbackQuerySource).expandedQuery
      : '';

    const basePayload: SearchBaseEventPayload = {
      search_id: searchId || 'unknown',
      request_id: requestId,
      trigger,
      changed_param_keys: changedParamKeys,
      changed_param_count: changedParamKeys.length,
      search_event_schema_version: SEARCH_EVENT_SCHEMA_VERSION,
      ...buildSearchFilterSnapshot(params, {
        searchResult,
        fallbackResearchQuestion,
      }),
    };

    const startedAt = Date.now();
    previousTrackedParamsRef.current = cloneSearchParams(params);
    
    const effectiveSortBy = effectiveSort(params);
    
    // Build SearchFilters object for the API
    const filters: SearchFilters = {
      searchField: params.field as SearchField,
      sortBy: effectiveSortBy,
      filterType: params.ft as 'date' | 'year',
      yearRange: params.yf && params.yt ? [params.yf, params.yt] : undefined,
      isYearRangeEnabled: !!(params.yf || params.yt),
      dateRange: params.df || params.dt ? {
        from: params.df ? parseISO(params.df) : undefined,
        to: params.dt ? parseISO(params.dt) : undefined,
      } : undefined,
      ratingRange: undefined, // Handled client-side
      onlyRatedPapers: undefined,
      selectedRegions: params.reg || [],
      selectedCountryFocus: params.focus || [],
      citesItemId: params.cites || '',
      citedByItemId: params.citedBy || '',
      relatedToItemId: params.rel || '',
      similarTo: params.like ?? [],
      reviewFilter: params.review || false,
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
    
    const searchParams: SearchWithFiltersParams = {
      query: params.q || '',
      filters,
    };

    // A search is counted when it ends, with how it ended, whether or not its results are still the ones on
    // screen: it ran either way. One whose tab closed first isn't counted, as its end never comes.
    try {
      const result = await getSearchResultsWithFilters(searchParams, {
        getMessage: (key, params) =>
          tValidation(key as "bookmarkNotFound", params as Record<string, string>),
      }, searched);
      captureSearchExecuted(basePayload);
      captureSearchSucceeded({
        ...basePayload,
        duration_ms: Date.now() - startedAt,
        results_count: result?.results?.meta?.count ?? 0,
        validation_is_valid: result?.validation?.isValid ?? true,
        validation_warning_count: result?.validation?.warnings?.length ?? 0,
      });
      return { ...result, paramsKey: paramsJson };
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      captureSearchExecuted(basePayload);
      captureSearchFailed({
        ...basePayload,
        duration_ms: Date.now() - startedAt,
        error_message: message || 'Unknown error',
        error_type: parseSearchErrorType(message),
      });
      throw err;
    }
  }, [searchId, getSearchResult, toast, tValidation]);
  
  // Single SWR instance
  const { data, error, isLoading, isValidating, mutate } = useSWR(
    swrKey,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      keepPreviousData: true,
      dedupingInterval: 5000,
      errorRetryCount: 2,
      // Not a query our index refused, and not a search Cloudflare stopped for a check the visitor sent away: asking again would bring the check back.
      shouldRetryOnError: (err) => !(err instanceof SearchError && err.status === 400) && !(err instanceof PassNotEarned),
      errorRetryInterval: 1000,
      onSuccess: (data) => {
        if (data?.results?.meta?.count !== undefined && searchId && data.paramsKey === paramsKey) {
          const existing = getSearchResult(searchId);
          if (existing && existing.count !== data.results.meta.count) {
            updateSearchResult(searchId, { count: data.results.meta.count });
          }
        }
      },
      onError: (err) => {
        console.error('Search failed:', err);
        // A query the source refuses, or a search stopped for a check the visitor didn't pass, says why on the page, in
        // place of its results. A refused query found nothing.
        if (err instanceof PassNotEarned) return;
        if (!(err instanceof SearchError && err.status === 400)) toast.search.failed(err);
        else if (searchId && getSearchResult(searchId)?.count && getSearchResult(searchId)?.query === currentParams.q) updateSearchResult(searchId, { count: 0 });
      },
    }
  );

  // Track local-only search interactions (pagination, rating, language)
  // that intentionally do not trigger API fetches.
  useEffect(() => {
    const previousParams = previousTrackedParamsRef.current;
    if (!previousParams) {
      return;
    }

    const changedParamKeys = getChangedParamKeys(previousParams, currentParams);
    if (changedParamKeys.length === 0) {
      return;
    }

    const hasFetchParamChange = changedParamKeys.some((key) => SEARCH_FETCH_PARAM_KEY_SET.has(key));
    if (hasFetchParamChange) {
      return;
    }

    const requestId = createSearchRequestId();
    const trigger = deriveSearchTrigger(previousParams, currentParams, changedParamKeys);
    const searchResult = searchId ? getSearchResult(searchId) : undefined;
    const fallbackQuerySource = searchResult?.query || currentParams.q || '';
    const fallbackResearchQuestion = fallbackQuerySource
      ? validateAndExpandKeywordsSilently(fallbackQuerySource).expandedQuery
      : '';
    const basePayload: SearchBaseEventPayload = {
      search_id: searchId || 'unknown',
      request_id: requestId,
      trigger,
      changed_param_keys: changedParamKeys,
      changed_param_count: changedParamKeys.length,
      search_event_schema_version: SEARCH_EVENT_SCHEMA_VERSION,
      ...buildSearchFilterSnapshot(currentParams, {
        searchResult,
        fallbackResearchQuestion,
      }),
    };

    captureSearchExecuted(basePayload);
    captureSearchSucceeded({
      ...basePayload,
      duration_ms: 0,
      results_count: data?.results?.meta?.count ?? 0,
      validation_is_valid: data?.validation?.isValid ?? true,
      validation_warning_count: data?.validation?.warnings?.length ?? 0,
    });
    previousTrackedParamsRef.current = cloneSearchParams(currentParams);
  }, [
    currentParams.q,
    currentParams.field,
    currentParams.sort,
    currentParams.page,
    currentParams.yf,
    currentParams.yt,
    currentParams.df,
    currentParams.dt,
    currentParams.ft,
    currentParams.rmin,
    currentParams.rmax,
    currentParams.rated,
    currentParams.reg,
    currentParams.focus,
    currentParams.cites,
    currentParams.citedBy,
    currentParams.rel,
    currentParams.review,
    currentParams.area,
    currentParams.sdg,
    currentParams.oa,
    currentParams.type,
    currentParams.wlang,
    currentParams.itype,
    currentParams.funder,
    currentParams.author,
    currentParams.journal,
    currentParams.inst,
    currentParams.design,
    currentParams.top10,
    currentParams.venue,
    currentParams.mincite,
    currentParams.abs,
    currentParams.retracted,
    currentParams.lang,
    data?.results?.meta?.count,
    data?.validation?.isValid,
    data?.validation?.warnings?.length,
    searchId,
    getSearchResult,
  ]);
  
  // Param setters - just update URL, SWR auto-refetches
  const setQuery = useCallback((q: string, options?: SetQueryOptions) => {
    // Get current query from store to check if it changed
    const existing = getSearchResult(searchId);
    const currentQuery = existing?.query ?? '';
    // A query-history step onto a query of another kind (keywords, OQL or a question by meaning) brings its scope.
    const kind = (scope: string) => (scope === OQL_FIELD || scope === SEMANTIC_FIELD ? scope : "keywords");
    const field = options?.field && kind(options.field) !== kind(urlParams.field)
      ? options.field
      : urlParams.field;
    const oqlInvolved = !local && (field === OQL_FIELD || routeIsOql);

    // Update URL (source of truth for filtering). Other words are another search: it starts at its first page.
    const fresh = q !== urlParams.q;
    setUrlParams({ q, ...(field === urlParams.field ? {} : { field }), ...(fresh ? { page: 1 } : {}) });
    if (field !== urlParams.field || fresh) syncToStore({ ...(field === urlParams.field ? {} : { field }), ...(fresh ? { page: 1 } : {}) });
    
    // Track in history if query actually changed and we have a valid searchId
    // Skip history tracking when navigating through history (preview mode)
    if (searchId && q !== currentQuery && !options?.skipHistory) {
      addQueryToHistory(searchId, q, field as SearchField);
    } else if (searchId && (oqlInvolved || account)) {
      // The URL does not carry an OQL query, so the entry must follow previews too.
      updateSearchResult(searchId, { query: q });
    }
  }, [setUrlParams, searchId, getSearchResult, addQueryToHistory, local, routeIsOql, updateSearchResult, urlParams.field, urlParams.q, syncToStore, account]);
  
  const setField = useCallback((field: SearchField) => {
    setUrlParams({ field });
    syncToStore({ field });
  }, [setUrlParams, syncToStore]);
  
  const setSort = useCallback((sort: string) => {
    setUrlParams({ sort });
    syncToStore({ sortBy: sort });
  }, [setUrlParams, syncToStore]);
  
  const setPage = useCallback((page: number) => {
    setUrlParams({ page }, { scroll: true });
    syncToStore({ page });
  }, [setUrlParams, syncToStore]);
  
  const setYearRange = useCallback((from: number | null, to: number | null) => {
    setUrlParams({ yf: from, yt: to, ft: 'year', page: 1 });
    syncToStore({
      yearRange: from !== null && to !== null ? [from, to] : undefined,
      isYearRangeEnabled: from !== null || to !== null,
      filterType: 'year',
      page: 1,
    });
  }, [setUrlParams, syncToStore]);
  
  const setDateRange = useCallback((from: Date | null, to: Date | null) => {
    setUrlParams({
      df: from ? format(from, 'yyyy-MM-dd') : null,
      dt: to ? format(to, 'yyyy-MM-dd') : null,
      ft: 'date',
      page: 1,
    });
    syncToStore({
      dateRange: from || to ? { from: from ?? undefined, to: to ?? undefined } : undefined,
      filterType: 'date',
      page: 1,
    });
  }, [setUrlParams, syncToStore]);
  
  const setFilterType = useCallback((type: 'year' | 'date') => {
    setUrlParams({ ft: type });
    syncToStore({ filterType: type });
  }, [setUrlParams, syncToStore]);
  
  const setRatingRange = useCallback((min: number, max: number) => {
    setUrlParams({ rmin: min, rmax: max, page: 1 });
    syncToStore({ ratingRange: [min, max], page: 1 });
  }, [setUrlParams, syncToStore]);
  
  const setOnlyRated = useCallback((value: boolean) => {
    setUrlParams({ rated: value, page: 1 });
    syncToStore({ onlyRatedPapers: value, page: 1 });
  }, [setUrlParams, syncToStore]);
  
  const setRegions = useCallback((regions: string[]) => {
    const cleaned = sanitizeSelection(regions);
    setUrlParams({ reg: cleaned, page: 1 });
    syncToStore({ selectedRegions: cleaned, page: 1 });
  }, [setUrlParams, syncToStore]);

  const setCountryFocus = useCallback((countries: string[]) => {
    const cleaned = sanitizeSelection(countries);
    setUrlParams({ focus: cleaned, page: 1 });
    syncToStore({ selectedCountryFocus: cleaned, page: 1 });
  }, [setUrlParams, syncToStore]);
  
  const setCites = useCallback((id: string) => {
    setUrlParams({ cites: id, page: 1 });
    syncToStore({ citesItemId: id, page: 1 });
  }, [setUrlParams, syncToStore]);
  
  const setCitedBy = useCallback((id: string) => {
    setUrlParams({ citedBy: id, page: 1 });
    syncToStore({ citedByItemId: id, page: 1 });
  }, [setUrlParams, syncToStore]);
  
  const setRelatedTo = useCallback((id: string) => {
    setUrlParams({ rel: id, page: 1 });
    syncToStore({ relatedToItemId: id, page: 1 });
  }, [setUrlParams, syncToStore]);
  
  const setReviewOnly = useCallback((value: boolean) => {
    setUrlParams({ review: value, page: 1 });
    syncToStore({ reviewFilter: value, page: 1 });
  }, [setUrlParams, syncToStore]);
  
  const setLanguage = useCallback((lang: string | null) => {
    setUrlParams({ lang, page: 1 });
    syncToStore({ language: lang || undefined, page: 1 });
  }, [setUrlParams, syncToStore]);
  
  // Bulk update
  const updateParams = useCallback((updates: Partial<SearchParams>) => {
    setUrlParams(updates as Partial<typeof urlParams>);
    // Convert URL param keys to store field names and sync
    const storeUpdates: Record<string, unknown> = {};
    if ('q' in updates && account) storeUpdates.query = updates.q;
    if ('field' in updates) storeUpdates.field = updates.field;
    if ('sort' in updates) storeUpdates.sortBy = updates.sort;
    if ('yf' in updates || 'yt' in updates) {
      const yf = 'yf' in updates ? updates.yf : urlParams.yf;
      const yt = 'yt' in updates ? updates.yt : urlParams.yt;
      storeUpdates.yearRange = yf !== null && yt !== null ? [yf, yt] : undefined;
      storeUpdates.isYearRangeEnabled = yf !== null || yt !== null;
    }
    if ('df' in updates || 'dt' in updates) {
      const df = 'df' in updates ? updates.df : urlParams.df;
      const dt = 'dt' in updates ? updates.dt : urlParams.dt;
      storeUpdates.dateRange = df || dt ? {
        from: df ? new Date(df) : undefined,
        to: dt ? new Date(dt) : undefined,
      } : undefined;
    }
    if ('ft' in updates) storeUpdates.filterType = updates.ft;
    if ('rmin' in updates || 'rmax' in updates) {
      const rmin = 'rmin' in updates ? updates.rmin : urlParams.rmin;
      const rmax = 'rmax' in updates ? updates.rmax : urlParams.rmax;
      storeUpdates.ratingRange = [rmin, rmax];
    }
    if ('rated' in updates) storeUpdates.onlyRatedPapers = updates.rated;
    if ('reg' in updates) storeUpdates.selectedRegions = updates.reg;
    if ('focus' in updates) storeUpdates.selectedCountryFocus = updates.focus;
    if ('cites' in updates) storeUpdates.citesItemId = updates.cites;
    if ('citedBy' in updates) storeUpdates.citedByItemId = updates.citedBy;
    if ('rel' in updates) storeUpdates.relatedToItemId = updates.rel;
    if ('like' in updates) storeUpdates.similarTo = updates.like;
    if ('review' in updates) storeUpdates.reviewFilter = updates.review;
    if ('area' in updates) storeUpdates.researchAreas = updates.area;
    if ('sdg' in updates) storeUpdates.sdgs = updates.sdg;
    if ('oa' in updates) storeUpdates.openAccessOnly = updates.oa;
    if ('type' in updates) storeUpdates.workTypes = updates.type;
    if ('wlang' in updates) storeUpdates.workLanguages = updates.wlang;
    if ('itype' in updates) storeUpdates.institutionTypes = updates.itype;
    if ('funder' in updates) storeUpdates.funders = updates.funder;
    if ('author' in updates) storeUpdates.authors = updates.author;
    if ('journal' in updates) storeUpdates.journals = updates.journal;
    if ('inst' in updates) storeUpdates.institutions = updates.inst;
    if ('design' in updates) storeUpdates.studyDesigns = updates.design;
    if ('top10' in updates) storeUpdates.topCitedOnly = updates.top10;
    if ('venue' in updates) storeUpdates.venuesOnly = updates.venue;
    if ('mincite' in updates) storeUpdates.minCitations = updates.mincite ?? undefined;
    if ('abs' in updates) storeUpdates.hasAbstract = updates.abs;
    if ('retracted' in updates) storeUpdates.includeRetracted = updates.retracted;
    if ('lang' in updates) storeUpdates.language = updates.lang || undefined;
    if ('page' in updates) storeUpdates.page = updates.page;
    
    if (Object.keys(storeUpdates).length > 0) {
      syncToStore(storeUpdates);
    }
  }, [setUrlParams, syncToStore, urlParams, account]);
  
  // Reset filters to defaults
  const resetFilters = useCallback(() => {
    setUrlParams({
      yf: null,
      yt: null,
      df: null,
      dt: null,
      ft: 'year',
      rmin: 0,
      rmax: 5,
      rated: false,
      reg: [],
      focus: [],
      cites: '',
      citedBy: '',
      rel: '',
      like: [],
      review: false,
      area: [],
      sdg: [],
      oa: false,
      type: [],
      wlang: [],
      itype: [],
      funder: [],
      author: [],
      journal: [],
      inst: [],
      design: [],
      top10: false,
      venue: false,
      mincite: null,
      abs: false,
      retracted: false,
      page: 1,
    });
    // Also reset in store
    syncToStore({
      yearRange: undefined,
      isYearRangeEnabled: false,
      dateRange: undefined,
      filterType: 'year',
      ratingRange: [0, 5],
      onlyRatedPapers: false,
      selectedRegions: [],
      selectedCountryFocus: [],
      citesItemId: '',
      citedByItemId: '',
      relatedToItemId: '',
      similarTo: [],
      reviewFilter: false,
      researchAreas: [],
      sdgs: [],
      openAccessOnly: false,
      workTypes: [],
      workLanguages: [],
      institutionTypes: [],
      funders: [],
      authors: [],
      journals: [],
      institutions: [],
      studyDesigns: [],
      topCitedOnly: false,
      venuesOnly: false,
      minCitations: undefined,
      hasAbstract: false,
      includeRetracted: false,
      page: 1,
    });
  }, [setUrlParams, syncToStore]);
  
  // Get shareable URL - pass base URL to serializer to avoid double ?
  // Expands keyword bookmarks before generating the URL so shared links work for everyone
  const getShareableUrl = useCallback(() => {
    if (typeof window === 'undefined') return '';

    // Expand keywords in the query (e.g., ml... → "machine learning" OR AI)
    const { expandedQuery } = expandQuery(urlParams.q || '');

    // An account's saved search goes by its document's ID, which opens it for whoever can open it; anyone else's
    // SearchInitializer makes them a copy. A signed-out browser's id means nothing to a recipient. See buildShareableUrl.
    return buildShareableUrl(window.location.origin, {
      ...urlParams,
      q: expandedQuery,
    }, shareId);
  }, [urlParams, expandQuery, shareId]);
  
  // Convert URL params to SearchFilters for external use
  const toSearchFilters = useCallback((): SearchFilters => ({
    searchField: urlParams.field as SearchField,
    sortBy: urlParams.sort,
    filterType: urlParams.ft as 'date' | 'year',
    yearRange: urlParams.yf && urlParams.yt ? [urlParams.yf, urlParams.yt] : undefined,
    isYearRangeEnabled: !!(urlParams.yf || urlParams.yt),
    dateRange: urlParams.df || urlParams.dt ? {
      from: urlParams.df ? new Date(urlParams.df) : undefined,
      to: urlParams.dt ? new Date(urlParams.dt) : undefined,
    } : undefined,
    ratingRange: [urlParams.rmin, urlParams.rmax],
    onlyRatedPapers: urlParams.rated,
    selectedRegions: urlParams.reg,
    selectedCountryFocus: urlParams.focus,
    citesItemId: urlParams.cites,
    citedByItemId: urlParams.citedBy,
    relatedToItemId: urlParams.rel,
    similarTo: urlParams.like,
    reviewFilter: urlParams.review,
    researchAreas: urlParams.area,
    sdgs: urlParams.sdg,
    openAccessOnly: urlParams.oa,
    workTypes: urlParams.type,
    workLanguages: urlParams.wlang,
    institutionTypes: urlParams.itype,
    funders: urlParams.funder,
    authors: urlParams.author,
    journals: urlParams.journal,
    institutions: urlParams.inst,
    studyDesigns: urlParams.design,
    topCitedOnly: urlParams.top10,
    venuesOnly: urlParams.venue,
    minCitations: urlParams.mincite,
    hasAbstract: urlParams.abs,
    includeRetracted: urlParams.retracted,
  }), [urlParams]);
  
  const rejected = rejectedQuery(error) !== null;
  const oql = useMemo(
    () => (currentParams.field === OQL_FIELD ? buildOpenAlexWorksQuery(currentParams, { expand: browserExpand })?.oql ?? null : null),
    // Built again once the query's shortcuts are read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentParams, shortcutsRead],
  );

  // Build context value
  const value: SearchContextValue = useMemo(() => ({
    searchId,
    local: inPlace,
    
    params: urlParams as SearchParams,
    
    // Results
    // A rejected query ran nothing, so the last search's results are not shown as its own.
    results: (rejected ? [] : data?.results?.results || []) as PaperResult[],
    totalCount: rejected ? 0 : data?.results?.meta?.count || 0,
    searchedCount: rejected ? null : (data?.results?.meta as { searched_count?: number } | undefined)?.searched_count ?? null,
    apiUrl: data?.results?.meta?.url || '',
    oql,
    originalQuery: data?.originalQuery || '',
    enhancedQuery: data?.enhancedQuery || '',
    countryNames: data?.countryNames || [],
    validation: data?.validation || { isValid: true, expandedQuery: '', warnings: [] },
    
    // Loading states
    isLoading,
    isValidating,
    error: error || null,
    
    // Setters
    setQuery,
    setField,
    setSort,
    setPage,
    setYearRange,
    setDateRange,
    setFilterType,
    setRatingRange,
    setOnlyRated,
    setRegions,
    setCountryFocus,
    setCites,
    setCitedBy,
    setRelatedTo,
    setReviewOnly,
    setLanguage,
    
    // Bulk operations
    updateParams,
    resetFilters,
    
    // Utilities
    getShareableUrl,
    toSearchFilters,
    mutate: () => mutate(),
  }), [
    searchId,
    inPlace,
    urlParams,
    data,
    oql,
    rejected,
    isLoading,
    isValidating,
    error,
    setQuery,
    setField,
    setSort,
    setPage,
    setYearRange,
    setDateRange,
    setFilterType,
    setRatingRange,
    setOnlyRated,
    setRegions,
    setCountryFocus,
    setCites,
    setCitedBy,
    setRelatedTo,
    setReviewOnly,
    setLanguage,
    updateParams,
    resetFilters,
    getShareableUrl,
    toSearchFilters,
    mutate,
  ]);
  
  return (
    <SearchContext.Provider value={value}>
      {children}
    </SearchContext.Provider>
  );
}

/**
 * useSearch - Access search state from any component under SearchProvider
 * 
 * @throws Error if used outside of SearchProvider
 */
export function useSearch(): SearchContextValue {
  const context = useContext(SearchContext);
  if (context === undefined) {
    throw new Error('useSearch must be used within a SearchProvider');
  }
  return context;
}

/**
 * useSearchOptional - Access search state, returns undefined if outside provider
 * 
 * Useful for components that may or may not be under a SearchProvider
 */
export function useSearchOptional(): SearchContextValue | undefined {
  return useContext(SearchContext);
}
