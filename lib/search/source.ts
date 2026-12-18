import type { FlagRows } from "@/convex/featureFlags/queries";
import { flagIn } from "../feature-flags/resolve";
import { openalexWork, ownWork, reportKey } from "../papers/paper-ref";
import { OQL_FIELD } from "../openalex/oql";

/**
 * Which source OpenScholar's searches read: OpenAlex, or our own index (the OpenScholar API). One is active for the
 * whole site, chosen by a site admin at Settings > Admin > Switches. Evidence Communities don't follow it: their
 * sources ask OpenAlex themselves.
 */
export type SearchSource = "openalex" | "openscholar";

// ponytail: an on/off flag, since there are two sources. A third source needs a setting that holds a name.
export const SEARCH_SOURCE_FLAG = "search.openscholar";

/** What people read a source as. A brand, so it isn't translated. */
export const SEARCH_SOURCE_NAMES: Record<SearchSource, string> = { openalex: "OpenAlex", openscholar: "Openscholar" };

export const sourceFromFlag = (on: boolean | undefined): SearchSource => (on ? "openscholar" : "openalex");

export function searchSourceIn(flags: FlagRows | undefined): SearchSource {
  return sourceFromFlag(flagIn(flags, SEARCH_SOURCE_FLAG)?.enabled);
}

/** A record's ID on our index, such as OS79563844, OSA2259683 or OSV1, bare or as its address. */
const OWN_ID = /^(?:https?:\/\/openscholar\.ai\/)?OS[AV]?\d+$/i;

export const isOwnId = (id: string) => OWN_ID.test(id.trim());

/** Which source reads a record by its ID: only ours knows our IDs, and any other ID goes to the active source. */
export const sourceForId = (id: string, active: SearchSource): SearchSource => (isOwnId(id) ? "openscholar" : active);

/**
 * The sources a paper is read from by its ID, in turn, until one holds it. Only our index knows our IDs. Any other ID
 * (an OpenAlex work, a DOI) can name a paper OpenAlex holds and our index doesn't yet, such as a DOI registered this
 * week: where ours is asked first, OpenAlex is asked next, so a paper OpenAlex has is never one we can't open.
 */
export const paperSources = (id: string, first: SearchSource): readonly SearchSource[] =>
  isOwnId(id) ? ["openscholar"] : first === "openscholar" ? ["openscholar", "openalex"] : ["openalex"];

/**
 * A paper from the first of `sources` that holds it, and which source that was; null when none does. A read that throws
 * ends it: a source that couldn't answer is never taken as one without the paper.
 */
export async function readHeld<Paper>(sources: readonly SearchSource[], read: (source: SearchSource) => Promise<Paper | null | undefined>): Promise<{ paper: Paper; source: SearchSource } | null> {
  for (const source of sources) {
    const paper = await read(source);
    if (paper) return { paper, source };
  }
  return null;
}

/** Whether a works filter, as the API writes it, asks for one paper by its DOI, as a pasted DOI searches (`doiOfQuery`), whatever else narrows it. */
export const filtersOneDoi = (filter: string | undefined) => !!filter && /(?:^|,)doi:[^,|]+(?:,|$)/.test(filter);

/**
 * The source a search is asked again on after it `found` so many works on `source`, or null. A search for one DOI that
 * found nothing goes on to the next source a paper is read from by its DOI (`paperSources`): from our index to OpenAlex.
 * Every runner of a search asks this, so they agree: the results page and its count (app/actions/openalex.ts,
 * lib/openalex/count.ts) and the backend (convex/paperSets/openalex.ts).
 */
export const sourceAskedNext = (found: number, source: SearchSource, oneDoi: boolean): SearchSource | null =>
  (!found && oneDoi && paperSources("https://doi.org/", source)[1]) || null;

/** What a read says when none of the sources it asked holds the paper. */
export const noPaperIn = (sources: readonly SearchSource[]) =>
  sources.length > 1 ? `Neither ${sources.map((source) => SEARCH_SOURCE_NAMES[source]).join(" nor ")} has a paper by that ID.` : `${SEARCH_SOURCE_NAMES[sources[0]!]} has no paper by that ID.`;

/** Ways to search only our index has. They aren't offered while OpenAlex is active. */
export const OWN_ONLY_FIELDS: readonly string[] = ["default", "semantic"];
export const SEMANTIC_FIELD = "semantic";

/** What a saved search for similar papers says on OpenAlex, which has no such search. */
export const SIMILAR_NEEDS_OWN_INDEX = "Similar papers need our own index, and search is on OpenAlex right now.";

/** A question as OpenAlex's search of the words in a title and abstract reads it, without what would make it an operator or split the filter. */
export const questionAsWords = (question: string) => question.replace(/[,|*?()"]/g, " ").replace(/\s+/g, " ").trim();

/** Filters as OpenAlex reads them: a question runs on its words. The combined scope needs nothing, since OpenAlex takes it as a plain search. */
export const asKeywords = <Filters extends { searchField: string }>(filters: Filters): Filters =>
  filters.searchField === SEMANTIC_FIELD ? { ...filters, searchField: "title_and_abstract" } : filters;

/** Search params as a source runs them: a question saved on our index runs on OpenAlex as its words, with the filters and sort words take. What's saved and shared stays the question. */
export const paramsAsRun = <Params extends { field: string; q: string }>(params: Params, source: SearchSource): Params =>
  source === "openalex" && params.field === SEMANTIC_FIELD ? { ...params, field: "title_and_abstract", q: questionAsWords(params.q) } : params;

/**
 * Filters a source can't serve: their panel in the search sidebar and their chip, not offered while it's active; their
 * key in a works request, left out of it, since our index answers a filter it doesn't know with 400; and their setting,
 * as the assistant's search tools and a search's filters name it, which the assistant isn't offered while it's active.
 * The search keeps them, in its address and when saved, so they apply again once search runs where they're served.
 */
export const UNSERVED_FILTERS: Record<SearchSource, readonly { panel: string; key: string; setting: string; name: string }[]> = {
  openalex: [],
  // study_designs.id, refused as of 2026-11-30.
  openscholar: [{ panel: "studyDesign", key: "study_designs", setting: "studyDesigns", name: "study design" }],
};
const unservedKeys = (source: SearchSource) => UNSERVED_FILTERS[source].map((unserved) => unserved.key);

/**
 * Filters only OpenAlex serves: their setting, and their key in a works request. A search that sets one runs on OpenAlex
 * whichever source is active: left out of the request, as the filters above are, a DOI prefix or a range of days would
 * find everything instead. Every runner of a search asks one of the two rules below, so they agree: the results page
 * and its count by a search's settings, the backend by the request it keeps of them.
 */
export const OPENALEX_ONLY_FILTERS = [
  { setting: "doiPrefix", key: "doi_starts_with" },
  { setting: "indexedFrom", key: "from_created_date" },
  { setting: "indexedTo", key: "to_created_date" },
] as const;
type OpenAlexOnlySetting = (typeof OPENALEX_ONLY_FILTERS)[number]["setting"];

/**
 * The source a search with these settings runs on. `query` is what was typed: in OQL it can name one of these filters
 * itself (`doi_starts_with is (10.71105/)`), and a query that does is OpenAlex's as well.
 */
export const sourceForFilters = (filters: Partial<Record<OpenAlexOnlySetting, unknown>> & { searchField?: string }, active: SearchSource, query = ""): SearchSource =>
  OPENALEX_ONLY_FILTERS.some(({ setting }) => filters[setting]) ? "openalex" : filters.searchField === OQL_FIELD ? sourceForRequest({ oql: query }, active) : active;

/**
 * How a search is held to DOIs, if it is: by a list of them an OQL query names (`doi is (…)`), which is `listed`, or
 * only by what they start with (`doi`, or `doi_starts_with is (…)` in OQL), which is `open`. Either count can be
 * under the registry's, since the index learns of a DOI after it is registered, and the results page says so beside
 * the count. An open search's count is a floor as well: nothing says how many DOIs there are to find. A list and a
 * start together are open when either will do (`or`), and listed when a work must be on the list (`and`).
 */
export function doiHold({ doi, field, q }: { doi?: string | null; field?: string | null; q?: string | null }): "listed" | "open" | null {
  const oql = field === OQL_FIELD ? q ?? "" : "", listed = /\bdoi is \(/.test(oql), starts = /\bdoi_starts_with is \(/.test(oql);
  const required = /\band doi is \(|\bdoi is \([^)]*\) and\b/i.test(oql);
  return (starts && !required) || (doi && !listed) ? "open" : listed ? "listed" : null;
}

/** The source a works request runs on: its filter as the API writes it (`key:values,key:values`), or its OQL (`key is (values)`). */
export const sourceForRequest = (request: { filter?: string; oql?: string }, active: SearchSource): SearchSource =>
  OPENALEX_ONLY_FILTERS.some(({ key }) => new RegExp(`(?:^|,)${key}:`).test(request.filter ?? "") || new RegExp(`\\b${key} is \\(`).test(request.oql ?? "")) ? "openalex" : active;

/** A search's filters as `source` runs them, for showing and counting: the settings it can't serve are left empty. */
export const servedFilters = <Filters extends object>(filters: Filters, source: SearchSource): Filters => ({
  ...filters,
  ...Object.fromEntries(UNSERVED_FILTERS[source].map((unserved) => [unserved.setting, []])),
});

/** A works filter as the API writes it (`key:values,key:values`), without the filters `source` can't serve. */
export function servedFilterText(filter: string | undefined, source: SearchSource): string | undefined {
  return filter?.split(",").filter((part) => !unservedKeys(source).some((key) => part.startsWith(`${key}.`))).join(",") || undefined;
}

/** An OQL query without its clauses on filters `source` can't serve, as `worksOql` writes them: `key.field is (a or b)`. */
export function servedOql(query: string, source: SearchSource): string {
  return unservedKeys(source)
    .reduce((oql, key) => {
      const clause = `${key}\\.[\\w.]+ is \\([^()]*\\)`;
      return oql.replace(new RegExp(`\\s+and\\s+${clause}`, "g"), "").replace(new RegExp(`\\bwhere\\s+${clause}(?:\\s+and\\s+)?`, "g"), "where ");
    }, query)
    .replace(/^(\s*works) where\s*(?=sample\b|$)/i, "$1 ")
    .trim();
}

/** The page of the paper a whole query is the ID of: an OpenAlex work, a paper on our index or a report published on Openscholar; null for anything else. */
export function paperOfQuery(query: string): string | null {
  const id = openalexWork(query) ?? ownWork(query) ?? reportKey(query);
  // Six digits at least, as a report's key has: a shorter one ("W2", "OS2") is more likely words someone searches for.
  return id && /\d{6}$/.test(id) ? `/papers/${id}` : null;
}

/** What a DOI starts with, as someone types or pastes it: without its address, in lower case, null when it isn't the start of a DOI. A bare prefix ends at its slash, so `10.5383` never matches `10.53832`. */
export const doiStart = (value: string) => {
  const start = value.trim().toLowerCase().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/, "");
  return /^10\.\d{4,9}(?:\/\S*)?$/.test(start) ? (start.includes("/") ? start : `${start}/`) : null;
};

/** The DOI a whole query is, with or without its address, in the form a filter takes it; null for anything else. */
export function doiOfQuery(query: string): string | null {
  const doi = query.trim().match(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/\S+)$/i)?.[1];
  return doi ? `https://doi.org/${doi.toLowerCase()}` : null;
}
