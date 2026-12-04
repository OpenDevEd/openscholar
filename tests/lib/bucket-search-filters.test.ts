import { describe, expect, it, vi } from "vitest";
vi.mock("@/app/actions/openalex", () => ({ getSearchResults: vi.fn() }));
import { DEFAULT_SEARCH_PARAMS } from "@/lib/search-params";
import { paramsToBucketSearchFilters } from "@/lib/bucket/search-filters";
import { buildOpenAlexWorksQuery } from "@/lib/openalex/works-query";
import { expandShortcuts } from "@/lib/query-shortcuts";

const noShortcuts = (query: string) => expandShortcuts(query, {});

describe("paramsToBucketSearchFilters", () => {
  it("keeps the exact request the results page makes, which chat and extraction run", () => {
    const params = {
      ...DEFAULT_SEARCH_PARAMS,
      q: "education",
      focus: ["KE"],
      reg: ["KE"],
      review: true,
      sort: "cited_by_count:desc",
    };
    const stored = paramsToBucketSearchFilters(params, { expand: noShortcuts });
    expect(stored).toEqual({
      query: "education",
      openAlexQuery: { ...buildOpenAlexWorksQuery(params, { expand: noShortcuts }), sort: "cited_by_count:desc" },
    });
    // Country focus becomes search terms, reviews the review type and institution
    // location a countries filter, as on the results page; OpenAlex rejects the old
    // `countries:` and `regions:` clauses the server used to build.
    expect(stored?.openAlexQuery.filter).toContain('("Kenya")');
    expect(stored?.openAlexQuery.filter).toContain("type:review");
    expect(stored?.openAlexQuery.filter).toContain("authorships.countries:KE");
  });

  it("sorts a search without a query newest first, as the results page does", () => {
    const stored = paramsToBucketSearchFilters({ ...DEFAULT_SEARCH_PARAMS, oa: true }, { expand: noShortcuts });
    expect(stored?.openAlexQuery.sort).toBe("publication_date:desc");
  });

  it("stores a one-character query as a search", () => {
    const onWarning = vi.fn();
    expect(paramsToBucketSearchFilters({ ...DEFAULT_SEARCH_PARAMS, q: "a" }, { expand: noShortcuts, onWarning })).not.toBeNull();
    expect(onWarning).not.toHaveBeenCalled();
  });
});
