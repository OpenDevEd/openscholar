import { z } from "zod";
import { openAlexFetch } from "./fetch";
import { searchUrl } from "./request-url";
import type { SearchSource } from "../search/source";
import { authorFields, pairedAuthorParameters, pairedRecords } from "./whole-person";

const authorRecordSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  orcid: z.string().nullish(),
  works_count: z.number().nullish(),
  cited_by_count: z.number().nullish(),
  summary_stats: z.object({ h_index: z.number().nullish() }).nullish(),
  ids: z.object({ openalex: z.string().nullish() }).nullish(),
  last_known_institutions: z.array(z.object({ id: z.string().nullish(), display_name: z.string().nullish(), country_code: z.string().nullish() })).nullish(),
  topics: z.array(z.object({ id: z.string(), display_name: z.string(), count: z.number().nullish() })).nullish(),
});

export const authorPageSchema = z.object({ meta: z.object({ count: z.number().nullish() }).nullish(), results: z.array(authorRecordSchema) });

export type AuthorView = keyof typeof authorFields;
export type AuthorRecord = z.infer<typeof authorRecordSchema>;

export async function readAuthorRecord(id: string, source: SearchSource, view: AuthorView, init: RequestInit = {}) {
  const url = searchUrl(source, `authors/${id}`, { select: authorFields[view] });
  const response = await openAlexFetch(url, { timeoutMs: 10_000, ...init });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Author ${id} returned ${response.status}`);
  return authorRecordSchema.parse(await response.json());
}

export async function readPairedPage(ids: readonly string[], view: AuthorView, init: RequestInit = {}) {
  const url = searchUrl("openscholar", "authors", pairedAuthorParameters(ids, authorFields[view]));
  const response = await openAlexFetch(url, { timeoutMs: 10_000, ...init });
  if (!response.ok) throw new Error(`Author ${ids.join("|")} returned ${response.status}`);
  return authorPageSchema.parse(await response.json());
}

/** Only exact pairs count, even when the index finds close matches. */
export async function readPairedRecords(id: string, view: AuthorView, init?: RequestInit) {
  return pairedRecords(id, (await readPairedPage([id], view, init)).results);
}
