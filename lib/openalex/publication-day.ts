import { calendarDay } from "@/lib/calendar-day";

/** Keep the same day in the Works filter and its count cache key, including older ISO inputs. */
export function publicationDay(value: Date | string) {
  return typeof value === "string" ? value.split("T", 1)[0] : calendarDay(value);
}
