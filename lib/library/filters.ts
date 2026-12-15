import type { CountedField, Range } from "@/convex/library/facets";
import type { LibraryView } from "@/convex/library/validators";

type LibraryFilters = Omit<LibraryView, "sortBy" | "sortOrder" | "searchText" | "collectionId"> & {
  /** Only papers with no rating, when the assistant is asked for them. */
  unrated?: boolean;
};

export type LibraryRange = { field: CountedField; range: Range | null };

/** What narrows a library or collection beyond the search words. With no ranges its own count suffices. */
export function libraryRanges(args: LibraryFilters) {
  const filters: LibraryRange[] = [];
  function add(field: CountedField, lower?: number, upper?: number) {
    if (lower !== undefined || upper !== undefined) filters.push({ field, range: { lower, upper } });
  }
  if (args.unrated) filters.push({ field: "rating", range: null });
  else add("rating", args.minRating, args.maxRating);
  add("publicationYear", args.yearFrom, args.yearTo);
  add("savedAt", args.savedAfter, args.savedBefore);
  return filters;
}
