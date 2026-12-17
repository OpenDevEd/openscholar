/**
 * The codes an `export_completed` event is made of, for the browser (lib/posthog-exports.ts) and the server
 * (convex/lib/analyticsEvents.ts) alike. Each is one of ours, never a person's words, so someone who hasn't accepted
 * analytics is counted with them too.
 */

/** What was taken out of OpenScholar. `screening_file` is a file a connection emailed without saying which it was. */
export const EXPORTED = [
  "screening_papers",
  "screening_votes",
  "screening_flow",
  "screening_record",
  "screening_methods",
  "screening_selected_papers",
  "screening_selected_votes",
  "screening_file",
  "extraction_results",
  "library",
  "search_history",
  "bookmarks",
  "paper",
  "papers",
  "citation",
] as const;
export type Exported = (typeof EXPORTED)[number];

/** A screening's files, the ones its Export emails. */
export const SCREENING_FILES = ["screening_papers", "screening_votes", "screening_flow", "screening_record", "screening_methods"] as const satisfies readonly Exported[];
export type ScreeningFile = (typeof SCREENING_FILES)[number];

/** The file it was taken out as, or `text` for words copied or sent as they are. */
export type ExportFormat = "csv" | "json" | "xlsx" | "bibtex" | "ris" | "svg" | "png" | "text";

/** How it left: a file downloaded, files sent by email, or text copied. */
export type ExportDelivery = "download" | "email" | "copy";

/**
 * Which part of it: a screening's group of papers, whose votes ("all" or one "reviewer"), or how much of a paper
 * ("full", "essential").
 */
export const EXPORT_SUBSETS = ["include", "maybe", "exclude", "conflict", "waiting", "all", "mine", "reviewer", "full", "essential"] as const;
export type ExportSubset = (typeof EXPORT_SUBSETS)[number];

/** One `export_completed`. `files` is how many went in the same email. */
export type ExportEvent = { export: Exported; format: ExportFormat; delivery: ExportDelivery; subset?: ExportSubset; count?: number; files?: number };

/** A file's format, by the ending of its name. */
export const FORMAT_BY_ENDING: Record<string, ExportFormat> = { csv: "csv", bib: "bibtex", ris: "ris", json: "json", svg: "svg", png: "png", txt: "text", xlsx: "xlsx" };
