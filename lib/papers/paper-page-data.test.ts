import { afterEach, expect, it, vi } from "vitest";
import { readOpenAlexWork } from "@/lib/openalex/read-works";
import { completePaperPage, paperDestination, readPaperPage, readPaperRoute } from "./paper-page-data";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (read: unknown) => read }));
vi.mock("@/lib/openalex/read-works", () => ({
  readOpenAlexWorks: vi.fn(async ({ filter }) => ({
    results: filter.openalex_id === "W3" ? [] : [{
      id: "https://openalex.org/W1", openscholar_id: "OS2", ids: { openalex: "https://openalex.org/W1" },
      title: "Café 教育", abstract: filter.openalex_id === "OS4" ? "Already here" : "",
    }],
  })),
  readOpenAlexWork: vi.fn(async (id) => ({ id, ids: { openalex: id }, title: "Outside", abstract: "Only in OpenAlex" })),
}));

afterEach(() => vi.clearAllMocks());

it("only carries a single DOI mark to the titled address", () => {
  const path = "/papers/R42/report";
  expect(paperDestination(path, "doi")).toBe(path + "?via=doi");
  for (const via of [undefined, "", "DOI", ["doi", "doi"]]) expect(paperDestination(path, via)).toBe(path);
});

it("redirects to the indexed title before fetching details, then enriches the canonical page", async () => {
  const slug = encodeURIComponent("cafe-教育");
  for (const [id, given] of [["W1", slug], ["OS2", ""], ["OS2", "old-title"], ["OS2", "bad%"]] as const) {
    expect(await readPaperRoute(id, given)).toEqual({ redirect: `/papers/OS2/${slug}` });
  }
  expect(await readPaperRoute("OS2", slug + "/extra")).toEqual({ redirect: `/papers/OS2/${slug}` });
  expect(readOpenAlexWork).not.toHaveBeenCalled();
  const route = await readPaperRoute("OS2", slug);
  if (!route || "redirect" in route) throw new Error("Expected the canonical paper");
  expect(route).toMatchObject({ id: "OS2", work: "W1", title: "Café 教育", path: `/papers/OS2/${slug}` });
  expect(readOpenAlexWork).not.toHaveBeenCalled();
  expect(await completePaperPage(route)).toMatchObject({ id: "OS2", detail: { abstract: "Only in OpenAlex" } });
  expect(readOpenAlexWork).toHaveBeenCalledWith("W1", expect.stringContaining("abstract_inverted_index"));
});

it("asks for the missing details without rebuilding an abstract we already have", async () => {
  const page = await readPaperPage("OS4");
  expect(page?.detail.abstract).toBe("Already here");
  const [work, select] = vi.mocked(readOpenAlexWork).mock.calls[0]!;
  expect(work).toBe("W1");
  const fields = select?.split(",");
  expect(fields).toEqual(expect.arrayContaining(["id", "ids", "type", "open_access", "authorships", "counts_by_year", "awards"]));
  expect(fields).not.toContain("abstract_inverted_index");
  expect(fields).not.toContain("referenced_works");
});

it("keeps the OpenAlex address when our index has no record", async () => {
  expect(await readPaperRoute("W3", "old")).toEqual({ redirect: "/papers/W3/outside" });
  vi.clearAllMocks();
  const route = await readPaperRoute("W3", "outside");
  if (!route || "redirect" in route) throw new Error("Expected the OpenAlex page");
  expect(await completePaperPage(route)).toMatchObject({ id: "W3", detail: { abstract: "Only in OpenAlex" } });
  expect(readOpenAlexWork).toHaveBeenCalledTimes(1);
  expect(vi.mocked(readOpenAlexWork).mock.calls[0]?.[1]).toBeUndefined();
});
