/**
 * Search Module
 * 
 * Clean, URL-based search state management.
 * 
 * Usage:
 * 
 * 1. Only pages that run a search import SearchProvider from './provider'
 * and SearchInitializer from './initializer'.
 * ```tsx
 * <SearchInitializer>
 *   <SearchProvider>
 *     {children}
 *   </SearchProvider>
 * </SearchInitializer>
 * ```
 * 
 * 2. Use in components:
 * ```tsx
 * const { query, results, isLoading, setQuery } = useSearch();
 * ```
 * 
 * 3. Submit new search from home:
 * ```tsx
 * const { url } = submitNewSearch(query, filters);
 * router.push(url);
 * ```
 */

export { useSearch, useSearchOptional } from './context';

// Actions
export { submitNewSearch, createCitationSearch } from './actions';

// Types (interfaces only - no duplicate constants/functions)
export type { SearchParams, SetQueryOptions } from './types';

// Re-export from canonical location (lib/search-params) to avoid duplication
export { DEFAULT_SEARCH_PARAMS } from '../search-params';
