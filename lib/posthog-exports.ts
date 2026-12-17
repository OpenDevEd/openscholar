import posthog from "posthog-js";

/** What was taken out of OpenScholar. */
export type Exported =
  | "screening_papers"
  | "screening_votes"
  | "screening_flow"
  | "screening_record"
  | "screening_methods"
  | "screening_selected_papers"
  | "screening_selected_votes"
  | "extraction_results"
  | "library"
  | "search_history"
  | "bookmarks"
  | "paper"
  | "papers"
  | "citation";
/** The file it was taken out as, or `text` for words copied or sent as they are. */
export type ExportFormat = "csv" | "json" | "xlsx" | "bibtex" | "ris" | "svg" | "png" | "text";
/** How it left: a file downloaded, files sent by email, or text copied. */
export type ExportDelivery = "download" | "email" | "copy";

/**
 * One export that worked (`export_completed`), from every place that takes something out: what it was, the format and
 * how it left. `subset` names which part of it, from a short list of ours: a screening's group of papers ("include",
 * "all", "mine"), whose votes ("all", "reviewer"), or how much of a paper ("full", "essential"). `files` is how many
 * went in the same email. Every property is a number or one of our own codes, so someone who hasn't accepted analytics
 * is counted with them too (lib/analytics-without-consent.ts).
 */
export function trackExport(properties: { export: Exported; format: ExportFormat; delivery: ExportDelivery; subset?: string; count?: number; files?: number }) {
  posthog.capture("export_completed", properties);
}
