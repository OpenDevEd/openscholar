const calendarDayPattern = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A picked calendar day as `YYYY-MM-DD`, the same day wherever the search is read. A date
 * from the picker is the browser's local midnight, so its local day. A day saved before
 * 2026-10-02 as that midnight's instant is the nearest UTC midnight's day, which recovers
 * the picked day in every timezone from UTC-11 to UTC+11.
 */
export function calendarDay(value: Date | string): string {
  // Its local day, as date-fns writes `yyyy-MM-dd`: a year before 1 counts back from it (0 is 1 BC, written 0001).
  if (value instanceof Date) {
    const year = value.getFullYear();
    const y = String(year > 0 ? year : 1 - year).padStart(4, "0");
    const m = String(value.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}-${String(value.getDate()).padStart(2, "0")}`;
  }
  if (calendarDayPattern.test(value)) return value;
  return new Date(Math.round(Date.parse(value) / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
}

/** Save and send the days the reader picked, independent of the server's time zone. */
export function dateRangeDays(range: { from?: Date | string; to?: Date | string }) {
  return {
    ...(range.from ? { from: calendarDay(range.from) } : {}),
    ...(range.to ? { to: calendarDay(range.to) } : {}),
  };
}

/** Read a YYYY-MM-DD day at local midnight, including years below 100. */
export function localMidnight(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(0);
  date.setFullYear(y!, m! - 1, d!);
  date.setHours(0, 0, 0, 0);
  return date.getMonth() === m! - 1 && date.getDate() === d ? date : new Date(NaN);
}

/** A day in an address, with no time or offset. An impossible date does not select a different day. */
export function parseCalendarDay(value: string | null) {
  if (!value || !calendarDayPattern.test(value)) return undefined;
  const day = localMidnight(value);
  return Number.isFinite(day.getTime()) ? day : undefined;
}

const dayFormat = { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" } as const;

/** The page formatter can use the server's zone. Read and display the same calendar day in UTC. */
export function formatCalendarDay(day: Date, format: (date: Date, options: typeof dayFormat) => string) {
  return format(new Date(calendarDay(day)), dayFormat);
}
