import { describe, expect, it, vi } from "vitest";
import { passAttempts, PassNotEarned, withPass } from "@/lib/visitor-pass";

const challenged = () => new Response("<html>challenge</html>", { status: 403, headers: { "cf-mitigated": "challenge" } });
const answered = () => new Response("ok");

describe("a request Cloudflare challenges", () => {
  it("goes again once the browser has earned its pass", async () => {
    const plain = vi.fn().mockResolvedValueOnce(challenged()).mockResolvedValueOnce(answered());
    const earn = vi.fn().mockResolvedValue(undefined);
    const response = await withPass(plain, earn)("/results", { method: "POST", body: "[]" });
    expect(await response.text()).toBe("ok");
    expect(plain.mock.calls).toEqual([["/results", { method: "POST", body: "[]" }], ["/results", { method: "POST", body: "[]" }]]);
    expect(earn).toHaveBeenCalledTimes(1);
  });

  it("is sent twice at most, so a pass Cloudflare doesn't take never loops", async () => {
    const plain = vi.fn().mockImplementation(async () => challenged());
    const earn = vi.fn().mockResolvedValue(undefined);
    const response = await withPass(plain, earn)("/results", { method: "POST" });
    expect(response.status).toBe(403);
    expect(plain).toHaveBeenCalledTimes(2);
  });

  it("fails as PassNotEarned when the pass can't be earned, and isn't sent again", async () => {
    const plain = vi.fn().mockImplementation(async () => challenged());
    await expect(withPass(plain, () => Promise.reject(new Error("no")))("/results", { method: "POST" })).rejects.toBeInstanceOf(PassNotEarned);
    expect(plain).toHaveBeenCalledTimes(1);
  });

  it("waits with the others challenged at the same time for one pass", async () => {
    let cleared = false;
    const plain = vi.fn().mockImplementation(async () => (cleared ? answered() : challenged()));
    const earn = vi.fn().mockImplementation(async () => { cleared = true; });
    const fetched = withPass(plain, earn);
    const responses = await Promise.all([fetched("/a", { method: "POST" }), fetched("/b", { method: "POST" })]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(earn).toHaveBeenCalledTimes(1);
  });

  it("takes the outcome of an attempt that ended while it was on its way", async () => {
    // The second request left before the first one's attempt ended, and its challenge comes back after.
    let release = () => {};
    const late = new Promise<void>((resolve) => { release = resolve; });
    const plain = vi.fn().mockImplementation(async (address: string) => {
      if (address === "/late" && plain.mock.calls.filter(([sent]) => sent === "/late").length === 1) await late;
      return challenged();
    });
    const earn = vi.fn().mockRejectedValue(new Error("sent away"));
    const fetched = withPass(plain, earn);
    const slow = fetched("/late", { method: "POST" });
    slow.catch(() => {});
    await expect(fetched("/first", { method: "POST" })).rejects.toBeInstanceOf(PassNotEarned);
    release();
    await expect(slow).rejects.toBeInstanceOf(PassNotEarned);
    expect(earn).toHaveBeenCalledTimes(1);
    // One that leaves afterwards asks again.
    await expect(fetched("/after", { method: "POST" })).rejects.toBeInstanceOf(PassNotEarned);
    expect(earn).toHaveBeenCalledTimes(2);
  });

  it("reports each challenged request, its retry going out, and what the retry got back", async () => {
    let cleared = false;
    const plain = vi.fn().mockImplementation(async (address: string) => (cleared ? (address === "/b" ? challenged() : answered()) : challenged()));
    const report = vi.fn();
    const fetched = withPass(plain, async () => { cleared = true; }, report);
    await Promise.all([fetched("/a", { method: "POST" }), fetched("/b", { method: "POST" })]);
    const outcomes = report.mock.calls.map(([event, { request, asks, status, challenged_again }]) => [event, request, asks ?? status ?? null, challenged_again ?? null]);
    expect(outcomes).toEqual(expect.arrayContaining([
      ["pass_challenged", 1, true, null], ["pass_challenged", 2, false, null],
      ["pass_retry_sent", 1, null, null], ["pass_retry_sent", 2, null, null],
      ["pass_retried", 1, 200, false], ["pass_retried", 2, 403, true],
    ]));
    expect(outcomes).toHaveLength(6);
    report.mockClear();
    await expect(withPass(vi.fn().mockImplementation(async () => challenged()), () => Promise.reject(new Error("no")), report)("/c", { method: "POST" })).rejects.toBeInstanceOf(PassNotEarned);
    expect(report.mock.calls.map(([event]) => event)).toEqual(["pass_challenged"]);
  });

  it("is left alone when it can't be sent twice", async () => {
    const plain = vi.fn().mockImplementation(async () => challenged());
    const earn = vi.fn();
    const response = await withPass(plain, earn)(new Request("https://example.com/results", { method: "POST", body: "[]" }));
    expect(response.status).toBe(403);
    expect(earn).not.toHaveBeenCalled();
  });
});

it("a request Cloudflare answers is passed through untouched", async () => {
  const plain = vi.fn().mockResolvedValue(answered());
  const earn = vi.fn();
  const response = await withPass(plain, earn)("/results");
  expect(await response.text()).toBe("ok");
  expect(plain).toHaveBeenCalledTimes(1);
  expect(earn).not.toHaveBeenCalled();
});

describe("an attempt begun as the page loads", () => {
  /** An `earn` whose early attempt ends when the test says, and whose attempt in sight earns the pass at once. */
  const attempts = () => {
    let end: (earned: boolean) => void = () => {};
    const earn = vi.fn().mockImplementation((early: boolean) =>
      early ? new Promise<void>((resolve, reject) => { end = (earned) => (earned ? resolve() : reject(new Error("wants a click"))); }) : Promise.resolve());
    return { earn, end: (earned: boolean) => end(earned), pass: passAttempts(earn) };
  };

  it("is the one a request challenged meanwhile waits for", async () => {
    const { earn, end, pass } = attempts();
    pass.start();
    const waiting = pass.whenChallenged();
    end(true);
    await waiting;
    expect(earn.mock.calls).toEqual([[true]]);
  });

  it("gives way to a check in sight when it doesn't earn the pass", async () => {
    const { earn, end, pass } = attempts();
    pass.start();
    const waiting = pass.whenChallenged();
    end(false);
    await waiting;
    expect(earn.mock.calls).toEqual([[true], [false]]);
  });

  it("isn't counted once it has ended: a request challenged after it asks afresh", async () => {
    const { earn, end, pass } = attempts();
    pass.start();
    end(true);
    await Promise.resolve();
    await Promise.resolve();
    await pass.whenChallenged();
    expect(earn.mock.calls).toEqual([[true], [false]]);
  });

  it("doesn't begin once a challenged request has asked", async () => {
    const { earn, pass } = attempts();
    await pass.whenChallenged();
    pass.start();
    expect(earn.mock.calls).toEqual([[false]]);
  });
});
