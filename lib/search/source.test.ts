import { afterEach, describe, expect, it, vi } from "vitest";
import { openAlexFetch } from "../openalex/fetch";
import { searchHeaders, searchUrl } from "../openalex/request-url";
import { appWork, selectWithIds } from "../openalex/work-id";
import { paperIdOf, paperKey, paperPage, parsePaperKey, toPaperKey } from "../papers/paper-ref";
import { autocompleteParameters } from "../openalex/autocomplete";
import { authorFilterValue, indexAuthorAt, isAuthorId } from "../openalex/author-filter";
import { fetchOqlWorks } from "../openalex/oql-works";
import { fetchWorksPage } from "../openalex/read-works";
import { worksUrl } from "../openalex/works-url";
import { worksOql } from "../openalex/oql";
import { doiHold, doiStart, paperOfQuery, paperSources, readHeld, servedFilterText, servedOql, sourceForFilters, sourceForId, sourceForRequest } from "./source";

afterEach(() => vi.unstubAllEnvs());

const ownApi = () => {
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://search.test");
  vi.stubEnv("OPENSCHOLAR_API_KEY", "own-key");
  vi.stubEnv("OPENSCHOLAR_API_ACCESS_CLIENT_ID", "access-id");
  vi.stubEnv("OPENSCHOLAR_API_ACCESS_CLIENT_SECRET", "access-secret");
  vi.stubEnv("OPENALEX_API_KEY", "openalex-key");
};

describe("each source gets only its own secrets", () => {
  it("sends our key and token to our index, and OpenAlex's key nowhere near it", () => {
    ownApi();
    const url = searchUrl("openscholar", "/works", { search: "school" });
    expect(url.origin).toBe("https://search.test");
    expect(url.searchParams.get("api_key")).toBeNull();
    expect(searchHeaders(url).headers).toEqual({ Authorization: "Bearer own-key", "CF-Access-Client-Id": "access-id", "CF-Access-Client-Secret": "access-secret" });
    expect(searchHeaders(url).redirect).toBe("manual");
  });

  it("sends a crawler's requests with the crawler key once it is set, and people's with ours", () => {
    ownApi();
    const url = searchUrl("openscholar", "works");
    expect(searchHeaders(url, "crawler").headers.Authorization).toBe("Bearer own-key");
    vi.stubEnv("OPENSCHOLAR_CRAWLER_API_KEY", "crawler-key");
    expect(searchHeaders(url, "crawler").headers.Authorization).toBe("Bearer crawler-key");
    expect(searchHeaders(url, "person").headers.Authorization).toBe("Bearer own-key");
    expect(searchHeaders(url).headers.Authorization).toBe("Bearer own-key");
  });

  it("sends OpenAlex its key and none of ours", () => {
    ownApi();
    const url = searchUrl("openalex", "works", {});
    expect(url.origin).toBe("https://api.openalex.org");
    expect(url.searchParams.get("api_key")).toBe("openalex-key");
    expect(searchHeaders(url)).toEqual({ headers: {} });
  });

  it("refuses to search our index without its address, and doesn't fall back to OpenAlex", () => {
    vi.stubEnv("OPENSCHOLAR_API_URL", "");
    expect(() => searchUrl("openscholar", "works")).toThrow(/OPENSCHOLAR_API_URL/);
  });

  it("asks our index again after a passing failure, but OpenAlex's request goes as it always did", async () => {
    ownApi();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    expect((await openAlexFetch(searchUrl("openscholar", "works"))).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockReset();
    fetcher.mockResolvedValue(new Response("", { status: 503 }));
    expect((await openAlexFetch(searchUrl("openalex", "works"))).status).toBe(503);
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("leaves a filter our index can't serve out of its request, and keeps it for OpenAlex", () => {
    ownApi();
    const filter = { publication_year: 2020, study_designs: { id: "study-designs/systematic-review" } };
    const own = worksUrl({ search: "school", filter } as never, {}, "openscholar").searchParams.get("filter");
    expect(own).toContain("publication_year:2020");
    expect(own).not.toContain("study_designs");
    expect(worksUrl({ search: "school", filter } as never).searchParams.get("filter")).toContain("study_designs.id:study-designs/systematic-review");
  });

  it("leaves those filters out of a saved search's filter and OQL on our index too", () => {
    const designs = { study_designs: { id: "study-designs/systematic-review|study-designs/meta-analysis" } };
    expect(servedFilterText("publication_year:2020,study_designs.id:study-designs/systematic-review", "openscholar")).toBe("publication_year:2020");
    expect(servedFilterText("study_designs.id:study-designs/systematic-review", "openscholar")).toBeUndefined();
    expect(servedFilterText("study_designs.id:study-designs/systematic-review", "openalex")).toBe("study_designs.id:study-designs/systematic-review");
    const typed = "works where title.search has (school)";
    expect(servedOql(worksOql(typed, { ...designs, publication_year: 2020 }), "openscholar")).toBe(worksOql(typed, { publication_year: 2020 }));
    expect(servedOql(worksOql("", designs), "openscholar")).toBe("works");
    expect(servedOql(worksOql("works sample 10", designs), "openscholar")).toBe("works sample 10");
    expect(servedOql(worksOql(typed, designs), "openalex")).toBe(worksOql(typed, designs));
  });
});

describe("a paper's identity", () => {
  it("keeps the OpenAlex ID of a paper OpenAlex knows, so what's saved under it still matches", () => {
    const work = appWork({ id: "https://openscholar.ai/OS79563844", ids: { openalex: "https://openalex.org/W2741809807" } });
    expect(work.id).toBe("https://openalex.org/W2741809807");
    expect(toPaperKey(work.id)).toBe("openalex:W2741809807");
  });

  it("gives a paper only our index has a key of its own, which round-trips", () => {
    const work = appWork({ id: "https://openscholar.ai/OS123", ids: {} });
    const key = toPaperKey(work.id)!;
    expect(key).toBe("openscholar:OS123");
    expect(parsePaperKey(key)).toEqual({ source: "openscholar", work: "OS123" });
    expect(paperKey(parsePaperKey(key)!)).toBe(key);
    expect(paperIdOf(key)).toBe("https://openscholar.ai/OS123");
    expect(paperPage(key)).toBeNull();
  });

  it("asks for the IDs a selection needs to keep the OpenAlex ID", () => {
    expect(selectWithIds("id,doi")).toBe("id,doi,ids");
    expect(selectWithIds("doi")).toBe("doi");
    expect(selectWithIds("id,ids")).toBe("id,ids");
  });
});

describe("IDs and lookups by source", () => {
  it("recognises only direct index author addresses for early pairing", () => {
    expect(indexAuthorAt("/authors/OSA123")).toBe("OSA123");
    for (const path of ["/authors/A123", "/authors/osa123", "/authors/OSA123x", "/authors/OSA123/edit", "/o/lab/authors/OSA123", "/authors/myprofile"]) {
      expect(indexAuthorAt(path)).toBeNull();
    }
  });

  it("reads our own IDs on our index whichever source is active, and others on the active source", () => {
    expect(sourceForId("OS123", "openalex")).toBe("openscholar");
    expect(sourceForId("https://openscholar.ai/OSA1", "openalex")).toBe("openscholar");
    expect(sourceForId("W123", "openalex")).toBe("openalex");
    expect(sourceForId("W123", "openscholar")).toBe("openscholar");
  });

  it("asks OpenAlex for a paper our index lacks, but never for one of our own IDs or when our index can't answer", async () => {
    expect(paperSources("OS123", "openscholar")).toEqual(["openscholar"]);
    expect(paperSources("W123", "openalex")).toEqual(["openalex"]);
    const sources = paperSources("https://doi.org/10.71105/dub.2466", "openscholar");
    const asked: string[] = [];
    const held = (holder: string) => async (source: string) => (asked.push(source), source === holder ? { id: "W1" } : null);
    expect(await readHeld(sources, held("openalex"))).toEqual({ paper: { id: "W1" }, source: "openalex" });
    expect(asked).toEqual(["openscholar", "openalex"]);
    asked.length = 0;
    // Ours holds it: OpenAlex isn't asked.
    expect(await readHeld(sources, held("openscholar"))).toEqual({ paper: { id: "W1" }, source: "openscholar" });
    expect(asked).toEqual(["openscholar"]);
    expect(await readHeld(sources, held("neither"))).toBeNull();
    // An index that is down isn't an index without the paper.
    await expect(readHeld(sources, async (source) => { if (source === "openscholar") throw new Error("down"); return { id: "W1" }; })).rejects.toThrow("down");
  });

  it("keeps an author's ID on our index as an ID, not a name", () => {
    expect(authorFilterValue("https://openscholar.ai/OSA2259683")).toBe("OSA2259683");
    expect(authorFilterValue("osa2259683")).toBe("OSA2259683");
    expect(isAuthorId("OSA2259683")).toBe(true);
    expect(authorFilterValue("Esther Duflo")).toBe("Esther Duflo");
  });

  it("leaves out the works filter our index refuses on funders and sources", () => {
    expect(autocompleteParameters("nature", "sources", "openscholar")).toEqual({ q: "nature" });
    expect(autocompleteParameters("wellcome", "funders", "openscholar")).toEqual({ q: "wellcome" });
    expect(autocompleteParameters("duflo", "authors", "openscholar")).toEqual({ q: "duflo", filter: "works_count:>0" });
    expect(autocompleteParameters("nature", "sources", "openalex")).toEqual({ q: "nature", filter: "works_count:>0" });
  });
});

describe("sending OQL", () => {
  const sent = () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({ meta: { count: 1 }, results: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    return () => JSON.parse(String(fetcher.mock.calls[0]![1]!.body)).oql as string;
  };
  afterEach(() => vi.unstubAllGlobals());

  it("writes a query as our index reads it, and leaves OpenAlex's as typed", async () => {
    ownApi();
    const ours = sent();
    await fetchOqlWorks("works where type is article", { perPage: 1 }, "openscholar");
    expect(ours()).toBe("works where type is (article)");
    const theirs = sent();
    await fetchOqlWorks("works where type is article", { perPage: 1 }, "openalex");
    expect(theirs()).toBe("works where type is article");
  });

  it("says how to write a sentence on either source, and asks neither", async () => {
    ownApi();
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    for (const source of ["openscholar", "openalex"] as const) {
      const result = await fetchOqlWorks("works where (get works about kelp) and is_retracted is (false)", { perPage: 1 }, source);
      expect(result).toMatchObject({ ok: false, status: 400, detail: { fix: expect.stringContaining("works where") } });
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("answers with a failed search, not a thrown error, when our index's address isn't set", async () => {
    vi.stubEnv("OPENSCHOLAR_API_URL", "");
    await expect(fetchWorksPage("openscholar", { search: "kelp" }, { perPage: 1 })).resolves.toMatchObject({ ok: false, status: null });
    await expect(fetchOqlWorks("works where year is (2024)", { perPage: 1 }, "openscholar")).resolves.toMatchObject({ ok: false, status: null });
  });

  it("points an error at the query that was sent", async () => {
    ownApi();
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ validation: { errors: [{ message: "this field is unknown", position: 12 }] } }), { status: 400 })));
    const result = await fetchOqlWorks("works where nope is value", { perPage: 1 }, "openscholar");
    expect(result).toMatchObject({ ok: false, detail: { problem: "this field is unknown", near: { token: "nope", after: " is (value)" } } });
  });
});

describe("a query that is a paper's ID", () => {
  it("opens that paper's page, however the ID is written", () => {
    expect(paperOfQuery(" r100666 ")).toBe("/papers/R100666");
    expect(paperOfQuery("W2741809807")).toBe("/papers/W2741809807");
    expect(paperOfQuery("https://openalex.org/W2741809807")).toBe("/papers/W2741809807");
    expect(paperOfQuery("OS79563844")).toBe("/papers/OS79563844");
  });

  it("stays a search when the ID is only part of it, when it's short enough to be a word, or when it's a DOI", () => {
    expect(paperOfQuery("school feeding R100666")).toBeNull();
    expect(paperOfQuery("R2")).toBeNull();
    expect(paperOfQuery("W2")).toBeNull();
    expect(paperOfQuery("OS2")).toBeNull();
    expect(paperOfQuery("10.53832/openscholar-reports.r100666")).toBeNull();
  });
});

describe("a filter only OpenAlex serves", () => {
  it("sends the search to OpenAlex whichever source is active, by its settings or by the request kept of them", () => {
    expect(sourceForFilters({ doiPrefix: "10.71105/" }, "openscholar")).toBe("openalex");
    expect(sourceForFilters({ indexedTo: "2026-12-10" }, "openscholar")).toBe("openalex");
    expect(sourceForFilters({ doiPrefix: null, indexedFrom: null, indexedTo: null }, "openscholar")).toBe("openscholar");
    expect(sourceForRequest({ filter: "is_retracted:false,doi_starts_with:10.71105/" }, "openscholar")).toBe("openalex");
    expect(sourceForRequest({ filter: "to_created_date:2026-12-10" }, "openscholar")).toBe("openalex");
    expect(sourceForRequest({ oql: worksOql("tutoring", { doi_starts_with: "10.71105/" }) }, "openscholar")).toBe("openalex");
  });

  it("sends a query typed in OQL to OpenAlex when the query names one itself", () => {
    const typed = "doi is (10.53832/edtechhub.1227) or doi_starts_with is (10.71105/)";
    expect(sourceForFilters({ searchField: "oql" }, "openscholar", typed)).toBe("openalex");
    // Keywords have no fields: the same words there name nothing.
    expect(sourceForFilters({ searchField: "title_and_abstract" }, "openscholar", typed)).toBe("openscholar");
    expect(sourceForFilters({ searchField: "oql" }, "openscholar", "doi is (10.53832/edtechhub.1227)")).toBe("openscholar");
  });

  it("leaves a search by one whole DOI, or by the days its works were published, on the active source", () => {
    expect(sourceForRequest({ filter: "doi:https://doi.org/10.71105/dub.2466,from_publication_date:2026-12-01" }, "openscholar")).toBe("openscholar");
    expect(sourceForRequest({ oql: worksOql("tutoring", { from_publication_date: "2026-12-01" }) }, "openscholar")).toBe("openscholar");
  });
});

describe("what a DOI starts with, as someone types or pastes it", () => {
  it("ends a bare prefix at its slash, so a shorter prefix never matches a longer one", () => {
    expect(doiStart("10.5383")).toBe("10.5383/");
    expect(doiStart(" 10.53832/EdTechHub ")).toBe("10.53832/edtechhub");
    expect(doiStart("https://doi.org/10.71105/dub.")).toBe("10.71105/dub.");
  });

  it("refuses what no DOI starts with", () => {
    for (const text of ["", "tutoring", "10.5", "edtechhub.1053", "10.53832/two words"]) expect(doiStart(text)).toBeNull();
  });
});

describe("how a search is held to DOIs, which decides what its count says", () => {
  it("is open, a count of at least so many, when only what the DOIs start with is given", () => {
    expect(doiHold({ doi: "10.71105/", field: "default", q: "" })).toBe("open");
    expect(doiHold({ field: "oql", q: "doi_starts_with is (10.71105/)" })).toBe("open");
    // The timeline's link for a week of the University of Burundi's: a list, and everything else under its prefix.
    expect(doiHold({ field: "oql", q: "doi is (10.53832/be2.0002) or doi_starts_with is (10.71105/)" })).toBe("open");
    expect(doiHold({ field: "oql", q: "doi_starts_with is (10.53832/) and doi is not (10.53832/be2.0001)" })).toBe("open");
  });

  it("is listed, a count that cannot pass its list, when the query names the DOIs, even inside a prefix", () => {
    expect(doiHold({ field: "oql", q: "doi is (10.53832/be2.0002 or 10.53832/be2.0003)" })).toBe("listed");
    expect(doiHold({ doi: "10.53832/", field: "oql", q: "doi is (10.53832/be2.0002 or 10.53832/be2.0003)" })).toBe("listed");
    expect(doiHold({ field: "oql", q: "doi_starts_with is (10.53832/) and doi is (10.53832/be2.0002)" })).toBe("listed");
    expect(doiHold({ field: "oql", q: "doi is (10.53832/be2.0002) and doi_starts_with is (10.53832/)" })).toBe("listed");
  });

  it("is neither for a search no DOI holds, and for words that only look like OQL", () => {
    expect(doiHold({ field: "default", q: "peer tutoring" })).toBeNull();
    expect(doiHold({ field: "default", q: "doi is (10.53832/be2.0002)" })).toBeNull();
    expect(doiHold({})).toBeNull();
  });
});
