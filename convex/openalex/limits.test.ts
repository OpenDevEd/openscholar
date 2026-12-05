import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { OPENALEX_REQUEST_LIMITS } from "../../lib/openalex/request-limiter";

const { perMinute, perDay } = OPENALEX_REQUEST_LIMITS.account;
const MINUTE = 60_000;

afterEach(() => {
  vi.useRealTimers();
});

describe("an account's OpenAlex requests, counted in Convex", () => {
  it("refuses a burst past the minute without counting it, and keeps accounts apart", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 9, 2, 6) });
    const t = convexTest(schema);
    const ada = t.withIdentity({ subject: "clerk_ada" });
    const grace = t.withIdentity({ subject: "clerk_grace" });

    expect(await ada.mutation(api.openalex.limits.spend, { count: perMinute - 50 })).toBe(true);
    expect(await ada.mutation(api.openalex.limits.spend, { count: 100 })).toBe(false);
    expect(await ada.mutation(api.openalex.limits.spend, { count: 50 })).toBe(true);
    expect(await grace.mutation(api.openalex.limits.spend, { count: perMinute })).toBe(true);
  });

  it("stops at the day's total even as minutes refill, until midnight UTC", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 9, 2, 0, 1) });
    const t = convexTest(schema);
    const ada = t.withIdentity({ subject: "clerk_ada" });
    const fullMinutes = Math.floor(perDay / perMinute);

    for (let minute = 0; minute < fullMinutes; minute++) {
      expect(await ada.mutation(api.openalex.limits.spend, { count: perMinute })).toBe(true);
      vi.advanceTimersByTime(MINUTE);
    }
    const left = perDay - fullMinutes * perMinute;
    expect(await ada.mutation(api.openalex.limits.spend, { count: left + 1 })).toBe(false);
    expect(await ada.mutation(api.openalex.limits.spend, { count: left })).toBe(true);
    expect(await ada.mutation(api.openalex.limits.spend, { count: 1 })).toBe(false);

    vi.setSystemTime(Date.UTC(2026, 9, 3, 0, 0, 1));
    expect(await ada.mutation(api.openalex.limits.spend, { count: 1 })).toBe(true);
  });

  it("refuses a caller who isn't signed in", async () => {
    const t = convexTest(schema);
    await expect(t.mutation(api.openalex.limits.spend, { count: 1 })).rejects.toMatchObject({ data: { code: "UNAUTHENTICATED" } });
  });
});

describe("a signed-out visitor's OpenAlex requests, counted in Convex", () => {
  const SECRET = "the-app-servers-secret";
  const visitor = OPENALEX_REQUEST_LIMITS.visitor;

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives each address the visitor's smaller minute, whichever server process asks", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 5, 6) });
    vi.stubEnv("FREE_QUERIES_SECRET", SECRET);
    const t = convexTest(schema);
    const spend = (address: string, count: number) => t.mutation(api.openalex.limits.spendAsVisitor, { secret: SECRET, address, count });
    expect(await spend("address-one", visitor.perMinute)).toBe(true);
    // A second process asking for the same address finds the minute already spent.
    expect(await spend("address-one", 1)).toBe(false);
    expect(await spend("address-two", visitor.perMinute)).toBe(true);
    vi.advanceTimersByTime(MINUTE);
    expect(await spend("address-one", 1)).toBe(true);
  });

  it("refuses a caller without the app server's secret", async () => {
    vi.stubEnv("FREE_QUERIES_SECRET", SECRET);
    const t = convexTest(schema);
    await expect(t.mutation(api.openalex.limits.spendAsVisitor, { secret: "a guess", address: "address-one", count: 1 })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  });
});
