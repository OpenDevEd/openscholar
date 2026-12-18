import { createRequire } from "node:module";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Request limits are tested in tests/openalex-request-limit.test.ts.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/search/active-source", () => ({ chosenSource: async (given?: unknown) => (given === "openscholar" ? given : "openalex"), activeSearchSource: async () => "openalex" }));
vi.mock("@/lib/openalex/spend-requests", () => ({
  spendOpenAlexRequests: vi.fn(),
  spendWhile: vi.fn(async (run: () => Promise<unknown>) => run()),
}));

import { spendOpenAlexRequests, spendWhile } from "@/lib/openalex/spend-requests";
import { getSearchResults } from "@/app/actions/openalex";
import { readProfileAuthorWorks } from "@/app/actions/authors";
import type { SearchRequestFilters } from "@/lib/types";

const filters: SearchRequestFilters = {
  searchField: "title_and_abstract",
  sortBy: "relevance_score:desc",
  filterType: "year",
  selectedRegions: [],
  selectedCountryFocus: [],
  citesItemId: "",
  citedByItemId: "",
  relatedToItemId: "",
  reviewFilter: false,
  researchAreas: [],
  sdgs: [],
  openAccessOnly: false,
  workTypes: [],
  workLanguages: [],
  institutionTypes: [],
  journals: [],
  institutions: [],
  studyDesigns: [],
  topCitedOnly: false,
  venuesOnly: false,
  funders: [],
  authors: [],
  minCitations: null,
  hasAbstract: false,
  includeRetracted: false,
};

// Exercise the installed SDK, including its retry loop. The last boundary
// before the network is the HTTP client the CommonJS SDK requires.
const sdk = createRequire(import.meta.url).resolve("@sickrin/openalex-sdk");
const http = createRequire(sdk)("axios") as { get: (url: string) => Promise<unknown> };
const get = vi.fn<typeof http.get>();

describe("OpenAlex searches", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(http, "get").mockImplementation(get);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected second request")));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps the public search URL and reconstructs abstracts", async () => {
    get.mockResolvedValueOnce({ status: 200, data: {
      results: [{ id: "W1", abstract_inverted_index: { paper: [1], "<jats:p>": [0] } }],
      meta: { count: 5, next_cursor: "next" },
    } });
    const result = await getSearchResults("C# & R+D", filters);
    expect(result).toEqual({ ok: true, data: {
      results: [{ id: "W1", abstract: "<jats:p> paper" }],
      meta: { count: 5, next_cursor: "next", page: 1, url: expect.any(String) },
    } });
    if (!result.ok) throw Error(result.message);
    const displayed = new URL(result.data.meta.url!);
    expect(displayed.searchParams.get("filter")).toContain("title_and_abstract.search:C# & R+D");
    expect(displayed.searchParams.has("api_key")).toBe(false);
    expect(displayed.searchParams.has("mailto")).toBe(false);
  });

  it("looks on OpenAlex for a pasted DOI our index has no paper for, and leaves a search by words that finds nothing as it is", async () => {
    vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.invalid");
    const index = vi.fn(async (_url: URL | string) => Response.json({ meta: { count: 0 }, results: [] }));
    vi.stubGlobal("fetch", index);
    get.mockResolvedValueOnce({ status: 200, data: { results: [{ id: "https://openalex.org/W7250719860" }], meta: { count: 1 } } });

    expect(await getSearchResults("https://doi.org/10.71105/dub.2466", filters, "openscholar")).toMatchObject({ ok: true, data: { results: [{ id: "https://openalex.org/W7250719860" }], meta: { count: 1 } } });
    expect(new URL(index.mock.calls[0]![0]).searchParams.get("filter")).toContain("doi:https://doi.org/10.71105/dub.2466");
    expect(new URL(get.mock.calls[0]![0]).searchParams.get("filter")).toContain("doi:https://doi.org/10.71105/dub.2466");

    expect(await getSearchResults("kirundi interference", filters, "openscholar")).toMatchObject({ ok: true, data: { meta: { count: 0 } } });
    expect(get).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
  });

  it("asks OpenAlex alone for works by what their DOI starts with or the days they were indexed, while our index is active", async () => {
    vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.invalid");
    get.mockResolvedValueOnce({ status: 200, data: { results: [{ id: "https://openalex.org/W7250719860" }], meta: { count: 4294 } } });

    // `fetch`, which reads our index, rejects here: the search never asks it.
    expect(await getSearchResults("", { ...filters, doiPrefix: "10.71105/", indexedFrom: "2026-12-08" }, "openscholar")).toMatchObject({ ok: true, data: { meta: { count: 4294 } } });
    expect(new URL(get.mock.calls[0]![0]).searchParams.get("filter")?.split(",")).toEqual(expect.arrayContaining(["doi_starts_with:10.71105/", "from_created_date:2026-12-08"]));
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("shows the reason from the one request the reader paid for", async () => {
    const message = "Wildcards (* or ?) require the exact (no-stem) field.";
    get.mockRejectedValueOnce({ response: { status: 400, data: { message, error: "Invalid query" } } });
    expect(await getSearchResults("transform*", filters)).toEqual({ ok: false, status: 400, message });
    expect(get).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
    expect(spendWhile).toHaveBeenCalledTimes(1);
    expect(spendOpenAlexRequests).not.toHaveBeenCalled();
  });

  it("returns the final response after five tries without another search", async () => {
    vi.useFakeTimers();
    for (let n = 1; n <= 5; n++) get.mockRejectedValueOnce({ response: { status: 503, data: { error: `Unavailable ${n}` } } });
    const result = getSearchResults("teaching", filters);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await result).toEqual({ ok: false, status: 503, message: "Unavailable 5" });
    expect(get).toHaveBeenCalledTimes(5);
    expect(fetch).not.toHaveBeenCalled();
    expect(spendOpenAlexRequests).not.toHaveBeenCalled();
  });

  it("handles a lost connection and a non-JSON error without repeating them", async () => {
    get.mockRejectedValueOnce(new Error("Disconnected")).mockRejectedValueOnce({ response: { status: 403, data: "Access denied" } });
    expect(await getSearchResults("reading", filters)).toEqual({ ok: false, status: null, message: "Search request failed" });
    expect(await getSearchResults("reading", filters)).toEqual({ ok: false, status: 403, message: "Search request failed (403)" });
    expect(get).toHaveBeenCalledTimes(2);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps the authenticated request out of errors and logs when a legacy author page fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const config = { url: "https://api.openalex.org/works?api_key=test-credential&mailto=contact%40example.org" };
    get.mockRejectedValueOnce(Object.assign(new Error("Request failed"), {
      config, response: { status: 400, data: { message: "Bad filter" }, config },
    }));
    const failed = await readProfileAuthorWorks("A12", 3, "openalex").catch(error => error);
    expect(failed).toBeInstanceOf(Error);
    expect(failed.message).toBe("Bad filter");
    expect(failed).not.toHaveProperty("config");
    expect(failed).not.toHaveProperty("response");
    expect(log.mock.calls).toEqual([["[search] provider request failed", "openalex", 400]]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("reads only IDs on the way to an older tab's page and full works on that page", async () => {
    for (const next_cursor of ["first", "second"]) {
      get.mockResolvedValueOnce({ status: 200, data: { meta: { next_cursor }, results: [{ id: "W1" }] } });
    }
    get.mockResolvedValueOnce({ status: 200, data: { meta: { count: 225, next_cursor: null }, results: [{ id: "W2", title: "Paper" }] } });
    const result = await readProfileAuthorWorks("A12", 23, "openalex");
    expect(result).toMatchObject({ meta: { page: 23 }, results: [{ id: "W2", title: "Paper" }] });
    expect(get.mock.calls.map(([url]) => {
      const query = new URL(url).searchParams;
      return [query.get("per_page"), query.get("cursor"), query.get("select")];
    })).toEqual([["200", "*", "id"], ["20", "first", "id"], ["10", "second", null]]);
    expect(spendOpenAlexRequests).toHaveBeenCalledTimes(1);
  });
});
