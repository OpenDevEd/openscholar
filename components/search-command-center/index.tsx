"use client";

import React, { useState } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { subtleSpring } from "@/lib/animation-config";
import { useSearchHistoryStore, useUIStore } from "@/lib/store";
import { SearchCommandHeader } from "./search-command-header";
import { SearchCommandBody } from "./search-command-body";
import { SearchCommandFooter } from "./search-command-footer";
import { ScreeningExpansion } from "./screening-expansion";
import { AutoHeight } from "@/components/ui/auto-height";
import { SearchFilterChips } from "@/components/search-filter-sidebar";

export type { CommandCenterMode } from "./types";
import type { CommandCenterMode } from "./types";

interface SearchCommandCenterProps {
  searchId: string;
  totalCount: number;
  /** What the count says, when a filter on this page leaves fewer than the search found. */
  shownCount?: number;
  currentQuery: string;
  isLoading?: boolean;
  isValidating?: boolean;
  onDownloadAllJSON?: () => void;
  onDownloadAllCSV?: () => void;
  onDownloadAllEssentialJSON?: () => void;
  onDownloadAllEssentialCSV?: () => void;
  /**
   * For building a query, not acting on results: leaves out downloads, the
   * share link, results translation and screening. The question, AI help,
   * query translation and query history all stay.
   */
  queryOnly?: boolean;
}

export function SearchCommandCenter({
  searchId,
  totalCount,
  shownCount,
  currentQuery,
  isLoading = false,
  isValidating = false,
  onDownloadAllJSON,
  onDownloadAllCSV,
  onDownloadAllEssentialJSON,
  onDownloadAllEssentialCSV,
  queryOnly = false,
}: SearchCommandCenterProps) {
  const [mode, setMode] = useState<CommandCenterMode>("search");
  const screenStateKey = searchId || "__active";
  const screeningPanelId = `screening-panel-${searchId || "active"}`;
  const isScreeningOpen = useUIStore(
    (state) => state.screeningPanelOpenBySearchId[screenStateKey] || false
  );
  const toggleScreeningPanel = useUIStore((state) => state.toggleScreeningPanel);
  const screeningQuestionCount = useSearchHistoryStore(
    (state) =>
      state.searchHistory.find((item) => item.id === searchId)?.screeningQuestions
        ?.length || 0
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={subtleSpring}
      className={cn(
        "command-center relative rounded-2xl overflow-hidden",
        "bg-card",
        "border border-border-subtle",
        "shadow-surface",
        "transition-shadow duration-300",
        "focus-within:shadow-xl focus-within:shadow-primary/[0.05]",
        "focus-within:border-primary/20"
      )}
    >
      {/* Subtle gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-br from-primary/[0.02] via-transparent to-transparent pointer-events-none" />

      {/* Header with mode tabs and actions */}
      <SearchCommandHeader
        searchId={searchId}
        mode={mode}
        onModeChange={setMode}
        onDownloadAllJSON={onDownloadAllJSON}
        onDownloadAllCSV={onDownloadAllCSV}
        onDownloadAllEssentialJSON={onDownloadAllEssentialJSON}
        onDownloadAllEssentialCSV={onDownloadAllEssentialCSV}
        isLoading={isLoading || isValidating}
        queryOnly={queryOnly}
      />

      {/* The search's filters, a band over its fields that slides open with the first one. */}
      <AutoHeight><SearchFilterChips className="ps-4 pe-3" /></AutoHeight>

      {/* Body - switches between search and adjust modes */}
      <SearchCommandBody
        mode={mode}
        searchId={searchId}
        currentQuery={currentQuery}
        isLoading={isLoading}
        isValidating={isValidating}
      />

      {/* Footer with results count and screening toggle */}
      <SearchCommandFooter
        totalCount={totalCount}
        shownCount={shownCount}
        currentQuery={currentQuery}
        isScreeningOpen={isScreeningOpen}
        onScreeningToggle={() => toggleScreeningPanel(screenStateKey)}
        screeningPanelId={screeningPanelId}
        screeningQuestionCount={screeningQuestionCount}
        searchId={searchId}
        isLoading={isLoading || isValidating}
        queryOnly={queryOnly}
      />

      {/* Screening panel expansion */}
      {!queryOnly && (
        <ScreeningExpansion
          isOpen={isScreeningOpen}
          searchId={searchId}
          panelId={screeningPanelId}
        />
      )}
    </motion.div>
  );
}
