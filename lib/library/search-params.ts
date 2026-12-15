/**
 * Library URL Search Params Parsers
 *
 * Defines nuqs parsers for all library page URL state parameters.
 * These parsers handle serialization/deserialization of filter, sort,
 * search, and view mode state in the URL query string.
 */

import {
  parseAsString,
  parseAsInteger,
  parseAsStringLiteral,
} from "nuqs";
import { parseCalendarDay } from "../calendar-day";

// Combined sort values: "field:direction"
const librarySortCombinedValues = [
  "savedAt:desc",
  "savedAt:asc",
  "rating:desc",
  "rating:asc",
  "publicationYear:desc",
  "publicationYear:asc",
  "citedByCount:desc",
  "citedByCount:asc",
  "title:asc",
  "title:desc",
] as const;
export type LibrarySortCombined = (typeof librarySortCombinedValues)[number];

const libraryViewModes = ["list-simple", "list-detail", "grid-2", "grid-3"] as const;
export type LibraryViewMode = (typeof libraryViewModes)[number];

/**
 * Parse a combined sort param into separate sortBy and sortOrder for the Convex API.
 */
export function parseLibrarySort(combined: LibrarySortCombined): {
  sortBy: "savedAt" | "rating" | "publicationYear" | "citedByCount" | "title";
  sortOrder: "asc" | "desc";
} {
  const [sortBy, sortOrder] = combined.split(":") as [
    "savedAt" | "rating" | "publicationYear" | "citedByCount" | "title",
    "asc" | "desc",
  ];
  return { sortBy, sortOrder };
}

/**
 * Parser map for all library URL state parameters.
 *
 * Short param names for compact URLs:
 * - q: search text
 * - sort: combined sort field:direction (e.g. "savedAt:desc")
 * - rmin/rmax: rating range
 * - sf/st: saved-from / saved-to local dates (YYYY-MM-DD)
 * - yf/yt: year from/to
 * - view: view mode
 * - col: collection ID
 *
 * The page isn't in the URL: pages step by cursor, which a link can't replay.
 */
export const librarySearchParams = {
  q: parseAsString.withDefault(""),
  sort: parseAsStringLiteral(librarySortCombinedValues).withDefault("savedAt:desc"),
  rmin: parseAsInteger,
  rmax: parseAsInteger,
  sf: parseAsString,
  st: parseAsString,
  yf: parseAsInteger,
  yt: parseAsInteger,
  view: parseAsStringLiteral(libraryViewModes).withDefault("list-detail"),
  col: parseAsString, // Collection ID filter (null = all collections)
};

/** The picker, label and inclusive saved-at bounds all use the same local days. */
export function savedDates(sf: string | null, st: string | null) {
  const from = parseCalendarDay(sf);
  const to = parseCalendarDay(st);
  return {
    range: from || to ? { from, to } : undefined,
    savedAfter: from?.getTime(),
    savedBefore: to && new Date(to).setHours(23, 59, 59, 999),
  };
}
