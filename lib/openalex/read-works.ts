import { z } from "zod";
import { abstractFromIndex, rawAbstract, type WordIndex } from "@/lib/papers/abstract-text";
import type { SearchParameters, Work, Works } from "@sickrin/openalex-sdk/dist/src/types/work";
import type { SearchSource } from "../search/source";
import { OPENALEX_SEARCH_GET, OPENALEX_TIMEOUT_MS, openAlexFetch, openAlexReason } from "./fetch";
import { searchUrl, type Visitor } from "./request-url";
import { SearchError } from "../search/search-error";
import { appWork } from "./work-id";
import { worksUrl } from "./works-url";

const goals = z.array(z.object({id: z.string(), display_name: z.string(), score: z.number()})).optional();

export function withGoals({ sustainable_development_goals, ...work }: Work) {
  return { ...work, sustainable_development_goals: goals.parse(sustainable_development_goals) };
}

// Check the provider's JSON in place. This index is only read once, so copying every
// word and every list of positions costs more than reconstructing the abstract.
const wordIndex = z.preprocess((value) => {
  // Match z.record, which leaves out this reserved key even when its value is malformed.
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.hasOwn(value, "__proto__")) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "__proto__"));
}, z.custom<WordIndex>((value) =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.values(value).every((places) => Array.isArray(places) && places.every((p) => Number.isSafeInteger(p) && p >= 0)),
  "Expected an abstract with non-negative integer positions",
));

const workSchema = z.looseObject({
  id: z.string(),
  abstract_inverted_index: wordIndex.nullish(),
});
const responseSchema = z.object({
  meta: z.object({count: z.number().int().nonnegative(), next_cursor: z.string().nullable()}),
  results: z.array(workSchema),
});

/** A provider's work as the app holds one: its abstract as text, and its ID as the app names it. */
function heldWork({ abstract_inverted_index, ...fields }: z.infer<typeof workSchema>) {
  return withGoals(appWork({ ...fields, ...(abstract_inverted_index ? { abstract: abstractFromIndex(abstract_inverted_index) } : {}) }));
}

type CursorRequest = SearchParameters & {
  cursor: string;
  select?: string;
  // The SDK omits the two top-level work ID filters our callers use.
  filter?: SearchParameters["filter"] & { openalex_id?: string; openalex?: string };
};

function requestWorks(url: URL, visitor?: Visitor) {
  return openAlexFetch(url, { timeoutMs: OPENALEX_TIMEOUT_MS, visitor, next: { revalidate: 60 } });
}

/**
 * One provider page per request. The SDK's numbered pages replay all earlier cursors.
 * Server side only: it reads the source's key.
 */
export async function readOpenAlexWorks(parameters: CursorRequest, source: SearchSource = "openalex", visitor?: Visitor) {
  const url = worksUrl(parameters, { cursor: parameters.cursor, "per-page": String(parameters.perPage ?? 10), select: parameters.select }, source);
  const response = await requestWorks(url, visitor);
  if (!response.ok) throw new SearchError(`Publications unavailable: ${response.status}`, response.status);
  const parsed = responseSchema.parse(await response.json());
  return {meta: parsed.meta, results: parsed.results.map(heldWork)};
}

async function singleWork(response: Response) {
  if (response.status === 404) return null;
  if (!response.ok) throw new SearchError(`Publication unavailable: ${response.status}`, response.status);
  return heldWork(workSchema.parse(await response.json()));
}

/** Our index can read a corpus ID directly. Several records can share a W ID, so keep the first
 * search result for those. Leave out-of-range numbers to the search endpoint's validation. */
export async function readWorkById(id: string, source: SearchSource) {
  if (source === "openscholar" && /^OS[1-9]\d{0,14}$/.test(id)) {
    return singleWork(await requestWorks(searchUrl(source, `works/${id}`)));
  }
  const page = await readOpenAlexWorks({ filter: { openalex_id: id }, cursor: "*", perPage: 1 }, source);
  return page.results[0] ?? null;
}

/**
 * One work as OpenAlex holds it, by its OpenAlex ID, or null when OpenAlex has none. Asked for as a record, which
 * OpenAlex charges nothing for: the same work asked for as a list of one costs a credit of the day's 2,000,000, and
 * every paper page asks (2.2 million a day while browsers crawled them on 18 November 2026).
 */
export async function readOpenAlexWork(id: string, select?: string) {
  const read = (fields?: string) => requestWorks(searchUrl("openalex", `works/${id}`, { select: fields }));
  let response = await read(select);
  // One retired field makes OpenAlex refuse the entire selection. The record itself can still be read.
  if (select && response.status === 400) {
    console.warn("[OpenAlex] Work field selection refused, requesting the full record", select);
    await response.body?.cancel();
    response = await read();
  }
  return singleWork(response);
}

/** A page of results in the form used by search, including the provider's own explanation of a refusal. */
export type WorksPageResult = { ok: true; data: Works } | { ok: false; status: number | null; message: string };

/** One public error shape for a failed search, including a non-JSON reply or a lost connection. */
export function searchRefusal(source: SearchSource, status: number | null, data: unknown) {
  console.error("[search] provider request failed", source, status ?? "no response");
  const body = data as { message?: unknown; error?: unknown } | null;
  const said = openAlexReason(body) || (typeof body?.error === "string" ? body.error : undefined);
  const message = said || (status === null ? "Search request failed" : `Search request failed (${status})`);
  return { ok: false, status, message } as const;
}

export function worksPage({ meta, results }: Works, form: "search" | "sdk" = "search"): Works {
  const abstract = form === "sdk" ? rawAbstract : abstractFromIndex;
  return { meta, results: (results ?? []).map(({ abstract_inverted_index, ...work }) => {
    const fields = abstract_inverted_index ? { ...work, abstract: abstract(abstract_inverted_index) } : work;
    // Direct OpenAlex pages retain the SDK's own IDs, abstract markup and journal names.
    return form === "sdk" ? fields : appWork(fields);
  }) };
}

/** Request one page by number or cursor. A cursor list starts with "*". */
export async function fetchWorksPage(
  source: SearchSource,
  parameters: SearchParameters,
  at: { page: number; perPage: number } | { cursor?: string; perPage: number },
  extra: Record<string, string | undefined> = {},
  visitor?: Visitor,
): Promise<WorksPageResult> {
  let response: Response;
  try {
    // Inside the try: a request that can't be built, with our index's address unset, is answered like one that failed.
    const position = "page" in at ? { page: String(at.page) } : { cursor: at.cursor ?? "*" };
    const url = worksUrl(parameters, { "per-page": String(at.perPage), ...position, ...extra }, source);
    response = await openAlexFetch(url, source === "openalex" ? OPENALEX_SEARCH_GET : { timeoutMs: OPENALEX_TIMEOUT_MS, visitor });
  } catch {
    return searchRefusal(source, null, null);
  }
  const body = (await response.json().catch(() => null)) as (Works & { message?: unknown; error?: unknown }) | null;
  if (!response.ok || !body) return searchRefusal(source, response.status, body);
  return { ok: true, data: worksPage(body, source === "openalex" ? "sdk" : "search") };
}
