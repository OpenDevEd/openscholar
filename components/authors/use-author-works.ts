"use client";
import { useRef } from "react";
import useSWRInfinite from "swr/infinite";
import { readProfileAuthorWorks, type AuthorWorksPage } from "@/app/actions/authors";
import { AUTHOR_PAGE_SIZE } from "@/lib/openalex/author-filter";
import { unlessLimited } from "@/lib/openalex/limited";
import type { SearchSource } from "@/lib/search/source";

/** Both kinds of author page continue with the cursor returned for this author and search source. */
export function useAuthorWorks(ids: string, source: SearchSource, initial?: AuthorWorksPage | null) {
  const first = initial?.forSource === source ? initial : undefined;
  const appending = useRef<{ ids: string; source: SearchSource; page: AuthorWorksPage } | null>(null);
  const pages = useSWRInfinite((index, previous: AuthorWorksPage | null) => {
    if (!ids || (previous && previous.results.length < AUTHOR_PAGE_SIZE)) return null;
    return ["author-profile-works", ids, index + 1, source, previous?.cursor] as const;
  }, async ([, id, page, reading, cursor]) => {
    // Keep the first page and its cursor together while appending. Focus and reconnect
    // can still refresh a profile that didn't come with server-rendered papers.
    const held = appending.current;
    if (page === 1 && held?.ids === id && held.source === reading) return held.page;
    if (page === 1 && first) return first;
    return unlessLimited(readProfileAuthorWorks(id, page, reading, cursor));
  }, first ? { fallbackData: [first], revalidateFirstPage: false, revalidateIfStale: false } : undefined);

  const data = pages.data ?? [];
  const openAlexPapers = data.flatMap(page => page.results);
  const workCount = data[0]?.meta.count ?? 0;
  const hasMoreWorks = openAlexPapers.length < workCount;
  const loadingWorks = pages.isLoading || pages.isValidating;
  async function onLoadMoreWorks() {
    const page = data[0];
    const held = appending.current;
    if (!page || !hasMoreWorks || loadingWorks || (held?.ids === ids && held.source === source)) return;
    const request = { ids, source, page };
    appending.current = request;
    try {
      await pages.setSize(data.length + 1);
    } finally {
      if (appending.current === request) appending.current = null;
    }
  }
  return { error: pages.error, openAlexPapers, workCount, hasMoreWorks, loadingWorks, onLoadMoreWorks };
}
