import "server-only";
import { z } from "zod";
import type { SearchSource } from "../search/source";
import { OPENALEX_SEARCH_GET, OPENALEX_TIMEOUT_MS, openAlexFetch } from "./fetch";
import { searchUrl } from "./request-url";
import { autocompleteOptions, autocompleteParameters, namesParameters, sourceTypesParameters, withSourceTypes, type LookupEntity, type LookupOption } from "./autocomplete";

const namesSchema = z.object({
  results: z.array(z.object({ id: z.string(), display_name: z.string(), ids: z.object({ openalex: z.string().nullish() }).nullish() })),
});
const topicsSchema = z.object({
  results: z.array(z.object({ id: z.string(), topics: z.array(z.object({ display_name: z.string() })).nullish() })),
});

/** An author's three main research topics, comma separated, as OpenAlex lists them. */
export const topicNames = (topics?: readonly { display_name: string }[] | null) =>
  topics?.slice(0, 3).map((topic) => topic.display_name).join(", ") ?? "";

async function readOpenAlex(path: string, parameters: Record<string, string>, source: SearchSource, options?: Parameters<typeof openAlexFetch>[1]): Promise<unknown> {
  const response = await openAlexFetch(searchUrl(source, path, parameters), options ?? { timeoutMs: OPENALEX_TIMEOUT_MS, next: { revalidate: 3600 } });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error("OpenAlex lookup failed", { path, status: response.status, body: body.slice(0, 500) });
    throw new Error(`OpenAlex ${path} unavailable: ${response.status}`);
  }
  return response.json();
}

/** How many OpenAlex requests a search for this kind of record makes: a source's type takes a second. */
export const lookupRequests = (entity: LookupEntity) => (entity === "sources" ? 2 : 1);

/** Records whose names start with the words typed, as OpenAlex's autocomplete finds them, with what tells them apart. */
export async function searchOpenAlex(entity: LookupEntity, query: string, source: SearchSource = "openalex"): Promise<LookupOption[]> {
  const options = autocompleteOptions(await readOpenAlex(`autocomplete/${entity}`, autocompleteParameters(query, entity, source), source), { ror: entity === "institutions" || entity === "funders" });
  if (entity !== "sources" || !options.length) return options;
  return withSourceTypes(options, await readOpenAlex("sources", sourceTypesParameters(options.map((option) => option.id)), source));
}

/** Each author's main topics, which autocomplete leaves out. One request. */
export async function readOpenAlexAuthorTopics(ids: readonly string[], source: SearchSource = "openalex"): Promise<Record<string, string>> {
  const body = topicsSchema.parse(await readOpenAlex("authors", { filter: `openalex_id:${ids.join("|")}`, select: "id,topics", "per-page": "100" }, source));
  return Object.fromEntries(body.results.map((author) => [author.id.split("/").at(-1)!, topicNames(author.topics)]));
}

/** Names by ID. Our index answers an OpenAlex ID with its own record, so a name goes under both, for a saved filter that holds the OpenAlex ID. */
export async function readOpenAlexNames(entity: LookupEntity, ids: readonly string[], source: SearchSource = "openalex"): Promise<Record<string, string>> {
  const body = namesSchema.parse(await readOpenAlex(entity, namesParameters(ids, source), source));
  return Object.fromEntries(body.results.flatMap((record) => {
    const paired = record.ids?.openalex?.split("/").at(-1);
    return [...(paired ? [[paired, record.display_name]] : []), [record.id.split("/").at(-1)!, record.display_name]];
  }));
}

/** The fields shown when matching a profile to an author, by name or pasted ID. */
export async function readOpenAlexAuthor(id: string, source: SearchSource, purpose: "pasted" | "profile"): Promise<unknown> {
  const options = source === "openalex" && purpose === "profile" ? OPENALEX_SEARCH_GET : undefined;
  return readOpenAlex(`authors/${id}`, { select: "id,display_name,last_known_institutions,topics" }, source, options);
}
