import { preloadedQueryResult } from "convex/nextjs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const flagsFor = (enabled: boolean) => Response.json({ status: "success", value: { page: [{ key: "search.openscholar", enabled }], isDone: true, continueCursor: "" } });

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("shares a flag read with search, retries a failed refresh and keeps the catalog separate", async () => {
  const { publicCatalog, publicFlags } = await import("./public-settings");
  const { activeSearchSource } = await import("./search/active-source");
  let enabled = true;
  let flagsRead = 0;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { path } = JSON.parse(String(init.body));
    if (path === "billing/catalog:get") return Response.json({ status: "success", value: { plans: [], features: [] } });
    if (path !== "featureFlags/queries:list") throw new Error(path);
    if (++flagsRead === 2) throw new Error("offline");
    return flagsFor(enabled);
  });
  const [flags, source, catalog] = await Promise.all([publicFlags(), activeSearchSource(), publicCatalog()]);
  expect(preloadedQueryResult(flags).page[0]?.enabled).toBe(true);
  expect(source).toBe("openscholar");
  expect(preloadedQueryResult(catalog)).toEqual({ plans: [], features: [] });
  expect(flagsRead).toBe(1);

  enabled = false;
  vi.advanceTimersByTime(1_000);
  await expect(publicFlags()).rejects.toThrow("offline");
  expect(preloadedQueryResult(await publicFlags()).page[0]?.enabled).toBe(false);
  expect(await activeSearchSource()).toBe("openalex");
  expect(flagsRead).toBe(3);
});

it("lets search use a recent answer while a page waits, and ignores a late failure after another refresh", async () => {
  const { publicFlags } = await import("./public-settings");
  const { activeSearchSource } = await import("./search/active-source");
  const slow = Promise.withResolvers<Response>();
  const read = vi.fn().mockResolvedValueOnce(flagsFor(true)).mockReturnValueOnce(slow.promise).mockResolvedValueOnce(flagsFor(false));
  vi.stubGlobal("fetch", read);
  expect(await activeSearchSource()).toBe("openscholar");
  vi.advanceTimersByTime(1_000);
  const earlier = publicFlags();
  expect(await activeSearchSource()).toBe("openscholar");
  vi.advanceTimersByTime(1_000);
  expect(preloadedQueryResult(await publicFlags()).page[0]?.enabled).toBe(false);
  slow.reject(new Error("late failure"));
  await expect(earlier).rejects.toThrow("late failure");
  expect(await activeSearchSource()).toBe("openalex");
  expect(read).toHaveBeenCalledTimes(3);
});

it("keeps the last known search source if Convex fails after the search window expires", async () => {
  const { activeSearchSource } = await import("./search/active-source");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const read = vi.fn().mockResolvedValueOnce(flagsFor(true)).mockRejectedValueOnce(new Error("offline"));
  vi.stubGlobal("fetch", read);
  expect(await activeSearchSource()).toBe("openscholar");
  vi.advanceTimersByTime(10_000);
  expect(await activeSearchSource()).toBe("openscholar");
  expect(read).toHaveBeenCalledTimes(2);
});
