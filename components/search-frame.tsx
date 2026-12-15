"use client";

import { createContext, useCallback, useContext, useState, useTransition, type ReactNode, type TransitionStartFunction } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { DEFAULT_SEARCH_PARAMS, type SearchParams } from "@/lib/search";
import { SearchProvider } from "@/lib/search/provider";
import { ResearchContext } from "@/lib/research/binding";
import { SidebarLayout } from "@/components/shared/sidebar-layout";
import { SearchFilterSidebar } from "@/components/search-filter-sidebar";
import { useFilterSidebarStore, useSearchHistoryStore } from "@/lib/store";
import { bareWorkspacePath } from "@/lib/workspaces/paths";
import { getEffectiveSearchId } from "@/lib/utils";
import { useResearchStatus } from "@/lib/research/provider";
import { useWatchedSearch } from "@/lib/research/reads";
import { useItemHome } from "@/components/workspaces/item-home";
import { parseSearchParamsFromUrl, readUrlQuestion, searchResultToParams } from "@/lib/search-params";
import { carriesSearch } from "@/lib/search/resolve-search-init";
import { useWorkspaceSlug } from "@/lib/workspaces/href";

type SearchFrameActions = {
  /** Opens the filter sidebar, as a search made on the home page does. */
  openFilters: () => void;
  /**
   * A search on its way from the home page: its question being written into a search, and the move to its results. Held
   * here, above the layout that swaps the page's content between a phone's and a wider one, so a resize mid-search keeps
   * the box waiting and a second search can't start.
   */
  converting: boolean;
  setConverting: (converting: boolean) => void;
  leaving: boolean;
  startLeaving: TransitionStartFunction;
};

const SearchFrameContext = createContext<SearchFrameActions>({ openFilters: () => {}, converting: false, setConverting: () => {}, leaving: false, startLeaving: (run) => run() });

export const useSearchFrame = () => useContext(SearchFrameContext);

/**
 * What a results page shows for its address: `ready` its saved search; `waiting` while it learns whether the account
 * has it or where it lives; `start` a search to make from the address (signed out, or not saved yet); `failed` when the
 * account couldn't be read; `lost` when it's in none of the person's workspaces and the address carries nothing to make
 * one from; `leave` when one this tab showed is gone.
 */
type ResultsGate = {
  page: "ready" | "waiting" | "start" | "failed" | "lost" | "leave";
  made: (id: string) => void;
  /** Whether this browser holds the search's saved copy yet: until a signed-in person's arrives, the address's filters show. */
  held: boolean;
  /** A question in the address is still being written into a search: there's nothing to fetch until it has been. */
  writing: boolean;
};

const ResultsGateContext = createContext<ResultsGate>({ page: "start", made: () => {}, held: false, writing: false });

/** The results page's gate, as the search frame worked it out (app/(search)/results/results-client-layout.tsx). */
export const useResultsGateOf = () => useContext(ResultsGateContext);

function useResultsGate(searchId: string | undefined): ResultsGate {
  const account = useContext(ResearchContext);
  const params = useSearchParams();
  const parsed = parseSearchParamsFromUrl(params);
  const question = readUrlQuestion(params) !== "";
  const carried = carriesSearch(parsed) || question;
  const watched = useWatchedSearch(account ? searchId : undefined);
  const saved = useSearchHistoryStore((state) => searchId !== undefined && state.getSearchResult(searchId) !== undefined);
  // A search this workspace doesn't have may be in another of the person's, where ItemHome opens it:
  // nothing is made here until that's known (#651).
  const unknown = account !== null && searchId !== undefined && !saved && watched === "missing";
  const home = useItemHome(unknown ? { kind: "search", id: searchId } : null);
  const slug = useWorkspaceSlug();
  // It also opens under another ID where a link to a shared search carries the one its own workspace knows it by (#653).
  const elsewhere = unknown && (home === undefined || (home !== null && (home.slug !== slug || home.id !== undefined)));
  // The searches this tab has shown or made. Once one is gone, deleted in another tab, moved where the
  // person can't follow, or refused by the server before its page arrived, the tab leaves for search, at
  // once or when Back returns to it: a new one is made only at an address never opened here.
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
  if (saved && searchId !== undefined && !shown.has(searchId)) setShown(new Set(shown).add(searchId));
  const made = useCallback((id: string) => setShown((ids) => new Set(ids).add(id)), []);
  const gone = account !== null && searchId !== undefined && !saved && shown.has(searchId);
  const page: ResultsGate["page"] =
    gone && unknown && home === null ? "leave"
    // An existing account record owns its state. A stale URL must not overwrite it, so the
    // page waits to learn whether the account has this search.
    : account && watched === "failed" ? "failed"
    // A search this browser already holds, such as one just made on the home page, shows at once: its copy is the account's.
    : (account && watched === "loading" && !saved) || elsewhere || gone ? "waiting"
    // A search in none of the person's workspaces and not shared with them, as one a chat they were given names: its
    // address alone carries nothing to make their own copy from, so the page says so in place of an empty search.
    : unknown && home === null && !carried ? "lost"
    : account && saved ? "ready"
    : "start";
  return { page, made, held: account === null || saved, writing: question && !parsed.q?.trim() };
}

/**
 * The home page and the results pages in one frame (app/(search)/layout.tsx): one search state and one filter sidebar,
 * kept on screen from the home page to the results a search opens and back, with their scroll and anything opened in them.
 *
 * On the home page the search isn't made yet: its filters are held here (those of the search last shown, or none), nothing
 * is fetched, the sidebar starts folded each time the page is arrived at, and making a search opens it, there and on its
 * results. A results page reads its
 * search from its saved copy, or from the address until that has arrived.
 */
export function SearchFrame({ children }: { children: ReactNode }) {
  const tc = useTranslations("common");
  const pathname = usePathname();
  const onHome = bareWorkspacePath(pathname) === "/";
  const [homeParams, setHomeParams] = useState<SearchParams>(DEFAULT_SEARCH_PARAMS);
  const [homeOpen, setHomeOpen] = useState(false);
  // The search a results page last showed, whose filters the home page starts its next search with.
  const shownId = onHome ? undefined : getEffectiveSearchId(pathname);
  const [lastShown, setLastShown] = useState(shownId);
  if (shownId !== undefined && shownId !== lastShown) setLastShown(shownId);
  // Arriving at the home page starts a new search with the sidebar folded, keeping the filters of the search left (as the
  // box keeps its words), so a related search needs no filters set again. They show as chips in the box.
  const [wasHome, setWasHome] = useState(onHome);
  if (wasHome !== onHome) {
    setWasHome(onHome);
    if (onHome) {
      const left = lastShown === undefined ? undefined : useSearchHistoryStore.getState().getSearchResult(lastShown);
      setHomeParams(left ? { ...DEFAULT_SEARCH_PARAMS, ...searchResultToParams(left), page: DEFAULT_SEARCH_PARAMS.page } : DEFAULT_SEARCH_PARAMS);
      setHomeOpen(false);
    }
  }
  const remembered = useFilterSidebarStore();
  const { ready, error } = useResearchStatus();
  const searchId = shownId;
  const gate = useResultsGate(searchId);
  // A results page opened from its address waits for its saved copy, whose filters win over the address's: until then
  // the sidebar shows the address's, dimmed and still. A page with no search to filter (the account couldn't be read, or
  // the search is gone) has no sidebar.
  const away = !onHome && ((error !== null && !ready) || gate.page === "failed" || gate.page === "lost");
  const waiting = !onHome && !away && (!ready || (searchId !== undefined && !gate.held));
  const openFilters = () => {
    setHomeOpen(true);
    remembered.setCollapsed(false);
  };
  const [converting, setConverting] = useState(false);
  const [leaving, startLeaving] = useTransition();
  return (
    <SearchFrameContext value={{ openFilters, converting, setConverting, leaving, startLeaving }}>
      <ResultsGateContext value={gate}>
        <SearchProvider local={onHome ? { searchId: "", params: homeParams, onParamsChange: (updates) => setHomeParams((value) => ({ ...value, ...updates })), idle: true } : undefined} idle={!onHome && (!ready || searchId === undefined || gate.writing || (gate.page !== "ready" && gate.page !== "start"))}>
          <SidebarLayout
            sidebar={
              <SearchFilterSidebar
                collapsed={onHome ? !homeOpen : remembered.isCollapsed}
                hydrated={onHome || remembered._hasHydrated}
                onToggle={onHome ? () => setHomeOpen((open) => !open) : remembered.toggle}
                waiting={waiting}
                away={away}
              />
            }
            contentTabLabel={onHome ? tc("search") : undefined}
            sidebarHidden={away}
            page={onHome ? "home" : "results"}
          >
            {children}
          </SidebarLayout>
        </SearchProvider>
      </ResultsGateContext>
    </SearchFrameContext>
  );
}
