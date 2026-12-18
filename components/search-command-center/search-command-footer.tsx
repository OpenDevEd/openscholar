"use client";
"use no memo"; // try/finally in handlers

import { ButtonCredits } from "@/components/ui/button-credits";
import { useSearchAccess } from "@/lib/research/reads";
import { RatedActions } from "./components/rated-actions";
import React, { useState } from "react";
import { useWorkspaceRouter } from "@/lib/workspaces/href";
import { useTranslations, useLocale, useFormatter } from "next-intl";
import { localeToLanguageCode } from "@/lib/i18n/locale-map";
import posthog from "posthog-js";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Expand,
  Minimize2,
  Eye,
  ChevronDown,
  ListChecks,
  Coins,
  MessageSquare,
  AiIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AnimatedCount } from "./components/animated-count";
import { useSearchOptional } from "@/lib/search";
import { useCurrentQuestionStore } from "@/lib/store";
import { useAppToast, getErrorMessage } from "@/lib/toast";
import { useEnhanceSearchQuery } from "@/lib/ai/client/router";
import { ensureQueryShortcuts, validateAndExpandKeywordsSilently } from "@/lib/keyword-validation-browser";
import { cn } from "@/lib/utils";
import { OQL_FIELD } from "@/lib/openalex/oql";
import { doiHold } from "@/lib/search/source";
import { HELP_POPOVER, HelpButton } from "@/components/ui/help";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { subtleSpring } from "@/lib/animation-config";
import { ResultsTranslationControl } from "./components/results-translation-control";
import { useAuthReadiness } from "@/components/providers/convex-provider";
import { useSignInRedirect } from "@/lib/auth/use-sign-in-redirect";
import { useFeatureFlag } from "@/lib/feature-flags/hook";
import { chatAbout } from "@/lib/assistant/place";
import { newHref } from "@/components/screening/links";

interface SearchCommandFooterProps {
  totalCount: number;
  shownCount?: number;
  currentQuery: string;
  isScreeningOpen: boolean;
  onScreeningToggle: () => void;
  screeningPanelId: string;
  screeningQuestionCount: number;
  searchId: string;
  isLoading?: boolean;
  queryOnly?: boolean;
}

export function SearchCommandFooter({
  totalCount,
  shownCount,
  currentQuery,
  isScreeningOpen,
  onScreeningToggle,
  screeningPanelId,
  screeningQuestionCount,
  searchId,
  isLoading,
  queryOnly = false,
}: SearchCommandFooterProps) {
  const toast = useAppToast();
  const t = useTranslations();
  const tv = useTranslations("validation");
  const tsc = useTranslations("searchCommand");
  const te = useTranslations("errors");
  const locale = useLocale();
  const format = useFormatter();
  const shouldReduceMotion = useReducedMotion();
  const search = useSearchOptional();
  // AI rewrites in the search's own query language.
  const syntax = search?.params?.field === OQL_FIELD ? ("oql" as const) : undefined;
  const { currentQuestion } = useCurrentQuestionStore();

  const { phase } = useAuthReadiness();
  const goToSignIn = useSignInRedirect();
  const router = useWorkspaceRouter();

  const [isBroadening, setIsBroadening] = useState(false);
  const [isNarrowing, setIsNarrowing] = useState(false);
  const assistantEnabled = useFeatureFlag("assistant.enabled");
  // A search shared with the person from another workspace: a screening of all its papers is its workspace's to run, so a guest saves a copy and screens that.
  const guest = useSearchAccess(queryOnly ? undefined : searchId)?.guest !== undefined;

  // Use the new router hook
  const { execute: enhanceQuery, isConfigured, credits: enhanceCredits } = useEnhanceSearchQuery();

  const effectiveQuery = currentQuery || search?.params?.q || "";
  const currentLanguage = search?.params?.lang ?? "";
  // A search held to DOIs says why its count can be under the registry's, and one held only to what they start with counts at least what it shows.
  const dois = doiHold({ doi: search?.params?.doi, field: search?.params?.field, q: effectiveQuery });

  // A rewrite of the query is offered by the count: broader under 10 results, narrower over 1,000. Never for a search held
  // to DOIs, whose point is those DOIs. The count isn't known while the search loads or before it has answered (it reads 0 then), so
  // until it is the last offer stands, which is none at first: an offer made of a count still to come would show and go.
  const offered = dois || !effectiveQuery.trim() ? null : totalCount < 10 && totalCount >= 0 ? "broaden" : totalCount > 1000 ? "narrow" : null;
  const [settled, setSettled] = useState<typeof offered>(null);
  const counted = !isLoading && search?.answered !== false;
  if (counted && settled !== offered) setSettled(offered);
  const contextualAction = counted ? offered : settled;
  const contextualTransition = shouldReduceMotion ? { duration: 0 } : subtleSpring;
  const isContextualActionLoading =
    contextualAction === "broaden" ? isBroadening : isNarrowing;

  // Wrap screening toggle to add tracking
  const handleScreeningToggle = () => {
    posthog.capture("screening_panel_toggled", {
      is_open: !isScreeningOpen,
    });
    onScreeningToggle();
  };

  const handleBroadenQuery = async () => {
    if (!effectiveQuery.trim()) {
      toast.validation.failed(tv("noQueryToBroaden"));
      return;
    }

    if (!isConfigured) {
      // Signed out with no key of their own, AI needs an account first: the sign-in says so, where "configure your AI" would send them nowhere.
      if (phase === "anonymous") goToSignIn();
      else toast.ai.configRequired(tv("aiConfigRequired"));
      return;
    }

    await ensureQueryShortcuts(effectiveQuery);
    const { expandedQuery } = validateAndExpandKeywordsSilently(effectiveQuery);

    setIsBroadening(true);

    const broadenPrompt = `Current query: "${expandedQuery}"
${currentQuestion ? `Research Question: "${currentQuestion}"` : ""}
${currentLanguage ? `Language Context: "${currentLanguage}"` : ""}

This query is returning fewer than 10 results. Please broaden the search by:
1. Expanding beyond overly restrictive search terms
2. Using more OR operators to include synonyms
3. Removing overly specific constraints
4. Making the query more inclusive while maintaining the core research intent

Return a more inclusive version of this query.`;

    try {
      const result = await enhanceQuery({
        query: broadenPrompt,
        language: currentLanguage || localeToLanguageCode(locale) || undefined,
        syntax,
        task: "broadenNarrow",
      });

      if (search) {
        search.setQuery(result.enhancedQuery);
      }

      // Track query broadened
      posthog.capture("query_broadened", {
        original_query: expandedQuery,
        broadened_query: result.enhancedQuery,
      });
    } catch (error) {
      toast.error(
        tsc("failedToBroaden"),
        getErrorMessage(error, te("unexpectedErrorRetry"))
      );
    } finally {
      setIsBroadening(false);
    }
  };

  const handleNarrowQuery = async () => {
    if (!effectiveQuery.trim()) {
      toast.validation.failed(tv("noQueryToNarrow"));
      return;
    }

    if (!isConfigured) {
      // Signed out with no key of their own, AI needs an account first: the sign-in says so, where "configure your AI" would send them nowhere.
      if (phase === "anonymous") goToSignIn();
      else toast.ai.configRequired(tv("aiConfigRequired"));
      return;
    }

    await ensureQueryShortcuts(effectiveQuery);
    const { expandedQuery } = validateAndExpandKeywordsSilently(effectiveQuery);

    setIsNarrowing(true);

    const narrowPrompt = `Current query: "${expandedQuery}"
Current results: ${format.number(totalCount)} papers found
${currentQuestion ? `Research Question: "${currentQuestion}"` : ""}
${currentLanguage ? `Language Context: "${currentLanguage}"` : ""}

This query is returning too many results. Please make it more specific by:
1. Focusing on the core research question
2. Adding more specific keywords
3. Using more precise technical terminology
4. Adding exclusion terms if needed

Return a more targeted version of this query.`;

    try {
      const result = await enhanceQuery({
        query: narrowPrompt,
        language: currentLanguage || localeToLanguageCode(locale) || undefined,
        syntax,
        task: "broadenNarrow",
      });

      if (search) {
        search.setQuery(result.enhancedQuery);
      }

      // Track query narrowed
      posthog.capture("query_narrowed", {
        original_query: expandedQuery,
        narrowed_query: result.enhancedQuery,
      });
    } catch (error) {
      toast.error(
        tsc("failedToNarrow"),
        getErrorMessage(error, te("unexpectedErrorRetry"))
      );
    } finally {
      setIsNarrowing(false);
    }
  };

  // A chat about this search, in the assistant: a new chat opens with the search mentioned, so the first message carries its ID.
  const handleStartChat = () => {
    if (phase !== "authenticated") {
      goToSignIn();
      return;
    }
    chatAbout({ kind: "search", id: searchId, label: effectiveQuery.trim() || currentQuestion.trim() || t("common.noQuery") });
    posthog.capture("chat_started_from_results", { search_id: searchId, total_count: totalCount });
  };

  return (
    <div className="@container border-t border-border-subtle">
    {/* By its own width: a tablet with the filters open has less room than a phone turned sideways. */}
    <div className="flex flex-col gap-3 px-4 py-3 @3xl:flex-row @3xl:items-center @3xl:justify-between">
      {/* Left: Results count */}
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <AnimatedCount
            value={shownCount ?? totalCount}
            atLeast={dois === "open" && (shownCount ?? totalCount) > 0}
            className="text-lg font-semibold text-foreground"
          />
          <span className="text-muted-foreground">
            {search?.searchedCount ? t("similarPapers.closestOf", { count: format.number(search.searchedCount) }) : t("common.resultWord", { count: shownCount ?? totalCount })}
          </span>
        </div>
        {/* Why a count of DOIs can be under the registry's: known from the address, so it is there from the first frame. */}
        {dois && (
          <p className="text-xs text-pretty text-muted-foreground">
            {tsc("dois.note")}{" "}
            <Popover>
              <PopoverTrigger asChild>
                <HelpButton aria-label={tsc("dois.title")} className="align-middle" />
              </PopoverTrigger>
              <PopoverContent align="start" aria-label={tsc("dois.title")} className={HELP_POPOVER}>
                <div className="space-y-2 p-4">
                  <p className="text-sm font-semibold">{tsc("dois.title")}</p>
                  <p className="text-sm text-pretty text-muted-foreground">{tsc("dois.why")}</p>
                  <p className="text-sm text-pretty text-muted-foreground">{tsc("dois.so")}</p>
                </div>
              </PopoverContent>
            </Popover>
          </p>
        )}
      </div>

      {/* On a phone the strip spans the card, its buttons spread across it, so none falls off its edge; in a card under 330px it drops its dividers and the toggle's chevron to fit. */}
      <div className="w-full @3xl:w-auto">
        <motion.div
          layout
          transition={contextualTransition}
          className="flex w-full items-center justify-between rounded-2xl border border-border bg-field p-1 shadow-sm @3xl:inline-flex @3xl:w-auto @3xl:justify-start relative"
        >
          {/* The exiting button stays relative to the strip even when its transform ends. */}
          <AnimatePresence initial={false} mode="popLayout">
            {contextualAction && (
              <motion.div
                key={contextualAction}
                layout
                initial={
                  shouldReduceMotion
                    ? { opacity: 1, x: 0, scale: 1 }
                    : { opacity: 0, x: -10, scale: 0.96 }
                }
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 1, x: 0, scale: 1 }
                    : { opacity: 0, x: -10, scale: 0.96 }
                }
                transition={contextualTransition}
                className="inline-flex items-center"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={
                    contextualAction === "broaden"
                      ? handleBroadenQuery
                      : handleNarrowQuery
                  }
                  disabled={Boolean(isLoading) || isContextualActionLoading}
                  aria-label={
                    contextualAction === "broaden"
                      ? tsc("makeBroader")
                      : tsc("makeSpecific")
                  }
                  className={cn(
                    "h-9 gap-1.5 rounded-xl border border-transparent px-2 text-muted-foreground hover:bg-muted hover:text-foreground has-[>svg]:px-2 @max-[330px]:has-[>svg]:px-1.5 @3xl:px-2.5 sm:has-[>svg]:px-2.5",
                    isContextualActionLoading && "text-foreground"
                  )}
                >
                  {isContextualActionLoading ? (
                    <AiIcon working size={14} className="h-3.5 w-3.5" />
                  ) : contextualAction === "broaden" ? (
                    <Expand className="h-3.5 w-3.5" />
                  ) : (
                    <Minimize2 className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden text-sm font-medium @3xl:inline">
                    {contextualAction === "broaden"
                      ? tsc("makeBroader")
                      : tsc("makeSpecific")}
                  </span>
                  <ButtonCredits credits={enhanceCredits} className="hidden @3xl:flex" />
                </Button>
                {!queryOnly && <div className="mx-0.5 h-6 w-px bg-border/70 @max-[330px]:hidden @3xl:mx-1" />}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Acting on results: translation, screening */}
          {!queryOnly && (
            <>
              <ResultsTranslationControl
                disabled={isLoading}
                triggerVariant="ghost"
                compactTrigger
                triggerClassName="h-9 rounded-xl border-0 bg-transparent px-2 text-muted-foreground hover:bg-muted hover:text-foreground has-[>svg]:px-2 @max-[330px]:has-[>svg]:px-1.5 @3xl:px-2.5 sm:has-[>svg]:px-2.5"
              />

              <div className="mx-0.5 h-6 w-px bg-border/70 @max-[330px]:hidden @3xl:mx-1" />

              {/* AI-actions sub-group: Start Chat + Screen All grouped together; trailing coin glyph signals credit-bearing actions */}
              <div
                className={cn("items-center gap-0.5 rounded-xl bg-accent pe-1.5", assistantEnabled || !guest ? "inline-flex" : "hidden")}
                data-group="ai-actions"
              >
                {assistantEnabled && (
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={handleStartChat}
                    aria-label={tsc("startChat")}
                    className="h-9 gap-1.5 rounded-lg border border-transparent px-2 has-[>svg]:px-2 @max-[330px]:has-[>svg]:px-1.5 @3xl:px-2.5 sm:has-[>svg]:px-2.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span className="hidden text-sm font-medium @3xl:inline">{tsc("startChat")}</span>
                  </Button>
                )}

                {guest ? null : (
                <>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={() => phase === "authenticated" ? router.push(newHref({ search: searchId })) : goToSignIn()}
                  disabled={Boolean(isLoading)}
                  aria-label={tsc("screenAll")}
                  className="h-9 gap-1.5 rounded-lg border border-transparent px-2 has-[>svg]:px-2 @max-[330px]:has-[>svg]:px-1.5 @3xl:px-2.5 sm:has-[>svg]:px-2.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  <span className="hidden text-sm font-medium @3xl:inline">
                    {tsc("screenAll")}
                  </span>
                </Button>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={tsc("screenAllCredits")}
                      className="ms-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-primary ring-1 ring-primary/30 transition-colors hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Coins className="h-3.5 w-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-[220px] text-center">
                    <p className="font-semibold">{tsc("screenAllCredits")}</p>
                    <p className="text-xs opacity-90">{tsc("creditsTooltip")}</p>
                  </TooltipContent>
                </Tooltip>
                </>
                )}
              </div>

              <div className="mx-0.5 h-6 w-px bg-border/70 @max-[330px]:hidden @3xl:mx-1" />

              {/* Right: Screen toggle */}
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={handleScreeningToggle}
                aria-expanded={isScreeningOpen}
                aria-controls={screeningPanelId}
                className={cn(
                  "h-9 justify-between gap-2 rounded-xl border border-transparent px-2 @max-[330px]:gap-1 @max-[330px]:px-1.5 @3xl:min-w-[130px] @3xl:px-2.5",
                  "text-muted-foreground hover:bg-muted hover:text-foreground",
                  isScreeningOpen &&
                    "border-border bg-card text-foreground shadow-[0_10px_22px_-18px_var(--color-primary)]"
                )}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="h-4 w-4" />
                  <span className="sr-only text-sm font-medium @3xl:not-sr-only">{t("common.screen")}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Badge
                    variant={isScreeningOpen ? "default" : "outline"}
                    className={cn(
                      "h-5 min-w-5 rounded-full px-1.5 text-3xs font-semibold tabular-nums",
                      isScreeningOpen
                        ? "bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground"
                    )}
                  >
                    {screeningQuestionCount}
                  </Badge>
                  <motion.div
                    animate={{ rotate: isScreeningOpen ? 180 : 0 }}
                    transition={subtleSpring}
                    className="@max-[330px]:hidden"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </motion.div>
                </span>
              </Button>
            </>
          )}
        </motion.div>
      </div>

    </div>
    <RatedActions />
    </div>
  );
}
