import type { AuthorRecord } from "@/lib/openalex/author-record";
import { pairedOpenAlexId, personCounts } from "@/lib/openalex/whole-person";

export type IndexAuthor = { id: string; name: string; institution: string | null; country: string | null; works: number; citations: number; largest: number };

/** Search results can show a known country on its own. A pasted ID supplies the card's named institution or null. */
export function indexRow(id: string, author: AuthorRecord, institution = author.last_known_institutions?.[0] ?? null): IndexAuthor {
  const works = author.works_count ?? 0;
  return {
    id,
    name: author.display_name,
    institution: institution?.display_name ?? null,
    country: institution?.country_code ?? null,
    works,
    citations: author.cited_by_count ?? 0,
    largest: works,
  };
}

/** Only combine the records on this page, preserving the order of the first result for each person. */
export function indexRows(records: AuthorRecord[]): IndexAuthor[] {
  const people = Map.groupBy(records, (author) => pairedOpenAlexId(author) ?? author.id.split("/").at(-1)!);
  return Array.from(people, ([id, matches]) => {
    const { largest, works, citations } = personCounts(matches);
    return { ...indexRow(id, largest), works, citations };
  });
}
