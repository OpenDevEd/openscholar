import type { convexTest } from "convex-test";
import { afterEach, beforeEach, vi } from "vitest";

// Start before the first write. A worker already scheduled on a real timer
// can't be advanced by runAllTimers when a test waits for its counts.
export function runWorkersOnTestClock() {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });
}

// Large fixtures can queue thousands of batches. Keep a limit so a worker
// that never settles fails the test.
export function finishWorkers(t: ReturnType<typeof convexTest>) {
  return t.finishAllScheduledFunctions(vi.runAllTimers, 10_000);
}
