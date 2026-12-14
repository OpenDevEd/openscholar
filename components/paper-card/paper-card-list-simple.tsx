"use client";

import { CitationControl } from "@/components/citation-control";
import { PaperPageLink, PaperShare } from "@/components/papers/paper-links";

import React from "react";
import { QueryMatchText } from "@/components/query-highlight";
import { usePathname } from "next/navigation";
import { useTranslations, useFormatter } from "next-intl";
import { workToCoins } from "@/lib/utils";
import { useUIStore } from "@/lib/store";
import { getEffectiveSearchId } from "@/lib/utils";
import { useIsTablet } from "@/lib/hooks/use-media-query";
import { openFocusMode } from "@/lib/search-actions";
import { RatingSelector } from "@/components/rating-selector";
import { SaveControl } from "@/components/library/save-control";
import { TooltipHint } from "@/components/ui/tooltip";
import { BookOpen, Quote } from "@/components/icons";
import { PaperIcon } from "@/components/papers/list-icons";
import { useAuthorFilter, useJournalFilter, useTranslate, useCitationHandlers } from "./hooks";
import { SimilarIconButton } from "./similar-button";
import { cn } from "@/lib/utils";
import {
  PaperCardProps,
  CardContainer,
  OpenAccessBadge,
  DOIBadge,
  AuthorNames,
  JournalName,
  DownloadMenuCompact,
  TranslationToggle,
  ScreeningResponses,
} from "./shared";
export function PaperCardListSimple({
  result,
  resultIndex,
  onDownloadItem,
  onDownloadEssentialItem,
  hide,
  extra,
}: PaperCardProps) {
  const pathname = usePathname();
  const tp = useTranslations("paperCard");
  const format = useFormatter();
  const { isFocusModeOpen } = useUIStore();
  const isMobile = useIsTablet();

  const { handleCitesSearch } = useCitationHandlers(result.id);

  const { 
    translatedContent, 
    showTranslated, 
    isTranslating, 
    setShowTranslated
  } = useTranslate(result);

  const displayTitle = showTranslated && translatedContent
    ? translatedContent.translatedTitle
    : result.title;

  const authorFilter = useAuthorFilter();
  const journalFilter = useJournalFilter();

  const journal = result.primary_location?.source?.display_name || "";

  return (
    <CardContainer className="overflow-hidden">
      {/* COINS metadata span */}
      {!isFocusModeOpen && (
        <span
          className="Z3988"
          title={workToCoins(result)}
          style={{ display: "none" }}
        />
      )}
      
      <div
        role={hide?.focusMode ? undefined : "button"}
        tabIndex={hide?.focusMode ? undefined : 0}
        onClick={hide?.focusMode ? undefined : () => openFocusMode(isMobile, resultIndex, result.id)}
        onKeyDown={hide?.focusMode ? undefined : (e) => e.key === "Enter" && openFocusMode(isMobile, resultIndex, result.id)}
        className={cn("w-full text-start", !hide?.focusMode && "cursor-pointer")}
      >
        <div className="flex items-center gap-3 p-3 @sm/card:p-4">
          {/* Rating - always visible */}
          <div
            role="group"
            className="flex flex-shrink-0 items-center gap-2"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {!hide?.rating && (
              <div className="flex items-center gap-2">
                <RatingSelector paper={result} variant="compact" />
                <SaveControl paper={result} compact />
              </div>
            )}
            {extra}
          </div>

          {/* Main content area */}
          <div className="flex-1 min-w-0 flex flex-col @sm/card:flex-row @sm/card:items-center gap-1 @sm/card:gap-3">
            {/* Title and year */}
            <div className="flex-1 min-w-0">
              <h3 dir="auto" className="font-medium text-sm leading-tight line-clamp-1 group-hover:text-primary transition-colors">
                <QueryMatchText text={displayTitle} />
                {result.publication_year != null && <span className="ms-1.5 text-muted-foreground font-normal">
                  ({result.publication_year})
                </span>}
              </h3>
              
              {/* Authors and journal - hidden on smallest, visible on @sm. The journal gives up its room first, so an author control is cut only once the journal is down to its icon. */}
              <div className="hidden @sm/card:flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                {result.authorships?.length || result.authors_unparsed ? (
                  <span className="min-w-0 overflow-clip text-ellipsis whitespace-nowrap">
                    <AuthorNames
                      authorships={result.authorships ?? []}
                      unparsed={result.authors_unparsed}
                      maxLength={60}
                      selected={authorFilter.selected}
                      onToggleAuthor={authorFilter.toggle}
                    />
                  </span>
                ) : null}
                {journal && (
                  <span className="flex min-w-3 shrink-[100] items-center gap-1.5 italic">
                    <PaperIcon icon={BookOpen} className="h-3 w-3 shrink-0" />
                    <JournalName source={result.primary_location?.source} selected={journalFilter.selected} onToggle={journalFilter.toggle} className="min-w-0 truncate" />
                  </span>
                )}
              </div>
            </div>

            {/* Screening badges - icon only */}
            <div
              role="group"
              className="hidden @md/card:flex items-center gap-1 flex-wrap flex-shrink-0"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <ScreeningResponses data={result} variant="icons-only" />
            </div>

            {/* Citation count badge */}
            <div
              role="group"
              className="hidden @sm/card:flex items-center gap-1 flex-shrink-0"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <TooltipHint label={tp("citedByCount", { count: format.number(result.cited_by_count ?? 0) })}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCitesSearch();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      handleCitesSearch();
                    }
                  }}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium ink-cites hover:bg-cites/10 transition-colors cursor-pointer"
                >
                  <PaperIcon icon={Quote} className="h-3 w-3" />
                  <span>{format.number(result.cited_by_count ?? 0)}</span>
                </div>
              </TooltipHint>
            </div>

            {/* Quick actions */}
            <div
              role="group"
              className="hidden @md/card:flex items-center gap-1 flex-shrink-0"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <TranslationToggle
                isTranslating={isTranslating}
                translatedContent={translatedContent}
                showTranslated={showTranslated}
                setShowTranslated={setShowTranslated}
                variant="compact"
              />
              <OpenAccessBadge
                isOA={result.open_access?.is_oa}
                oaUrl={result.open_access?.oa_url}
                compact
              />
              <DOIBadge doi={result.doi} compact />
              <SimilarIconButton paperId={result.id} />
              {!hide?.download && (
                <DownloadMenuCompact
                  onDownloadJSON={() => onDownloadItem(result, "json")}
                  onDownloadCSV={() => onDownloadItem(result, "csv")}
                  onDownloadEssentialJSON={() => onDownloadEssentialItem(result, "json")}
                  onDownloadEssentialCSV={() => onDownloadEssentialItem(result, "csv")}
                />
              )}
            </div>
          </div>

          <PaperPageLink paper={result} />
          <PaperShare paper={result} />
          <CitationControl paper={result} />

          {/* Mobile citation count */}
          <div
            role="group"
            className="@sm/card:hidden flex items-center gap-1 flex-shrink-0 text-xs ink-cites"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <PaperIcon icon={Quote} className="h-3 w-3" />
            <span className="font-medium">{format.number(result.cited_by_count ?? 0)}</span>
          </div>
        </div>
      </div>
    </CardContainer>
  );
}
