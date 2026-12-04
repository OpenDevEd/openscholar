"use client";

import { FilterCountControl } from "@/components/shared/filter-count-control";
import React from "react";
import { SEMANTIC_FIELD } from "@/lib/search/source";
import { useSearchSource } from "@/lib/search/use-search-source";
import { FilterSidebar, type FilterSidebarProps } from "@/components/shared/filter-sidebar";
import { useFilterSidebarStore, getFilterSidebarDimensions } from "@/lib/store";
import {
  useIsMobile,
  useCurrentSearchFormState,
  useUpdateSearchFilter,
} from "@/lib/hooks";
import {
  isCitesFilterActive,
  isCitedByFilterActive,
  isRelatedToFilterActive,
  clearedFilterUpdates,
  clearedFilterUpdate,
  cn,
} from "@/lib/utils";
import { countActiveFilters, type FilterParams } from "@/lib/filters";
import { FilterChips } from "@/components/ui/filter-display";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DEFAULT_FILTERS } from "@/lib/utils";
import { SidebarContent } from "./search-sidebar";

/** The search's filters as its chips and the sidebar's count read them. */
function useActiveFilterParams(): FilterParams {
  const source = useSearchSource();
  const formState = useCurrentSearchFormState();
  return { ...formState, field: formState.currentSearchField === SEMANTIC_FIELD && source === "openalex" ? DEFAULT_FILTERS.field : formState.currentSearchField };
}

/**
 * The search's filters as a header band across the top of its box: each chip takes its filter off, and the sidebar's
 * count and Clear all close the row. Nothing while none is on.
 */
export function SearchFilterChips({ className }: { className?: string }) {
  const params = useActiveFilterParams();
  const updateFilter = useUpdateSearchFilter();
  const count = countActiveFilters(params);
  if (!count) return null;
  return (
    <div className={cn("flex items-center gap-2 border-b border-border-subtle bg-inset/60 ps-2 pe-1.5", className)}>
      {/* Sideways like the sidebar scrolls down: the edge with more fades, the bar shows under the chips on hover. */}
      <ScrollArea shades axis="x" type="hover" className="min-w-0 flex-1">
        <FilterChips filters={params} singleLine onRemove={(item) => updateFilter(clearedFilterUpdate(item.type))} className="pt-2 pb-2.5" />
      </ScrollArea>
      <FilterCountControl count={count} onClearAll={() => updateFilter(clearedFilterUpdates())} orientation="row" />
    </div>
  );
}

/** `store` holds whether it is open: the results page's own by default. */
export function SearchFilterSidebar({ store = useFilterSidebarStore }: { store?: FilterSidebarProps["useStore"] } = {}) {
  const isMobile = useIsMobile();

  const formState = useCurrentSearchFormState();
  const { citesItemId, citedByItemId, relatedToItemId } = formState;
  const updateFilter = useUpdateSearchFilter();
  const params = useActiveFilterParams();

  // Compute active filter states for conditional rendering
  const isCitesActive = isCitesFilterActive(citesItemId);
  const isCitedByActive = isCitedByFilterActive(citedByItemId);
  const isRelatedToActive = isRelatedToFilterActive(relatedToItemId);

  // Clear all filters
  const handleClearAllFilters = React.useCallback(() => {
    updateFilter(clearedFilterUpdates());
  }, [updateFilter]);

  // Active filter count
  const activeFiltersCount = countActiveFilters(params);

  // The filter content rendered by both desktop and mobile paths
  const filterContent = (
    <SidebarContent
      hideHeader
      isMobileSheet={isMobile}
      activeFiltersCount={activeFiltersCount}
      isCitesActive={isCitesActive}
      isCitedByActive={isCitedByActive}
      isRelatedToActive={isRelatedToActive}
      onClearAllFilters={handleClearAllFilters}
    />
  );

  // Mobile: render raw filter content (SidebarLayout handles the tab chrome)
  // FilterSidebar returns null on mobile, so we must bypass it
  if (isMobile) {
    return (
      <div className="w-full max-w-2xl mx-auto">
        {/* The sidebar's count and Clear all, which the filters' own tab has no corner for. */}
        {activeFiltersCount > 0 && (
          <div className="sticky top-0 z-10 mb-3 flex justify-end">
            <div className="rounded-lg border border-border-subtle bg-card p-1 shadow-sm">
              <FilterCountControl count={activeFiltersCount} onClearAll={handleClearAllFilters} orientation="row" />
            </div>
          </div>
        )}
        {filterContent}
      </div>
    );
  }

  // Desktop: wrap in FilterSidebar for glassmorphic chrome + collapse animation
  return (
    <FilterSidebar
      useStore={store}
      getDimensions={getFilterSidebarDimensions}
      activeFilterCount={activeFiltersCount}
      onClearAll={handleClearAllFilters}
    >
      {filterContent}
    </FilterSidebar>
  );
}
