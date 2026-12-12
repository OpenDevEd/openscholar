import type { Workpool } from "@convex-dev/workpool";

/** Tests of job creation enqueue real work. Keep the workers from consuming
 * the test's model or search responses until teardown cancels their timers. */
export function pauseWorkers(...pools: Workpool[]) {
  const limits = pools.map(({ options }) => options.maxParallelism);
  for (const pool of pools) pool.options.maxParallelism = 0;
  return () => {
    pools.forEach((pool, index) => { pool.options.maxParallelism = limits[index]; });
  };
}
