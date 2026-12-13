"use server";
import client from "@/lib/openalex";
import { lookupRequests, readOpenAlexAuthor, readOpenAlexAuthorTopics, searchOpenAlex, topicNames } from "@/lib/openalex/lookup";
import { authorLookups } from "@/lib/authors/record-lookups";
import { fetchWorksPage, withGoals } from "@/lib/openalex/read-works";
import { selectWithIds } from "@/lib/openalex/work-id";
import { chosenSource } from "@/lib/search/active-source";
import { isOwnId, sourceForId, type SearchSource } from "@/lib/search/source";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";
import type { OpenAlexMatch } from "@/components/authors/types";
import { MAX_PROFILE_RECORDS } from "@/convex/authors/validators";
import type { OpenAlexLimited } from "@/lib/openalex/limited";
import type { Author } from "@sickrin/openalex-sdk/dist/src/types/author";
import type { Works } from "@sickrin/openalex-sdk/dist/src/types/work";
import { AUTHOR_PAGE_SIZE as perPage } from "@/lib/openalex/author-filter";

// OpenAlex sends an author's topics; the SDK's type still has only the concepts they replaced.
function match(author: Author & { topics?: { display_name: string }[] | null }): OpenAlexMatch {
  return {
    id: author.id.split("/").at(-1)!,
    name: author.display_name ?? author.id,
    affiliation: author.last_known_institutions?.map(institution => institution.display_name).join(", ") ?? "",
    topics: topicNames(author.topics),
    works: [],
  };
}

/** Authors to link a profile to: the filters' own lookup, which also takes a pasted ID, with each author's topics. */
export async function searchProfileAuthors(search: string, given?: SearchSource) {
  const query = search.trim().slice(0, 200).replace(/^https:\/\/(?:openalex\.org|openscholar\.ai)\/(?:authors\/)?/, "");
  if (!query) return [];
  const source = await chosenSource(given);
  const limited = await spendOpenAlexRequests(lookupRequests("authors") + 1);
  if (limited) return limited;
  // An ID finds that record, which the autocomplete behind the names doesn't. Our index's IDs are read from our index whichever is active.
  if (AUTHOR_ID.test(query.toUpperCase())) {
    const id = query.toUpperCase();
    const record = await readOpenAlexAuthor(id, sourceForId(id, source), "pasted").catch(() => null);
    return record ? [{...match(record as Author), id, works: []}] : [];
  }
  const authors = await searchOpenAlex("authors", query, source);
  const topics = authors.length ? await readOpenAlexAuthorTopics(authors.map(author => author.id), source) : {};
  return authors.map((author): OpenAlexMatch => ({id: author.id, name: author.name, affiliation: author.detail ?? "", topics: topics[author.id] ?? "", works: []}));
}

const AUTHOR_ID = /^(?:A|OSA)\d{1,20}$/;

export async function readProfileAuthor(id: string, given?: SearchSource) {
  if (!AUTHOR_ID.test(id)) throw new Error("Invalid author");
  const source = sourceForId(id, await chosenSource(given));
  const limited = await spendOpenAlexRequests(2);
  if (limited) return limited;
  // An untitled paper shows the ID the reader knows it by, including a paired OpenAlex ID.
  const titles = "id,title";
  const select = source === "openscholar" ? selectWithIds(titles) : titles;
  const [author, works] = await Promise.all([
    readOpenAlexAuthor(id, source, "profile"),
    fetchWorksPage(source, { filter: { authorships: { author: { id } } } }, { perPage: 2 }, { select }),
  ]);
  if (!works.ok) throw new Error(works.message);
  return { ...match(author as Author), works: works.data.results.map(work => work.title ?? work.id) };
}

export type AuthorWorksPage = Exclude<Awaited<ReturnType<typeof readProfileAuthorWorks>>, OpenAlexLimited>;

/** A page of an author's papers, newest first, across the IDs of every record they go by, joined with `|` as the filter takes them. */
export async function readProfileAuthorWorks(id: string, page: number, given?: SearchSource, cursor?: string) {
  const ids = id.split("|");
  if (ids.length > MAX_PROFILE_RECORDS || !ids.every(one => AUTHOR_ID.test(one)) || !Number.isInteger(page) || page < 1 || page > 1000
    || (cursor !== undefined && (typeof cursor !== "string" || !cursor || cursor.length > 8192 || page === 1))) throw new Error("Invalid author page");
  // OpenAlex can't read our index's IDs: while it's active it reads the rest, and our index only when there's nothing else.
  const active = await chosenSource(given);
  const readable = active === "openalex" ? ids.filter(one => !isOwnId(one)) : ids;
  const source = readable.length ? active : "openscholar";
  const authorIds = (readable.length ? readable : ids).join("|");
  const limited = await spendOpenAlexRequests();
  if (limited) return limited;
  const parameters = {
    filter: { authorships: { author: { id: authorIds } } },
    sortBy: { field: "publication_date", order: "desc" } as const,
  };
  // The requested source scopes the first page even when its papers came from the other index.
  const papers = (data: Works, provider: SearchSource) => ({
    ...data,
    forSource: active,
    cursor: provider === "openalex" ? data.meta.next_cursor || undefined : undefined,
    results: data.results.map(withGoals),
  });
  if (source === "openscholar") {
    const read = await fetchWorksPage(source, parameters, { page, perPage });
    if (!read.ok) throw new Error(read.message);
    const unpaired = !read.data.meta.count && !ids.some(isOwnId) ? await authorLookups().unpairedAuthors(ids) : false;
    if (typeof unpaired !== "boolean") return unpaired;
    if (!unpaired) return papers(read.data, source);
  }

  // An older client can still ask for page N without the preceding cursor.
  // On a normal next-page request the SDK would download every preceding paper again.
  if (page > 1 && !cursor) {
    const data = await client.works({ ...parameters, page, perPage, AbstractArrayToString: true });
    return papers(data, "openalex");
  }
  const read = await fetchWorksPage("openalex", parameters, { cursor, perPage });
  if (!read.ok) throw new Error(read.message);
  return papers({ ...read.data, meta: { ...read.data.meta, page } }, "openalex");
}
