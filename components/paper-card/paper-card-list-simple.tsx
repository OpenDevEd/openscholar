"use client";

import { CitationControl } from "@/components/citation-control";
import { PaperPageLink, PaperShare } from "@/components/papers/paper-links";

import { QueryMatchText } from "@/components/query-highlight";
import { usePathname } from "next/navigation";
import { useTranslations, useFormatter } from "next-intl";
import { getEffectiveSearchId } from "@/lib/utils";
import { RatingSelector } from "@/components/rating-selector";
import { SaveControl } from "@/components/library/save-control";
import { TooltipHint } from "@/components/ui/tooltip";
import { BookOpen, Quote } from "@/components/icons";
import { PaperIcon } from "@/components/papers/list-icons";
import { useAuthorFilter, useJournalFilter, useTranslate, useCitationHandlers } from "./hooks";
import { SimilarIconButton } from "./similar-button";
import {
  PaperCardProps,
  FocusCard,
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
    <FocusCard result={result} resultIndex={resultIndex} hide={hide}>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 px-2 py-3 @xs/card:px-3 @sm/card:gap-x-3 @sm/card:gap-y-1.5 @sm/card:p-4 @3xl/card:gap-y-3">
          {/* Rating - always visible */}
          <div
            role="group"
            className="flex max-w-full flex-shrink-0 flex-wrap items-center gap-2 empty:hidden"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {!hide?.rating && (
              <div className="flex items-center gap-2">
                <RatingSelector paper={result} />
                <SaveControl paper={result} compact />
              </div>
            )}
            {extra}
          </div>

          {/* When the byline has buttons, lift only the title above the ratings so Tab follows the rows. */}
          <div className="order-first flex min-w-0 grow basis-full flex-wrap items-center gap-1 @sm/card:contents @3xl/card:order-none @3xl/card:flex @3xl/card:basis-96 @3xl/card:gap-3">
            {/* Title and year */}
            <div className="min-w-0 grow basis-36 @sm/card:contents @3xl/card:block">
              <h3 dir="auto" className="order-first basis-full font-medium text-sm leading-tight line-clamp-2 @3xl/card:line-clamp-1 group-hover:text-primary transition-colors">
                <QueryMatchText text={displayTitle} />
                {result.publication_year != null && <span className="ms-1.5 text-muted-foreground font-normal">
                  ({result.publication_year})
                </span>}
              </h3>
              
              {/* Keep each author reachable. The journal can wrap to the next line or shorten beside the authors on a wide card. */}
              <div className="mt-0.5 hidden min-w-0 grow basis-[45%] flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground @sm/card:flex @3xl/card:flex-nowrap">
                {result.authorships?.length || result.authors_unparsed ? (
                  <span className="min-w-0 wrap-anywhere">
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
                  <span className="flex min-w-14 max-w-full shrink-[100] items-center gap-1.5 italic">
                    <PaperIcon icon={BookOpen} className="h-3 w-3 shrink-0" />
                    <JournalName source={result.primary_location?.source} selected={journalFilter.selected} onToggle={journalFilter.toggle} className="min-w-0 truncate" />
                  </span>
                )}
              </div>
            </div>

            {/* Screening badges - icon only */}
            <div
              role="group"
              className="hidden @md/card:flex max-w-full items-center gap-1 flex-wrap flex-shrink-0 empty:hidden"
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

          <div className="ms-auto flex items-center gap-0.5 @xs/card:gap-1 @sm/card:gap-3">
            <PaperPageLink paper={result} />
            <PaperShare paper={result} />
            <CitationControl paper={result} />
          </div>
        </div>
    </FocusCard>
  );
}
