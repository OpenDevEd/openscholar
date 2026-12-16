import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Who is signed in: nobody, unless a test says.
let userId: string | null = null;
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId, sessionClaims: { aud: "convex" }, getToken: async () => "token" }) }));
let requestHeaders = new Headers();
// Each request has passed Clerk's proxy, which marks it so auth() reads it (lib/auth/server.ts).
vi.mock("next/headers", () => ({ headers: async () => new Headers([...requestHeaders, ["x-clerk-auth-status", "signed-in"]]) }));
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
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("releases the count timer as soon as Convex answers, including a refusal", async () => {
    vi.useFakeTimers();
    convexCounts.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await spendOpenAlexRequests()).toBeNull();
    expect(await spendOpenAlexRequests()).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("counts locally after two seconds and handles a late Convex failure", async () => {
    vi.useFakeTimers();
    requestHeaders.set("cf-connecting-ip", "203.0.113.42");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    let fail!: (reason: Error) => void;
    convexCounts.mockReturnValueOnce(new Promise<boolean>((_, reject) => { fail = reject; }));
    const answer = vi.fn();
    const request = spendOpenAlexRequests(OPENALEX_REQUEST_LIMITS.visitor.perMinute).then(answer);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(answer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await request;
    expect(answer).toHaveBeenCalledWith(null);
    const error = new Error("Late count");
    fail(error);
    await vi.advanceTimersByTimeAsync(0);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("count requests"), error);
    convexCounts.mockRejectedValueOnce(new Error("Offline"));
    expect(await spendOpenAlexRequests()).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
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
