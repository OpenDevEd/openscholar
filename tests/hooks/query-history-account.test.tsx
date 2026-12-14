// An account's query history is read from the server a page at a time (#354); every arrow
// press still moves one query, even to a query the page hasn't read yet.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { usePaginatedQuery } from "convex/react";
import { useQueryHistory, useQueryHistoryArrows } from "@/lib/hooks/use-query-history";
import { localSearchHistoryStore } from "@/lib/store";
import type { SearchResult } from "@/lib/types";

// The server's rows, newest first, as `research/records:searchHistory` pages them.
const rows = Array.from({ length: 150 }, (_, i) => ({ text: `query ${149 - i}`, timestamp: "2026-09-01T00:00:00.000Z" }));
// The page has read only the newest 25; once asked for more, it stays loading.
let status = "CanLoadMore";
// When set, the server answers only when the test says so.
let held: Array<() => void> | null = null;
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ userId: "alice" }) }));
// Signed in: the account's records are read in its research session's account and workspace.
vi.mock("@/lib/research/reads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/reads")>()),
  useResearchScope: () => ({ accountId: "alice", workspaceId: "workspace_test" }),
}));
vi.mock("convex/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("convex/react")>()),
  usePaginatedQuery: vi.fn((_: unknown, args: unknown) => ({
    results: args === "skip" || status === "LoadingFirstPage" ? [] : rows.slice(0, 25),
    status: args === "skip" ? "LoadingFirstPage" : status,
    loadMore: () => { status = "LoadingMore"; },
  })),
  useConvex: () => ({
    // As `research/records:searchHistoryEntry` does, one read skips at most 60 entries.
    query: async (_: unknown, { stepsBack, cursor }: { stepsBack: number; cursor?: string }) => {
      if (held) await new Promise<void>((resolve) => held!.push(resolve));
      const start = Number(cursor ?? 0);
      if (stepsBack >= 60) return { skipped: 60, cursor: String(start + 60) };
      return { entry: rows[start + stepsBack] ?? null };
    },
  }),
}));

let searchId = "";
beforeEach(() => {
  status = "CanLoadMore";
  held = null;
  searchId = crypto.randomUUID();
  localSearchHistoryStore.setState({
    searchHistory: [{ id: searchId, query: "query 149", field: "title_and_abstract", queryHistoryCount: rows.length, questionCount: 0, questionText: "", screeningQuestions: [], screeningResponses: {}, count: 0, createdAt: "", updatedAt: "" } as SearchResult],
  });
});

function useArrows(setQuery: (value: string) => void) {
  return useQueryHistoryArrows(useQueryHistory(searchId), setQuery);
}

async function stepBack(result: { current: ReturnType<typeof useArrows> }, presses: number) {
  for (let press = 0; press < presses; press++) {
    const before = result.current.historyIndex;
    act(() => result.current.goToPrevious());
    await waitFor(() => expect(result.current.historyIndex).toBe(before - 1));
  }
}

describe("query history arrows on an account's search", () => {
  it("subscribes only while the search has earlier queries to step through", () => {
    const saved = localSearchHistoryStore.getState().searchHistory[0];
    const setCount = (queryHistoryCount: number) => localSearchHistoryStore.setState({ searchHistory: [{ ...saved, queryHistoryCount }] });
    const lastRead = () => vi.mocked(usePaginatedQuery).mock.lastCall?.[1];
    setCount(1);
    const { result } = renderHook(() => useArrows(vi.fn()));
    expect(lastRead()).toBe("skip");
    expect(result.current.canGoPrevious).toBe(false);
    act(() => setCount(2));
    expect(lastRead()).toEqual({ accountId: "alice", workspaceId: "workspace_test", id: searchId, kind: "query" });
    expect(result.current.canGoPrevious).toBe(true);
    act(() => setCount(1));
    expect(lastRead()).toBe("skip");
    act(() => setCount(0));
    expect(lastRead()).toBe("skip");
  });

  it("can go back as soon as a second query is saved, before the first page arrives", async () => {
    const saved = localSearchHistoryStore.getState().searchHistory[0];
    localSearchHistoryStore.setState({ searchHistory: [{ ...saved, queryHistoryCount: 1 }] });
    const setQuery = vi.fn();
    const { result } = renderHook(() => useArrows(setQuery));
    status = "LoadingFirstPage";
    act(() => localSearchHistoryStore.setState({ searchHistory: [{ ...saved, queryHistoryCount: 2 }] }));
    await stepBack(result, 1);
    expect(setQuery).toHaveBeenCalledWith("query 148", expect.objectContaining({ skipHistory: true }));
  });

  it("moves on every press, past the queries the page has read and while it reads more", async () => {
    const setQuery = vi.fn();
    const { result } = renderHook(() => useArrows(setQuery));
    await stepBack(result, 120);
    expect(status).toBe("LoadingMore");
    expect(setQuery).toHaveBeenLastCalledWith("query 29", expect.objectContaining({ skipHistory: true }));
    act(() => result.current.goToNext());
    await waitFor(() => expect(result.current.historyIndex).toBe(30));
    expect(setQuery).toHaveBeenLastCalledWith("query 30", expect.objectContaining({ skipHistory: true }));
  });

  it("moves once per press made while a read is still pending", async () => {
    const setQuery = vi.fn();
    const { result } = renderHook(() => useArrows(setQuery));
    await stepBack(result, 24);
    held = [];
    act(() => result.current.goToPrevious());
    act(() => result.current.goToPrevious());
    await waitFor(() => expect(held).toHaveLength(2));
    await act(async () => { held!.forEach((resolve) => resolve()); held = null; });
    await waitFor(() => expect(result.current.historyIndex).toBe(123));
    expect(setQuery).toHaveBeenLastCalledWith("query 123", expect.objectContaining({ skipHistory: true }));
  });

  it("drops a read that ends after the arrows moved elsewhere", async () => {
    const first = vi.fn();
    const mounted = renderHook(() => useArrows(first));
    await stepBack(mounted.result, 25);
    held = [];
    act(() => mounted.result.current.goToPrevious());
    await waitFor(() => expect(held).toHaveLength(1));
    // The arrows remount, as switching between Search and Adjust does, and step forward.
    mounted.unmount();
    const second = vi.fn();
    const { result } = renderHook(() => useArrows(second));
    act(() => result.current.goToNext());
    await waitFor(() => expect(result.current.historyIndex).toBe(125));
    await act(async () => { held!.forEach((resolve) => resolve()); held = null; });
    expect(first).toHaveBeenCalledTimes(25);
    expect(result.current.historyIndex).toBe(125);
    expect(second).toHaveBeenLastCalledWith("query 125", expect.objectContaining({ skipHistory: true }));
  });
});
