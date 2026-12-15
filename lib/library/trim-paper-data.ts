import type { TrimmedPaperData } from "@/lib/types/library.types";

type Authorship = { author?: { display_name?: string } | null };

/** Minimal shape of an OpenAlex Work object — only the fields trimPaperData accesses */
export interface WorkInput {
  id: string;
  title?: string;
  display_name?: string;
  doi?: string;
  abstract?: string;
  publication_year?: number;
  authorships?: Authorship[];
  primary_location?: { source?: { display_name?: string }; pdf_url?: string | null };
  best_oa_location?: { pdf_url?: string | null } | null;
  cited_by_count?: number;
  type?: string;
  open_access?: { is_oa?: boolean; oa_status?: string; oa_url?: string | null };
}

/** Skip unnamed source entries without changing the spelling of a saved name. */
export function authorName(entry: Authorship | null | undefined) {
  const name = entry?.author?.display_name;
  return typeof name === "string" && name.trim() ? name : undefined;
}

export function authorNames(entries: unknown): string[] | undefined {
  return Array.isArray(entries) ? entries.map(authorName).filter((name) => name !== undefined) : undefined;
}

/** The fields a library can use directly, including when the full source record is unavailable. */
export function trimPaperData(work: WorkInput): TrimmedPaperData {
  const authors = authorNames(work.authorships);
  return {
    paper: work.id,
    title: work.title || work.display_name || "",
    authors,
    doi: work.doi || undefined,
    abstract: work.abstract || undefined,
    publicationYear: work.publication_year || undefined,
    journal: work.primary_location?.source?.display_name || undefined,
    citedByCount: work.cited_by_count ?? undefined,
    workType: work.type || undefined,
    isOpenAccess: work.open_access?.is_oa ?? undefined,
    oaStatus: work.open_access?.oa_status || undefined,
    oaUrl: work.open_access?.oa_url || undefined,
    pdfUrl: work.best_oa_location?.pdf_url || work.primary_location?.pdf_url || undefined,
  };
}

/** A save keeps the source record alongside its searchable fields. */
export function paperArgs(paper: WorkInput) {
  return { ...trimPaperData(paper), paperData: JSON.stringify(paper) };
}
