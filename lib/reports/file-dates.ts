import type { createFormatter } from "next-intl";

type Formatter = ReturnType<typeof createFormatter>;

/** An embargo ends on a calendar day in UTC, the same day on every screen. */
export function embargoDate(format: Formatter, until: string, dateStyle: "long" | "medium" = "long") {
  return format.dateTime(new Date(`${until}T00:00:00Z`), { dateStyle, timeZone: "UTC" });
}

/** A removal is a timestamp. Use the time zone supplied by the page in the editor and on the public record. */
export function removalDate(format: Formatter, removedAt: number) {
  return format.dateTime(removedAt, { dateStyle: "medium" });
}
