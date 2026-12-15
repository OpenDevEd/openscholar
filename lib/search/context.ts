"use client";

import { createContext, useContext } from "react";
import type { SearchContextValue } from "./types";

// Shared controls can read the current search without loading the code that runs one.
export const SearchContext = createContext<SearchContextValue | undefined>(undefined);

export function useSearchOptional() {
  return useContext(SearchContext);
}

export function useSearch(): SearchContextValue {
  const context = useSearchOptional();
  if (context === undefined) throw new Error("useSearch must be used within a SearchProvider");
  return context;
}
