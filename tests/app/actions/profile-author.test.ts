import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readProfileAuthor, readProfileAuthorWorks, searchProfileAuthors } from "@/app/actions/authors";
import { OPENALEX_LIMITED } from "@/lib/openalex/limited";

const spend = vi.hoisted(() => vi.fn());
const unpaired = vi.hoisted(() => vi.fn());
const sdk = vi.hoisted(() => vi.fn());
vi.mock("@/lib/openalex", () => ({ fetchNumberedWorks: sdk }));
vi.mock("@/lib/authors/record-lookups", () => ({ authorLookups: () => ({ unpairedAuthors: unpaired }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/search/active-source", () => ({ chosenSource: async (source: string) => source }));
vi.mock("@/lib/openalex/spend-requests", () => ({ spendOpenAlexRequests: spend }));

const requests: { url: URL; next?: { revalidate?: number } }[] = [];
const example = {
  name: "Lin",
  affiliation: "One, Two",
  topics: "A, B, C",
  works: ["Paper", "https://openalex.org/W3"],
};
beforeEach(() => {
  spend.mockReset();
  sdk.mockReset();
  unpaired.mockReset();
  requests.length = 0;
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.example/");
  vi.stubGlobal("fetch", vi.fn(async (input: URL, init: RequestInit & { next?: { revalidate?: number } }) => {
    const url = new URL(input);
    requests.push({ url, next: init.next });
    if (url.pathname === "/works") {
      return Response.json({ meta: { count: 2 }, results: [
        { id: "W2", title: "Paper" },
        url.host === "index.example" ? { id: "OS42", ids: { openalex: example.works[1] } } : { id: example.works[1] },
      ] });
    }
    return Response.json({
      id: "https://openalex.org/" + url.pathname.split("/").at(-1),
      display_name: example.name,
      last_known_institutions: [{ display_name: "One" }, { display_name: "Two" }],
      topics: ["A", "B", "C", "D"].map(display_name => ({ display_name })),
    });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe.each(["openscholar", "openalex"] as const)("profile preview on %s", (source) => {
  const index = source === "openscholar";
  const id = index ? "OSA12" : "A12";
  const host = index ? "index.example" : "api.openalex.org";

  it("asks for the fields shown and two titles, keeping the fallback work ID", async () => {
    await expect(readProfileAuthor(id, source)).resolves.toEqual({ id, ...example });
    expect(spend).toHaveBeenCalledExactlyOnceWith(2);
    expect(requests).toHaveLength(2);
    expect(requests.every(r => r.url.host === host)).toBe(true);
    const author = requests.find(r => r.url.pathname === "/authors/" + id)!;
    expect(author.url.searchParams.get("select")).toBe("id,display_name,last_known_institutions,topics");
    expect(author.next?.revalidate).toBe(index ? 3600 : 0);
    const papers = requests.find(r => r.url.pathname === "/works")!;
    expect(papers.url.searchParams.get("select")).toBe(index ? "id,title,ids" : "id,title");
    expect(papers.url.searchParams.get("per-page")).toBe("2");
    expect(papers.url.searchParams.get("filter")).toBe("authorships.author.id:" + id);
    expect(papers.url.searchParams.get("cursor")).toBe("*");
    expect(papers.next?.revalidate).toBeFalsy();
  });

  it("reads a pasted ID once without the titles, even when our index is inactive", async () => {
    await expect(searchProfileAuthors(id.toLowerCase(), "openalex")).resolves.toEqual([{ ...example, id, works: [] }]);
    expect(requests).toHaveLength(1);
    expect(requests[0].url.host).toBe(host);
    expect(requests[0].url.searchParams.get("select")).toBe("id,display_name,last_known_institutions,topics");
    expect(requests[0].next?.revalidate).toBe(3600);
  });

  it("stops before either read at the request limit", async () => {
    spend.mockResolvedValue(OPENALEX_LIMITED);
    await expect(readProfileAuthor(id, source)).resolves.toEqual(OPENALEX_LIMITED);
    expect(requests).toHaveLength(0);
  });
});

it("retries a temporary refusal of both preview reads without charging twice", async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const done = expect(readProfileAuthor("A12", "openalex")).resolves.toEqual({ id: "A12", ...example });
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(spend).toHaveBeenCalledExactlyOnceWith(2);
  } finally {
    vi.useRealTimers();
  }
});

describe("author papers", () => {
  const cursor = "a+/b==";
  const response = () => Response.json({
    meta: { count: 44, next_cursor: "next", page: null },
    results: [{
      id: "W1", ids: { openalex: "W1" }, abstract_inverted_index: { "p": [1], "<jats:p>": [0] },
      sustainable_development_goals: [{ id: "g1", display_name: "Goal", score: 0.7 }],
    }],
  });
  it("continues at the provider cursor without replaying earlier pages or dropping paper data", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(response());
    const result = await readProfileAuthorWorks("A12|OSA13|A14", 4, "openalex", cursor);
    expect(spend).toHaveBeenCalledTimes(1);
    expect(sdk).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]));
    expect(url.hostname).toBe("api.openalex.org");
    expect(url.searchParams.get("cursor")).toBe(cursor);
    expect(url.searchParams.has("page")).toBe(false);
    expect(url.searchParams.get("per-page")).toBe("10");
    expect(url.searchParams.get("sort")).toBe("publication_date:desc");
    expect(url.searchParams.get("filter")).toBe("authorships.author.id:A12|A14");
    expect(result).toEqual({
      forSource: "openalex", cursor: "next",
      meta: { count: 44, next_cursor: "next", page: 4 },
      results: [{
        id: "W1", ids: { openalex: "W1" }, abstract: "<jats:p> p",
        sustainable_development_goals: [{ id: "g1", display_name: "Goal", score: 0.7 }],
      }],
    });
  });

  it("keeps our index on numbered pages even with an OpenAlex cursor", async () => {
    await readProfileAuthorWorks("OSA13", 3, "openalex", cursor);
    expect(requests).toHaveLength(1);
    expect(requests[0].url.host).toBe("index.example");
    expect(requests[0].url.searchParams.get("page")).toBe("3");
    expect(requests[0].url.searchParams.has("cursor")).toBe(false);
    expect(sdk).not.toHaveBeenCalled();
  });

  it("retries a passing failure at the same cursor and spends the allowance just once", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(response());
      const done = expect(readProfileAuthorWorks("A12", 2, "openalex", cursor)).resolves.toMatchObject({ cursor: "next" });
      await vi.advanceTimersByTimeAsync(1000);
      await done;
      expect(spend).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledTimes(2);
      for (const [url] of vi.mocked(fetch).mock.calls) expect(new URL(String(url)).searchParams.get("cursor")).toBe(cursor);
    } finally {
      vi.useRealTimers();
    }
  });

  it("checks our index and the pairing again before continuing an OpenAlex fallback", async () => {
    unpaired.mockResolvedValueOnce(true);
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ meta: { count: 0 }, results: [] })).mockResolvedValueOnce(response());
    await readProfileAuthorWorks("A12", 3, "openscholar", cursor);
    expect(unpaired).toHaveBeenCalledWith(["A12"]);
    const [index, fallback] = vi.mocked(fetch).mock.calls.map(([input]) => new URL(String(input)));
    expect(index.searchParams.get("page")).toBe("3");
    expect(fallback.searchParams.get("cursor")).toBe(cursor);
  });

  it("keeps a numbered request with no cursor working", async () => {
    sdk.mockResolvedValueOnce({ ok: true, data: { meta: { count: 21 }, results: [] } });
    await readProfileAuthorWorks("A12", 3, "openalex");
    expect(sdk).toHaveBeenCalledWith(expect.objectContaining({ page: 3, perPage: 10 }));
  });

  it("rejects malformed cursors and honours the allowance before reading anything", async () => {
    await expect(readProfileAuthorWorks("A12", 3, "openalex", "c".repeat(8193))).rejects.toThrow("Invalid author page");
    expect(spend).not.toHaveBeenCalled();
    spend.mockResolvedValueOnce(OPENALEX_LIMITED);
    await expect(readProfileAuthorWorks("A12", 2, "openalex", cursor)).resolves.toEqual(OPENALEX_LIMITED);
    expect(fetch).not.toHaveBeenCalled();
    expect(sdk).not.toHaveBeenCalled();
  });
});
