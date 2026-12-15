"use client";

import { useCallback, useEffect, useRef } from "react";
import { create } from "zustand";
import { DEFAULT_FILTERS } from "@/lib/utils";
import { useSearchHistoryStore } from "@/lib/store";
import type { QueryHistoryEntry } from "@/lib/types";
import type { SetQueryOptions } from "@/lib/search/types";
import { useSearchHistoryEntries } from "@/lib/research/history";

// One position per search, retained across visits and tab switches.
const useQueryHistoryIndexStore = create<{
  indices: Record<string, number>;
  set: (searchId: string, index: number) => void;
}>((set) => ({
  indices: {},
  set: (searchId, index) =>
    set((state) => ({ indices: { ...state.indices, [searchId]: index } })),
}));

/** How many steps before the oldest read query the arrows read older ones. */
const HISTORY_READ_AHEAD = 5;

/**
 * Search and Adjust share one read, including while both tabs are on screen.
 * The position is kept as steps back from the newest query, so reading older queries
 * (lib/research/history.ts) doesn't move it.
 */
export function useQueryHistory(searchId: string) {
  const currentSearchResult = useSearchHistoryStore((state) =>
    searchId ? state.searchHistory.find((item) => item.id === searchId) : null
  );
  const stepsBack = useQueryHistoryIndexStore((s) => s.indices[searchId] ?? 0);
  // A position kept from an earlier visit is read with the first page.
  const history = useSearchHistoryEntries(currentSearchResult, "query", true, stepsBack + HISTORY_READ_AHEAD + 1);
  const setStepsBack = useQueryHistoryIndexStore((s) => s.set);
  const prevTotalRef = useRef(history.total);

  // Jump to latest only when a NEW entry is added (not when navigating)
  useEffect(() => {
    if (history.total > prevTotalRef.current) {
      setStepsBack(searchId, 0);
    }
    prevTotalRef.current = history.total;
  }, [history.total, searchId, setStepsBack]);

  return { ...history, searchId, stepsBack, setStepsBack };
}

export type QueryHistory = ReturnType<typeof useQueryHistory>;

/** Keep pending presses with the arrows that received them, so switching tabs
 * can discard a late answer without dropping the shared history subscription. */
export function useQueryHistoryArrows(history: QueryHistory, setQuery: (q: string, options?: SetQueryOptions) => void) {
  const { searchId: key, stepsBack, setStepsBack, entries: queryHistory } = history;
  const loadedIndex = queryHistory.length - 1 - stepsBack;

  // Entries from before scopes were saved are keyword queries.
  const showEntry = useCallback(
    (entry: QueryHistoryEntry) =>
      setQuery(entry.query, { skipHistory: true, field: entry.field ?? DEFAULT_FILTERS.field }),
    [setQuery],
  );

  const canGoPrevious = stepsBack < history.total - 1;
  const canGoNext = stepsBack > 0;

  // Older queries are read a few steps before the arrows reach them. A step to one not read
  // yet, from a place kept from an earlier visit or pressed during a read, reads it first;
  // a press during that read steps on from where the read will land. The read's result is
  // dropped if anything else moved meanwhile: a new query, another search, or these arrows
  // going away.
  const readToken = useRef(0);
  const pendingTarget = useRef<number | null>(null);
  useEffect(() => () => { readToken.current += 1; pendingTarget.current = null; }, [key]);
  const step = useCallback(async (delta: -1 | 1) => {
    const from = pendingTarget.current ?? stepsBack;
    const target = from - delta;
    if (target < 0 || target >= history.total) return;
    const loaded = pendingTarget.current === null ? queryHistory[loadedIndex + delta] : undefined;
    if (loaded) {
      if (loadedIndex + delta <= HISTORY_READ_AHEAD && history.hasOlder) history.loadOlder();
      setStepsBack(key, target);
      showEntry(loaded);
      return;
    }
    const token = ++readToken.current;
    pendingTarget.current = target;
    const positions = useQueryHistoryIndexStore.getState().indices;
    try {
      const entry = await history.readAt(target);
      if (token !== readToken.current || useQueryHistoryIndexStore.getState().indices !== positions) return;
      if (!entry) return;
      setStepsBack(key, target);
      showEntry(entry);
    } catch (error) {
      console.error("Couldn't read an earlier query of this search", { searchId: key, stepsBack: target, error });
    } finally {
      if (token === readToken.current) pendingTarget.current = null;
    }
  }, [loadedIndex, stepsBack, queryHistory, showEntry, key, setStepsBack, history]);
  const goToPrevious = useCallback(() => { if (canGoPrevious) void step(-1); }, [canGoPrevious, step]);
  const goToNext = useCallback(() => { if (canGoNext) void step(1); }, [canGoNext, step]);

  return {
    historyIndex: Math.max(0, history.total - 1 - stepsBack),
    historyLength: history.total,
    canGoPrevious,
    canGoNext,
    goToPrevious,
    goToNext,
  };
}
