"use client";

import React from "react";
import { useWorkspaceRouter } from "@/lib/workspaces/href";
import { ResultsList } from "./results-list";
import {
  downloadItem,
  downloadEssentialItem,
  downloadAll,
  type DownloadSearchState,
} from "@/lib/search-actions";
import { useAppToast } from "@/lib/toast";
import { useSearch } from "@/lib/search";
import { timeframeFromParams } from "@/lib/search-params/converters";
import { publicationRange } from "@/lib/search-params/dates";
import type { SearchField } from "@/lib/types";
import { PageWrapper } from "./PageWrapper";
import { useTranslations } from "next-intl";

interface ResultsPageContentProps {
  searchId?: string;
}

export default function ResultsPageContent({
  searchId,
}: ResultsPageContentProps) {
  const tToast = useTranslations("toast");
  const toast = useAppToast();
  const downloadLabels = {
    item: tToast("entityItem"),
    essentialItem: tToast("entityEssentialItem"),
    results: tToast("entityResults"),
  };
  const router = useWorkspaceRouter();

  // Use the new search context
  const {
    params,
    results,
    totalCount,
    isLoading,
    isValidating,
    oql,
  } = useSearch();

  const query = params.q;

  const searchState = React.useMemo<DownloadSearchState>(() => ({
    query,
    field: params.field as SearchField,
    similarTo: params.like,
    ...publicationRange(timeframeFromParams(params)),
    searchId,
    oql,
  }), [params, query, searchId, oql]);

  const handleBackToHome = () => {
    router.push("/");
  };

  return (
      <PageWrapper>
        <div className="container mx-auto p-4 sm:p-6 max-w-6xl">
          <main className="w-full">
            <ResultsList
              onDownloadItem={(item, format) =>
                downloadItem(item, format, toast, searchState, downloadLabels)
              }
              onDownloadEssentialItem={(item, format) =>
                downloadEssentialItem(item, format, toast, searchState, downloadLabels)
              }
              onDownloadAllJSON={() =>
                downloadAll("json", toast, false, searchState, results, downloadLabels)
              }
              onDownloadAllCSV={() =>
                downloadAll("csv", toast, false, searchState, results, downloadLabels)
              }
              onDownloadAllEssentialJSON={() =>
                downloadAll("json", toast, true, searchState, results, downloadLabels)
              }
              onDownloadAllEssentialCSV={() =>
                downloadAll("csv", toast, true, searchState, results, downloadLabels)
              }
              isLoading={isLoading}
              isValidating={isValidating}
              currentQuery={query}
              onBackToHome={handleBackToHome}
            />
          </main>
        </div>
      </PageWrapper>
  );
}
