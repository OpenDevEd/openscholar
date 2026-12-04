"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { SearchProvider, DEFAULT_SEARCH_PARAMS, type SearchParams } from "@/lib/search";
import { ResearchContext } from "@/lib/research/binding";
import { SidebarLayout } from "@/components/shared/sidebar-layout";
import { SearchFilterSidebar } from "@/components/search-filter-sidebar";
import { useFilterSidebarStore, useSearchHistoryStore } from "@/lib/store";
import { bareWorkspacePath } from "@/lib/workspaces/paths";
import { getEffectiveSearchId } from "@/lib/utils";

const SearchFrameContext = createContext<{ openFilters: () => void }>({ openFilters: () => {} });

/** Opens the filter sidebar, as a search made on the home page does. */
export const useSearchFrame = () => useContext(SearchFrameContext);

/**
 * The home page and the results pages in one frame (app/(search)/layout.tsx): one search state and one filter sidebar,
 * kept on screen from the home page to the results a search opens and back, with their scroll and anything opened in them.
 *
 * On the home page the search isn't made yet: its filters are held here, nothing is fetched, the sidebar starts folded
 * each time the page is arrived at, and making a search opens it, there and on its results. A results page reads its
 * search from the address and the saved copy, as before.
 */
export function SearchFrame({ children }: { children: ReactNode }) {
  const tc = useTranslations("common");
  const pathname = usePathname();
  const onHome = bareWorkspacePath(pathname) === "/";
  const [homeParams, setHomeParams] = useState<SearchParams>(DEFAULT_SEARCH_PARAMS);
  const [homeOpen, setHomeOpen] = useState(false);
  // Arriving at the home page starts a new search: its filters cleared and the sidebar folded.
  const [wasHome, setWasHome] = useState(onHome);
  if (wasHome !== onHome) {
    setWasHome(onHome);
    if (onHome) {
      setHomeParams(DEFAULT_SEARCH_PARAMS);
      setHomeOpen(false);
    }
  }
  const remembered = useFilterSidebarStore();
  // A results page opened from its address waits for its saved copy, whose filters win over the address's: until then
  // the sidebar shows the address's, dimmed and still.
  const account = useContext(ResearchContext);
  const searchId = onHome ? undefined : getEffectiveSearchId(pathname);
  const saved = useSearchHistoryStore((state) => searchId !== undefined && state.getSearchResult(searchId) !== undefined);
  const waiting = account !== null && searchId !== undefined && !saved;
  const openFilters = () => {
    setHomeOpen(true);
    remembered.setCollapsed(false);
  };
  return (
    <SearchFrameContext value={{ openFilters }}>
      <SearchProvider local={onHome ? { searchId: "", params: homeParams, onParamsChange: (updates) => setHomeParams((value) => ({ ...value, ...updates })), idle: true } : undefined}>
        <SidebarLayout
          sidebar={
            <SearchFilterSidebar
              collapsed={onHome ? !homeOpen : remembered.isCollapsed}
              hydrated={onHome || remembered._hasHydrated}
              onToggle={onHome ? () => setHomeOpen((open) => !open) : remembered.toggle}
              waiting={waiting}
            />
          }
          contentTabLabel={onHome ? tc("search") : undefined}
        >
          {children}
        </SidebarLayout>
      </SearchProvider>
    </SearchFrameContext>
  );
}
