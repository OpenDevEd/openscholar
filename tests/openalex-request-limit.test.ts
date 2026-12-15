// OpenAlex search stops at the per-visitor limit, with a result the page shows as "too many requests" (#355).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OPENALEX_REQUEST_LIMITS } from "@/lib/openalex/request-limiter";
import { DEFAULT_FILTERS } from "@/lib/utils";

const { works, caller } = vi.hoisted(() => ({
  works: vi.fn(async () => ({ ok: true, data: { results: [], meta: { count: 0 } } })),
  caller: { userId: null as string | null, address: "203.0.113.7" },
}));
vi.mock("@/lib/search/active-source", () => ({ chosenSource: async () => "openalex", activeSearchSource: async () => "openalex" }));
vi.mock("@/lib/openalex", () => ({ fetchNumberedWorks: works }));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: caller.userId }) }));
// Each request has passed Clerk's proxy, which marks it so auth() reads it (lib/auth/server.ts).
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "cf-connecting-ip": caller.address, "x-clerk-auth-status": "signed-in" }) }));

const filters = DEFAULT_FILTERS as never;

describe("OpenAlex search limits", () => {
  beforeEach(() => {
    vi.resetModules();
    works.mockClear();
  });

  it("refuses a signed-out visitor past their minute's searches without asking OpenAlex", async () => {
    const { getSearchResults } = await import("@/app/actions/openalex");
    const burst = OPENALEX_REQUEST_LIMITS.visitor.perMinute;
    for (let i = 0; i < burst; i++) expect(await getSearchResults("tutoring", filters)).toMatchObject({ ok: true });
    expect(await getSearchResults("tutoring", filters)).toMatchObject({ ok: false, status: 429 });
    expect(works).toHaveBeenCalledTimes(burst);

    // Another visitor, and a signed-in account, still search.
    caller.address = "198.51.100.4";
    expect(await getSearchResults("tutoring", filters)).toMatchObject({ ok: true });
    caller.userId = "user_signed_in";
    expect(await getSearchResults("tutoring", filters)).toMatchObject({ ok: true });
  });

  // An account's search runs while it's counted (spendWhile), so past its limit the limit still takes the results' place.
  it("answers a signed-in account past its minute's searches with the limit, not results", async () => {
    caller.userId = "user_busy";
    // The limiter refills as time passes, so the clock stands still: a slow machine mustn't earn the 301st search.
    vi.useFakeTimers({ toFake: ["Date"] });
    const { getSearchResults } = await import("@/app/actions/openalex");
    const burst = OPENALEX_REQUEST_LIMITS.account.perMinute;
    for (let i = 0; i < burst; i++) expect(await getSearchResults("tutoring", filters)).toMatchObject({ ok: true });
    expect(await getSearchResults("tutoring", filters)).toMatchObject({ ok: false, status: 429 });
    // Once refused, it's refused before asking: the source isn't reached again within the minute.
    const asked = works.mock.calls.length;
    expect(await getSearchResults("tutoring", filters)).toMatchObject({ ok: false, status: 429 });
    expect(works).toHaveBeenCalledTimes(asked);
    vi.useRealTimers();
  });
});
