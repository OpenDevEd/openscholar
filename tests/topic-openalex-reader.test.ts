import {afterEach, expect, it, vi} from "vitest";
import {readOpenAlexWork, readOpenAlexWorks} from "../lib/openalex/read-works";
vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllGlobals());
it("limits the fields on a single work only when asked", async () => {
  const fetchMock = vi.fn(async (_url: URL) => Response.json({ id: "https://openalex.org/W123", ids: { pmid: "42" } }));
  vi.stubGlobal("fetch", fetchMock);
  await readOpenAlexWork("W123", "id,ids");
  await readOpenAlexWork("W123");
  expect(fetchMock.mock.calls.map(([url]) => new URL(url).searchParams.get("select"))).toEqual(["id,ids", null]);
});
it("keeps the paper's details if OpenAlex stops accepting a field", async () => {
  const fetchMock = vi.fn(async (url: URL) => new URL(url).searchParams.has("select")
    ? new Response("Unknown field", { status: 400 })
    : Response.json({ id: "https://openalex.org/W123", title: "Still available" }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(readOpenAlexWork("W123", "id,former_field")).resolves.toMatchObject({ title: "Still available" });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
it("does not retry a missing work or a request that had no selection", async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 })).mockResolvedValueOnce(new Response(null, { status: 400 }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(readOpenAlexWork("W123", "id,ids")).resolves.toBeNull();
  await expect(readOpenAlexWork("W123")).rejects.toThrow("400");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
it("reads exactly the supplied cursor and preserves card metadata and abstracts", async () => {
  const fetchMock = vi.fn(async (_url: URL) => Response.json({meta: {count: 40001, next_cursor: "next-page"}, results: [{id: "https://openalex.org/W123", title: "A paper", publication_year: 2026, abstract_inverted_index: {Good: [0], evidence: [1]}, sustainable_development_goals: []}]}));
  vi.stubGlobal("fetch", fetchMock);
  const result = await readOpenAlexWorks({filter: {...{topics: {id: "T12260"}}, is_paratext: false}, cursor: "provider-cursor", perPage: 10});
  expect(result).toMatchObject({meta: {count: 40001, next_cursor: "next-page"}, results: [{id: "https://openalex.org/W123", title: "A paper", abstract: "Good evidence"}]});
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const url = new URL(String(fetchMock.mock.calls[0][0]));
  expect(url.searchParams.get("cursor")).toBe("provider-cursor");
  expect(url.searchParams.get("filter")).toContain("topics.id:T12260");
});
it("returns a provider failure instead of an empty completed page", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, {status: 503})));
  await expect(readOpenAlexWorks({cursor: "*"})).rejects.toThrow("503");
});

function readWithIndex(index: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    meta: { count: 1, next_cursor: null },
    results: [{ id: "https://openalex.org/W123", abstract_inverted_index: index }],
  })));
  return readOpenAlexWorks({ cursor: "*" });
}

it("leaves out the reserved key and keeps ordinary words, including constructor", async () => {
  const page = await readWithIndex({ ["__proto__"]: "ignored", constructor: [0], design: [1] });
  expect(page.results[0].abstract).toBe("constructor design");
});

it("rejects malformed abstract positions instead of dropping words from a result", async () => {
  for (const index of ["text", [], { word: 1 }, { word: ["0"] }, { word: [1.5] }, { word: [-1] }, { word: [2 ** 53] }]) {
    await expect(readWithIndex(index)).rejects.toThrow("abstract_inverted_index");
  }
});
