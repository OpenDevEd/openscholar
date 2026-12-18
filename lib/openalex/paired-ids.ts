import { OPENALEX_TIMEOUT_MS, openAlexFetch } from "./fetch";
import { searchUrl } from "./request-url";

/**
 * A search runs on OpenAlex whenever it sets a filter only OpenAlex serves (`sourceForFilters`), but a journal, author
 * or paper picked while our index was searched carries our index's ID (OSV…, OSA…, OS…), which OpenAlex refuses. Our
 * index keeps the OpenAlex record each of its records stands for (`ids.openalex`), so the search goes to OpenAlex with
 * those in their place. One of ours without an OpenAlex record stays as it is, for OpenAlex to say it can't read it.
 */

/** One of our index's IDs, bare or as its address, and negated as a filter negates a value. */
const OWN_ID = /^(!?)(?:https:\/\/openscholar\.ai\/)?(OS([AV]?)\d+)$/i;
/** Where our index lists each kind of record: an author's ID starts OSA, a journal's OSV and a paper's OS. */
const RECORDS: Record<string, string> = { A: "authors", V: "sources", "": "works" };
const PER_REQUEST = 100;

/** Swaps one value for what OpenAlex reads in its place. */
type Swap = (value: string) => string;

/**
 * The OpenAlex IDs of our index's records among `values`: one request to our index for each kind named, none when
 * there are none. Gives back the swap that puts each in its record's place and leaves any other value as it is.
 */
async function pairedIds(values: Iterable<string | null | undefined>): Promise<Swap> {
  const asked = new Map<string, Set<string>>();
  for (const value of values) {
    const own = value && OWN_ID.exec(value.trim());
    if (own) asked.set(RECORDS[own[3].toUpperCase()], (asked.get(RECORDS[own[3].toUpperCase()]) ?? new Set()).add(own[2].toUpperCase()));
  }
  if (!asked.size) return (value) => value;
  const paired = new Map<string, string>();
  const reads = [...asked].flatMap(([records, ids]) => {
    const all = [...ids];
    return Array.from({ length: Math.ceil(all.length / PER_REQUEST) }, (_, i) => readPairs(records, all.slice(i * PER_REQUEST, (i + 1) * PER_REQUEST), paired));
  });
  await Promise.all(reads);
  return (value) => {
    const own = OWN_ID.exec(value.trim());
    const openalex = own && paired.get(own[2].toUpperCase());
    return openalex ? `${own[1]}${openalex}` : value;
  };
}

async function readPairs(records: string, ids: string[], paired: Map<string, string>) {
  const url = searchUrl("openscholar", records, { filter: `openalex_id:${ids.join("|")}`, select: "id,ids", "per-page": String(PER_REQUEST) });
  try {
    const response = await openAlexFetch(url, { timeoutMs: OPENALEX_TIMEOUT_MS });
    if (!response.ok) throw new Error(`${response.status} ${(await response.text().catch(() => "")).slice(0, 300)}`);
    const body = (await response.json()) as { results?: Array<{ id?: unknown; ids?: { openalex?: unknown } | null }> };
    for (const { id, ids: other } of body.results ?? []) {
      if (typeof id === "string" && typeof other?.openalex === "string") paired.set(id.split("/").at(-1)!.toUpperCase(), other.openalex.split("/").at(-1)!);
    }
  } catch (error) {
    // The search still goes to OpenAlex, which says which ID it can't read.
    console.error(`[paired-ids] our index didn't give the OpenAlex records of ${records} ${ids.join("|")}`, error);
  }
}

/** The picked records of a search's settings, as the results page and its count run them. */
type PickedRecords = { authors: string[]; journals: string[]; citesItemId?: string | null; citedByItemId?: string | null; relatedToItemId?: string | null };

/** A search's settings as OpenAlex reads them: each journal, author and paper of our index's as its OpenAlex record. */
export async function filtersOnOpenAlex<Filters extends PickedRecords>(filters: Filters): Promise<Filters> {
  const works = [filters.citesItemId, filters.citedByItemId, filters.relatedToItemId];
  const swap = await pairedIds([...filters.authors, ...filters.journals, ...works]);
  const work = (id: string | null | undefined) => (id ? swap(id) : id);
  return {
    ...filters,
    authors: filters.authors.map(swap),
    journals: filters.journals.map(swap),
    citesItemId: work(filters.citesItemId),
    citedByItemId: work(filters.citedByItemId),
    relatedToItemId: work(filters.relatedToItemId),
  };
}

/** A filter column that names records by their ID: `primary_location.source.id`, `cites` and the like. */
const ID_COLUMN = /(?:^|\.)id$|^(?:cites|cited_by|related_to|openalex|openalex_id|ids\.openalex)$/;
/** A works filter's parts as the API writes them (`key:values,key:values`), each value of an ID column on its own. */
const filterParts = (filter: string) =>
  filter.split(",").map((part) => {
    const key = part.slice(0, part.indexOf(":"));
    return { part, key, values: part.indexOf(":") > 0 && ID_COLUMN.test(key) ? part.slice(key.length + 1).split("|") : [] };
  });
/** An OQL clause on a column, as `worksOql` writes the filters: `primary_location.source.id is (OSV1 or OSV2)`. */
const OQL_CLAUSE = /\b([\w.]+) is \(([^()"]*)\)/g;
/** An OQL query's parts outside quoted phrases, which a clause never crosses: what a phrase searches for is left as typed. */
const unquoted = (oql: string) => oql.split('"').filter((_, i) => i % 2 === 0);
const oqlValues = (oql: string) => unquoted(oql).flatMap((part) => [...part.matchAll(OQL_CLAUSE)].flatMap(([, column, values]) => (ID_COLUMN.test(column) ? values.split(" or ") : [])));

/** A stored works request as OpenAlex reads it: each record of our index's that its filter or OQL names by ID as its OpenAlex record. */
export async function requestOnOpenAlex<Request extends { filter?: string; oql?: string }>(request: Request): Promise<Request> {
  const parts = request.filter ? filterParts(request.filter) : [];
  const swap = await pairedIds([...parts.flatMap((part) => part.values), ...(request.oql ? oqlValues(request.oql) : [])]);
  return {
    ...request,
    ...(request.filter ? { filter: parts.map(({ part, key, values }) => (values.length ? `${key}:${values.map(swap).join("|")}` : part)).join(",") } : {}),
    ...(request.oql
      ? {
          oql: request.oql
            .split('"')
            .map((part, i) => (i % 2 ? part : part.replace(OQL_CLAUSE, (clause, column: string, values: string) => (ID_COLUMN.test(column) ? `${column} is (${values.split(" or ").map(swap).join(" or ")})` : clause))))
            .join('"'),
        }
      : {}),
  };
}
