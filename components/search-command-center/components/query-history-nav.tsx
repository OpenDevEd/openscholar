"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { hasEarlierQueries } from "@/lib/research/history";
import { useQueryHistoryArrows, type QueryHistory } from "@/lib/hooks/use-query-history";
import { useSearch } from "@/lib/search";

export function QueryHistoryNav({ history, disabled }: { history: QueryHistory; disabled?: boolean }) {
  const search = useSearch();
  const tc = useTranslations("common");
  const ta = useTranslations("accessibility");
  const { historyIndex, historyLength, canGoPrevious, canGoNext, goToPrevious, goToNext } = useQueryHistoryArrows(history, search.setQuery);
  if (!hasEarlierQueries(historyLength)) return null;

  return (
    <div role="group" aria-label={ta("queryHistory")} className="flex items-center gap-0.5 bg-background rounded px-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={goToPrevious}
        aria-label={tc("previous")}
        disabled={!canGoPrevious || disabled}
        className="h-5 w-5"
      >
        <ChevronLeft className="h-3 w-3" />
      </Button>
      <span className="text-3xs text-muted-foreground tabular-nums px-0.5">
        {historyIndex + 1}/{historyLength}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={goToNext}
        aria-label={tc("next")}
        disabled={!canGoNext || disabled}
        className="h-5 w-5"
      >
        <ChevronRight className="h-3 w-3" />
      </Button>
    </div>
  );
}
