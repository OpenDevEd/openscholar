import { doiOfQuery } from './search/source';
import { type ClassValue, clsx } from "clsx"
import { bareWorkspacePath } from "@/lib/workspaces/paths";
import { extendTailwindMerge } from "tailwind-merge"
import { Work } from "@sickrin/openalex-sdk/dist/src/types/work";
import type { SortByWork } from "@sickrin/openalex-sdk/dist/src/types/work";
import { publicationDay } from "./openalex/publication-day";
import { DateRange } from "react-day-picker";
import type { SearchResult, SearchField, SearchFilters, SearchRequestFilters } from './types'
import type { FilterType } from './filters/filter-types'
import { getCountryCodesForRegions, MIN_YEAR } from './constants'
import { buildSearchSubfilter } from './search/search-field'
import { researchAreaFilter, sdgFilterValue, studyDesignFilterValue, VENUE_TYPES } from './openalex/vocabulary'
import { authorFilterValue, isAuthorId } from './openalex/author-filter'
import { parseImportFile } from './import'
import { RATING_RANGE } from './search/rating-filter'

// Centralized default filter values
export const DEFAULT_FILTERS = {
  field: 'title_and_abstract' as SearchField,
  sortBy: 'relevance_score:desc',
  filterType: 'year' as 'date' | 'year',
  yearRange: () => [MIN_YEAR, new Date().getFullYear()] as [number, number],
  isYearRangeEnabled: false, // Default is no year filter (unchecked)
  dateRange: undefined as DateRange | undefined,
  ratingRange: RATING_RANGE,
  onlyRatedPapers: false,
  selectedRegions: [] as string[],
  selectedCountryFocus: [] as string[],
  citesItemId: '',
  citedByItemId: '',
  relatedToItemId: '',
  reviewFilter: false,
  researchAreas: [] as string[],
  sdgs: [] as string[],
  openAccessOnly: false,
  workTypes: [] as string[],
  workLanguages: [] as string[],
  institutionTypes: [] as string[],
  funders: [] as string[],
  authors: [] as string[],
  journals: [] as string[],
  institutions: [] as string[],
  studyDesigns: [] as string[],
  topCitedOnly: false,
  venuesOnly: false,
  minCitations: null as number | null,
  doiPrefix: null as string | null,
  indexedFrom: null as string | null,
  indexedTo: null as string | null,
  hasAbstract: false,
  includeRetracted: false,
} as const;

/** Every filter back to its default, in the keys useUpdateSearchFilter takes. */
export function clearedFilterUpdates() {
  return {
    currentSearchField: DEFAULT_FILTERS.field,
    sortBy: DEFAULT_FILTERS.sortBy,
    dateRange: DEFAULT_FILTERS.dateRange,
    yearRange: DEFAULT_FILTERS.yearRange(),
    isYearRangeEnabled: DEFAULT_FILTERS.isYearRangeEnabled,
    ratingRange: DEFAULT_FILTERS.ratingRange,
    onlyRatedPapers: DEFAULT_FILTERS.onlyRatedPapers,
    selectedRegions: [],
    selectedCountryFocus: [],
    citesItemId: DEFAULT_FILTERS.citesItemId,
    citedByItemId: DEFAULT_FILTERS.citedByItemId,
    relatedToItemId: DEFAULT_FILTERS.relatedToItemId,
    similarTo: [] as string[],
    reviewFilter: DEFAULT_FILTERS.reviewFilter,
    researchAreas: [],
    sdgs: [],
    openAccessOnly: DEFAULT_FILTERS.openAccessOnly,
    workTypes: [],
    workLanguages: [],
    institutionTypes: [],
    funders: [],
    authors: [],
    journals: [],
    institutions: [],
    studyDesigns: [],
    topCitedOnly: DEFAULT_FILTERS.topCitedOnly,
    venuesOnly: DEFAULT_FILTERS.venuesOnly,
    minCitations: DEFAULT_FILTERS.minCitations,
    doiPrefix: DEFAULT_FILTERS.doiPrefix,
    indexedFrom: DEFAULT_FILTERS.indexedFrom,
    indexedTo: DEFAULT_FILTERS.indexedTo,
    hasAbstract: DEFAULT_FILTERS.hasAbstract,
    includeRetracted: DEFAULT_FILTERS.includeRetracted,
  };
}

/** The keys each filter chip's filter is kept in, in useUpdateSearchFilter's terms. */
const FILTER_KEYS: Record<FilterType, string[]> = {
  field: ["currentSearchField"], sort: ["sortBy"], year: ["yearRange", "isYearRangeEnabled"], date: ["dateRange"],
  regions: ["selectedRegions"], countryFocus: ["selectedCountryFocus"], language: ["language"], review: ["reviewFilter"],
  rating: ["ratingRange"], onlyRated: ["onlyRatedPapers"], cites: ["citesItemId"], citedBy: ["citedByItemId"],
  relatedTo: ["relatedToItemId"], similarTo: ["similarTo"], workType: ["workTypes"], researchArea: ["researchAreas"],
  sdg: ["sdgs"], openAccess: ["openAccessOnly"], workLanguage: ["workLanguages"], institutionType: ["institutionTypes"],
  funder: ["funders"], author: ["authors"], journal: ["journals"], institution: ["institutions"], studyDesign: ["studyDesigns"],
  topCited: ["topCitedOnly"], venuesOnly: ["venuesOnly"], minCitations: ["minCitations"], hasAbstract: ["hasAbstract"],
  doiPrefix: ["doiPrefix"], indexed: ["indexedFrom", "indexedTo"],
  includeRetracted: ["includeRetracted"],
};

/** One filter back to its default, as Clear all does for every filter: what a chip's remove button sends. */
export function clearedFilterUpdate(type: FilterType) {
  const cleared: Record<string, unknown> = { ...clearedFilterUpdates(), language: null };
  return Object.fromEntries(FILTER_KEYS[type].map((key) => [key, cleared[key]]));
}

/**
 * Creates a default SearchFilters object
 */
export function createDefaultFilters(): SearchFilters {
  return {
    searchField: DEFAULT_FILTERS.field,
    sortBy: DEFAULT_FILTERS.sortBy,
    filterType: DEFAULT_FILTERS.filterType,
    yearRange: DEFAULT_FILTERS.yearRange(),
    isYearRangeEnabled: DEFAULT_FILTERS.isYearRangeEnabled,
    dateRange: DEFAULT_FILTERS.dateRange,
    ratingRange: DEFAULT_FILTERS.ratingRange,
    onlyRatedPapers: DEFAULT_FILTERS.onlyRatedPapers,
    selectedRegions: [...DEFAULT_FILTERS.selectedRegions],
    selectedCountryFocus: [...DEFAULT_FILTERS.selectedCountryFocus],
    citesItemId: DEFAULT_FILTERS.citesItemId,
    citedByItemId: DEFAULT_FILTERS.citedByItemId,
    relatedToItemId: DEFAULT_FILTERS.relatedToItemId,
    reviewFilter: DEFAULT_FILTERS.reviewFilter,
    researchAreas: [],
    sdgs: [],
    openAccessOnly: DEFAULT_FILTERS.openAccessOnly,
    workTypes: [],
    workLanguages: [],
    institutionTypes: [],
    funders: [],
    authors: [],
    journals: [],
    institutions: [],
    studyDesigns: [],
    topCitedOnly: DEFAULT_FILTERS.topCitedOnly,
    venuesOnly: DEFAULT_FILTERS.venuesOnly,
    minCitations: DEFAULT_FILTERS.minCitations,
    doiPrefix: DEFAULT_FILTERS.doiPrefix,
    indexedFrom: DEFAULT_FILTERS.indexedFrom,
    indexedTo: DEFAULT_FILTERS.indexedTo,
    hasAbstract: DEFAULT_FILTERS.hasAbstract,
    includeRetracted: DEFAULT_FILTERS.includeRetracted,
  };
}

// Utility functions to check if filters are at default values
const isFilterAtDefault = {
  yearRange: (range?: [number, number]) => {
    if (!range) return true;
    const defaultRange = DEFAULT_FILTERS.yearRange();
    return range[0] === defaultRange[0] && range[1] === defaultRange[1];
  },
  isYearRangeEnabled: (enabled?: boolean) => enabled === undefined || enabled === DEFAULT_FILTERS.isYearRangeEnabled,
  dateRange: (range?: DateRange) => !range,
  selectedRegions: (regions?: string[]) => !regions || regions.length === 0,
  selectedCountryFocus: (focus?: string[]) => !focus || focus.length === 0,
  citesItemId: (id?: string) => !id || id === DEFAULT_FILTERS.citesItemId,
  citedByItemId: (id?: string) => !id || id === DEFAULT_FILTERS.citedByItemId,
  relatedToItemId: (id?: string) => !id || id === DEFAULT_FILTERS.relatedToItemId,
  reviewFilter: (value?: boolean) => value === undefined || value === DEFAULT_FILTERS.reviewFilter,
};


// Helper to check if any date/year filter is active based on current filter type
export const isDateFilterActive = (dateRange?: DateRange, yearRange?: [number, number], filterType?: "date" | "year", isYearRangeEnabled?: boolean) => {
  if (filterType === "date") {
    return !isFilterAtDefault.dateRange(dateRange);
  } else if (filterType === "year") {
    // Year filter is only active if the toggle is enabled
    return !isFilterAtDefault.isYearRangeEnabled(isYearRangeEnabled);
  }
  // Fallback to old behavior if filterType is not provided (for backward compatibility)
  return !isFilterAtDefault.dateRange(dateRange) || (!isFilterAtDefault.isYearRangeEnabled(isYearRangeEnabled));
};

// Helper to check if country filter is active
export const isCountryFilterActive = (regions?: string[]) => {
  return !isFilterAtDefault.selectedRegions(regions);
};

// Helper to check if country focus filter is active  
export const isCountryFocusActive = (focus?: string[]) => {
  return !isFilterAtDefault.selectedCountryFocus(focus);
};

// Helper to check if cites filter is active
export const isCitesFilterActive = (citesItemId?: string) => {
  return !isFilterAtDefault.citesItemId(citesItemId);
};

// Helper to check if cited by filter is active
export const isCitedByFilterActive = (citedByItemId?: string) => {
  return !isFilterAtDefault.citedByItemId(citedByItemId);
};

// Helper to check if related-to filter is active
export const isRelatedToFilterActive = (relatedToItemId?: string) => {
  return !isFilterAtDefault.relatedToItemId(relatedToItemId);
};

// Helper to check if review filter is active
export const isReviewFilterActive = (reviewFilter?: boolean) => {
  return !isFilterAtDefault.reviewFilter(reviewFilter);
};

// `ink-*` sets the text colour and `tint-*` sets fill, border and text (see
// globals.css), so a later one replaces the classes it overrides.
const anyValue = () => true
const twMerge = extendTailwindMerge<"tint">({
  extend: {
    // shadow-surface is a size from the theme, not a shadow colour.
    theme: { shadow: ["surface", "surface-hover"] },
    classGroups: {
      "text-color": [{ ink: [anyValue] }],
      tint: [{ tint: [anyValue] }],
    },
    conflictingClassGroups: {
      tint: ["bg-color", "border-color", "text-color"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export type JsonValue = string | number | boolean | null | undefined | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue }

function escapeCSVValue(value: JsonValue): string {
  if (value === null || value === undefined) return ''
  
  const stringValue = typeof value === 'object' ? JSON.stringify(value) : String(value)
  
  // If the value contains quotes, commas, newlines, or is an empty string, it needs to be quoted
  if (stringValue.includes('"') || stringValue.includes(',') || stringValue.includes('\n') || stringValue.includes('\r') || stringValue === '') {
    // Double up any quotes and wrap the whole thing in quotes
    return `"${stringValue.replace(/"/g, '""')}"`
  }
  
  return stringValue
}

export function jsonToCSV(data: JsonObject | JsonObject[]): string {
  const items = Array.isArray(data) ? data : [data]
  if (items.length === 0) return ''

  // Get all unique keys from all objects
  const headers = Array.from(
    new Set(
      items.reduce((keys: string[], item) => {
        return keys.concat(Object.keys(item))
      }, [])
    )
  ).sort() // Sort headers for consistent output

  // Create CSV header row with properly escaped header names
  const csvRows = [headers.map(header => escapeCSVValue(header)).join(',')]

  // Create data rows
  items.forEach((item) => {
    const row = headers.map(header => escapeCSVValue(item[header]))
    csvRows.push(row.join(','))
  })

  return csvRows.join('\n')
}

export function downloadAsFile(content: string, filename: string, type: 'json' | 'csv') {
  const mimeTypes = {
    json: 'application/json',
    csv: 'text/csv'
  }
  
  // For CSV, add BOM for Excel compatibility
  const bom = type === 'csv' ? '\ufeff' : ''
  const blob = new Blob([bom + content], { type: mimeTypes[type] })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Helper function to get rating with null fallback
 */
export function getRatingOrNull(ratings: Record<string, number>, itemId: string): number | null {
  return ratings[itemId] !== undefined ? ratings[itemId] : null;
}

/**
 * Helper function to generate clean filenames
 */
export function generateFilename(title: string, suffix: string = '', extension: 'json' | 'csv'): string {
  const cleanTitle = title.slice(0, 30).replace(/[^a-z0-9]/gi, '_').toLowerCase();
  const suffixPart = suffix ? `_${suffix}` : '';
  return `${cleanTitle}${suffixPart}.${extension}`;
}

/**
 * Helper function to handle download with metadata
 */
export async function downloadWithMetadata(
  data: JsonValue,
  filename: string,
  format: 'json' | 'csv',
  metadata?: Record<string, JsonValue>
) {
  if (format === 'json') {
    const dataWithMetadata = metadata ? { ...metadata, res: data } : data;
    downloadAsFile(JSON.stringify(dataWithMetadata, null, 2), filename, 'json');
  } else {
    const csv = await jsonToCSV(data as JsonObject | JsonObject[]);
    downloadAsFile(csv, filename, 'csv');
  }
}

const COUNTRIES_OQL_REFUSES = new Set(['EH', 'TF', 'UM']);
const KEYWORD_FIELDS = new Set<string>(['title_and_abstract', 'default', 'title', 'abstract', 'fulltext', 'display_name']);

/** The DOI a search is for, when its whole query is one and it searches by keywords: that paper, not the words in it. Null for any other search. */
export const doiSearched = (query: string, filters: Pick<SearchFilters, 'searchField'>) => (KEYWORD_FIELDS.has(filters.searchField) ? doiOfQuery(query.trim()) : null);

/** A work as a cites, cited_by or related_to filter takes it: its address, or our index's ID as it is. */
const workFilterValue = (id: string) => (id.startsWith('https://') || id.startsWith('OS') ? id : `https://openalex.org/${id}`);

/** Search parameters shared by the results, counts and stored searches. */
export function createSearchParameters(rawQuery: string, filters: SearchFilters | SearchRequestFilters) {
  interface OpenAlexSearchParams {
    perPage: number;
    search?: string;
    filter?: Record<string, unknown>;
    sortBy?: SortByWork;
    /** A question asked by meaning, on our index. */
    semantic?: string;
    /** The papers whose closest works by meaning are asked for, on our index. */
    similar?: string;
  }

  const searchParams: OpenAlexSearchParams = { perPage: 200 };

  // Build filter object
  const apiFilters: Record<string, unknown> = {};

  // Handle search based on field type. A blank query lists every work.
  const query = rawQuery.trim();
  if (filters.similarTo?.length) searchParams.similar = filters.similarTo.join('|');
  const doi = doiSearched(query, filters);
  if (doi) {
    apiFilters.doi = doi;
  } else if (filters.searchField === 'semantic' && !searchParams.similar) {
    if (query) searchParams.semantic = query;
  } else if (query) {
    // Map search fields to SDK filter format
    const searchFilterMap = {
      'title_and_abstract': 'title_and_abstract',
      'title': 'title',
      'abstract': 'abstract', 
      'fulltext': 'fulltext',
      'display_name': 'display_name'
    } as const;
    
    if (filters.searchField in searchFilterMap) {
      // Use search filters for specific fields
      const filterKey = searchFilterMap[filters.searchField as keyof typeof searchFilterMap];
      
      // Stemmed `.search` by default; route to the no-stem `.search.exact`
      // field when the query has an unquoted wildcard, the way openalex.org
      // does — otherwise a `*`/`?` 400s against the stemmed field.
      apiFilters[filterKey] = buildSearchSubfilter(query);
    } else {
      // Fallback to main search. Our index takes no search beside similar papers, only a filter on the words.
      if (searchParams.similar) apiFilters[filters.searchField === 'semantic' ? 'title_and_abstract' : filters.searchField] = buildSearchSubfilter(query);
      else searchParams.search = query;
    }
  }

  // Add cites filtering
  if (filters.citesItemId) {
    // Clean the item ID to ensure it's in the correct format
    const cleanItemId = workFilterValue(filters.citesItemId);
    apiFilters.cites = cleanItemId;
  }

  // Add cited_by filtering
  if (filters.citedByItemId) {
    // Clean the item ID to ensure it's in the correct format
    const cleanItemId = workFilterValue(filters.citedByItemId);
    apiFilters.cited_by = cleanItemId;
  }

  // Add related_to filtering
  if (filters.relatedToItemId) {
    // Clean the item ID to ensure it's in the correct format
    const cleanItemId = workFilterValue(filters.relatedToItemId);
    apiFilters.related_to = cleanItemId;
  }

  // Add date filtering
  if (filters.dateRange?.from || filters.dateRange?.to || filters.yearRange) {
    if (filters.dateRange?.from) {
      apiFilters.from_publication_date = publicationDay(filters.dateRange.from);
    }
    if (filters.dateRange?.to) {
      apiFilters.to_publication_date = publicationDay(filters.dateRange.to);
    }
    if (filters.yearRange && !filters.dateRange?.from && !filters.dateRange?.to) {
      apiFilters.from_publication_date = `${filters.yearRange[0]}-01-01`;
      apiFilters.to_publication_date = `${filters.yearRange[1]}-12-31`;
    }
  }
  
  // Country filtering (for Institution location - author affiliations)
  // Process selectedRegions into country codes for the API
  const updateCountryData = isCountryFilterActive(filters.selectedRegions) ? getCountryCodesForRegions(filters.selectedRegions) : null;
  const countryCodes = updateCountryData ? updateCountryData.countries : undefined;
  
  if (countryCodes && countryCodes.length > 0) {
    apiFilters.authorships = {
      // OpenAlex's query language refuses a whole search over a country it has no record for; its filters just find nothing.
      countries: (filters.searchField === 'oql' ? countryCodes.filter((code) => !COUNTRIES_OQL_REFUSES.has(code)) : countryCodes).join('|')
    };
  }

  if (filters.researchAreas.length) apiFilters.topics = researchAreaFilter(filters.researchAreas);
  if (filters.sdgs.length) {
    apiFilters.sustainable_development_goals = { id: sdgFilterValue(filters.sdgs) };
  }
  if (filters.openAccessOnly) apiFilters.open_access = { is_oa: true };
  if (filters.workTypes.length) apiFilters.type = filters.workTypes.join('|');
  // Reviews only: the papers the index types as reviews (systematic reviews and meta-analyses among them), on either index.
  // It takes the place of a publication type picked beside it, since a review is the only type it keeps.
  if (filters.reviewFilter) apiFilters.type = 'review';
  if (filters.workLanguages.length) apiFilters.language = filters.workLanguages.join('|');
  if (filters.institutionTypes.length) {
    apiFilters.authorships = {
      ...(apiFilters.authorships as Record<string, unknown> | undefined),
      institutions: { type: filters.institutionTypes.join('|') },
    };
  }
  if (filters.funders.length) apiFilters.funders = { id: filters.funders.join('|') };
  // Put in the search's form again here: a saved search or the assistant can hand one over as it likes.
  const authors = filters.authors.map(authorFilterValue).filter((author) => author !== null);
  const authorIds = authors.filter(isAuthorId);
  if (authorIds.length) {
    apiFilters.authorships = {
      ...(apiFilters.authorships as Record<string, unknown> | undefined),
      author: { id: authorIds.join('|') },
    };
  }
  // An author OpenAlex has no record for is found by the name the work gives, as a phrase.
  const authorNames = authors.filter((author) => !isAuthorId(author));
  if (authorNames.length) {
    apiFilters.raw_author_name = { search: authorNames.map((name) => `"${name}"`).join('|') };
  }
  if (filters.journals.length) apiFilters.primary_location = { source: { id: filters.journals.join('|') } };
  if (filters.venuesOnly) {
    const location = apiFilters.primary_location as { source?: Record<string, unknown> } | undefined;
    apiFilters.primary_location = { ...location, source: { ...location?.source, type: VENUE_TYPES } };
  }
  // By lineage, so a university matches the papers of its departments, labs and hospitals too.
  if (filters.institutions.length) {
    apiFilters.authorships = {
      ...(apiFilters.authorships as Record<string, unknown> | undefined),
      institutions: {
        ...((apiFilters.authorships as { institutions?: Record<string, unknown> } | undefined)?.institutions),
        lineage: filters.institutions.join('|'),
      },
    };
  }
  if (filters.studyDesigns.length) apiFilters.study_designs = { id: studyDesignFilterValue(filters.studyDesigns) };
  if (filters.topCitedOnly) apiFilters.citation_normalized_percentile = { is_in_top_10_percent: true };
  // OpenAlex takes "more than", so at least N is more than N - 1.
  if (filters.minCitations) apiFilters.cited_by_count = `>${filters.minCitations - 1}`;
  // A prefix ends at its slash, so `10.5383` never matches `10.53832`; a longer start names one series under it.
  if (filters.doiPrefix) apiFilters.doi_starts_with = filters.doiPrefix;
  // When OpenAlex indexed the work, which is days after its DOI was registered, not when it was published.
  if (filters.indexedFrom) apiFilters.from_created_date = filters.indexedFrom;
  if (filters.indexedTo) apiFilters.to_created_date = filters.indexedTo;
  if (filters.hasAbstract) apiFilters.has_abstract = true;
  if (!filters.includeRetracted) apiFilters.is_retracted = false;

  // Add filters to search params if we have any
  if (Object.keys(apiFilters).length > 0) {
    searchParams.filter = apiFilters;
  }

  // Add sorting. Closeness is the only order a search by meaning has.
  if (searchParams.semantic || searchParams.similar) {
    searchParams.sortBy = { field: 'relevance_score' as SortByWork['field'], order: 'desc' };
  } else if (filters.sortBy && !(doi && filters.sortBy === 'relevance_score:desc')) {
    const [field, order] = filters.sortBy.split(':');
    searchParams.sortBy = {
      field: field as SortByWork['field'],
      order: order as 'asc' | 'desc'
    };
  } else if (!doi) {
    // Default sorting
    searchParams.sortBy = {
      field: 'relevance_score',
      order: 'desc'
    };
  }

  return searchParams;
}

/**
 * Converts OpenAlex Work data to COINS (COinS - ContextObjects in Spans) format
 * following the Z39.88 standard for bibliographic metadata embedding
 * 
 * @param work - OpenAlex Work object
 * @returns COINS-formatted string for use in title attribute of span elements
 */
export function workToCoins(work: Omit<Work, "open_access"> & { open_access?: { oa_url?: string } }): string {
  const params: Record<string, string> = {}

  // Basic OpenURL context information
  params['ctx_ver'] = 'Z39.88-2004'
  params['rft_val_fmt'] = 'info:ofi/fmt:kev:mtx:journal'
  params['rft.genre'] = 'article'

  // Title
  if (work.title) {
    params['rft.atitle'] = work.title
  }

  // Journal/Source information
  if (work.primary_location?.source?.display_name) {
    params['rft.jtitle'] = work.primary_location.source.display_name
  }

  // Publication date/year
  if (work.publication_year) {
    params['rft.date'] = work.publication_year.toString()
  }
  if (work.publication_date) {
    params['rft.date'] = work.publication_date
  }

  // Volume, Issue, Pages from biblio
  if (work.biblio?.volume) {
    params['rft.volume'] = work.biblio.volume
  }
  if (work.biblio?.issue) {
    params['rft.issue'] = work.biblio.issue
  }
  if (work.biblio?.first_page) {
    params['rft.spage'] = work.biblio.first_page
  }
  if (work.biblio?.last_page) {
    params['rft.epage'] = work.biblio.last_page
  }

  // Collect all identifiers
  const identifiers: string[] = []
  
  // DOI
  if (work.doi) {
    const cleanDoi = work.doi.replace('https://doi.org/', '')
    identifiers.push(`info:doi/${cleanDoi}`)
  }

  // OpenAlex ID as alternative identifier
  if (work.id) {
    identifiers.push(work.id)
  }

  // PMID if available
  if (work.ids?.pmid) {
    identifiers.push(`info:pmid/${work.ids.pmid.replace('https://pubmed.ncbi.nlm.nih.gov/', '')}`)
  }

  // PDF URL from open access data - this is crucial for Zotero PDF detection
  if (work.open_access?.oa_url) {
    identifiers.push(work.open_access.oa_url)
  }

  // Add the primary identifier (prefer DOI, then OpenAlex ID)
  if (identifiers.length > 0) {
    params['rft_id'] = identifiers[0]
  }

  // Authors
  if (work.authorships && work.authorships.length > 0) {
    work.authorships.forEach((authorship, index) => {
      if (authorship.author?.display_name) {
        if (index === 0) {
          params['rft.aulast'] = authorship.author.display_name.split(' ').pop() || ''
          params['rft.aufirst'] = authorship.author.display_name.split(' ').slice(0, -1).join(' ')
        }
        params[`rft.au`] = authorship.author.display_name
      }
    })
  }

  // ISSN
  if (work.primary_location?.source?.issn) {
    const issns = Array.isArray(work.primary_location.source.issn) 
      ? work.primary_location.source.issn 
      : [work.primary_location.source.issn]
    if (issns.length > 0) {
      params['rft.issn'] = issns[0]
    }
  }

  // Language
  if (work.language) {
    params['rft.language'] = work.language
  }

  // Abstract (not standard COINS but useful)
  if (work.abstract) {
    params['rft.description'] = work.abstract
  }

  // Keywords/Topics
  if (work.keywords && work.keywords.length > 0) {
    // OpenAlex names a work's keyword `display_name` now; the SDK's type still has the older `keyword`.
    const keywords = work.keywords as Array<{ display_name?: string; keyword?: string }>
    params['rft.subject'] = keywords.map(k => k.display_name || k.keyword || '').filter(Boolean).join('; ')
  }

  // Convert params to URL-encoded string
  const coinsString = Object.entries(params)
    .filter(([key, value]) => value && value.trim() !== '')
    .map(([key, value]) => {
      // Handle multiple authors - they should appear as multiple rft.au parameters
      if (key === 'rft.au' && work.authorships && work.authorships.length > 1) {
        return work.authorships
          .filter(auth => auth.author?.display_name)
          .map(auth => `rft.au=${encodeURIComponent(auth.author!.display_name!)}`)
          .join('&')
      }
      // Handle multiple identifiers - they should appear as multiple rft_id parameters
      if (key === 'rft_id' && identifiers.length > 1) {
        return identifiers
          .map(id => `rft_id=${encodeURIComponent(id)}`)
          .join('&')
      }
      return `${key}=${encodeURIComponent(value)}`
    })
    .join('&')

  return coinsString
}

/**
 * Helper function to handle file upload and parsing
 */
export function uploadFile(file: File): Promise<Record<string, JsonValue>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
        const fileId = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        const records = (format: 'json' | 'csv') => parseImportFile(content, format).map((row, index) => ({ ...row, __importId: `${fileId}:${index}` }));
        
        if (file.type === 'application/json' || file.name.endsWith('.json')) {
          resolve(records('json'));
        } else if (file.type === 'text/csv' || file.name.endsWith('.csv')) {
          resolve(records('csv'));
        } else {
          reject(new Error('Unsupported file type. Please upload a JSON or CSV file.'));
        }
      } catch (error) {
        reject(new Error(`Failed to parse file: ${error instanceof Error ? error.message : 'Unknown error'}`));
      }
    };
    
    reader.onerror = () => {
      reject(new Error('Failed to read file'));
    };
    
    reader.readAsText(file);
  });
}

/**
 * Helper function to trigger file input dialog
 */
export function triggerFileUpload(accept: string = '.json,.csv'): Promise<File> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        resolve(file);
      } else {
        reject(new Error('No file selected'));
      }
    };
    
    input.click();
  });
}

/**
 * Gets the effective search ID by combining the store's currentSearchId with route-based fallback.
 * This is useful when components need the search ID but the store might not be populated yet
 * (e.g., when users land directly on a results page).
 * 
 * @param pathname - The current pathname from usePathname()
 * @param currentSearchId - The currentSearchId from useSearchFormStore()
 * @returns The effective search ID or undefined if not on a results page
 */
export function getEffectiveSearchId(pathname: string | null, currentSearchId?: string): string | undefined {
  // First priority: use store value if available
  if (currentSearchId) {
    return currentSearchId;
  }
  
  // Second priority: extract from route if on results page, in any workspace
  const path = pathname ? bareWorkspacePath(pathname) : null;
  if (path?.startsWith('/results')) {
    const match = path.match(/^\/results\/([^\/]+)/);
    if (!match) return undefined;
    try { return decodeURIComponent(match[1]); } catch { return undefined; }
  }
  
  return undefined;
}

/**
 * Whether the person points with a mouse or trackpad. A field focused as its dialog opens raises a phone's keyboard at
 * once, which pans the dialog's top off screen in Safari: such fields focus themselves only for a fine pointer.
 */
export const finePointer = () => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
