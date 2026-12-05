import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Who is signed in: nobody, unless a test says.
let userId: string | null = null;
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId, sessionClaims: { aud: "convex" }, getToken: async () => "token" }) }));
let requestHeaders = new Headers();
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));
// Convex's answer to the app server counting a visitor's requests: true, false, or a call that fails.
const convexCounts = vi.fn<(reference: unknown, args: { secret: string; address: string; count: number }) => Promise<boolean>>();
vi.mock("convex/nextjs", () => ({ fetchMutation: (reference: unknown, args: { secret: string; address: string; count: number }) => convexCounts(reference, args) }));

const { spendOpenAlexRequests, spendWhile } = await import("./spend-requests");
const { OPENALEX_REQUEST_LIMITS } = await import("./request-limiter");

describe("spendOpenAlexRequests for signed-out visitors", () => {
  beforeEach(() => { requestHeaders = new Headers({ "cf-connecting-ip": "203.0.113.7" }); });

  it("never limits a crawler Cloudflare has verified, whose few addresses would spend a visitor's day", async () => {
    requestHeaders.set("x-openscholar-verified-bot", "true");
    expect(await spendOpenAlexRequests(OPENALEX_REQUEST_LIMITS.visitor.perMinute)).toBeNull();
    expect(await spendOpenAlexRequests(OPENALEX_REQUEST_LIMITS.visitor.perMinute)).toBeNull();
  });

  it("still limits anyone else from that address", async () => {
    expect(await spendOpenAlexRequests(OPENALEX_REQUEST_LIMITS.visitor.perMinute)).toBeNull();
    expect(await spendOpenAlexRequests(1)).not.toBeNull();
  });
});

describe("a visitor's requests when the app server can reach Convex", () => {
  beforeEach(() => {
    requestHeaders = new Headers({ "cf-connecting-ip": "203.0.113.9" });
    vi.stubEnv("FREE_QUERIES_SECRET", "shared-secret");
    convexCounts.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("are limited by Convex's count, which every server process shares, not by this process's own", async () => {
    convexCounts.mockResolvedValue(false);
    // This process has counted nothing for the address, and would allow it.
    expect(await spendOpenAlexRequests(1)).not.toBeNull();
    const [, sent] = convexCounts.mock.calls[0];
    expect(sent.count).toBe(1);
    // The address goes hashed with the secret, never as it is.
    expect(sent.address).toMatch(/^[0-9a-f]{64}$/);
    expect(sent.address).not.toContain("203.0.113.9");
  });

  it("are counted in this process when Convex fails, so a search neither waits nor goes uncounted", async () => {
    convexCounts.mockRejectedValue(new Error("Convex is away"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await spendOpenAlexRequests(OPENALEX_REQUEST_LIMITS.visitor.perMinute)).toBeNull();
    expect(await spendOpenAlexRequests(1)).not.toBeNull();
  });
});

describe("a search run while its request is counted", () => {
  beforeEach(() => {
    requestHeaders = new Headers({ "cf-connecting-ip": "203.0.113.20" });
    vi.stubEnv("FREE_QUERIES_SECRET", "shared-secret");
    convexCounts.mockReset();
  });
  afterEach(() => {
    userId = null;
    vi.unstubAllEnvs();
  });

  it("never reaches the source for a visitor Convex finds out of requests", async () => {
    convexCounts.mockResolvedValue(false);
    const search = vi.fn(async () => "results");
    // Several at once, as a script past its limit would send them.
    const answers = await Promise.all([spendWhile(search), spendWhile(search), spendWhile(search)]);
    expect(answers.every((answer) => answer !== "results")).toBe(true);
    expect(search).not.toHaveBeenCalled();
  });

  it("refuses an account for the minute after Convex refused it, even when the search it ran alongside failed", async () => {
    userId = "user_past_its_limit";
    convexCounts.mockResolvedValue(false);
    const search = vi.fn(async () => { throw new Error("the source is down"); });
    await expect(spendWhile(search)).rejects.toThrow("the source is down");
    await spendWhile(search);
    await spendWhile(search);
    // Only the first reached the source, alongside its count.
    expect(search).toHaveBeenCalledTimes(1);
    expect(convexCounts).toHaveBeenCalledTimes(1);
  });
});
