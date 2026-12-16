import type { PaperResult } from "@/lib/types";

const ITEMS_PER_PAGE = 20;

export function pageCount(records: number) {
  return Math.ceil(records / ITEMS_PER_PAGE);
}

/** Focus mode uses the same pages for translation and screening as the results list. */
export function pageContaining(index: number) {
  return Math.floor(index / ITEMS_PER_PAGE) + 1;
}

export function pageStart(page: number) {
  return (page - 1) * ITEMS_PER_PAGE;
}

export function papersOnPage(papers: PaperResult[], page: number) {
  return papers.slice(pageStart(page), page * ITEMS_PER_PAGE);
}
