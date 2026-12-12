import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OPENALEX_LIMITED } from "@/lib/openalex/limited";
import { authorLookups } from "./record-lookups";

vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: null }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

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
