"use client";
"use no memo"; // try/finally in handlers

import { useWorkspaceRouter } from "@/lib/workspaces/href";
import dynamic from "next/dynamic";
import { useUIStore, useCurrentQueryStore } from "@/lib/store";
import { useAppToast } from "@/lib/toast";
import { useQueryChangeHandler, useCreateSearchFilters } from "@/lib/hooks";
import { submitNewSearch } from "@/lib/search";
import { paperOfQuery } from "@/lib/search/source";
import { OQL_FIELD } from "@/lib/openalex/oql";
import { cn } from "@/lib/utils";
import { Search, Loader2 } from "@/components/icons";
import { SearchProvider, DEFAULT_SEARCH_PARAMS, type SearchParams } from "@/lib/search";
import { SidebarLayout } from "@/components/shared/sidebar-layout";
import { SearchFilterSidebar, SearchFilterChips } from "@/components/search-filter-sidebar";
import { PageWrapper } from "@/components/PageWrapper";
import { createClosedFilterSidebarStore, useFilterSidebarStore } from "@/lib/store";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { AmbientBackground } from "@/components/home/AmbientBackground";
import { HomeHero } from "@/components/home/HomeHero";
import { SearchInput } from "@/components/home/SearchInput";
import { SuggestedSearches, useHasSearched } from "@/components/home/SuggestedSearches";
import { AutoHeight } from "@/components/ui/auto-height";
import { SearchMode } from "@/components/home/ModeToggle";

import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { useEnhanceSearchQuery } from "@/lib/ai/client/router";
import { useAIConfigStore } from "@/lib/store";
import Image from "next/image";
import { subtleSpring } from "@/lib/animation-config";
import { useQuestionToQuery } from "@/lib/ai/client/question-query";
import { useTranslations, useLocale } from "next-intl";
import { localeToLanguageCode } from "@/lib/i18n/locale-map";
import { AISetupGate } from "@/components/ai/ai-setup-gate";

/**
 * The home page in the results page's frame: the filter sidebar starts closed, its filters held here for the search
 * not made yet, and a search opens it, here and on the results page it leads to.
 */
function Home() {
  const tc = useTranslations("common");
  const [params, setParams] = React.useState<SearchParams>(DEFAULT_SEARCH_PARAMS);
  const [useSidebar] = React.useState(createClosedFilterSidebarStore);
  // What the box holds above a phone's tabs, whose Filters tab unmounts it: the mode the person picked, and a search
  // on its way, so coming back mid-conversion still shows it working and can't start a second one.
  const [manualMode, setManualMode] = React.useState<SearchMode>();
  // Leaving for the results: a second click before the page changes would save the search again.
  const [leaving, startLeaving] = React.useTransition();
  const [isEnhancingQuestion, setIsEnhancingQuestion] = React.useState(false);
  const openFilters = () => {
    useSidebar.getState().setCollapsed(false);
    useFilterSidebarStore.getState().setCollapsed(false);
  };
  return (
    <SearchProvider local={{ searchId: "", params, onParamsChange: (updates) => setParams((value) => ({ ...value, ...updates })), idle: true }}>
      <SidebarLayout sidebar={<SearchFilterSidebar store={useSidebar} />} contentTabLabel={tc("search")}>
        <PageWrapper>
          <PageContent onSearch={openFilters} held={{ manualMode, setManualMode, leaving, startLeaving, isEnhancingQuestion, setIsEnhancingQuestion }} />
        </PageWrapper>
      </SidebarLayout>
    </SearchProvider>
  );
}

type Held = {
  manualMode: SearchMode | undefined;
  setManualMode: (mode: SearchMode | undefined) => void;
  leaving: boolean;
  startLeaving: React.TransitionStartFunction;
  isEnhancingQuestion: boolean;
  setIsEnhancingQuestion: (working: boolean) => void;
};

function PageContent({ onSearch, held }: { onSearch: () => void; held: Held }) {
  const { manualMode, setManualMode, leaving, startLeaving, isEnhancingQuestion, setIsEnhancingQuestion } = held;
  const t = useTranslations("home");
  const tToast = useTranslations("toast");
  const locale = useLocale();
  const toast = useAppToast();
  const router = useWorkspaceRouter();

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
            query={currentQuery}
            onQueryChange={setCurrentQuery}
            onSubmit={handleSearchSubmit}
            isEnhancing={isEnhancingQuestion}
            disabled={isFormDisabled}
            // Only someone who hasn't searched yet needs telling about research mode.
            hints={searched === false}
            filterChips={<SearchFilterChips />}
            manualMode={manualMode}
            setManualMode={setManualMode}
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

export default dynamic(() => Promise.resolve(Home), { ssr: false, loading: FirstResponse });
