"use client";
import { useResultPages } from "@/lib/hooks/use-result-pages";
import { readProfileAuthorWorks, type AuthorWorksPage } from "@/app/actions/authors";
import { AUTHOR_PAGE_SIZE } from "@/lib/openalex/author-filter";
import { unlessLimited } from "@/lib/openalex/limited";
import type { SearchSource } from "@/lib/search/source";

/** Both kinds of author page continue with the cursor returned for this author and search source. */
export function useAuthorWorks(ids: string, source: SearchSource, initial?: AuthorWorksPage | null) {
  const first = initial?.forSource === source ? initial : undefined;
  const { pages, showMore } = useResultPages((index, previous: AuthorWorksPage | null) => {
    if (!ids || (previous && previous.results.length < AUTHOR_PAGE_SIZE)) return null;
    return ["author-profile-works", ids, index + 1, source, previous?.cursor] as const;
  }, async ([, id, page, reading, cursor]) => {
    if (page === 1 && first) return first;
    return unlessLimited(readProfileAuthorWorks(id, page, reading, cursor));
  }, first ? { fallbackData: [first], revalidateFirstPage: false, revalidateIfStale: false } : undefined);

  const data = pages.data ?? [];
  const openAlexPapers = data.flatMap(page => page.results);
  const workCount = data[0]?.meta.count ?? 0;
  const hasMoreWorks = openAlexPapers.length < workCount;
  const loadingWorks = pages.isLoading || pages.isValidating;
  async function onLoadMoreWorks() {
    if (hasMoreWorks) await showMore();
  }
  return { error: pages.error, openAlexPapers, workCount, hasMoreWorks, loadingWorks, onLoadMoreWorks };
}
