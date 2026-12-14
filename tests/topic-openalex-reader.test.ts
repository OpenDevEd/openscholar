import {afterEach, expect, it, vi} from "vitest";
import { readWork } from "@/app/actions/topics";
import { OPENALEX_LIMITED } from "@/lib/openalex/limited";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";
import {readOpenAlexWork, readOpenAlexWorks} from "../lib/openalex/read-works";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/search/active-source", () => ({ activeSearchSource: async () => "openscholar" }));
vi.mock("@/lib/openalex/spend-requests", () => ({ spendOpenAlexRequests: vi.fn(async () => null) }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("reads a chat paper by its own ID in one permitted request and keeps both IDs and its abstract", async () => {
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.invalid/api");
  vi.stubEnv("OPENSCHOLAR_API_KEY", "reader");
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: URL, options: RequestInit) => {
    requests.push(url.href);
    expect(new Headers(options.headers).get("authorization")).toBe("Bearer reader");
    expect(options.redirect).toBe("manual");
    return Response.json({
      id: "https://openscholar.ai/OS2", ids: { openalex: "https://openalex.org/W1" },
      abstract_inverted_index: { evidence: [1], Good: [0] },
    });
  });
  await expect(readWork("https://openscholar.ai/os2")).resolves.toMatchObject({
    id: "https://openalex.org/W1", openscholar_id: "https://openscholar.ai/OS2", abstract: "Good evidence",
  });
  expect(spendOpenAlexRequests).toHaveBeenCalledTimes(1);
  vi.mocked(spendOpenAlexRequests).mockResolvedValueOnce(OPENALEX_LIMITED);
  expect(await readWork("OS3")).toEqual(OPENALEX_LIMITED);
  expect(requests).toEqual(["https://index.invalid/api/works/OS2"]);
});

it("distinguishes a missing record from a rejected or failed request", async () => {
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.invalid");
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 500 })));
  await expect(readWork("OS42")).resolves.toBeNull();
  await expect(readWork("OS43")).rejects.toMatchObject({ status: 500 });
});

it("keeps search order for a shared OpenAlex ID and the index's validation of malformed numbers", async () => {
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.invalid");
  const filters: (string | null)[] = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    const filter = url.searchParams.get("filter");
    filters.push(filter);
    if (filter !== "openalex_id:W1") return new Response(null, { status: 400 });
    return Response.json({ meta: { count: 2, next_cursor: "next" }, results: [{ id: "https://openscholar.ai/OS5" }] });
  });
  await expect(readWork("W1")).resolves.toMatchObject({ id: "https://openscholar.ai/OS5" });
  await expect(readWork("OS01")).rejects.toMatchObject({ status: 400 });
  expect(filters).toEqual(["openalex_id:W1", "openalex_id:OS01"]);
});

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
