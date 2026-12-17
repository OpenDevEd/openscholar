import posthog from "posthog-js";
import type { ExportEvent } from "./export-events";

export type { Exported, ExportFormat, ExportDelivery, ExportSubset } from "./export-events";

/**
 * One export that worked (`export_completed`), from every place in the browser that takes something out: what it was,
 * the format and how it left (lib/export-events.ts). Files the server writes or emails are counted there.
 */
export function trackExport(properties: ExportEvent) {
  posthog.capture("export_completed", properties);
}
