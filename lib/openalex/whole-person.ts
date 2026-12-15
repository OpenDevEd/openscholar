import { nameFields } from "./autocomplete";

const names = nameFields("openscholar");
const summary = `${names},works_count,cited_by_count,last_known_institutions`;
export const authorFields = { names, summary, card: `${summary},orcid,summary_stats,topics` };

export const PAIRED_RECORD_LIMIT = 200;
export function pairedAuthorParameters(ids: readonly string[], select: string) {
  return { filter: `openalex:${ids.join("|")}`, select, "per-page": String(PAIRED_RECORD_LIMIT) };
}

/** What it takes of an author's record to add one person up. */
type AuthorRecord = {
  ids?: { openalex?: string | null } | null;
  orcid?: string | null;
  works_count?: number | null;
  cited_by_count?: number | null;
  summary_stats?: { h_index?: number | null } | null;
  topics?: Array<{ id?: string; display_name?: string; count?: number | null }> | null;
};

export const pairedOpenAlexId = (record: AuthorRecord) => record.ids?.openalex?.split("/").at(-1);

/** A lookup by OpenAlex ID keeps that ID even if the source redirected the record. */
export const pairingFor = (asked: string, record: AuthorRecord) => asked.startsWith("A") ? asked : pairedOpenAlexId(record);

/** The filter can also find records paired with someone else whose name is close. */
export const pairedRecords = <Record extends AuthorRecord>(id: string, records: Record[]) => records.filter((record) => pairedOpenAlexId(record) === id);

/** The first largest record speaks for the person, and all their records contribute to the counts. */
export function personCounts<Record extends AuthorRecord>(records: Record[]) {
  let largest = records[0];
  let works = 0;
  let citations = 0;
  for (const record of records) {
    if ((record.works_count ?? 0) > (largest.works_count ?? 0)) largest = record;
    works += record.works_count ?? 0;
    citations += record.cited_by_count ?? 0;
  }
  return { largest, works, citations };
}

/** The full card also needs the person's ORCID, h-index and combined topics. */
export function wholePerson<Record extends AuthorRecord>(records: Record[]): Record {
  const { largest, works, citations } = personCounts(records);
  const topics = new Map<string, { id: string; display_name: string; count: number }>();
  for (const topic of records.flatMap((record) => record.topics ?? [])) {
    if (!topic.id || !topic.display_name) continue;
    const known = topics.get(topic.id);
    topics.set(topic.id, { id: topic.id, display_name: topic.display_name, count: (known?.count ?? 0) + (topic.count ?? 0) });
  }
  return {
    ...largest,
    orcid: records.find((record) => record.orcid)?.orcid ?? null,
    works_count: works,
    cited_by_count: citations,
    // ponytail: the largest record's h-index, a floor for the person's. The true one takes reading their papers' citations together, too much for a hover card.
    summary_stats: { h_index: Math.max(...records.map((record) => record.summary_stats?.h_index ?? 0)) },
    topics: [...topics.values()].sort((a, b) => b.count - a.count),
  };
}
