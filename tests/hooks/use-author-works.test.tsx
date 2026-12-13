import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { useAuthorWorks } from "@/components/authors/use-author-works";
import type { SearchSource } from "@/lib/search/source";
import type { AuthorWorksPage } from "@/app/actions/authors";
import { OPENALEX_LIMITED, OpenAlexLimitedError } from "@/lib/openalex/limited";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/authors", () => ({ readProfileAuthorWorks: read }));

const page = (id: string, forSource: SearchSource, cursor?: string, length = 10) => ({
  results: Array.from({ length }, (_, i) => ({ id: id + i })),
  meta: { count: 24, next_cursor: cursor },
  forSource, cursor,
}) as AuthorWorksPage;
function wrapper({ children }: { children: ReactNode }) {
  return <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{children}</SWRConfig>;
}
afterEach(() => {
  cleanup();
  read.mockReset();
});

it("continues directly from the server page on Show more, then stops at the last short page", async () => {
  const first = page("one", "openalex", "A");
  const second = page("two", "openalex", "B");
  const last = page("last", "openalex", undefined, 4);
  read.mockResolvedValueOnce(second).mockResolvedValueOnce(last);
  const { result } = renderHook(() => useAuthorWorks("A4", "openalex", first), { wrapper });
  expect(result.current.openAlexPapers).toEqual(first.results);
  expect(read).not.toHaveBeenCalled();
  await act(async () => {
    await Promise.all([result.current.onLoadMoreWorks(), result.current.onLoadMoreWorks()]);
  });
  expect(read.mock.calls).toEqual([["A4", 2, "openalex", "A"]]);
  expect(result.current.openAlexPapers).toEqual([first, second].flatMap(p => p.results));
  await act(() => result.current.onLoadMoreWorks());
  await act(() => result.current.onLoadMoreWorks());
  expect(read.mock.calls[1]).toEqual(["A4", 3, "openalex", "B"]);
  expect(read).toHaveBeenCalledTimes(2);
  expect(result.current.hasMoreWorks).toBe(false);
  expect(result.current.openAlexPapers).toEqual([first, second, last].flatMap(p => p.results));
});

it("loads the other source afresh and never lends it the previous cursor", async () => {
  const first = page("one", "openalex", "A");
  const own = page("own", "openscholar");
  read.mockResolvedValueOnce(own);
  const { result, rerender } = renderHook((source: SearchSource) => useAuthorWorks("A4", source, first), {
    wrapper, initialProps: "openalex" as SearchSource,
  });
  rerender("openscholar");
  expect(result.current.openAlexPapers).toEqual([]);
  await waitFor(() => expect(result.current.openAlexPapers).toEqual(own.results));
  expect(read.mock.calls).toEqual([["A4", 1, "openscholar", undefined]]);
});

it("waits for linked records and uses the cursor from their OpenAlex fallback", async () => {
  const first = page("one", "openscholar", "after");
  const next = page("two", "openscholar");
  read.mockImplementation(async (_ids, n) => n === 1 ? first : next);
  const { result, rerender } = renderHook((ids: string) => useAuthorWorks(ids, "openscholar"), { wrapper, initialProps: "" });
  expect(read).not.toHaveBeenCalled();
  rerender("A4|A5");
  await waitFor(() => expect(result.current.openAlexPapers).toEqual(first.results));
  await act(() => result.current.onLoadMoreWorks());
  expect(read.mock.calls).toEqual([
    ["A4|A5", 1, "openscholar", undefined],
    ["A4|A5", 2, "openscholar", "after"],
  ]);
  expect(result.current.openAlexPapers).toEqual([first, next].flatMap(p => p.results));
});

it("can still refresh a linked profile after an append", async () => {
  read.mockResolvedValueOnce(page("a", "openalex", "one"))
    .mockResolvedValueOnce(page("b", "openalex", "two"))
    .mockResolvedValueOnce(page("updated", "openalex", "one"));
  const { result } = renderHook(() => useAuthorWorks("A4", "openalex"), { wrapper });
  await waitFor(() => expect(result.current.hasMoreWorks).toBe(true));
  await act(() => result.current.onLoadMoreWorks());
  expect(read).toHaveBeenCalledTimes(2);
  act(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  await waitFor(() => expect(result.current.openAlexPapers[0].id).toBe("updated0"));
  expect(result.current.openAlexPapers).toHaveLength(20);
  expect(read).toHaveBeenLastCalledWith("A4", 1, "openalex", undefined);
});

it("keeps the initial papers when the next page hits the request allowance", async () => {
  const first = page("one", "openscholar");
  read.mockResolvedValueOnce(OPENALEX_LIMITED);
  const { result } = renderHook(() => useAuthorWorks("OSA4", "openscholar", first), { wrapper });
  await act(() => result.current.onLoadMoreWorks());
  expect(result.current.error).toBeInstanceOf(OpenAlexLimitedError);
  expect(result.current.openAlexPapers).toEqual(first.results);
});
