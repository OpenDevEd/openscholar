import "server-only";
import type { Work } from "@sickrin/openalex-sdk/dist/src/types/work";
import { fetchWorksPage, readOpenAlexWorks } from "@/lib/openalex/read-works";
import type { Visitor } from "@/lib/openalex/request-url";
import { selectWithIds } from "@/lib/openalex/work-id";
import { ownIdOf } from "./page-address";
import { paperTitle } from "./paper-ref";

// Both the paper page and focus mode show eight rows, with the rest a search away.
const LIST_ROWS = 8;
export const addressFields = selectWithIds("id,title,display_name");
const rowFields = `${addressFields},publication_year,cited_by_count,doi`;

function rowOf(paper: Pick<Work, "id" | "title" | "display_name" | "publication_year" | "cited_by_count" | "doi">) {
  return {
    id: ownIdOf(paper),
    title: paperTitle(paper),
    year: paper.publication_year ?? null,
    citations: paper.cited_by_count ?? 0,
    doi: paper.doi ?? null,
  };
}

export type SimilarPaper = ReturnType<typeof rowOf>;

export async function readSimilarRows(id: string, visitor?: Visitor) {
  const read = await fetchWorksPage(
    "openscholar",
    { filter: { is_retracted: false } },
    { perPage: LIST_ROWS },
    { similar_to: id.split("/").at(-1)!, select: rowFields },
    visitor,
  );
  // Throw so the page cache keeps the last good list if the index goes down.
  if (!read.ok) throw new Error(read.message);
  return read.data.results.map(rowOf);
}

export async function readReferenceRows(ids: string[], visitor: Visitor) {
  const read = await readOpenAlexWorks({
    filter: { openalex_id: ids.join("|") },
    cursor: "*",
    perPage: LIST_ROWS,
    sortBy: { field: "cited_by_count", order: "desc" },
    select: rowFields,
  }, "openscholar", visitor);
  return read.results.map(rowOf);
}
