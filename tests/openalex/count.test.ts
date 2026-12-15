import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchOpenAlexCount, fetchOpenAlexQueryCounts } from "@/lib/openalex/count";
import { OQL_FIELD } from "@/lib/openalex/oql";
import { toSearchFilters } from "@/lib/openalex/to-search-filters";
import type { SearchFilters, SearchResult } from "@/lib/types";

function filters(overrides: Partial<SearchFilters> = {}): SearchFilters {
  return {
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
    ...overrides,
  };
}

const send = vi.fn<typeof fetch>();

beforeEach(() => {
  send.mockReset();
  vi.stubGlobal("fetch", send);
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.example/");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function answer(count: number) {
  send.mockResolvedValueOnce(Response.json({ meta: { count }, results: [{ id: "W1" }] }));
}

function request(i = 0) {
  const [input] = send.mock.calls[i];
  const url = new URL(String(input));
  expect(url.searchParams.get("per-page")).toBe("1");
  expect(url.searchParams.get("select")).toBe("id");
  return url;
}

describe("fetchOpenAlexCount", () => {
  it.each(["openalex", "openscholar"] as const)("asks %s for just one ID and keeps the keyword and year filters", async (source) => {
    answer(4217);
    await expect(fetchOpenAlexCount("C# & R+D", filters({ yearRange: [2020, 2024] }), source)).resolves.toEqual({ count: 4217 });
    expect(send).toHaveBeenCalledTimes(1);
    const url = request();
    expect(url.hostname).toBe(source === "openalex" ? "api.openalex.org" : "index.example");
    expect(url.searchParams.get("cursor")).toBe("*");
    const filter = url.searchParams.get("filter");
    expect(filter).toContain("from_publication_date:2020-01-01");
    expect(filter).toContain("to_publication_date:2024-12-31");
    expect(filter).toContain("C# & R+D");
    if (source === "openscholar") expect(url.searchParams.has("sort")).toBe(false);
  });

  it.each(["openalex", "openscholar"] as const)("keeps the %s OQL request and uses meta even for zero matches", async (source) => {
    answer(0);
    const query = "works where type is article";
    await expect(fetchOpenAlexCount(query, filters({ searchField: OQL_FIELD }), source)).resolves.toEqual({ count: 0 });
    expect(request().hostname).toBe(source === "openalex" ? "api.openalex.org" : "index.example");
    expect(send.mock.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(String(send.mock.calls[0][1]?.body)).oql).toContain(source === "openalex" ? "type is article" : "type is (article)");
  });

  it("passes through stored searches, filters and OQL and keeps each count in place", async () => {
    answer(17);
    answer(9);
    expect(await fetchOpenAlexQueryCounts([{ search: "R&D", filter: "type:article" }, { oql: "works where type is article" }])).toEqual([17, 9]);
    expect(request().searchParams.get("search")).toBe("R&D");
    expect(request().searchParams.get("filter")).toBe("type:article");
    expect(request(1).pathname).toBe("/");
    expect(send.mock.calls[1][1]?.method).toBe("POST");
  });

  it("keeps a question on our index, with the equivalent keyword search on OpenAlex", async () => {
    const byMeaning = filters({ searchField: "semantic" });
    answer(44);
    answer(21);
    await expect(fetchOpenAlexCount("Find (kelp)?", byMeaning, "openscholar")).resolves.toEqual({ count: 44 });
    await expect(fetchOpenAlexCount("Find (kelp)?", byMeaning, "openalex")).resolves.toEqual({ count: 21 });
    expect(request().searchParams.get("search.semantic")).toBe("Find (kelp)?");
    expect(request(1).searchParams.has("search.semantic")).toBe(false);
    expect(request(1).searchParams.get("filter")).toContain("Find kelp");
  });

  it("sends the similarity filter only to the provider that supports it", async () => {
    const similar = filters({ similarTo: ["OS1", "W2"] });
    answer(0);
    await expect(fetchOpenAlexCount("", similar, "openscholar")).resolves.toEqual({ count: 0 });
    await expect(fetchOpenAlexCount("", similar, "openalex")).rejects.toThrow(/OpenAlex API error/);
    expect(request().searchParams.get("similar_to")).toBe("OS1|W2");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps an OQL grouping error instead of reporting an empty count", async () => {
    send.mockResolvedValueOnce(Response.json({ meta: { count: 8 }, group_by: [] }));
    await expect(fetchOpenAlexCount("works group by type", filters({ searchField: OQL_FIELD }))).rejects.toThrow(/group by/);
  });

  it("preserves a refused request's status and source", async () => {
    send.mockResolvedValueOnce(Response.json({}, { status: 400, statusText: "Bad Request" }));
    await expect(fetchOpenAlexCount("x", filters())).rejects.toThrow(/OpenAlex API error.*400/);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps the five OpenAlex attempts for a temporary failure", async () => {
    vi.useFakeTimers();
    try {
      for (const status of [500, 502, 503, 504]) send.mockResolvedValueOnce(new Response(null, { status }));
      answer(8);
      const done = expect(fetchOpenAlexCount("x", filters())).resolves.toEqual({ count: 8 });
      await vi.advanceTimersByTimeAsync(4000);
      await done;
      expect(send).toHaveBeenCalledTimes(5);
    } finally {
      vi.useRealTimers();
    }
  });

  it("wraps fetch errors with an 'OpenAlex API error' prefix", async () => {
    send.mockRejectedValueOnce(new Error("boom"));
    await expect(fetchOpenAlexCount("x", filters())).rejects.toThrow(/OpenAlex API error.*boom/);
  });

  it("wraps non-Error throws with an 'OpenAlex API error' prefix", async () => {
    send.mockRejectedValueOnce("network down");
    await expect(fetchOpenAlexCount("x", filters())).rejects.toThrow(/OpenAlex API error/);
  });
});

describe("toSearchFilters", () => {
  const entry: SearchResult = {
    id: "sr_1",
    query: "cancer",
    queryHistory: [],
    questionHistory: [],
    queryHistoryCount: 0,
    questionCount: 0,
    questionText: "",
    screeningQuestions: [],
    screeningResponses: {},
    count: 4217,
    field: "title_and_abstract",
    yearRange: [2020, 2024],
    isYearRangeEnabled: true,
    filterType: "year",
    sortBy: "relevance_score:desc",
    selectedRegions: ["US"],
    selectedCountryFocus: [],
    reviewFilter: false,
    researchAreas: [],
    sdgs: [],
    openAccessOnly: false,
    workTypes: [],
    workLanguages: [],
    institutionTypes: [],
    funders: [],
    authors: [],
    hasAbstract: false,
    includeRetracted: false,
    citesItemId: "",
    citedByItemId: "",
    relatedToItemId: "",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };

  it("maps entry.field to SearchFilters.searchField", () => {
    const out = toSearchFilters(entry);
    expect(out.searchField).toBe("title_and_abstract");
  });

  it("preserves yearRange, filterType, and regions", () => {
    const out = toSearchFilters(entry);
    expect(out.yearRange).toEqual([2020, 2024]);
    expect(out.filterType).toBe("year");
    expect(out.selectedRegions).toEqual(["US"]);
  });

  it.each(["openalex", "openscholar"] as const)("counts only the active range on %s after switching from dates to years", async (source) => {
    const earlierDates = { from: new Date(2016, 0, 1), to: new Date(2016, 6, 1) };
    answer(42);
    await fetchOpenAlexCount(entry.query, toSearchFilters({ ...entry, dateRange: earlierDates }), source);
    const filter = request().searchParams.get("filter");
    expect(filter).toContain("from_publication_date:2020-01-01");
    expect(filter).toContain("to_publication_date:2024-12-31");
  });

  it("sends the last day of a saved search to the count action even without a first day", () => {
    const filters = toSearchFilters({
      ...entry,
      filterType: "date",
      yearRange: undefined,
      dateRange: { from: undefined, to: new Date(2024, 1, 29) },
    });
    expect(filters.dateRange).toEqual({ to: "2024-02-29" });
  });

  it("supplies empty-string defaults for optional ID filters", () => {
    const spare: SearchResult = {
      ...entry,
      citesItemId: undefined,
      citedByItemId: undefined,
      relatedToItemId: undefined,
      reviewFilter: undefined,
      selectedRegions: undefined,
      selectedCountryFocus: undefined,
    };
    const out = toSearchFilters(spare);
    expect(out.citesItemId).toBe("");
    expect(out.citedByItemId).toBe("");
    expect(out.relatedToItemId).toBe("");
    expect(out.reviewFilter).toBe(false);
    expect(out.selectedRegions).toEqual([]);
    expect(out.selectedCountryFocus).toEqual([]);
  });
});
