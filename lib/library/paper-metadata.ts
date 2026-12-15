import { MAX_AUTHORS } from "../../convex/lib/listCaps";
import { authorNames, trimPaperData } from "./trim-paper-data";

/** Source metadata shared by saved papers and their research inputs. */
export type PaperSourceMetadata = {
  authorsUnparsed?: string;
  workType?: string;
  isOpenAccess?: boolean;
  oaStatus?: string;
  oaUrl?: string;
  pdfUrl?: string;
};

export function sourceMetadata(paper: PaperSourceMetadata): PaperSourceMetadata {
  return { authorsUnparsed: paper.authorsUnparsed, workType: paper.workType, isOpenAccess: paper.isOpenAccess, oaStatus: paper.oaStatus, oaUrl: paper.oaUrl, pdfUrl: paper.pdfUrl };
}

export type PaperMetadata = PaperSourceMetadata & {
  title: string;
  authors?: string[];
  doi?: string;
  abstract?: string;
  publicationYear?: number;
  journal?: string;
  citedByCount?: number;
  paperData?: string;
};

type Snapshot = Record<string, unknown> | null;

export function paperRecord(raw?: string): Snapshot {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Project only known source facts from the retained OpenAlex snapshot. */
export function metadataFromPaperData(snapshot: Snapshot): Partial<PaperMetadata> {
  const record = (value: unknown): Record<string, unknown> => isRecord(value) ? value : {};
  const text = (value: unknown) => typeof value === "string" ? value : undefined;
  const work = snapshot ?? {};
  const location = record(work.primary_location);
  const access = record(work.open_access);
  const projected = trimPaperData({
    id: "",
    primary_location: { source: { display_name: text(record(location.source).display_name) }, pdf_url: text(location.pdf_url) },
    best_oa_location: { pdf_url: text(record(work.best_oa_location).pdf_url) },
    open_access: { is_oa: typeof access.is_oa === "boolean" ? access.is_oa : undefined, oa_status: text(access.oa_status), oa_url: text(access.oa_url) },
    type: text(work.type),
    cited_by_count: typeof work.cited_by_count === "number" && Number.isFinite(work.cited_by_count) ? work.cited_by_count : undefined,
  });
  return { ...sourceMetadata(projected), journal: projected.journal, citedByCount: projected.citedByCount };
}

type Names = Pick<PaperMetadata, "authors" | "authorsUnparsed">;

/** Old text is recoverable only when retained names reproduce it exactly. A null snapshot has already been checked. */
export function authorMetadata(paper: Names & { paperData?: string }, snapshot?: Snapshot): Names {
  if (paper.authors?.length) return {
    authors: paper.authors,
    ...(paper.authorsUnparsed && paper.authorsUnparsed !== paper.authors.join(", ") ? { authorsUnparsed: paper.authorsUnparsed } : {}),
  };
  const text = paper.authorsUnparsed;
  const raw = (snapshot === undefined ? paperRecord(paper.paperData) : snapshot)?.authorships;
  const names = authorNames(raw);
  if (names?.length && (!text || names.join(", ") === text)) return names.length <= MAX_AUTHORS ? { authors: names } : { authorsUnparsed: text || names.join(", ") };
  return text ? { authorsUnparsed: text } : {};
}

export function authorDisplay(names: Names): string {
  return names.authors?.join(", ") || names.authorsUnparsed || "";
}

/** Long bylines keep every name in a single field. Write both fields to clear the other form on an edit. */
export function savedNames({ authors, authorsUnparsed }: Names) {
  return authors && authors.length > MAX_AUTHORS ? { authors: undefined, authorsUnparsed: authors.join(", ") } : { authors, authorsUnparsed };
}

/** Both ordinary saves and report updates have already resolved their authors. */
export function librarySearchFields(paper: PaperMetadata) {
  const names = savedNames(paper);
  return { ...names, searchableText: [paper.title, paper.abstract, authorDisplay(names)].filter(Boolean).join(" ") };
}

const present = (value: unknown) => value !== undefined && value !== null && value !== "" && (!Array.isArray(value) || value.length > 0);

function fillRecord(existing: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
  const result = { ...existing };
  for (const [key, value] of Object.entries(incoming)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (!present(result[key])) result[key] = value;
    else if (isRecord(result[key]) && isRecord(value)) result[key] = fillRecord(result[key], value);
  }
  return result;
}

/** Fill missing source facts; zero, false and saved text are meaningful values. */
export function mergePaperMetadata(existing: PaperMetadata, incoming: PaperMetadata): PaperMetadata {
  const before = paperRecord(existing.paperData);
  const same = existing.paperData === incoming.paperData;
  const added = same ? before : paperRecord(incoming.paperData);
  const saved = metadataFromPaperData(before);
  const retainedNames = authorMetadata(existing, before);
  const retained = fillRecord({ ...existing, ...retainedNames, authors: retainedNames.authors }, saved);
  const supplied = fillRecord(incoming, same ? saved : metadataFromPaperData(added));
  const merged = fillRecord(retained, supplied) as PaperMetadata;
  const snapshot = !same && before && added ? fillRecord(before, added) : before ?? added;
  if (snapshot) merged.paperData = JSON.stringify(snapshot);
  const names = authorMetadata(merged, snapshot);
  merged.authors = names.authors;
  merged.authorsUnparsed = names.authorsUnparsed;
  return merged;
}
