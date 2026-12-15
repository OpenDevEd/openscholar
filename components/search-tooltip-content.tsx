"use client";

import type { ReactElement } from "react";
import { OQL_FIELD } from "@/lib/openalex/oql";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Clock } from "@/components/icons";
import { FilterChips } from "@/components/ui/filter-display";
import type { FilterParams } from "@/lib/filters";
import { QueryText } from "@/components/ui/query-text";
import { useFormatter, useNow } from "next-intl";

interface SearchTooltipContentProps {
  query: string;
  /** How many papers it matches; left out when that isn't known. */
  count?: number;
  createdAt: string;
  filters: FilterParams;
}

function SearchTooltipContent({
  query,
  count,
  createdAt,
  filters,
}: SearchTooltipContentProps) {
  const format = useFormatter();
  const now = useNow();
  const timeAgo = format.relativeTime(new Date(createdAt), now);

  return (
    <div className="space-y-2.5">
      {/* Header: Query + Count */}
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-3">
          <QueryText 
            query={query}
            oql={filters.field === OQL_FIELD}
            className="text-sm font-medium break-words flex-1 leading-snug line-clamp-6 [overflow-wrap:anywhere]"
          />
          {count === undefined ? null : (
            <span className="text-3xs px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground font-medium shrink-0">
              {format.number(count, count >= 1000 ? { notation: 'compact', maximumFractionDigits: 1 } : undefined)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-3xs text-muted-foreground/70">
          <Clock className="h-2.5 w-2.5" />
          <span>{timeAgo}</span>
        </div>
      </div>

      {/* Filters: Inline muted badges */}
      <FilterChips filters={filters} size="compact" />
    </div>
  );
}

/** The query, result count, age and filters of a search in the assistant's steps. */
export function SearchHoverCard({ children, side, delay, ...search }: SearchTooltipContentProps & { children: ReactElement; side: "left" | "right"; delay: number }) {
  return (
    <Tooltip delayDuration={delay}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} className="w-80 bg-background text-foreground border shadow-lg p-0" arrowClassName="bg-background fill-background">
        {/* Scrolls inside the card: while the card animates, its arrow counts as overflow of the card itself. */}
        <div className="max-h-96 overflow-y-auto rounded-[inherit] p-3">
          <SearchTooltipContent {...search} />
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
