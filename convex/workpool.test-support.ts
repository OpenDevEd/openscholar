import type { Workpool } from "@convex-dev/workpool";
import { onTestFinished } from "vitest";

/** Tests of job creation enqueue real work. Keep the workers from consuming
 * the test's model or search responses until teardown cancels their timers. */
export function pauseWorkers(...pools: Workpool[]) {
  const limits = pools.map(({ options }) => options.maxParallelism);
  // A failed afterEach skips the cleanup returned from beforeEach.
  onTestFinished(() => {
    pools.forEach((pool, index) => { pool.options.maxParallelism = limits[index]; });
  });
  for (const pool of pools) pool.options.maxParallelism = 0;
}
