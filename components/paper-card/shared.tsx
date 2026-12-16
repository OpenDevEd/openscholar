"use client";

import React, { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { TooltipHint } from "@/components/ui/tooltip";
import { DownloadMenu } from "@/components/download-menu";
import {
  Quote,
  Network,
  FileText,
  ExternalLink,
  Check,
  X,
  Minus,
  Users,
  BookOpen,
  Building,
  Table,
  AiIcon,
  TranslateIcon, Compass } from "@/components/icons";
import { PaperIcon } from "@/components/papers/list-icons";
import { cn, workToCoins } from "@/lib/utils";
import { openFocusMode } from "@/lib/search-actions";
import { usePaperFocus } from "@/lib/store/focus";
import type { FilterValue } from "@/lib/hooks";
import { authorValue, useScreening, type TranslationContent } from "./hooks";
import { institutionId, sourceId } from "@/lib/openalex/ids";
import { AuthorHoverCard, InstitutionHoverCard } from "@/components/entity-cards";
import { useUIStore } from "@/lib/store";
import { useTranslations, useFormatter } from "next-intl";
import type { PaperResult } from "@/lib/types";

// ==================== Types ====================

export interface PaperCardProps {
  result: PaperResult;
  resultIndex: number;
  onDownloadItem: (item: PaperResult, format: "json" | "csv") => void;
  onDownloadEssentialItem: (item: PaperResult, format: "json" | "csv") => void;
  viewMode?: "list-simple" | "list-detail" | "grid-2" | "grid-3";
  /** Controls to leave out where they cannot be used, such as an import preview. */
  hide?: PaperCardHide;
  /** Shown after the rating and save controls, such as who added the paper to a workspace and its collection ratings. */
  extra?: React.ReactNode;
}

export interface PaperCardHide {
  /** Ratings belong to a saved search, not to a preview. */
  rating?: boolean;
  download?: boolean;
  focusMode?: boolean;
}

export interface ScreeningBadgeProps {
  displayState: "checked" | "crossed" | "unchecked" | "loading";
  index: number;
  question: string;
  variant?: "default" | "icon-only";
}

export interface TranslationToggleProps {
  isTranslating: boolean;
  translatedContent: TranslationContent | null;
  showTranslated: boolean;
  setShowTranslated: (show: boolean) => void;
  variant?: "full" | "compact";
}

// ==================== Utility Functions ====================

/** How many of the authors fit in `maxLength` characters, before "et al.". */
function authorsShown(authorships: { author: { display_name: string } }[], maxLength: number): number {
  let length = authorships[0].author.display_name.length;
  let count = 1;
  for (; count < authorships.length; count++) {
    length += 2 + authorships[count].author.display_name.length;
    if (length > maxLength) break;
  }
  return count;
}

export function finalState(
  isQuestionAnswered: boolean | null,
  isQuestionLoading: boolean,
  isQuestionMissing: boolean
): "checked" | "crossed" | "unchecked" | "loading" {
  // Priority: answered > loading > missing
  // Questions with answers should never show spinner
  if (isQuestionAnswered != null)
    return isQuestionAnswered === true
      ? "checked"
      : isQuestionAnswered === false
      ? "crossed"
      : "unchecked";
  if (isQuestionLoading) return "loading";
  if (isQuestionMissing) return "unchecked";
  return "unchecked";
}

// ==================== Shared Components ====================

export function TranslationToggle({
  isTranslating,
  translatedContent,
  showTranslated,
  setShowTranslated,
  variant = "full",
}: TranslationToggleProps) {
  const tc = useTranslations("common");
  if (translatedContent && translatedContent.noTranslationNeeded) return null;

  const hasToggleContent =
    translatedContent &&
    !translatedContent.noTranslationNeeded;
  if (!isTranslating && !hasToggleContent) return null;

  if (variant === "compact") {
    // Icon-only version for compact layouts
    if (!translatedContent) {
      if (isTranslating) {
        return (
          <TooltipHint label={tc("translating")}>
            <div role="img" aria-label={tc("translating")} className="flex items-center justify-center p-1.5 rounded-md bg-info/10">
              <TranslateIcon working size={12} className="h-3 w-3" />
            </div>
          </TooltipHint>
        );
      }
      return null;
    }

    return (
      <TooltipHint label={showTranslated ? tc("showOriginal") : tc("showTranslation")}>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setShowTranslated(!showTranslated);
          }}
          className={cn(
            "flex items-center justify-center p-1.5 rounded-md text-xs font-medium transition-colors",
            showTranslated
              ? "bg-info/15 ink-info"
              : "bg-muted text-muted-foreground hover:bg-accent"
          )}
        >
          {showTranslated ? tc("originalShort") : tc("translationShort")}
        </button>
      </TooltipHint>
    );
  }

  // Full version for detailed layouts
  return (
    <div className="flex items-center gap-2 mb-2">
      {isTranslating && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <TranslateIcon working size={12} className="h-3 w-3" />
          <span>{tc("translating")}</span>
        </div>
      )}

      {translatedContent &&
        !translatedContent.noTranslationNeeded && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowTranslated(!showTranslated);
            }}
            className="text-xs text-primary hover:text-primary/80 font-medium transition-colors"
          >
            {showTranslated ? tc("showOriginal") : tc("showTranslation")}
          </button>
        )}
    </div>
  );
}

export function ScreeningResponses({
  data,
  expandShortcut,
  variant,
}: {
  data: { id: string; title?: string; abstract?: string };
  expandShortcut?: string;
  variant?: "default" | "mobile" | "icons-only";
}) {
  const tp = useTranslations("paperCard");
  const tc = useTranslations("common");
  const {
    screeningQuestions,
    myExistingResponses,
    myLoadingQuestions,
    myMissingResponses,
    isScreeningPanelOpen,
  } = useScreening(data);

  const showExpandedView = useUIStore((state) => state.expandedScreeningDetails[data.id] || false);
  const setScreeningDetailExpanded = useUIStore((state) => state.setScreeningDetailExpanded);

  useEffect(() => {
    if (!expandShortcut) return;

    const handleKeyPress = (event: KeyboardEvent) => {
      if (
        event.key === expandShortcut &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey
      ) {
        setScreeningDetailExpanded(data.id, !showExpandedView);
      }
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [expandShortcut, data.id, showExpandedView, setScreeningDetailExpanded]);

  if (!isScreeningPanelOpen || screeningQuestions.length === 0) return null;

  // Icons-only variant for compact layouts
  if (variant === "icons-only") {
    return (
      <div className="flex items-center gap-1 flex-wrap">
        {screeningQuestions.map((question, index) => {
          const isQuestionAnswered = myExistingResponses[question.question];
          const isQuestionLoading = myLoadingQuestions.has(question.question);
          const isQuestionMissing = myMissingResponses.includes(question.question);
          const displayState = finalState(isQuestionAnswered, isQuestionLoading, isQuestionMissing);

          return (
            <ScreeningBadge
              key={question.question}
              displayState={displayState}
              index={index}
              question={question.question}
              variant="icon-only"
            />
          );
        })}
      </div>
    );
  }

  // Full variant with expandable table
  return (
    <div className="mb-3">
      <div className="flex flex-wrap gap-2 items-center">
        {screeningQuestions.map((question, index) => {
          const isQuestionAnswered = myExistingResponses[question.question];
          const isQuestionLoading = myLoadingQuestions.has(question.question);
          const isQuestionMissing = myMissingResponses.includes(question.question);
          const displayState = finalState(isQuestionAnswered, isQuestionLoading, isQuestionMissing);

          return (
            <TooltipHint
              key={question.question}
              label={tp("questionN", { n: index + 1, question: question.question })}
            >
              <span className="inline-flex">
                <button
                  disabled={displayState === "loading"}
                  className={cn(
                    "flex items-center gap-1 px-2 py-1 rounded border text-xs transition-colors",
                    displayState === "checked"
                      ? "bg-success/10 border-success/30 ink-success hover:bg-success/15"
                      : displayState === "crossed"
                      ? "bg-destructive/10 border-destructive/30 text-destructive hover:bg-destructive/15"
                      : displayState === "loading"
                      ? "bg-info/10 border-info/30 ink-info cursor-wait"
                      : "bg-inset border-border text-muted-foreground hover:bg-muted"
                  )}
                >
                  {displayState === "checked" && <Check className="h-3 w-3" />}
                  {displayState === "crossed" && <X className="h-3 w-3" />}
                  {displayState === "unchecked" && <Minus className="h-3 w-3" />}
                  {displayState === "loading" && <AiIcon working size={12} className="h-3 w-3" />}
                  <span className="font-mono">{index + 1}</span>
                </button>
              </span>
            </TooltipHint>
          );
        })}

        {/* Expand Button */}
        <TooltipHint
          label={tp("showDetailedScreeningResponses") +
            (expandShortcut ? tp("shortcutInTooltip", { shortcut: expandShortcut.toUpperCase() }) : "")}
        >
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setScreeningDetailExpanded(data.id, !showExpandedView);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded border bg-info/10 border-info/30 ink-info hover:bg-info/15 text-xs transition-colors"
          >
            <Table className="h-3 w-3" />
            {showExpandedView ? tc("hide") : tc("details")}
            {expandShortcut && (
              <span className="text-xs bg-black/10 dark:bg-white/10 px-1 rounded hidden md:inline">
                {expandShortcut.toUpperCase()}
              </span>
            )}
          </button>
        </TooltipHint>
      </div>

      {/* Expanded Table View */}
      {showExpandedView && (
        <div className="mt-3 p-4 bg-inset rounded-lg border">
          <h4 className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
            <Table className="h-4 w-4" />
            {tp("screeningResponses")}
          </h4>

          <div className={variant === "mobile" ? "overflow-hidden" : "overflow-x-auto"}>
            <table className={variant === "mobile" ? "w-full text-xs" : "w-full text-xs min-w-full"}>
              <thead>
                <tr className="border-b">
                  <th className="text-start py-2 px-2 font-medium text-muted-foreground w-8">
                    #
                  </th>
                  <th className="text-start py-2 px-2 font-medium text-muted-foreground">
                    {tc("question")}
                  </th>
                  <th className="text-start py-2 px-2 font-medium text-muted-foreground w-16">
                    {tc("response")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {screeningQuestions.map((question, index) => {
                  const isQuestionAnswered = myExistingResponses[question.question];
                  const isQuestionLoading = myLoadingQuestions.has(question.question);
                  const isQuestionMissing = myMissingResponses.includes(question.question);
                  const displayState = finalState(isQuestionAnswered, isQuestionLoading, isQuestionMissing);
                  const statusText =
                    isQuestionAnswered === true
                      ? tc("yes")
                      : isQuestionAnswered === false
                      ? tc("no")
                      : isQuestionLoading
                      ? null
                      : tc("unknown");

                  return (
                    <tr
                      key={question.question}
                      className="border-b border-border-subtle hover:bg-muted transition-colors"
                    >
                      <td className="py-2 px-2 font-mono text-muted-foreground w-8 align-top">
                        {index + 1}
                      </td>
                      <td className="py-2 px-2 text-foreground">
                        <div className="break-words whitespace-normal">
                          {question.question}
                        </div>
                      </td>
                      <td className="py-2 px-2 w-16 align-top">
                        <div
                          className={cn(
                            "inline-flex items-center gap-1 px-2 py-1 rounded text-xs",
                            displayState === "checked"
                              ? "bg-success/15 ink-success border border-success/30"
                              : displayState === "crossed"
                              ? "bg-destructive/15 text-destructive border border-destructive/30"
                              : displayState === "loading"
                              ? "bg-info/15 ink-info border border-info/30"
                              : "bg-muted text-muted-foreground border border-border"
                          )}
                        >
                          {displayState === "checked" && <Check className="h-3 w-3" />}
                          {displayState === "crossed" && <X className="h-3 w-3" />}
                          {displayState === "unchecked" && <Minus className="h-3 w-3" />}
                          {displayState === "loading" && (
                            <>
                              <AiIcon working size={12} className="h-3 w-3" />
                              <span className="sr-only">{tc("loading")}</span>
                            </>
                          )}
                          {statusText}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function ScreeningBadge({
  displayState,
  index,
  question,
  variant = "default",
}: ScreeningBadgeProps) {
  const tp = useTranslations("paperCard");
  const baseClasses = cn(
    "flex items-center gap-1 rounded border text-xs transition-colors",
    variant === "icon-only" ? "p-1" : "px-2 py-1"
  );

  const stateClasses = {
    checked: "bg-success/10 border-success/30 ink-success",
    crossed: "bg-destructive/10 border-destructive/30 text-destructive",
    loading: "bg-info/10 border-info/30 ink-info cursor-wait",
    unchecked: "bg-inset border-border text-muted-foreground",
  };

  const label = tp("questionN", { n: index + 1, question });

  return (
    <TooltipHint label={label}>
      <div
        role="img"
        aria-label={label}
        className={cn(baseClasses, stateClasses[displayState])}
      >
        {displayState === "checked" && <Check className="h-3 w-3" />}
        {displayState === "crossed" && <X className="h-3 w-3" />}
        {displayState === "unchecked" && <Minus className="h-3 w-3" />}
        {displayState === "loading" && <AiIcon working size={12} className="h-3 w-3" />}
        {variant !== "icon-only" && <span className="font-mono">{index + 1}</span>}
      </div>
    </TooltipHint>
  );
}

export function CitationBadge({
  count,
  label,
  color,
  onClick,
  compact = false,
}: {
  /** None where a source has no number for it. */
  count?: number;
  label: string;
  color: "orange" | "green" | "blue" | "similar";
  onClick?: () => void;
  compact?: boolean;
}) {
  const format = useFormatter();
  const colorClasses = {
    orange: "ink-cites hover:bg-cites/10",
    green: "ink-cited-by hover:bg-cited-by/10",
    blue: "ink-related hover:bg-related/10",
    similar: "ink-related hover:bg-related/10",
  };

  const Icon = color === "similar" ? Compass : color === "blue" ? Network : Quote;

  if (compact) {
    return (
      <TooltipHint label={label}>
        <button
          onClick={onClick}
          className={cn(
            "flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors",
            colorClasses[color]
          )}
        >
          <PaperIcon icon={Icon} className="h-3 w-3" />
          {count !== undefined && <span>{format.number(count)}</span>}
        </button>
      </TooltipHint>
    );
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      className={cn("flex items-center gap-2 flex-shrink-0", colorClasses[color])}
    >
      <PaperIcon icon={Icon} className="h-4 w-4" />
      <span className="text-sm">
        {label}{count !== undefined && <> <span className="font-semibold tabular-nums">{format.number(count)}</span></>}
      </span>
    </Button>
  );
}

export function OpenAccessBadge({
  isOA,
  oaUrl,
  compact = false,
}: {
  isOA?: boolean;
  oaUrl?: string;
  compact?: boolean;
}) {
  const tc = useTranslations("common");
  if (!isOA || !oaUrl) return null;

  if (compact) {
    return (
      <TooltipHint label={tc("openAccessPdf")}>
        <div
          role="button"
          tabIndex={0}
          aria-label={tc("openAccessPdf")}
          onClick={() => window.open(oaUrl, "_blank")}
          onKeyDown={(e) => e.key === "Enter" && window.open(oaUrl, "_blank")}
          onMouseDown={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              window.open(oaUrl, "_blank");
            }
          }}
          className="flex items-center justify-center p-1.5 rounded-md ink-success hover:bg-success/10 transition-colors cursor-pointer"
        >
          <FileText className="h-4 w-4" />
        </div>
      </TooltipHint>
    );
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => window.open(oaUrl, "_blank")}
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          window.open(oaUrl, "_blank");
        }
      }}
      className="flex items-center gap-2 ink-success border-success/30 hover:bg-success/10 hover:border-success/40 cursor-pointer flex-shrink-0"
    >
      <FileText className="h-4 w-4" />
      <span>{tc("pdf")}</span>
    </Button>
  );
}

export function DOIBadge({
  doi,
  compact = false,
  className,
}: {
  doi?: string;
  compact?: boolean;
  className?: string;
}) {
  const tAcc = useTranslations("accessibility");
  if (!doi) return null;

  const doiUrl = doi.startsWith("http") ? doi : `https://doi.org/${doi}`;
  const shortDoi = doi.replace("https://doi.org/", "");

  if (compact) {
    return (
      <TooltipHint label={tAcc("doiTooltip", { doi: shortDoi })}>
        <div
          role="button"
          tabIndex={0}
          aria-label={tAcc("doiTooltip", { doi: shortDoi })}
          onClick={() => window.open(doiUrl, "_blank")}
          onKeyDown={(e) => e.key === "Enter" && window.open(doiUrl, "_blank")}
          onMouseDown={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              window.open(doiUrl, "_blank");
            }
          }}
          className="flex items-center justify-center p-1.5 rounded-md ink-info hover:bg-info/10 transition-colors cursor-pointer"
        >
          <PaperIcon icon={ExternalLink} className="h-4 w-4" />
        </div>
      </TooltipHint>
    );
  }

  return (
    <TooltipHint label={shortDoi} onlyWhenClipped>
      <Button
        variant="outline"
        size="sm"
        onClick={() => window.open(doiUrl, "_blank")}
        onMouseDown={(e) => {
          if (e.button === 1) {
            e.preventDefault();
            window.open(doiUrl, "_blank");
          }
        }}
        className={cn(
          "flex items-center gap-1 ink-info border-info/30 hover:bg-info/10 hover:border-info/40 cursor-pointer flex-shrink-0",
          className,
        )}
      >
        <PaperIcon icon={ExternalLink} className="h-3 w-3" />
        <span dir="ltr" className="truncate text-xs font-mono">{shortDoi}</span>
      </Button>
    </TooltipHint>
  );
}

export function DownloadMenuCompact({
  onDownloadJSON,
  onDownloadCSV,
  onDownloadEssentialJSON,
  onDownloadEssentialCSV,
}: {
  onDownloadJSON: () => void;
  onDownloadCSV: () => void;
  onDownloadEssentialJSON: () => void;
  onDownloadEssentialCSV: () => void;
}) {
  return (
    <DownloadMenu
      variant="icon"
      onDownloadJSON={onDownloadJSON}
      onDownloadCSV={onDownloadCSV}
      onDownloadEssentialJSON={onDownloadEssentialJSON}
      onDownloadEssentialCSV={onDownloadEssentialCSV}
    />
  );
}


interface AuthorNamesProps {
  authorships: { author: { id?: string | null; display_name: string } }[];
  unparsed?: string;
  /** How many characters of names to show before "et al."; leave out to name every author. */
  maxLength?: number;
  /** The authors the search is filtered by, as the search keeps them (`authorValue`). */
  selected?: readonly string[];
  /** Makes each name a control that filters the search by that author, or stops filtering by them. */
  onToggleAuthor?: (author: { value: string; name: string }) => void;
}

/**
 * A name that filters the search by what it names, or stops filtering by it. It
 * keeps its click and its Enter or Space to itself, since it sits inside cards
 * that open on both. Other props, such as a hover card's, pass to the button.
 */
export function FilterName({ pressed, label, onToggle, className, children, ...props }: React.ComponentProps<"button"> & { pressed: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      {...props}
      aria-pressed={pressed}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        props.onClick?.(event);
        onToggle();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") event.stopPropagation();
        props.onKeyDown?.(event);
      }}
      className={cn("rounded-sm text-start underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring aria-pressed:font-medium aria-pressed:text-primary", className)}
    >
      {children}
    </button>
  );
}

/** A work's authors, comma separated. With `onToggleAuthor` each name is a control. */
export function AuthorNames({ authorships, unparsed, maxLength = Infinity, selected, onToggleAuthor }: AuthorNamesProps) {
  const tf = useTranslations("searchFilters");
  if (authorships.length === 0) return unparsed || null;

  const shown = authorsShown(authorships, maxLength);
  return (
    <>
      {authorships.slice(0, shown).map(({ author }, index) => {
        const value = authorValue(author);
        const name = value && onToggleAuthor ? (
          <FilterName
            pressed={selected?.includes(value) ?? false}
            label={tf("filterByAuthor", { name: author.display_name })}
            onToggle={() => onToggleAuthor({ value, name: author.display_name })}
          >
            {author.display_name}
          </FilterName>
        ) : null;
        return (
          <React.Fragment key={`${value}-${index}`}>
            {index > 0 && ", "}
            {name && value ? (
              <AuthorHoverCard value={value} name={author.display_name}>{name}</AuthorHoverCard>
            ) : name ?? (
              // ui-rules-allow: entity-name -- an author with no ID, or a list with no search to filter, has nothing to open
              author.display_name
            )}
          </React.Fragment>
        );
      })}
      {shown < authorships.length && " et al."}
    </>
  );
}

/** A work's journal. With `onToggle` and an OpenAlex id to filter by, a control. */
export function JournalName({
  source,
  selected,
  onToggle,
  className,
}: {
  source?: { id?: string | null; display_name?: string | null } | null;
  selected?: readonly string[];
  onToggle?: (journal: FilterValue) => void;
  className?: string;
}) {
  const tf = useTranslations("searchFilters");
  const name = source?.display_name;
  if (!name) return null;
  const id = source.id ? sourceId(source.id) : undefined;
  if (!id || !onToggle) return <span className={className}>{name}</span>;
  return (
    <FilterName pressed={selected?.includes(id) ?? false} label={tf("filterByJournal", { name })} onToggle={() => onToggle({ value: id, name })} className={className}>
      {name}
    </FilterName>
  );
}

/** Institutions listed before the rest are behind "+N more": a paper can have hundreds. */
const INSTITUTIONS_SHOWN = 6;

/** The institutions of a work's authors, each once, in author order. With `onToggle` each is a control. */
export function InstitutionsLine({
  authorships,
  selected,
  onToggle,
  className,
}: {
  authorships: readonly { institutions?: readonly { id?: string | null; display_name?: string | null }[] | null }[];
  selected?: readonly string[];
  onToggle?: (institution: FilterValue) => void;
  className?: string;
}) {
  const tf = useTranslations("searchFilters");
  const [showAll, setShowAll] = React.useState(false);
  const institutions = new Map<string, string>();
  for (const authorship of authorships) {
    for (const institution of authorship.institutions ?? []) {
      const id = institution.id ? institutionId(institution.id) : undefined;
      if (id && institution.display_name && !institutions.has(id)) institutions.set(id, institution.display_name);
    }
  }
  if (!institutions.size) return null;
  const all = [...institutions];
  const shown = showAll ? all : all.slice(0, INSTITUTIONS_SHOWN);
  return (
    <div className={cn("flex items-start gap-2 text-sm text-muted-foreground", className)}>
      <Building aria-hidden className="mt-1 h-3 w-3 flex-shrink-0" />
      <span>
        {shown.map(([id, name], index) => (
          <React.Fragment key={id}>
            {index > 0 && ", "}
            {onToggle ? (
              <InstitutionHoverCard id={id} name={name}>
                <FilterName pressed={selected?.includes(id) ?? false} label={tf("filterByThisInstitution", { name })} onToggle={() => onToggle({ value: id, name })}>
                  {name}
                </FilterName>
              </InstitutionHoverCard>
            ) : (
              name
            )}
          </React.Fragment>
        ))}
        {shown.length < all.length && (
          <>
            {" "}
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="rounded-sm font-medium text-foreground underline-offset-2 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              {tf("nMore", { count: all.length - shown.length })}
            </button>
          </>
        )}
      </span>
    </div>
  );
}

export function AuthorsLine({
  authorships,
  unparsed,
  maxLength = 200,
  className,
  selected,
  onToggleAuthor,
}: Partial<AuthorNamesProps> & { className?: string }) {
  if (!authorships?.length && !unparsed) return null;

  return (
    <div className={cn("flex gap-2 text-sm text-muted-foreground", className)}>
      <PaperIcon icon={Users} className="h-4 w-4 flex-shrink-0 mt-0.5" />
      {/* With controls it is not cut to one line: a name hidden by the cut would still take keyboard focus. */}
      <span dir="auto" className={cn(!onToggleAuthor && "line-clamp-1")}>
        <AuthorNames authorships={authorships ?? []} unparsed={unparsed} maxLength={maxLength} selected={selected} onToggleAuthor={onToggleAuthor} />
      </span>
    </div>
  );
}

export function JournalLine({
  source,
  biblio,
  className,
  selected,
  onToggle,
}: {
  source?: { id?: string | null; display_name?: string | null } | null;
  biblio?: { volume?: string | null; issue?: string | null; first_page?: string | null; last_page?: string | null } | null;
  className?: string;
  selected?: readonly string[];
  onToggle?: (journal: FilterValue) => void;
}) {
  const tp = useTranslations("paperCard");
  if (!source?.display_name) return null;

  return (
    <div className={cn("flex gap-2 text-sm text-muted-foreground", className)}>
      <PaperIcon icon={BookOpen} className="h-4 w-4 flex-shrink-0 mt-0.5" />
      <span dir="auto" className="italic line-clamp-1">
        <JournalName source={source} selected={selected} onToggle={onToggle} />
        {biblio?.volume && `, ${tp("vol")} ${biblio.volume}`}
        {biblio?.issue && ` (${biblio.issue})`}
        {biblio?.first_page && (
          <>
            {`, ${tp("pp")} ${biblio.first_page}`}
            {biblio?.last_page && `-${biblio.last_page}`}
          </>
        )}
      </span>
    </div>
  );
}

// Card container styles matching the design language
const cardContainerClasses = {
  base: cn(
    "relative group rounded-2xl border transition-all duration-200",
    "bg-card",
    "border-border-subtle",
    "shadow-surface"
  ),
  hover: cn(
    "hover:bg-card-hover",
    "hover:border-primary/20 dark:hover:border-primary/30",
    "hover:shadow-surface-hover",
    "hover:-translate-y-0.5"
  ),
  focus: cn(
    "focus-within:ring-2 focus-within:ring-primary/10",
    "focus-within:border-primary/50"
  ),
};

/** A reference manager sees the list or the paper being read, never both. */
export function PaperCoins({ paper, focused = false }: { paper: PaperResult; focused?: boolean }) {
  const hidden = usePaperFocus((state) => !focused && state.open);
  return hidden ? null : <span className="Z3988" title={workToCoins(paper)} style={{ display: "none" }} />;
}

export function CardContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const containerClassName = cn(
    cardContainerClasses.base,
    cardContainerClasses.hover,
    cardContainerClasses.focus,
    "@container/card",
    className
  );

  return <div className={containerClassName}>{children}</div>;
}

/** The grid and simple list open from the whole card. Detail uses its title button. */
export function FocusCard({
  result,
  resultIndex,
  hide,
  grid,
  children,
}: Pick<PaperCardProps, "result" | "resultIndex" | "hide"> & { grid?: boolean; children: React.ReactNode }) {
  const open = hide?.focusMode ? undefined : () => openFocusMode(resultIndex, result.id);
  return (
    <CardContainer className={cn("overflow-hidden", grid && "h-full flex flex-col")}>
      <PaperCoins paper={result} />
      <div
        role={open && "button"}
        tabIndex={open && 0}
        onClick={open}
        onKeyDown={open && ((event) => {
          if (event.target !== event.currentTarget || event.key !== "Enter") return;
          // Otherwise Enter can also press the newly focused dialog button and clear a rating.
          event.preventDefault();
          open();
        })}
        className={cn("w-full text-start", grid && "flex-1 flex flex-col", open && "cursor-pointer")}
      >
        {children}
      </div>
    </CardContainer>
  );
}
