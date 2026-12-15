import "server-only";
import { cache } from "react";
import { AUTHOR_IDS_LOOKED_UP } from "@/convex/authors/validators";
import { isAuthorId } from "@/lib/openalex/author-filter";
import { readAuthorRecord } from "@/lib/openalex/author-record";
import { unlessLimited } from "@/lib/openalex/limited";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";
import { pairedOpenAlexId, pairingFor, wholePerson } from "@/lib/openalex/whole-person";
import { chosenSource } from "@/lib/search/active-source";
import { sourceForId, type SearchSource } from "@/lib/search/source";
import { indexRow } from "./index-row";
import { authorLookups } from "./record-lookups";

const lastPart = (id: string) => id.split("/").at(-1)!;

export type AuthorCard = {
  id: string;
  name: string;
  orcid: string | null;
  works: number;
  citations: number;
  hIndex: number | null;
  institution: { id: string | null; name: string; country: string | null } | null;
  /** The author's top topics, with how many of their papers each holds, most first. */
  topics: { id: string; name: string; papers: number }[];
  /** The OpenAlex record our index pairs this one with. */
  paired: string | null;
  /** Every ID this person goes by, so that holding any of them is holding them. */
  records: string[];
  /** The hand-made profile that links this author, when one does. */
  profileId: string | null;
};

/** How many of an author's topics a card lists. */
const TOP_TOPICS = 3;

async function resolveAuthor(id: string, given: SearchSource | undefined, purpose: "summary" | "card" | "page") {
  if (!isAuthorId(id)) throw new Error("Invalid author");
  const source = sourceForId(id, await chosenSource(given));
  const limited = await spendOpenAlexRequests();
  if (limited) return limited;
  const { pairedRecords } = authorLookups();
  const view = purpose === "summary" ? "summary" : "card";
  // An OpenAlex ID on our index means the records paired with it. Only an empty match needs OpenAlex itself.
  const indexed = source === "openscholar" && id.startsWith("A") ? await pairedRecords(id, view) : null;
  if (indexed && !indexed.length) {
    const over = await spendOpenAlexRequests();
    if (over) return over;
  }
  const record = indexed?.length ? wholePerson(indexed) : await readAuthorRecord(id, indexed ? "openalex" : source, view);
  if (!record) return null;
  const paired = pairedOpenAlexId(record) || null;
  const pairedId = pairingFor(id, record);
  const destination = paired && paired !== id ? paired : null;
  // A redirect and an OpenAlex card only need the other IDs to find a linked profile.
  const combine = source === "openscholar" && !(purpose === "page" && destination);
  let split = indexed ?? [];
  if (!indexed && pairedId && (combine || view === "card") && !(await spendOpenAlexRequests())) {
    split = await pairedRecords(pairedId, combine ? view : "names").catch((error) => {
      console.error("[authors] couldn't read an author's paired records", id, error);
      return [];
    });
  }
  const author = combine && !indexed && split.length ? wholePerson(split) : record;
  // A card or a pasted address only shows a country alongside an institution's name.
  const institution = author.last_known_institutions?.[0];
  return { author, paired, destination, record, split, institution: institution?.display_name ? { ...institution, display_name: institution.display_name } : null };
}

async function authorRecord(id: string, given: SearchSource | undefined, purpose: "card" | "page") {
  const result = await resolveAuthor(id, given, purpose);
  if (!result || !("author" in result)) return result;
  const { author, paired, destination, record, split, institution } = result;
  const known = [...new Set([id, lastPart(record.id), ...(paired ? [paired] : []), ...split.map((one) => lastPart(one.id))])].slice(0, AUTHOR_IDS_LOOKED_UP);
  const profileId = await authorLookups().linkedProfile(known).catch((error) => {
    console.error("[authors] couldn't look up an author's profile", id, error);
    return null;
  });
  const card: AuthorCard = {
    id,
    name: author.display_name,
    orcid: author.orcid?.replace("https://orcid.org/", "") ?? null,
    works: author.works_count ?? 0,
    citations: author.cited_by_count ?? 0,
    hIndex: author.summary_stats?.h_index ?? null,
    institution: institution ? { id: institution.id ? lastPart(institution.id) : null, name: institution.display_name, country: institution.country_code ?? null } : null,
    topics: (author.topics ?? []).slice(0, TOP_TOPICS).map((topic) => ({ id: lastPart(topic.id), name: topic.display_name, papers: topic.count ?? 0 })),
    paired,
    records: known,
    profileId,
  };
  return { card, target: profileId ?? destination };
}

export async function authorCardFor(id: string, given?: SearchSource) {
  const record = await authorRecord(id, given, "card");
  return record && "card" in record ? record.card : record;
}

/** The layout and page share a lookup and its allowance. Both redirect temporarily as an author can link a profile later. */
export const readAuthorRoute = cache(async function readAuthorRoute(id: string) {
  // A linked ID opens its profile even when the index is unavailable.
  const linked = await authorLookups().linkedProfile([id]);
  const record = linked ? null : await unlessLimited(authorRecord(id, undefined, "page"));
  const target = linked ?? record?.target;
  if (target) return { redirect: `/authors/${target}` };
  return record ? { card: record.card } : null;
});

/** A pasted ID needs the summary the author list shows, without looking up a profile. */
export async function authorSummary(id: string, source: SearchSource) {
  const result = await resolveAuthor(id, source, "summary");
  if (!result || !("author" in result)) return result;
  return indexRow(result.paired ?? id, result.author, result.institution);
}
