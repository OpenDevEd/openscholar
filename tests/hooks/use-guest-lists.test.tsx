import { act, renderHook } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { useGuestLists } from "@/lib/workspaces/use-guest-lists";

const { room, page } = vi.hoisted(() => ({ room: vi.fn(), page: vi.fn() }));
vi.mock("@/lib/auth/use-auth-query", () => ({ useProtectedQuery: room }));
vi.mock("convex/react", () => ({ usePaginatedQuery: page }));

const search = { kind: "search", id: "search", workspaceId: "mine" as Id<"workspaces"> } as const;
const screening = { kind: "screening", id: "screening", workspaceId: "team" as Id<"workspaces"> } as const;

beforeEach(() => {
  room.mockReset().mockReturnValue({ data: undefined });
  page.mockReset().mockReturnValue({ status: "LoadingFirstPage", results: [] });
});

function listsFor(item: typeof search | typeof screening | "skip") {
  expect(page.mock.calls.slice(-2).map(([query, args]) => [getFunctionName(query), args])).toEqual([
    ["sharing/guests:list", item],
    ["sharing/guests:invited", item],
  ]);
}

it("stays subscribed to the count when the closed panel has no one to list", () => {
  const { rerender } = renderHook((open) => useGuestLists(search, 0, open), { initialProps: false });
  expect(room.mock.lastCall?.[1]).toEqual(search);
  listsFor("skip");
  room.mockReturnValue({ data: { used: 1, limit: 5 } });
  rerender(false);
  listsFor(search);
});

it("keeps an empty panel warm for a quick reopen and releases its lists once closed", () => {
  vi.useFakeTimers();
  try {
    room.mockReturnValue({ data: { used: 0, limit: 5 } });
    const { rerender } = renderHook((open) => useGuestLists(search, 0, open), { initialProps: true });
    rerender(false);
    act(() => vi.advanceTimersByTime(1000));
    listsFor(search);
    rerender(true);
    act(() => vi.advanceTimersByTime(15_000));
    listsFor(search);
    rerender(false);
    act(() => vi.advanceTimersByTime(15_000));
    listsFor("skip");
    expect(room.mock.lastCall?.[1]).toEqual(search);
    rerender(true);
    listsFor(search);
  } finally {
    vi.useRealTimers();
  }
});

it("never carries pages over to another item or workspace", () => {
  const { rerender } = renderHook(({ item, open }) => useGuestLists(item, 0, open), { initialProps: { item: search, open: true } });
  listsFor(search);
  rerender({ item: { ...search }, open: false });
  listsFor(search);
  const other = { ...search, workspaceId: screening.workspaceId };
  rerender({ item: other, open: false });
  listsFor("skip");
  rerender({ item: search, open: false });
  listsFor("skip");
});

it("prepares counted invitations before the plan arrives and honours a change of access", () => {
  const { rerender } = renderHook((may) => useGuestLists(may ? screening : "skip", 1, !may), { initialProps: true });
  listsFor(screening);
  rerender(false);
  expect(room.mock.lastCall?.[1]).toBe("skip");
  listsFor("skip");
});
