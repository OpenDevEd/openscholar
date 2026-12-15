import type { SearchResult } from "../types";
import { parseISO } from "date-fns";
import { parseCalendarDay } from "../calendar-day";

/** Use the ISO parser for older timestamps and days skipped by a change in local time zone. */
export function searchDay(value: string): Date {
  return parseCalendarDay(value) ?? parseISO(value);
}

export function dateRangeFromParams({ df, dt }: { df?: string | null; dt?: string | null }) {
  if (!df && !dt) return undefined;
  return { from: df ? searchDay(df) : undefined, to: dt ? searchDay(dt) : undefined };
}

/** The form remembers both ranges when switching tabs. Only the selected one narrows a search. */
export function publicationRange(filters: Pick<SearchResult, "filterType" | "dateRange" | "yearRange" | "isYearRangeEnabled">) {
  const mode = filters.filterType ?? "year";
  return {
    dateRange: mode === "date" ? filters.dateRange : undefined,
    yearRange: mode === "year" && filters.isYearRangeEnabled ? filters.yearRange : undefined,
  };
}
