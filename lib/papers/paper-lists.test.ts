import { afterEach, expect, it, vi } from "vitest";
import { readSimilarPapers } from "@/app/actions/similar";
import { OPENALEX_LIMITED } from "@/lib/openalex/limited";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";
import { readPaperLists, readPaperPathByDoi } from "./paper-page-data";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (read: unknown) => read }));
vi.mock("@/lib/openalex/spend-requests", () => ({ spendOpenAlexRequests: vi.fn(async () => null) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

/** Our index, holding one paper (OS2, W1) unless told it holds none. */
function index(holds = true) {
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.invalid");
  vi.stubEnv("OPENSCHOLAR_API_KEY", "reader");
  vi.stubEnv("OPENSCHOLAR_CRAWLER_API_KEY", "bot");
  const calls: { params: URLSearchParams; auth: string | null }[] = [];
  vi.stubGlobal("fetch", async (url: URL, options: RequestInit) => {
    const params = new URL(url).searchParams;
    calls.push({ params, auth: new Headers(options.headers).get("authorization") });
    // Answer only with fields the caller actually asked the index for.
    const fields = params.get("select")?.split(",");
    const paper = {
      id: "https://openscholar.ai/OS2", ids: { openalex: "https://openalex.org/W1" },
      title: null, display_name: "A fallback", publication_year: 2025, cited_by_count: 42, doi: "10.1234/test",
    };
    const result = Object.fromEntries(Object.entries(paper).filter(([key]) => fields?.includes(key)));
    return Response.json(holds ? { meta: { count: 1, next_cursor: null }, results: [result] } : { meta: { count: 0, next_cursor: null }, results: [] });
  });
  return calls;
}

it("keeps the same linked rows and visitor keys on a paper and in focus mode", async () => {
  const calls = index();
  const rows = [{ id: "OS2", title: "A fallback", year: 2025, citations: 42, doi: "10.1234/test" }];
  const paper = { id: "OS3", referenced_works: ["https://openalex.org/W9", "W8"] };
  expect(await readPaperLists(paper, "crawler")).toEqual({ similar: rows, references: rows });
  expect(spendOpenAlexRequests).not.toHaveBeenCalled();
  expect(await readSimilarPapers("https://openscholar.ai/OS3")).toEqual(rows);
  expect(spendOpenAlexRequests).toHaveBeenCalledOnce();
  expect(calls.map(({ auth }) => auth)).toEqual(["Bearer bot", "Bearer bot", "Bearer reader"]);
  for (const { params } of calls) {
    expect(params.get("per-page")).toBe("8");
    if (params.has("similar_to")) {
      expect(params.get("similar_to")).toBe("OS3");
      expect(params.get("filter")).toBe("is_retracted:false");
    } else {
      expect(params.get("filter")).toBe("openalex_id:W9|W8");
      expect(params.get("sort")).toBe("cited_by_count:desc");
    }
  }
});

it("does not request a list for a report, a paper our index lacks, or a limited visitor", async () => {
  const calls = index();
  expect(await readPaperLists({ id: "R123" }, "person")).toEqual({ similar: [], references: [] });
  // Read from OpenAlex because our index lacks it: our index answers similar_to for it with a 400.
  expect(await readPaperLists({ id: "https://openalex.org/W7220758872" }, "person")).toEqual({ similar: [], references: [] });
  vi.mocked(spendOpenAlexRequests).mockResolvedValueOnce(OPENALEX_LIMITED);
  expect(await readSimilarPapers("OS3")).toEqual(OPENALEX_LIMITED);
  expect(calls).toEqual([]);
});

it("finds papers like a saved paper known only by its OpenAlex ID through our own ID, and none when our index lacks it", async () => {
  const calls = index();
  expect(await readSimilarPapers("https://openalex.org/W1")).toEqual([{ id: "OS2", title: "A fallback", year: 2025, citations: 42, doi: "10.1234/test" }]);
  expect(spendOpenAlexRequests).toHaveBeenCalledWith(2);
  expect(calls.map(({ params }) => params.get("filter") ?? params.get("similar_to"))).toEqual(["openalex_id:W1", "is_retracted:false"]);
  expect(calls[1]!.params.get("similar_to")).toBe("OS2");

  const lacking = index(false);
  expect(await readSimilarPapers("W7220758872")).toEqual([]);
  expect(lacking.map(({ params }) => params.get("filter"))).toEqual(["openalex_id:W7220758872"]);
});

it("reads the address of a paired DOI without the rest of the record", async () => {
  const calls = index();
  expect(await readPaperPathByDoi("10.1234/test")).toBe("/papers/OS2/a-fallback");
  expect(calls).toHaveLength(1);
  expect(calls[0]!.params.get("filter")).toBe("doi:10.1234/test");
  expect(calls[0]!.params.get("select")?.split(",").sort()).toEqual(["display_name", "id", "ids", "title"]);
});

it("opens a DOI our index lacks on the page of OpenAlex's record, and nowhere when OpenAlex lacks it too", async () => {
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.invalid");
  const asked: string[] = [];
  const holding = (openalex: boolean) => vi.stubGlobal("fetch", async (url: URL) => {
    const { hostname, pathname } = new URL(url);
    asked.push(hostname);
    if (hostname === "index.invalid") return Response.json({ meta: { count: 0, next_cursor: null }, results: [] });
    if (!openalex) return new Response("{}", { status: 404 });
    expect(decodeURIComponent(pathname)).toBe("/works/https://doi.org/10.71105/dub.2466");
    return Response.json({ id: "https://openalex.org/W7250719860", title: "Thèses du Burundi", display_name: "Thèses du Burundi" });
  });
  holding(true);
  expect(await readPaperPathByDoi("10.71105/dub.2466")).toBe("/papers/W7250719860/theses-du-burundi");
  expect(asked).toEqual(["index.invalid", "api.openalex.org"]);
  holding(false);
  expect(await readPaperPathByDoi("10.71105/dub.2466")).toBeNull();
});
