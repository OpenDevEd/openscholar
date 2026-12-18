"use client";

import { createContext, useContext } from "react";
import { useDbFlags } from "@/lib/feature-flags/provider";
import { searchSourceIn, sourceForFilters, type SearchSource } from "./source";

const Pinned = createContext<SearchSource | null>(null);

/** Everything inside searches this source whatever the site's is: a community's source dialog, which asks OpenAlex. */
export const PinSearchSource = Pinned.Provider;

/** The source this part of the page searches. It comes with the page's flags, so it's right from the first frame. */
export function useSearchSource(): SearchSource {
  const pinned = useContext(Pinned);
  const flags = useDbFlags();
  return pinned ?? searchSourceIn(flags);
}

/**
 * The source a search with these filters runs on (`sourceForFilters`): the one its filters are offered, shown and
 * counted by, so a filter that source serves is never hidden while it narrows the results. `typed` is the search's
 * field and what was typed in it, which in OQL can name a filter only OpenAlex serves.
 */
export const useSourceFor = (filters: Parameters<typeof sourceForFilters>[0], typed: { field?: string; query?: string }): SearchSource =>
  sourceForFilters({ ...filters, searchField: typed.field }, useSearchSource(), typed.query);
