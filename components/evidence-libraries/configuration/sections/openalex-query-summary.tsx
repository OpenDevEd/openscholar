"use client";

import { Search } from "@/components/icons";
import { OQL_FIELD } from "@/lib/openalex/oql";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { FilterChips } from "@/components/ui/filter-display";
import { PinSearchSource } from "@/lib/search/use-search-source";
import { QueryText } from "@/components/ui/query-text";
import { getFieldLabel, type FilterT } from "@/lib/filters";
import { paramsToSearchResult } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import type { OpenAlexSourceEntry } from "@/lib/evidence-libraries/configuration/sources";
import { readOpenAlexSourceSearch } from "@/lib/evidence-libraries/openalex-source-query";
import { DisclosureButton, useFullText } from "../disclosure-button";

/** The query cut to three lines, with the full text on request. */
function QueryLine({ query, scope, oql }: { query: string; scope: string | null; oql: boolean }) {
  const t = useTranslations("evidenceLibraryConfiguration.sources");
  const queryId = useId();
  const { ref: queryRef, expanded, clipped, toggle } = useFullText<HTMLSpanElement>();

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="flex min-w-0 items-start gap-2">
        <Search className="mt-[0.2em] size-3.5 shrink-0" aria-hidden />
        <span
          ref={queryRef}
          id={queryId}
          className={cn("min-w-0", expanded ? "max-h-72 overflow-y-auto pe-2" : "line-clamp-3")}
        >
          <QueryText query={query} oql={oql} className="break-words font-medium [overflow-wrap:anywhere]" />
        </span>
      </span>
      {scope ? <span>{scope}</span> : null}
      {/* Sits on the scope's line, so it takes no height of its own. */}
      {expanded || clipped ? (
        <DisclosureButton
          aria-expanded={expanded}
          aria-controls={queryId}
          className="-my-1 ms-0 h-6"
          onClick={toggle}
        >
          {t(expanded ? "showLessQuery" : "showFullQuery")}
        </DisclosureButton>
      ) : null}
    </div>
  );
}

export function OpenAlexQuerySummary({ source }: { source: OpenAlexSourceEntry }) {
  const params = readOpenAlexSourceSearch(source);
  const t = useTranslations("searchFilters") as FilterT;

  return (
    <div className="space-y-2.5">
      {/* Keyed by the query, so an edited query starts collapsed. */}
      <QueryLine key={params.q} query={params.q} oql={params.field === OQL_FIELD} scope={params.q ? getFieldLabel(params.field, t) : null} />
      {/* The scope sits beside the query; sort and ratings do not change what is imported. A community's source asks OpenAlex, whichever index the site searches. */}
      <PinSearchSource value="openalex">
        <FilterChips
          filters={{
            ...paramsToSearchResult(params),
            field: undefined,
            sortBy: undefined,
            ratingRange: undefined,
            onlyRatedPapers: undefined,
          }}
        />
      </PinSearchSource>
    </div>
  );
}
