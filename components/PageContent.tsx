"use client";
"use no memo"; // try/finally in handlers

import { useWorkspaceRouter } from "@/lib/workspaces/href";
import { useHydrated } from "@/lib/use-hydrated";
import { useUIStore, useCurrentQueryStore } from "@/lib/store";
import { useAppToast } from "@/lib/toast";
import { useQueryChangeHandler, useCreateSearchFilters } from "@/lib/hooks";
import { submitNewSearch } from "@/lib/search";
import { paperOfQuery } from "@/lib/search/source";
import { OQL_FIELD } from "@/lib/openalex/oql";
import { cn } from "@/lib/utils";
import { Search, Loader2 } from "@/components/icons";
import { SearchFilterChips } from "@/components/search-filter-sidebar";
import { useSearchFrame } from "@/components/search-frame";
import { PageWrapper } from "@/components/PageWrapper";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { AmbientBackground } from "@/components/home/AmbientBackground";
import { HomeHero } from "@/components/home/HomeHero";
import { SearchInput } from "@/components/home/SearchInput";
import { SuggestedSearches, useHasSearched } from "@/components/home/SuggestedSearches";
import { AutoHeight } from "@/components/ui/auto-height";
import { SearchMode } from "@/components/home/ModeToggle";

import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useEnhanceSearchQuery } from "@/lib/ai/client/router";
import { useAIConfigStore } from "@/lib/store";
import Image from "next/image";
import { subtleSpring } from "@/lib/animation-config";
import { useQuestionToQuery } from "@/lib/ai/client/question-query";
import { useTranslations, useLocale } from "next-intl";
import { localeToLanguageCode } from "@/lib/i18n/locale-map";
import { AISetupGate } from "@/components/ai/ai-setup-gate";

/** The home page, in the search frame with the results pages (components/search-frame.tsx). */
export default function Home() {
  const hydrated = useHydrated();
  // Only a client navigation starts with the page already hydrated.
  const [navigated] = useState(hydrated);
  if (!hydrated) return <FirstResponse />;
  return (
    <PageWrapper>
      <PageContent navigated={navigated} />
    </PageWrapper>
  );
}

function PageContent({ navigated }: { navigated: boolean }) {
  const t = useTranslations("home");
  const tToast = useTranslations("toast");
  const locale = useLocale();
  const toast = useAppToast();
  const router = useWorkspaceRouter();
  // A search made here opens the frame's filter sidebar, here and on its results.
  // Leaving for the results: a second click before the page changes would save the search again. Both held by the frame.
  const { openFilters: onSearch, converting: isEnhancingQuestion, setConverting: setIsEnhancingQuestion, leaving, startLeaving } = useSearchFrame();

  const { loadingResultIndex, setLoadingResultIndex } = useUIStore();

  // Home page doesn't need SWR loading states - just local state
  const isFormDisabled = loadingResultIndex !== null || isEnhancingQuestion;

  // Use shared current query state for navbar/home page synchronization
  const { currentQuery, setCurrentQuery } = useCurrentQueryStore();

  // AI configuration and research question state
  const { apiKeyMode } = useAIConfigStore();

  const { write: writeQuery } = useQuestionToQuery();
  // Writing a query is free for anyone, so whether to offer sign-in depends on the rest of the AI.
  const { isConfigured: isAIConfigured } = useEnhanceSearchQuery();

  const createSearchFilters = useCreateSearchFilters();
  const searched = useHasSearched();

  const handleSearchSubmit = async (e: React.FormEvent | undefined, mode: SearchMode, text = currentQuery) => {
    // If the event comes from a form submission, prevent default
    e?.preventDefault();
    if (leaving) return;

    // A paper's ID names that paper: its page, not a search for the ID's letters.
    const paper = paperOfQuery(text);
    if (paper) {
      startLeaving(() => router.push(paper));
      return;
    }

    setLoadingResultIndex(null);
    onSearch();

    let searchQuery = text;
    let originalQuery = text;

    // Research mode, which has AI write the query: the mode the box sends, its guess unless the person picked one
    // (SearchInput). Picking Keywords searches the words as typed, even ones that read like a question.
    // A blank submission has no question to convert, so it lists every work.
    const isResearchMode = text.trim() !== "" && mode === "research";
    // The filters as the sidebar has them now; its scope decides the query language the question is written in.
    const filters = createSearchFilters();

    if (isResearchMode) {
      try {
        // Start AI enhancement loading state
        setIsEnhancingQuestion(true);

        // Convert research question to search query using AI
        searchQuery = await writeQuery({ question: originalQuery, language: localeToLanguageCode(locale), syntax: filters.searchField === OQL_FIELD ? "oql" : undefined });
      } catch (error) {
        console.error("Failed to convert research question:", error);
        toast.ai.failed(tToast("questionConversion"), error);
        return;
      } finally {
        // End AI enhancement loading state
        setIsEnhancingQuestion(false);
      }
    }

    // Submit new search and get the URL to navigate to
    const researchQuestion = isResearchMode ? originalQuery : undefined;
    const { url } = submitNewSearch(searchQuery, filters, researchQuestion);

    // Navigate to the results page with search params
    startLeaving(() => router.push(url));
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center min-h-[80vh] px-4 sm:px-6 overflow-hidden relative">
      <AmbientBackground />

      {/* AI setup gate — top-right on desktop, top-center on mobile */}
      {!isAIConfigured && (
        <div className="absolute top-4 end-4 z-20 w-[calc(100%-2rem)] sm:w-auto sm:max-w-md">
          <AISetupGate />
        </div>
      )}

      <div className="w-full max-w-4xl flex flex-col items-center gap-6 sm:gap-8 relative z-10">
        <HomeHero />

        <div className="w-full max-w-2xl">
          <SearchInput
            navigated={navigated}
            query={currentQuery}
            onQueryChange={setCurrentQuery}
            onSubmit={handleSearchSubmit}
            isEnhancing={isEnhancingQuestion}
            disabled={isFormDisabled}
            // Only someone who hasn't searched yet needs telling about research mode.
            hints={searched === false}
            filterChips={<SearchFilterChips />}
            className="w-full"
          />
          <AutoHeight>
            <SuggestedSearches
              working={isEnhancingQuestion}
              disabled={isFormDisabled || leaving}
              onPick={(question) => {
                setCurrentQuery(question);
                void handleSearchSubmit(undefined, "research", question);
              }}
            />
          </AutoHeight>
        </div>
      </div>
    </div>
  );
}

/** The page's words in the server's response, for what reads a page without running it. Gone once the page is drawn. */
function FirstResponse() {
  const t = useTranslations("home");
  const tm = useTranslations("metadata");
  return (
    <div className="sr-only">
      <h1>{tm("siteName")}</h1>
      <p>{t("tagline")}</p>
    </div>
  );
}
