import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { filtersOnOpenAlex, requestOnOpenAlex } from "./paired-ids";

// What our index answers for its records, as it did on 2026-12-18: each with the OpenAlex record it stands for.
const RECORDS: Record<string, string> = { OSV4100: "S168329810", OSA2259683: "A5015565298", OS79563844: "W2741809807" };

const asked: string[] = [];

beforeEach(() => {
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.test/");
  vi.stubGlobal("fetch", async (url: URL | string) => {
    const address = new URL(url);
    asked.push(`${address.pathname} ${address.searchParams.get("filter")}`);
    const ids = (address.searchParams.get("filter") ?? "").replace("openalex_id:", "").split("|");
    const results = ids.filter((id) => RECORDS[id]).map((id) => ({ id: `https://openscholar.ai/${id}`, ids: { openalex: `https://openalex.org/${RECORDS[id]}` } }));
    return Response.json({ results });
  });
});

afterEach(() => {
  asked.length = 0;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a search with our index's records, run on OpenAlex", () => {
  it("names each record by its OpenAlex ID and leaves the rest of the filter as it was", async () => {
    const request = await requestOnOpenAlex({
      filter: "title_and_abstract.search:OS2 kernels,primary_location.source.id:OSV4100|S1,authorships.author.id:!OSA2259683,cites:https://openscholar.ai/OS79563844,doi_starts_with:10.1086/",
    });
    expect(request.filter).toBe("title_and_abstract.search:OS2 kernels,primary_location.source.id:S168329810|S1,authorships.author.id:!A5015565298,cites:W2741809807,doi_starts_with:10.1086/");
    expect(asked.sort()).toEqual(["/authors openalex_id:OSA2259683", "/sources openalex_id:OSV4100", "/works openalex_id:OS79563844"]);
  });

  it("does the same in an OQL search, and not inside a phrase it searches for", async () => {
    const phrase = 'title has ("primary_location.source.id is (OSV4100)")';
    const request = await requestOnOpenAlex({ oql: `works where (${phrase}) and primary_location.source.id is (OSV4100 or S1) and doi_starts_with is (10.1086/)` });
    expect(request.oql).toBe(`works where (${phrase}) and primary_location.source.id is (S168329810 or S1) and doi_starts_with is (10.1086/)`);
  });

  it("keeps a record OpenAlex has none for, so OpenAlex says it can't read it", async () => {
    expect((await requestOnOpenAlex({ filter: "primary_location.source.id:OSV9" })).filter).toBe("primary_location.source.id:OSV9");
  });

  it("asks our index nothing when the search names none of its records", async () => {
    const request = { filter: "primary_location.source.id:S1,authorships.author.id:A2" };
    expect(await requestOnOpenAlex(request)).toEqual(request);
    expect(asked).toEqual([]);
  });

  it("swaps the journals, authors and papers a search's settings pick", async () => {
    const filters = await filtersOnOpenAlex({ authors: ["OSA2259683", "Some Organisation"], journals: ["OSV4100"], citesItemId: "OS79563844", citedByItemId: "", relatedToItemId: undefined });
    expect(filters).toEqual({ authors: ["A5015565298", "Some Organisation"], journals: ["S168329810"], citesItemId: "W2741809807", citedByItemId: "", relatedToItemId: undefined });
  });
});
