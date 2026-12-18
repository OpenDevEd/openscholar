import { convexTest } from "convex-test";
import { pageIdOf } from "../../lib/papers/paper-ref";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { seedCreditsForTest } from "../billing/billing.test-support";
import { setupScreeningWorkpool } from "../screening/workpool.test-support";
import { personalWorkspaceOf } from "../workspaces/personal";
import { screeningPool } from "../workpool";
import { pauseWorkers } from "../workpool.test-support";
import { OQL_FIELD } from "../../lib/openalex/oql";
import type { SavedSearch } from "../../lib/research/records";
import { toPaper } from "./search";

const search: SavedSearch = {
  id: "local-search", query: "rct... AND tutoring", field: "title_and_abstract", count: 900,
  queryHistoryCount: 1, questionCount: 0, questionText: "", screeningQuestions: [], screeningResponses: [],
  createdAt: "2026-10-01T10:00:00Z", updatedAt: "2026-10-01T10:00:00Z",
  yearRange: [2015, 2024], filterType: "year", isYearRangeEnabled: true, sortBy: "cited_by_count:desc",
};
const shortcuts = [{ shorthand: "rct", expansion: "randomized controlled trial", createdAt: 1 }];

type Request = { url: URL; init?: RequestInit };
let requests: Request[] = [];
/** How many works the search has. */
let total = 900;
/** Answers OpenAlex gives its next requests in place of works. */
let refusals: Response[] = [];
const instances: ReturnType<typeof convexTest>[] = [];
/** OpenAlex's pages of papers wait for this before they answer. */
let held: Promise<void> | undefined;
let releaseHeld: (() => void) | undefined;
/** OpenAlex, answering each page with up to 200 works numbered from the page's start, until the search runs out; a cursor is the next page's number. */
const openAlex = vi.fn(async (input: string | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  if (url.hostname !== "api.openalex.org") throw new Error(`Unexpected request to ${url.hostname}`);
  if (refusals.length) return refusals.shift()!;
  requests.push({ url, init });
  if (url.searchParams.get("per-page") === "200") await held;
  const cursor = url.searchParams.get("cursor");
  const page = cursor === null ? Number(url.searchParams.get("page")) : cursor === "*" ? 1 : Number(cursor);
  const start = (page - 1) * 200;
  const results = Array.from({ length: Math.max(0, Math.min(200, total - start)) }, (_, i) => ({
    id: `https://openalex.org/W${start + i + 1}`,
    display_name: `Paper ${start + i + 1}`,
    publication_year: 2020,
    abstract_inverted_index: { Tutoring: [0], works: [1] },
    authorships: [{ author: { display_name: "Ada Lovelace" } }],
  }));
  return new Response(JSON.stringify({ meta: { count: total, next_cursor: results.length === 200 ? String(page + 1) : null }, results }), { status: 200 });
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  requests = [];
  refusals = [];
  held = undefined;
  releaseHeld = undefined;
  total = 900;
  vi.stubEnv("OPENALEX_API_KEY", "platform-key");
  vi.stubEnv("OPENALEX_CONTACT_EMAIL", "contact@example.test");
  vi.stubGlobal("fetch", openAlex);
  pauseWorkers(screeningPool);
});
afterEach(async () => {
  try {
    releaseHeld?.();
    for (const t of instances.splice(0)) await t.finishInProgressScheduledFunctions();
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

async function setup(saved: SavedSearch = search, ratings: Array<{ paperId: string; rating: number }> = []) {
  const t = convexTest(schema);
  instances.push(t);
  setupScreeningWorkpool(t);
  const person = (clerkId: string) => t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { clerkId, email: `${clerkId}@example.com`, state: "active", createdAt: 1, updatedAt: 1 });
    await seedCreditsForTest(ctx, { userId: id, free: 100_000 });
    return { userId: id, workspaceId: await personalWorkspaceOf(ctx, id) };
  });
  const { userId, workspaceId } = await person("alice");
  const alice = t.withIdentity({ subject: "alice" });
  await alice.mutation(api.research.records.importBatch, { accountId: "alice", searches: [{ search: saved }], shortcuts, ratings });
  /** Opens a screening of a range of a search, as Alice unless someone else is named, and leaves its reading to run. */
  const open = async ({ searchId = saved.id, first, last }: { searchId?: string; first: number; last: number }, by = { userId, workspaceId }) =>
    (await t.mutation(internal.screening.screenings.open, {
      ...by, author: "user", name: "Tutoring", criteria: [{ text: "Is this a trial?", must: true }], rule: { each: 1, settle: "one", blind: "after" },
      sources: [{ set: { kind: "search", searchId }, name: "Tutoring trials", first, last }], people: [by.userId], models: [], saveTo: { kind: "none" },
    })).jobId;
  /** A screening's source as its reading left it, and the papers it took, in the order they came. */
  const read = (jobId: Id<"screeningJobs">) => t.run(async (ctx) => {
    const source = (await ctx.db.query("screeningSources").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique())!;
    const papers = await ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId)).collect();
    return { source, papers, ids: papers.map((paper) => pageIdOf(paper)) };
  });
  /**
   * Runs a screening's reading until its source is read or has failed. The clock moves a step at a time: jumping it to the next timer would wake the
   * watch on a reading that is still at work, and start a new minute of the account's OpenAlex allowance.
   */
  const readOut = async (jobId: Id<"screeningJobs">) => {
    for (let step = 0; step < 2_000; step++) {
      vi.advanceTimersByTime(10);
      await t.finishInProgressScheduledFunctions();
      const { source } = await read(jobId);
      if (source.state === "done" || source.state === "failed") return;
    }
    throw new Error("The source was never read to its end");
  };
  /** Opens a screening of the range and reads it to its end. */
  const screen = async (range: { searchId?: string; first: number; last: number }, by?: { userId: Id<"users">; workspaceId: Id<"workspaces"> }) => {
    const jobId = await open(range, by);
    await readOut(jobId);
    return { jobId, ...(await read(jobId)) };
  };
  return { t, userId, alice, person, open, read, readOut, screen };
}

/** Those for the search's papers: the one that counts the search before it is read asks for a single work. */
const pages = () => requests.filter(({ url }) => url.searchParams.get("per-page") === "200");

describe("a screening of a search on our own index as the active source", () => {
  it("reads our index with its key, keeps the OpenAlex ID where there is one, and stays on our index once it has begun", async () => {
    vi.stubEnv("OPENSCHOLAR_API_URL", "https://search.test");
    vi.stubEnv("OPENSCHOLAR_API_KEY", "own-key");
    const asked: Array<{ url: URL; authorization: string | null }> = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.hostname !== "search.test") throw new Error(`Unexpected request to ${url.hostname}`);
      asked.push({ url, authorization: new Headers(init?.headers).get("authorization") });
      const results = url.searchParams.get("per-page") === "1"
        ? [{ id: "https://openscholar.ai/OS1", ids: {} }]
        : [
            { id: "https://openscholar.ai/OS1", ids: { openalex: "https://openalex.org/W7" }, display_name: "Known to OpenAlex", abstract_inverted_index: { Tutoring: [0] } },
            { id: "https://openscholar.ai/OS2", ids: {}, display_name: "Only in our index", abstract_inverted_index: { Tutoring: [0] } },
          ];
      return new Response(JSON.stringify({ meta: { count: 2, next_cursor: null }, results }), { status: 200 });
    }));
    const { t, screen } = await setup({ ...search, sortBy: "relevance_score:desc" });
    await t.run((ctx) => ctx.db.insert("featureFlags", { key: "search.openscholar", enabled: true, updatedAt: 1 }));

    const { source, papers } = await screen({ first: 1, last: 2 });

    expect(source.snapshot?.request.source).toBe("openscholar");
    for (const request of asked) {
      expect(request.authorization).toBe("Bearer own-key");
      expect(request.url.searchParams.get("api_key")).toBeNull();
    }
    // What decides a paper's ID has to be read back even when the reading asks for fewer fields.
    expect(asked.find(({ url }) => url.searchParams.get("per-page") === "200")?.url.searchParams.get("select")?.split(",")).toContain("ids");
    expect(papers.map((paper) => paper.paperKey).sort()).toEqual(["openalex:W7", "openscholar:OS2"]);
  });
});

describe("a screening of a search for a DOI our index has no paper for", () => {
  it("reads the paper from OpenAlex, as the results page does, and leaves a search by words that finds nothing empty", async () => {
    vi.stubEnv("OPENSCHOLAR_API_URL", "https://search.test");
    const asked: URL[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      asked.push(url);
      const results = url.hostname === "search.test" ? [] : [{ id: "https://openalex.org/W7250719860", display_name: "Thèses du Burundi", abstract_inverted_index: { Kirundi: [0] } }];
      return new Response(JSON.stringify({ meta: { count: results.length, next_cursor: null }, results }), { status: 200 });
    }));
    const { t, screen } = await setup({ ...search, query: "10.71105/dub.2466", isYearRangeEnabled: false, sortBy: "relevance_score:desc" });
    await t.run((ctx) => ctx.db.insert("featureFlags", { key: "search.openscholar", enabled: true, updatedAt: 1 }));

    expect((await screen({ first: 1, last: 1 })).papers.map((paper) => paper.paperKey)).toEqual(["openalex:W7250719860"]);
    expect(asked.map((url) => url.hostname)).toContain("api.openalex.org");
    for (const url of asked) expect(url.searchParams.get("filter")).toContain("doi:https://doi.org/10.71105/dub.2466");

    asked.length = 0;
    const { t: other, screen: words } = await setup({ ...search, query: "kirundi interference", sortBy: "relevance_score:desc" });
    await other.run((ctx) => ctx.db.insert("featureFlags", { key: "search.openscholar", enabled: true, updatedAt: 1 }));
    await words({ first: 1, last: 1 }).catch(() => null);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.map((url) => url.hostname)).not.toContain("api.openalex.org");
  });
});

describe("a screening of a search by what a DOI starts with, or by the days OpenAlex indexed its works", () => {
  it("reads OpenAlex, which alone serves those filters, while our index is the active source", async () => {
    vi.stubEnv("OPENSCHOLAR_API_URL", "https://search.test");
    const { t, screen } = await setup({ ...search, query: "", isYearRangeEnabled: false, sortBy: "relevance_score:desc", doiPrefix: "10.71105/", indexedFrom: "2026-12-08", indexedTo: "2026-12-12" });
    await t.run((ctx) => ctx.db.insert("featureFlags", { key: "search.openscholar", enabled: true, updatedAt: 1 }));

    // `openAlex` above refuses a request to any other host, so the papers it gave are OpenAlex's.
    expect((await screen({ first: 1, last: 3 })).papers).toHaveLength(3);
    expect(requests.length).toBeGreaterThan(0);
    for (const { url } of requests) expect(url.searchParams.get("filter")?.split(",")).toEqual(expect.arrayContaining(["doi_starts_with:10.71105/", "from_created_date:2026-12-08", "to_created_date:2026-12-12"]));
  });
});

describe("a screening of a search only our index has", () => {
  const answering = (asked: URL[]) => vi.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    asked.push(url);
    return new Response(JSON.stringify({ meta: { count: 1, next_cursor: null }, results: [{ id: "https://openalex.org/W7", display_name: "Paper", abstract_inverted_index: { Tutoring: [0] } }] }), { status: 200 });
  });

  it("asks our index the question, or for the similar papers, with nothing else in their place", async () => {
    vi.stubEnv("OPENSCHOLAR_API_URL", "https://search.test");
    const asked: URL[] = [];
    vi.stubGlobal("fetch", answering(asked));
    const { t, screen } = await setup({ ...search, field: "semantic", query: "What helps teachers stay?", sortBy: "relevance_score:desc" });
    await t.run((ctx) => ctx.db.insert("featureFlags", { key: "search.openscholar", enabled: true, updatedAt: 1 }));
    await screen({ first: 1, last: 1 });
    const read = asked.at(-1)!;
    expect(read.searchParams.get("search.semantic")).toBe("What helps teachers stay?");
    expect(read.searchParams.get("search")).toBeNull();
  });

  it("reads a question as words on OpenAlex, and says similar papers need our index", async () => {
    const asked: URL[] = [];
    vi.stubGlobal("fetch", answering(asked));
    const { screen } = await setup({ ...search, field: "semantic", query: "teachers", sortBy: "relevance_score:desc" });
    await screen({ first: 1, last: 1 });
    expect(asked.at(-1)!.searchParams.get("search.semantic")).toBeNull();
    expect(asked.at(-1)!.searchParams.get("filter")).toContain("title_and_abstract.search:teachers");

    const { screen: similar } = await setup({ ...search, query: "", similarTo: ["W1"], sortBy: "relevance_score:desc" });
    expect((await similar({ first: 1, last: 1 })).source).toMatchObject({ state: "failed", failure: expect.stringMatching(/our own index/) });
  });
});

describe("a screening of a saved search, read on the server", () => {
  it("reads the range from the results page's request, a numbered page each, with the key and only the fields it keeps", async () => {
    const { t, open, read, readOut } = await setup({ ...search, sortBy: "relevance_score:desc" });

    const jobId = await open({ first: 150, last: 450 });
    // The screening is there before its papers: nobody waits for OpenAlex to see it.
    expect((await read(jobId)).source).toMatchObject({ state: "waiting", first: 150, last: 450 });
    await readOut(jobId);

    expect(pages().map(({ url }) => Number(url.searchParams.get("page"))).sort()).toEqual([1, 2, 3]);
    for (const { url } of pages()) expect(url.searchParams.get("select")?.split(",")).toEqual(expect.arrayContaining(["id", "abstract_inverted_index", "authorships"]));
    for (const { url } of requests) {
      expect(url.pathname).toBe("/works");
      expect(url.searchParams.get("api_key")).toBe("platform-key");
      expect(url.searchParams.get("sort")).toBe("relevance_score:desc");
      // The account's shortcut is expanded as the results page expands it, and its year range applies.
      expect(url.searchParams.get("filter")).toContain("randomized controlled trial");
      expect(url.searchParams.get("filter")).toContain("from_publication_date:2015-01-01,to_publication_date:2024-12-31");
    }
    const { source, papers, ids } = await read(jobId);
    expect(source).toMatchObject({ state: "done", taken: 301, snapshot: { request: { sort: "relevance_score:desc" } } });
    expect(source.snapshot?.request.filter).toContain("randomized controlled trial");
    expect(ids.slice(0, 3)).toEqual(["W150", "W151", "W152"].map((id) => `https://openalex.org/${id}`));
    expect(papers[0]).toMatchObject({ title: "Paper 150", abstract: "Tutoring works", authors: ["Ada Lovelace"], publicationYear: 2020 });
    // A request to count the search, and one for each page.
    expect((await t.run((ctx) => ctx.db.query("rateLimits").collect())).find((row) => row.name === "openalex-day")?.value).toBe(20_000 - 4);
  });

  it("reads an explicit sort's cursor pages in order from the start, as the results page lists them", async () => {
    const { screen } = await setup();

    const { ids } = await screen({ first: 250, last: 260 });

    expect(pages().map(({ url }) => url.searchParams.get("cursor"))).toEqual(["*", "2"]);
    expect(pages().every(({ url }) => url.searchParams.get("sort") === "cited_by_count:desc" && url.searchParams.get("page") === null)).toBe(true);
    expect(ids[0]).toBe("https://openalex.org/W250");
  });

  it("keeps exactly the range asked for when it runs across cursor pages", async () => {
    const { screen } = await setup();

    const { ids } = await screen({ first: 190, last: 410 });

    expect(pages().map(({ url }) => url.searchParams.get("cursor"))).toEqual(["*", "2", "3"]);
    expect(ids).toEqual(Array.from({ length: 221 }, (_, i) => `https://openalex.org/W${190 + i}`));
  });

  it("filters by the days picked, whatever the server's timezone", async () => {
    const { screen } = await setup({ ...search, sortBy: "relevance_score:desc", filterType: "date", isYearRangeEnabled: false, yearRange: undefined, dateRange: { from: "2024-12-31T23:00:00.000Z", to: "2025-01-30T23:00:00.000Z" } });

    await screen({ first: 1, last: 5 });

    expect(pages()[0]!.url.searchParams.get("filter")).toContain("from_publication_date:2025-01-01,to_publication_date:2025-01-31");
  });

  it("posts an OQL search, and keeps only the papers inside the search's rating filter", async () => {
    const oql: SavedSearch = { ...search, id: "local-oql", query: 'works where title.search has "tutoring"', field: OQL_FIELD, onlyRatedPapers: true, ratingRange: [3, 5] };
    const { screen } = await setup(oql, [
      { paperId: "https://openalex.org/W2", rating: 4 },
      { paperId: "https://openalex.org/W5", rating: 1 },
    ]);

    const { ids } = await screen({ searchId: oql.id, first: 1, last: 10 });

    expect(pages()).toHaveLength(1);
    for (const request of requests) {
      expect(request.url.pathname).toBe("/");
      expect(request.init?.method).toBe("POST");
      expect(JSON.parse(String(request.init?.body)).oql).toContain("tutoring");
    }
    expect(ids).toEqual(["https://openalex.org/W2"]);
  });

  it("asks OpenAlex nothing once the account's allowance is spent", async () => {
    const { alice, screen } = await setup();
    await alice.mutation(api.openalex.limits.spend, { count: 300 });

    expect((await screen({ first: 1, last: 10 })).source.state).toBe("failed");
    expect(requests).toHaveLength(0);
  });

  it("says why OpenAlex won't take a search, and keeps a failing server's answer to itself", async () => {
    const { screen } = await setup();
    const failure = async () => (await screen({ first: 1, last: 10 })).source.failure;

    refusals = [new Response(JSON.stringify({ error: "Invalid query parameters error.", message: "Wildcards (* or ?) do not work inside this quoted phrase." }), { status: 400 })];
    expect(await failure()).toMatch(/Wildcards \(\* or \?\) do not work inside this quoted phrase/);

    // An OQL search's reason is in its validation errors.
    refusals = [new Response(JSON.stringify({ validation: { valid: false, errors: [{ type: "parse_error", message: "expected a condition" }] } }), { status: 400 })];
    expect(await failure()).toMatch(/expected a condition/);

    refusals = [new Response(JSON.stringify({ message: "upstream connect error" }), { status: 503 })];
    expect(await failure()).toMatch(/^(?!.*upstream connect error).*503/s);
  });

  it("names the query when OpenAlex fails on a bracket without its pair", async () => {
    const { screen } = await setup({ ...search, query: "(tutoring OR tutor" });

    refusals = [new Response("<!doctype html><title>500 Internal Server Error</title>", { status: 500 })];
    expect((await screen({ first: 1, last: 10 })).source.failure).toMatch(/brackets/);

    // A bracket inside a quoted phrase isn't one: that failure is the server's, and asking again may work.
    const { screen: quoting } = await setup({ ...search, id: "local-quoted", query: '"phase (one" AND tutoring' });
    refusals = [new Response("<!doctype html><title>500 Internal Server Error</title>", { status: 500 })];
    expect((await quoting({ searchId: "local-quoted", first: 1, last: 10 })).source.failure).toMatch(/^(?!.*brackets).*500/s);
  });

  it("asks again for pages OpenAlex throttles, and gives up on a wait no retry outlasts", async () => {
    const { screen } = await setup({ ...search, sortBy: "relevance_score:desc" });
    const throttled = (wait: string) => new Response(JSON.stringify({ error: "Rate limit exceeded", reason: "broad_boolean_query" }), { status: 429, headers: { "Retry-After": wait } });

    // The count, then two of the pages.
    refusals = [throttled("0"), throttled("0"), throttled("0")];
    expect((await screen({ first: 1, last: 450 })).source).toMatchObject({ state: "done", taken: 450 });

    // The day's budget: OpenAlex says to wait until it resets.
    refusals = [throttled("57776"), throttled("0")];
    expect((await screen({ first: 1, last: 10 })).source).toMatchObject({ state: "failed", failure: expect.stringMatching(/429/) });
    // It wasn't asked again: the answer after it is still waiting.
    expect(refusals).toHaveLength(1);
  });

  it("ends a reading where the search's results end, however far it was asked to go", async () => {
    const { screen } = await setup({ ...search, sortBy: "relevance_score:desc" });

    const { source, ids } = await screen({ first: 801, last: 90_000 });

    expect(source).toMatchObject({ state: "done", total: 900, taken: 100, snapshot: { request: { sort: "relevance_score:desc" } } });
    expect(ids.at(-1)).toBe("https://openalex.org/W900");
    // Only the page that holds the search's last papers was asked for.
    expect(pages().map(({ url }) => url.searchParams.get("page"))).toEqual(["5"]);
    // A range past the search's last paper takes none.
    expect((await screen({ first: 1_001, last: 90_000 })).source).toMatchObject({ state: "done", taken: 0 });
    expect(pages()).toHaveLength(1);
  });

  it("reads a long range, each of its pages once, from the search as it was when the reading began", { tags: ["size"] }, async () => {
    total = 2_500;
    const { screen } = await setup({ ...search, sortBy: "relevance_score:desc" });

    const { source, ids } = await screen({ first: 150, last: 2_400 });
    expect(source).toMatchObject({ first: 150, last: 2_400, taken: 2_251, snapshot: { request: { sort: "relevance_score:desc" } } });
    expect(ids[0]).toBe("https://openalex.org/W150");
    // Each of OpenAlex's pages asked for once, in order: a step a page.
    expect(pages().map(({ url }) => url.searchParams.get("page"))).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1)));
    for (const { url } of pages()) expect(url.searchParams.get("sort")).toBe("relevance_score:desc");
    expect(new Set(ids).size).toBe(2_251);
  });

  it("carries on partway through a cursor page when OpenAlex returns a short one", { tags: ["size"] }, async () => {
    total = 2_500;
    const { screen } = await setup();
    const work = (i: number) => ({ id: `https://openalex.org/W${i}`, display_name: `Paper ${i}`, abstract_inverted_index: { Tutoring: [0] } });

    // The count's answer, then a first page one work short: the step takes the second page's first work, and the next starts after it.
    refusals = [
      new Response(JSON.stringify({ meta: { count: 2_500 }, results: [work(1)] })),
      new Response(JSON.stringify({ meta: { count: 2_500, next_cursor: "2" }, results: Array.from({ length: 199 }, (_, i) => work(i + 1)) })),
    ];
    const { ids } = await screen({ first: 1, last: 2_500 });
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("https://openalex.org/W201");
  });

  it("reads a range past the search's 10,000th paper by cursor throughout, each page once, where OpenAlex has no numbered pages", async () => {
    total = 10_400;
    const { screen } = await setup({ ...search, sortBy: "relevance_score:desc" });

    const { source, ids } = await screen({ first: 9_901, last: 10_100 });

    expect(source).toMatchObject({ state: "done", taken: 200 });
    expect(pages().every(({ url }) => url.searchParams.get("page") === null && url.searchParams.get("cursor") !== null)).toBe(true);
    const cursors = pages().map(({ url }) => url.searchParams.get("cursor"));
    expect(new Set(cursors).size).toBe(cursors.length);
    expect(ids).toEqual(Array.from({ length: 200 }, (_, i) => `https://openalex.org/W${9_901 + i}`));
  });

  it("carries on past a short numbered page, to the search's last paper", { tags: ["size"] }, async () => {
    total = 2_500;
    const { screen } = await setup({ ...search, sortBy: "relevance_score:desc" });
    const work = (i: number) => ({ id: `https://openalex.org/W${i}`, display_name: `Paper ${i}`, abstract_inverted_index: { Tutoring: [0] } });

    // The count's answer, then a first page one work short.
    refusals = [
      new Response(JSON.stringify({ meta: { count: 2_500 }, results: [work(1)] })),
      new Response(JSON.stringify({ meta: { count: 2_500 }, results: Array.from({ length: 199 }, (_, i) => work(i + 1)) })),
    ];
    const { source, ids } = await screen({ first: 1, last: 2_500 });

    expect(source.taken).toBe(2_499);
    expect(ids).toContain("https://openalex.org/W2500");
  });

  it("screens a paper OpenAlex lists on two pages once", async () => {
    const { screen } = await setup();
    const work = (i: number) => ({ id: `https://openalex.org/W${i}`, display_name: `Paper ${i}`, abstract_inverted_index: { Tutoring: [0] } });

    // The count's answer, then two cursor pages that both hold W200.
    refusals = [
      new Response(JSON.stringify({ meta: { count: 600 }, results: [work(1)] })),
      new Response(JSON.stringify({ meta: { count: 600, next_cursor: "2" }, results: Array.from({ length: 200 }, (_, i) => work(i + 1)) })),
      new Response(JSON.stringify({ meta: { count: 600, next_cursor: "3" }, results: Array.from({ length: 200 }, (_, i) => work(i + 200)) })),
    ];
    const { source, ids } = await screen({ first: 1, last: 600 });

    expect(new Set(ids).size).toBe(ids.length);
    expect(source.taken).toBe(ids.length);
  });

  it("holds a paper OpenAlex returns twice in one read once", async () => {
    const { screen } = await setup({ ...search, sortBy: "relevance_score:desc" });
    const work = (i: number) => ({ id: `https://openalex.org/W${i}`, display_name: `Paper ${i}`, abstract_inverted_index: { Tutoring: [0] } });

    // The count's answer, then a page that repeats its first work.
    refusals = [
      new Response(JSON.stringify({ meta: { count: 900 }, results: [work(1)] })),
      new Response(JSON.stringify({ meta: { count: 900 }, results: [work(1), work(2), work(1)] })),
    ];
    const { ids } = await screen({ first: 1, last: 3 });

    expect(ids).toEqual(["https://openalex.org/W1", "https://openalex.org/W2"]);
  });

  it("fails a source, with why, when its papers can't be read", async () => {
    const { screen } = await setup({ ...search, sortBy: "relevance_score:desc" });

    // The search counted, and then OpenAlex fails on its papers.
    refusals = [new Response(JSON.stringify({ meta: { count: 900 }, results: [] })), new Response(JSON.stringify({ message: "upstream connect error" }), { status: 503 })];
    expect((await screen({ first: 1, last: 10 }))).toMatchObject({ source: { state: "failed", failure: expect.stringMatching(/503/) }, papers: [] });
  });

  it("gives no papers to a screening whose person was suspended before they were read", async () => {
    const { t, userId, open, read, readOut } = await setup({ ...search, sortBy: "relevance_score:desc" });

    const jobId = await open({ first: 1, last: 450 });
    await t.run((ctx) => ctx.db.patch("users", userId, { state: "suspended" }));
    await readOut(jobId);

    expect(await read(jobId)).toMatchObject({ source: { state: "failed", failure: expect.stringMatching(/can no longer read it/) }, papers: [] });
    expect(requests).toHaveLength(0);
  });

  it("refuses another account's search", async () => {
    const { person, screen } = await setup();
    const bob = await person("bob");

    expect((await screen({ first: 1, last: 10 }, bob)).source).toMatchObject({ state: "failed" });
    expect(requests).toHaveLength(0);
  });
});

describe("counting OpenAlex requests from an action", () => {
  it("tries again when calls made at once collide on the counter, and gives up on anything else", async () => {
    const { spender } = await import("./search");
    const collision = new Error('Documents read from or written to the "rateLimits" table changed while this mutation was being run and on every subsequent retry.');
    // Two collisions, then it counts: the caller never sees them.
    const runMutation = vi.fn().mockRejectedValueOnce(collision).mockRejectedValueOnce(collision).mockResolvedValueOnce(true);
    const spending = spender({ runMutation } as never, "clerk_1")(3);
    await vi.runAllTimersAsync();
    expect(await spending).toBe(true);
    expect(runMutation).toHaveBeenCalledTimes(3);
    expect(runMutation.mock.calls[2][1]).toEqual({ clerkId: "clerk_1", count: 3 });
    // An allowance that's used up is an answer, not a collision.
    expect(await spender({ runMutation: vi.fn().mockResolvedValue(false) } as never, "clerk_1")(1)).toBe(false);
    // Any other failure is the caller's to hear about, at once.
    const broken = vi.fn().mockRejectedValue(new Error("Authentication required"));
    await expect(spender({ runMutation: broken } as never, "clerk_1")(1)).rejects.toThrow(/Authentication required/);
    expect(broken).toHaveBeenCalledTimes(1);
    // A counter that never frees up fails after a bounded number of tries.
    const stuck = vi.fn().mockRejectedValue(collision);
    const rejected = expect(spender({ runMutation: stuck } as never, "clerk_1")(1)).rejects.toThrow(/changed while this mutation/);
    await vi.runAllTimersAsync();
    await rejected;
    expect(stuck).toHaveBeenCalledTimes(6);
  }, 20_000);

  it("gives a signed-out visitor, counted by their address, the visitor's allowance and an account its own", async () => {
    const t = convexTest(schema);
    const spend = (clerkId: string, count: number) => t.mutation(internal.paperSets.search.spendRequests, { clerkId, count });
    // A visitor's minute holds 120 requests, an account's 300.
    expect(await spend("visitor:3f2a", 120)).toBe(true);
    expect(await spend("visitor:3f2a", 1)).toBe(false);
    expect(await spend("clerk_1", 121)).toBe(true);
  });
});

describe("a paper taken from a search", () => {
  it("lists each author once, where the index lists one for each affiliation", () => {
    const author = (id: string, display_name: string) => ({ author: { id, display_name } });
    const paper = toPaper({ id: "https://openalex.org/W1", title: "A trial", authorships: [author("A1", "A. Pettifor"), author("A2", "Catherine MacPhail"), author("A2", "Catherine MacPhail"), author("A3", "J. Hughes"), author("A3", "J. Hughes")] });
    expect(paper.authors).toEqual(["A. Pettifor", "Catherine MacPhail", "J. Hughes"]);
  });
});

describe("a search result as a paper", () => {
  it("keeps the record our index knows it by, so two records of one OpenAlex work are two records", async () => {
    const { recordOf, toPaper } = await import("./search");
    const [first, second] = [recordOf({ id: "https://openalex.org/W1", openscholar_id: "OS1", title: "A trial" }), recordOf({ id: "https://openalex.org/W1", openscholar_id: "OS2", title: "A trial" })];
    expect(first.paper).toBe(second.paper);
    expect(first.record).not.toBe(second.record);
    // Anything else that takes search results, such as saving them to a library, gets no record it has no place for.
    expect(toPaper({ id: "https://openalex.org/W1", openscholar_id: "OS1", title: "A trial" })).not.toHaveProperty("record");
  });
});
