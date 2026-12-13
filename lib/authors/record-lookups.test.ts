import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OPENALEX_LIMITED, OpenAlexLimitedError } from "@/lib/openalex/limited";
import { readAuthorCard, searchIndexAuthors } from "@/app/actions/author-card";
import { readAuthorRoute } from "./card";
import { readExampleAuthors } from "./example-authors";
import { authorLookups } from "./record-lookups";

vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: null }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/search/active-source", () => ({
  chosenSource: async (source: string) => source ?? "openscholar",
  activeSearchSource: async () => "openscholar",
}));

const { profiles, charge } = vi.hoisted(() => ({
  profiles: vi.fn(async (_query: unknown, { ids }: { ids: string[] }) => ids.includes("OSA2") ? "profile2" : null),
  charge: vi.fn(async (_mutation: unknown, _args: { count: number }) => true),
}));
vi.mock("convex/nextjs", () => ({ fetchQuery: profiles, fetchMutation: charge }));

const index = vi.fn(async (url: URL) => Response.json({
  results: url.searchParams.get("filter") === "openalex:A1"
    ? [{ id: "OSA1", display_name: "One", ids: { openalex: "A1" } }]
    : [],
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPENSCHOLAR_API_URL", "https://index.invalid");
  vi.stubEnv("FREE_QUERIES_SECRET", "test");
  vi.stubGlobal("fetch", index);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("still finds a linked alias after checking the ID in the address", async () => {
  const page = authorLookups();
  expect(await page.linkedProfile(["A1"])).toBeNull();
  expect(await page.linkedProfile(["A1"])).toBeNull();
  expect(await page.linkedProfile(["A1", "OSA1", "OSA2"])).toBe("profile2");
  expect(profiles.mock.calls.map(([, args]) => args.ids)).toEqual([["A1"], ["OSA1", "OSA2"]]);
});

it("doesn't spend another request on empty works when the card already found a pairing", async () => {
  const page = authorLookups();
  await page.pairedRecords("A1");
  expect(await page.unpairedAuthors(["A1"])).toBe(false);
  expect(index).toHaveBeenCalledTimes(1);
  expect(charge).not.toHaveBeenCalled();
});

it("reserves the fallback and only the missing checks, and leaves failed reads retryable", async () => {
  const page = authorLookups();
  await page.pairedRecords("A2");
  index.mockRejectedValueOnce(new Error("unavailable"));
  await expect(page.pairedRecords("A3")).rejects.toThrow("unavailable");
  expect(await page.unpairedAuthors(["A2", "A3", "A3"])).toBe(true);
  expect(await page.unpairedAuthors(["A2"])).toBe(true);
  expect(charge.mock.calls.map(([, args]) => args.count)).toEqual([2, 1]);
  expect(index.mock.calls.map(([url]) => url.searchParams.get("filter"))).toEqual(["openalex:A2", "openalex:A3", "openalex:A3"]);
});

it("checks the allowance before reading an author on a fresh page", async () => {
  charge.mockResolvedValueOnce(false);
  expect(await authorLookups().unpairedAuthors(["A1"])).toEqual(OPENALEX_LIMITED);
  expect(index).not.toHaveBeenCalled();
});

const split = [
  { id: "OSA1", display_name: "One", ids: { openalex: "A1" }, works_count: 2, cited_by_count: 3, orcid: "123" },
  { id: "OSA2", display_name: "Two", ids: { openalex: "A1" }, works_count: 7, cited_by_count: 4, topics: [{ id: "T1", display_name: "Water", count: 6 }] },
];

function selected(url: URL, records: typeof split) {
  const fields = url.searchParams.get("select")?.split(",");
  return records.map((record) => Object.fromEntries(Object.entries(record).filter(([key]) => !fields || fields.includes(key))));
}

it("opens an explicitly linked profile without using the visitor's allowance", async () => {
  expect(await readAuthorRoute("OSA2")).toEqual({ redirect: "/authors/profile2" });
  expect(charge).not.toHaveBeenCalled();
  expect(index).not.toHaveBeenCalled();
});

it("keeps the request limit in front of an unlinked author lookup", async () => {
  charge.mockResolvedValueOnce(false);
  await expect(readAuthorRoute("OSA1")).rejects.toBeInstanceOf(OpenAlexLimitedError);
  expect(index).not.toHaveBeenCalled();
});

it("redirects an unclaimed index entry to its OpenAlex author", async () => {
  index.mockResolvedValueOnce(Response.json(split[0]));
  expect(await readAuthorRoute("OSA1")).toEqual({ redirect: "/authors/A1" });
  expect(index).toHaveBeenCalledTimes(2);
});

it("keeps an unpaired index entry on its own page and a missing author on the not-found path", async () => {
  index.mockResolvedValueOnce(Response.json({ id: "OSA1", display_name: "One", ids: {} }));
  expect(await readAuthorRoute("OSA1")).toMatchObject({ card: { id: "OSA1", name: "One", paired: null } });
  index.mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect(await readAuthorRoute("OSA3")).toBeNull();
  expect(index).toHaveBeenCalledTimes(2);
});

it("checks split IDs for a linked profile before redirecting, and still aggregates the full card on request", async () => {
  for (const read of ["address", "card"]) {
    index.mockImplementationOnce(async (url) => Response.json(selected(url, split)[0]));
    index.mockImplementationOnce(async (url) => Response.json({ results: selected(url, split) }));
    if (read === "address") {
      expect(await readAuthorRoute("OSA1")).toEqual({ redirect: "/authors/profile2" });
      expect(index.mock.calls[1][0].searchParams.get("select")?.split(",")).not.toContain("topics");
    } else {
      expect(await readAuthorCard("OSA1", "openscholar")).toMatchObject({
        name: "Two", works: 9, citations: 7, orcid: "123", profileId: "profile2", topics: [{ id: "T1", name: "Water", papers: 6 }],
      });
    }
  }
});

it("combines counts by name or pasted ID without a profile or topic lookup", async () => {
  for (const text of ["Two", "A1"]) {
    index.mockImplementationOnce(async (url) => Response.json({ results: selected(url, split), meta: { count: 2 } }));
    expect(await searchIndexAuthors(text, 1, "openscholar")).toMatchObject({
      authors: [{ id: "A1", name: "Two", works: 9, citations: 7, largest: text === "Two" ? 7 : 9 }], more: false,
    });
  }
  expect(profiles).not.toHaveBeenCalled();
  for (const [url] of index.mock.calls) expect(url.searchParams.get("select")?.split(",")).not.toContain("topics");
});

it("keeps the OpenAlex card's counts and finds a profile by an alias without reading its topics", async () => {
  const record = { ...split[0], id: "A1" };
  index.mockImplementationOnce(async (url) => Response.json(selected(url, [record])[0]));
  index.mockImplementationOnce(async (url) => Response.json({ results: selected(url, split) }));
  expect(await readAuthorCard("A1", "openalex")).toMatchObject({
    name: "One", works: 2, citations: 3, profileId: "profile2", records: ["A1", "OSA1", "OSA2"],
  });
  expect(index.mock.calls[1][0].searchParams.get("select")?.split(",")).not.toContain("topics");
});

it.each(["complete", "truncated", "failed"])("shows only exact example matches when the combined lookup is %s", async (outcome) => {
  const records = split.map((row) => ({ ...row, ids: { openalex: "A5015565298" } }));
  index.mockResolvedValueOnce(outcome === "failed" ? new Response(null, { status: 400 }) : Response.json({
    meta: { count: 3 },
    results: outcome === "truncated" ? records.slice(0, 1) : [...records, split[0]],
  }));
  if (outcome !== "complete") index.mockImplementationOnce(async () => Response.json({ results: records }));
  expect(await readExampleAuthors()).toMatchObject([{ id: "A5015565298", name: "Esther Duflo", works: 9, citations: 7 }]);
  expect(index).toHaveBeenCalledTimes(outcome === "complete" ? 1 : 6);
});
