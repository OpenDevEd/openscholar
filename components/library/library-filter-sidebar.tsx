"use client";

import React from "react";
import type { DateRange } from "react-day-picker";
import { FilterSidebar } from "@/components/shared/filter-sidebar";
import {
  useLibrarySidebarStore,
  getLibrarySidebarDimensions,
} from "@/lib/store";
import { useIsMobile } from "@/lib/hooks";
import type { LibrarySortCombined } from "@/lib/library/search-params";
import { LibraryFilterContent } from "./library-filter-content";

interface LibraryFilterSidebarProps {
  ratingRange: [number, number];
  onRatingRangeChange: (range: [number, number]) => void;
  isRatingActive: boolean;
  savedDateRange: DateRange | undefined;
  onSavedDateRangeChange: (range: DateRange | undefined) => void;
  isSavedDateActive: boolean;
  yearRange: [number, number];
  onYearRangeChange: (range: [number, number]) => void;
  onYearToggleEnabled: (enabled: boolean) => void;
  isYearActive: boolean;
  publicationDateRange: DateRange | undefined;
  onPublicationDateRangeChange: (range: DateRange | undefined) => void;
  isPublicationDateActive: boolean;
  collectionId: string | null;
  onCollectionChange: (id: string | null) => void;
  onManageCollections: () => void;
  onNewCollection: () => void;
  sort: LibrarySortCombined;
  onSortChange: (value: LibrarySortCombined) => void;
  activeFilterCount: number;
  onClearAll: () => void;
}

export function LibraryFilterSidebar(props: LibraryFilterSidebarProps) {
  const isMobile = useIsMobile();
  const { isCollapsed, _hasHydrated, toggle } = useLibrarySidebarStore();

  const filterContent = (
    <LibraryFilterContent
      ratingRange={props.ratingRange}
      onRatingRangeChange={props.onRatingRangeChange}
      isRatingActive={props.isRatingActive}
      savedDateRange={props.savedDateRange}
      onSavedDateRangeChange={props.onSavedDateRangeChange}
      isSavedDateActive={props.isSavedDateActive}
      yearRange={props.yearRange}
      onYearRangeChange={props.onYearRangeChange}
      onYearToggleEnabled={props.onYearToggleEnabled}
      isYearActive={props.isYearActive}
      publicationDateRange={props.publicationDateRange}
      onPublicationDateRangeChange={props.onPublicationDateRangeChange}
      isPublicationDateActive={props.isPublicationDateActive}
      collectionId={props.collectionId}
      onCollectionChange={props.onCollectionChange}
      onManageCollections={props.onManageCollections}
      onNewCollection={props.onNewCollection}
      sort={props.sort}
      onSortChange={props.onSortChange}
      isMobile={isMobile}
    />
  );

  // Mobile: render raw filter content (SidebarLayout handles the tab chrome)
  if (isMobile) {
    return (
      <div className="w-full max-w-2xl mx-auto">
        {filterContent}
      </div>
    );
  }

  // Desktop: wrap in FilterSidebar for glassmorphic chrome + collapse animation
  return (
    <FilterSidebar
      collapsed={isCollapsed}
      hydrated={_hasHydrated}
      onToggle={toggle}
      getDimensions={getLibrarySidebarDimensions}
      activeFilterCount={props.activeFilterCount}
      onClearAll={props.onClearAll}
    >
      {filterContent}
    </FilterSidebar>
  );
}
