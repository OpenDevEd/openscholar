import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { waitUpTo } from "./wait-up-to";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("clears the timer and preserves an early error, even when a read throws before returning a promise", async () => {
  const failure = new Error("Unavailable");
  await expect(waitUpTo(1500, () => Promise.reject(failure), [])).rejects.toBe(failure);
  await expect(waitUpTo(1500, () => { throw failure; }, [])).rejects.toBe(failure);
  expect(vi.getTimerCount()).toBe(0);
});

it("returns the fallback at the deadline and lets a slow read finish", async () => {
  const filled = vi.fn();
  const answer = waitUpTo(1500, () => new Promise<string>((resolve) => {
    setTimeout(() => {
      filled();
      resolve("ready");
    }, 1800);
  }), null);
  await vi.advanceTimersByTimeAsync(1500);
  expect(await answer).toBeNull();
  expect(filled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(300);
  expect(filled).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
