"use server";
import { z } from "zod";
import { authorCardFor, authorSummary } from "@/lib/authors/card";
import { isAuthorId } from "@/lib/openalex/author-filter";
import { authorPageSchema } from "@/lib/openalex/author-record";
import { authorFields } from "@/lib/openalex/whole-person";
import { openAlexFetch } from "@/lib/openalex/fetch";
import { searchUrl } from "@/lib/openalex/request-url";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";
import { indexRows, type IndexAuthor } from "@/lib/authors/index-row";
import { chosenSource } from "@/lib/search/active-source";
import type { SearchSource } from "@/lib/search/source";

export async function readAuthorCard(id: string, given?: SearchSource) {
  return authorCardFor(id, given);
}

const INDEX_PAGE = 25;

/**
 * Authors in the active source that match a search, a page at a time. Our index splits a person into several records, so
 * the ones paired with one OpenAlex author become one row, which goes by that author's ID and shows their largest record.
 */
export async function searchIndexAuthors(search: string, page: number, given?: SearchSource) {
  const query = search.trim().slice(0, 200);
  if (!query || !Number.isInteger(page) || page < 1 || page > 200) return { authors: [] as IndexAuthor[], more: false };
  const source = await chosenSource(given);
  // A pasted ID is that one person, whom the search by name doesn't find.
  const pasted = (query.includes("/") ? query.replace(/\/$/, "").split("/").at(-1)! : query).toUpperCase();
  if (isAuthorId(pasted)) {
    if (page > 1) return { authors: [] as IndexAuthor[], more: false };
    const match = await authorSummary(pasted, source);
    if (match && !("id" in match)) return match;
    return { authors: match ? [match] : [], more: false };
  }
  const limited = await spendOpenAlexRequests();
  if (limited) return limited;
  const url = searchUrl(source, "authors", { search: query, select: authorFields.summary, "per-page": String(INDEX_PAGE), page: String(page) });
  const response = await openAlexFetch(url, { timeoutMs: 12_000 });
  if (!response.ok) throw new Error(`Author search returned ${response.status}`);
  const body = authorPageSchema.parse(await response.json());
  return { authors: indexRows(body.results), more: page * INDEX_PAGE < (body.meta?.count ?? 0) };
}

const institutionSchema = z.object({
  display_name: z.string(),
  country_code: z.string().nullish(),
  type: z.string().nullish(),
  works_count: z.number().nullish(),
  cited_by_count: z.number().nullish(),
  homepage_url: z.string().nullish(),
});

export type InstitutionCard = { name: string; country: string | null; type: string | null; works: number; citations: number; homepage: string | null };

/** What an institution's card shows. */
export async function readInstitutionCard(id: string, given?: SearchSource) {
  if (!/^I\d+$/.test(id)) throw new Error("Invalid institution");
  const source = await chosenSource(given);
  const limited = await spendOpenAlexRequests();
  if (limited) return limited;
  const response = await openAlexFetch(searchUrl(source, `institutions/${id}`, { select: Object.keys(institutionSchema.shape).join(",") }), { timeoutMs: 10_000 });
  if (!response.ok) throw new Error(`Institution ${id} returned ${response.status}`);
  const institution = institutionSchema.parse(await response.json());
  return {
    name: institution.display_name,
    country: institution.country_code ?? null,
    type: institution.type ?? null,
    works: institution.works_count ?? 0,
    citations: institution.cited_by_count ?? 0,
    homepage: institution.homepage_url ?? null,
  } satisfies InstitutionCard;
}
