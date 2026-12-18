/**
 * Search Module Types
 * 
 * Clean type definitions for the URL-based search state management.
 * URL params are the source of truth; store is just for history.
 * 
 * NOTE: DEFAULT_SEARCH_PARAMS and hasActiveFilters are defined in lib/search-params
 * to avoid duplication. Re-exported from lib/search/index.ts for convenience.
 */

import type { SearchField, PaperResult } from '../types';
import type { ParsedSearchParams } from '../search-params/parsers';
import type { SearchSource } from './source';

export type SearchParams = ParsedSearchParams;

/**
 * Search results from the API
 */
export interface SearchResultData {
  results: PaperResult[];
  totalCount: number;
  /** How many works a search by meaning looked among. */
  searchedCount?: number | null;
  apiUrl: string;
  originalQuery: string;
  enhancedQuery: string;
  countryNames: string[];
  validation: {
    isValid: boolean;
    expandedQuery: string;
    warnings: string[];
  };
}

export interface SetQueryOptions {
  /** A preview from the query history, which does not add an entry. */
  skipHistory?: boolean;
  /** The scope a query-history entry ran in. */
  field?: SearchField;
}

/**
 * The complete search context value
 */
export interface SearchContextValue {
  // Search ID (reference to history entry)
  searchId: string;
  /** A search built in place, such as a community's source: what is typed into it stays its query. */
  local: boolean;
  
  // Current params from URL (source of truth)
  params: SearchParams;
  /**
   * The source this search runs on: the site's, or OpenAlex when it sets a filter only OpenAlex serves
   * (`sourceForFilters`). Its panels, pickers, search box and messages go by it.
   */
  source: SearchSource;
  
  // Results from SWR
  results: PaperResult[];
  totalCount: number;
  /** How many works a search by meaning looked among. */
  searchedCount?: number | null;
  apiUrl: string;
  /** An OQL search's full request, filters included. OQL cannot be written as `apiUrl`. */
  oql: string | null;
  originalQuery: string;
  enhancedQuery: string;
  countryNames: string[];
  validation: {
    isValid: boolean;
    expandedQuery: string;
    warnings: string[];
  };
  
  // Loading states
  isLoading: boolean;
  isValidating: boolean;
  /** Whether the search has answered at all, with results or an error. Before it has, it isn't loading either while it waits to start, and its count reads 0. */
  answered: boolean;
  error: Error | null;
  
  // Param setters (update URL → SWR auto-refetches)
  setQuery: (q: string, options?: SetQueryOptions) => void;
  setPage: (page: number) => void;
  setLanguage: (lang: string | null) => void;
  
  // Bulk operations
  updateParams: (updates: Partial<SearchParams>) => void;
  
  // Utilities
  getShareableUrl: () => string;
  mutate: () => void;
}
