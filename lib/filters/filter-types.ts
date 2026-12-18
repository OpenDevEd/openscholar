/**
 * Filter Types
 * Shared type definitions for the filter display system
 */

import { AppIcon } from "@/components/icons";
import { SearchField } from "@/lib/types/search.types";
import { DateRange } from "react-day-picker";

/**
 * All possible filter types
 */
export type FilterType =
  | "field"
  | "sort"
  | "year"
  | "date"
  | "regions"
  | "countryFocus"
  | "language"
  | "review"
  | "rating"
  | "onlyRated"
  | "cites"
  | "citedBy"
  | "relatedTo"
  | "similarTo"
  | "workType"
  | "researchArea"
  | "sdg"
  | "openAccess"
  | "workLanguage"
  | "institutionType"
  | "funder"
  | "author"
  | "journal"
  | "institution"
  | "studyDesign"
  | "topCited"
  | "venuesOnly"
  | "minCitations"
  | "doiPrefix"
  | "indexed"
  | "hasAbstract"
  | "includeRetracted";

/**
 * Section categories for grouping filters
 */
export type FilterSectionType =
  | "search"
  | "time"
  | "geographic"
  | "content"
  | "ratings"
  | "citations";

/**
 * A single filter item with all display data
 */
export interface FilterItem {
  /** Unique key for React rendering */
  key: string;
  /** The type of filter */
  type: FilterType;
  /** Lucide icon component, the same one the sidebar card uses */
  icon: AppIcon;
  /** Human-readable label */
  label: string;
  /** Formatted display value */
  displayValue: string;
  /** A geographic filter's places, each with its name, a country with its flag before it. */
  places?: { id: string; name: string; country: boolean }[];
  /** Rating range for star display */
  ratingRange?: [number, number];
}

/**
 * A section containing multiple filter items
 */
export interface FilterSection {
  /** Section identifier */
  id: FilterSectionType;
  /** Section title */
  title: string;
  /** Filter items in this section */
  items: FilterItem[];
}

/**
 * Input parameters for building filter data
 * Matches the shape used by search results and tooltip props
 */
export interface FilterParams {
  field?: SearchField;
  /** What was typed in that field. Not a filter: it decides, with the field, which source the search runs on. */
  query?: string;
  sortBy?: string;
  yearRange?: [number, number];
  dateRange?: DateRange;
  filterType?: "date" | "year";
  isYearRangeEnabled?: boolean;
  selectedRegions?: string[];
  selectedCountryFocus?: string[];
  language?: string;
  reviewFilter?: boolean;
  ratingRange?: [number, number];
  onlyRatedPapers?: boolean;
  citesItemId?: string;
  citedByItemId?: string;
  relatedToItemId?: string;
  similarTo?: string[];
  researchAreas?: string[];
  sdgs?: string[];
  openAccessOnly?: boolean;
  workTypes?: string[];
  workLanguages?: string[];
  institutionTypes?: string[];
  funders?: string[];
  authors?: string[];
  journals?: string[];
  institutions?: string[];
  studyDesigns?: string[];
  topCitedOnly?: boolean;
  venuesOnly?: boolean;
  minCitations?: number | null;
  doiPrefix?: string | null;
  indexedFrom?: string | null;
  indexedTo?: string | null;
  hasAbstract?: boolean;
  includeRetracted?: boolean;
}
