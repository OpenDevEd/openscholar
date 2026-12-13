import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useLiveCopies } from "@/components/papers/use-live-copies";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: (_name: unknown, args: unknown) => args === "skip" ? undefined : query(args) }));

const keys = ["doi:10.1234/abc", "openalex:W1234"];
const library = { id: "lib", name: "First", url: "https://first.example.test" };
const location = { id: "record", itemKey: "ABCD1234", library };
const initial = [{ id: "record", name: "First", url: "https://first.example.test/lib/ABCD1234", pdf: "old.pdf", cover: "old.png" }];

it("subscribes to both identities together and distinguishes an older runtime from a removed PDF", () => {
  query.mockReturnValue(undefined);
  const { result, rerender } = renderHook((ids) => useLiveCopies(initial, ids), { initialProps: keys });
  expect(result.current).toBe(initial);
  expect(query).toHaveBeenCalledExactlyOnceWith({ groupKey: keys[0], also: keys[1], paginationOpts: { cursor: null, numItems: 100 } });
  query.mockReturnValue({ page: [location], separate: false });
  rerender(keys);
  expect(result.current).toEqual(initial);
  query.mockReturnValue({ page: [{ ...location, pdf: null }], separate: false });
  rerender(keys);
  expect(result.current).toEqual([{ ...initial[0], pdf: null, cover: null }]);
  query.mockReturnValue({ page: [{ ...location, pdf: { url: "new.pdf", cover: "new.png" } }], separate: false });
  rerender(keys);
  expect(result.current).toEqual([{ ...initial[0], pdf: "new.pdf", cover: "new.png" }]);
  query.mockClear();
  rerender([]);
  expect(query).not.toHaveBeenCalled();
  expect(result.current).toEqual([]);
});

it("keeps the server list until a large second group arrives and shows a record that changed groups only once", () => {
  const first = { page: [location], separate: true };
  query.mockImplementation(({ groupKey }) => groupKey === keys[0] ? first : undefined);
  const { result, rerender } = renderHook(() => useLiveCopies(initial, keys));
  expect(result.current).toBe(initial);
  expect(query).toHaveBeenLastCalledWith({ groupKey: keys[1], paginationOpts: { cursor: null, numItems: 100 } });
  query.mockImplementation(({ groupKey }) => groupKey === keys[0] ? first : {
    page: [{ ...location, pdf: null }, { ...location, id: "added", itemKey: "ABCD1235" }], separate: false,
  });
  rerender();
  expect(result.current.map(({ id, pdf }) => [id, pdf])).toEqual([["record", null], ["added", null]]);
});

it("never brings a removed copy back when an expanding work group needs its own subscription", () => {
  const added = { ...location, id: "added", itemKey: "ABCD1235", pdf: null };
  query.mockReturnValue({ page: [added], separate: false });
  const { result, rerender } = renderHook(() => useLiveCopies(initial, keys));
  expect(result.current.map(copy => copy.id)).toEqual(["added"]);
  const first = { page: [added], separate: true };
  query.mockImplementation(({ groupKey }) => groupKey === keys[0] ? first : undefined);
  rerender();
  expect(result.current.map(copy => copy.id)).toEqual(["added"]);
  query.mockImplementation(({ groupKey }) => groupKey === keys[0] ? first : {
    page: [{ ...added, id: "work", itemKey: "ABCD1236" }], separate: false,
  });
  rerender();
  expect(result.current.map(copy => copy.id)).toEqual(["added", "work"]);
});
