import type { Doc } from "@/convex/_generated/dataModel";
import type { PaperResult } from "@/lib/types/search.types";
import { authorMetadata, paperRecord } from "./paper-metadata";
import { authorName } from "./trim-paper-data";
import { paperIdOf } from "@/lib/papers/paper-ref";

/** The ID a saved paper's card goes by: an OpenAlex paper's address, as search results name it, or another paper's key. */
export const libraryCardId = (item: Pick<Doc<"libraryItems">, "paperKey">) => paperIdOf(item.paperKey);

function byline(names: string[], source: PaperResult["authorships"]) {
  const entries = Array.isArray(source) ? source : [];
  // Saves omit nameless entries. Shift profiles only when the entire remaining byline matches in order.
  const named = entries.length > names.length ? entries.filter((entry) => authorName(entry) !== undefined) : entries;
  if (named.length === names.length && named.every((entry, index) => entry?.author?.display_name === names[index])) return named;
  return names.map((name, index) => entries[index]?.author?.display_name === name
    ? entries[index]
    : { author: { id: "", display_name: name } });
}

/** Saved fields fill the card's retained OpenAlex record without inventing source facts. */
export function libraryItemToPaperResult(item: Doc<"libraryItems">): PaperResult {
  const raw = paperRecord(item.paperData);
  const stored = typeof raw?.id === "string" ? raw as PaperResult : undefined;
  const names = authorMetadata(item, raw);
  const authorships = names.authors ? byline(names.authors, stored?.authorships) : undefined;
  const access = {
    ...stored?.open_access,
    ...(item.isOpenAccess !== undefined ? { is_oa: item.isOpenAccess } : {}),
    ...(item.oaStatus ? { oa_status: item.oaStatus as NonNullable<PaperResult["open_access"]>["oa_status"] } : {}),
    ...(item.oaUrl ? { oa_url: item.oaUrl } : {}),
  };
  return {
    ...stored,
    id: libraryCardId(item),
    title: item.title,
    abstract: item.abstract ?? stored?.abstract,
    doi: item.doi ?? stored?.doi,
    publication_year: item.publicationYear ?? stored?.publication_year,
    cited_by_count: item.citedByCount ?? stored?.cited_by_count,
    type: (item.workType as PaperResult["type"]) ?? stored?.type,
    authorships,
    authors_unparsed: names.authorsUnparsed,
    primary_location: item.journal || item.pdfUrl || stored?.primary_location ? {
      ...stored?.primary_location,
      ...(item.journal ? { source: { ...stored?.primary_location?.source, id: stored?.primary_location?.source?.id ?? "", display_name: item.journal } } : {}),
      ...(item.pdfUrl ? { pdf_url: item.pdfUrl } : {}),
    } : undefined,
    open_access: Object.keys(access).length ? access : undefined,
  };
}
