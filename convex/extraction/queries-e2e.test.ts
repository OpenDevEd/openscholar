import { convexTest } from "convex-test";
import { describe, test, expect } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { seedFullJobGraph, SEED_IDENTITY } from "./tests/seed";
import { recomputePaperListProjection } from "./listProjection";

/**
 * Safety net SN-3 (P3 plan): drive every public query once against a
 * fully-seeded job graph and assert the headline field. Unlike SN-1 (routing
 * only), this suite verifies the query plumbs through `resolveOwnedJob` →
 * DB reads → response shaping correctly. If the barrel split silently sends
 * a caller to the wrong handler, the headline assertion goes red.
 *
 * Covers: getJobShell, getJobDetails, listJobResults,
 * subscribeToJobProgress.
 */

async function seedAndAuth() {
  const t = convexTest(schema);
  const ids = await seedFullJobGraph(t);
  const FLAG_KEYS = ["extraction.enabled"] as const;
  await t.run(async (ctx) => {
    for (const key of FLAG_KEYS) {
      await ctx.db.insert("featureFlags", {
        key,
        enabled: true,
        description: `${key} (test)`,
        updatedAt: Date.now(),
      });
    }
  });
  // Seeded rows, given the list projection their writes keep.
  await t.run(async (ctx) => {
    const papers = await ctx.db.query("extractionPapers").withIndex("by_job", (q) => q.eq("jobId", ids.jobId)).take(100);
    for (const paper of papers) await recomputePaperListProjection(ctx, paper._id);
  });
  const auth = t.withIdentity(SEED_IDENTITY);
  return { t, auth, ids };
}

describe("SN-3 public queries resolve against a seeded job graph", () => {
  test("a finished job opens with its counts and a running one keeps its live progress read", async () => {
    const { t, auth, ids } = await seedAndAuth();
    const res = await auth.query(api.extraction.queries.getJobShell, {
      jobId: ids.jobId,
    });
    expect(res.status).toBe("ok");
    if (res.status !== "ok") throw new Error("unreachable");
    expect(res.job.name).toBe("Test Job");
    expect("questions" in res).toBe(false);
    expect("papers" in res).toBe(false);
    expect(res.progress).toEqual({ totalPapers: 1, processedPapers: 1, failedPapers: 0 });

    await t.run((ctx) => ctx.db.patch("extractionJobs", ids.jobId, { status: "extracting" }));
    const running = await auth.query(api.extraction.queries.getJobShell, { jobId: ids.jobId });
    expect(running.status).toBe("ok");
    expect(running).not.toHaveProperty("progress");
  });

  test("getJobShell answers no_access to an address's ID that is no extraction's, instead of failing", async () => {
    const { auth, ids } = await seedAndAuth();
    for (const jobId of ["abc", ids.jobId.slice(0, -2)]) {
      expect(await auth.query(api.extraction.queries.getJobShell, { jobId })).toEqual({ status: "no_access" });
    }
  });

  test("getJobDetails returns job questions without result-page paper rows", async () => {
    const { auth, ids } = await seedAndAuth();
    const res = await auth.query(api.extraction.queries.getJobDetails, {
      jobId: ids.jobId,
    });
    expect(res.status).toBe("ok");
    if (res.status !== "ok") throw new Error("unreachable");
    expect(res.job.name).toBe("Test Job");
    expect(res.questions).toHaveLength(1);
    expect("papers" in res).toBe(false);
    expect("progress" in res).toBe(false);
  });

  test("the assistant reads a job's questions for its owner, and nobody else's", async () => {
    const { t, ids } = await seedAndAuth();
    const res = await t.query(internal.extraction.queries.getJobDetailsForAssistant, { userId: ids.userId, jobId: ids.jobId } as never);
    expect(res).toMatchObject({ status: "ok", job: { name: "Test Job" }, questions: [{ key: expect.any(String), question: expect.any(String) }] });
    const stranger = await t.run((ctx) => ctx.db.insert("users", { clerkId: "clerk_stranger", email: "stranger@test.com", state: "active", createdAt: 1, updatedAt: 1 }));
    expect(await t.query(internal.extraction.queries.getJobDetailsForAssistant, { userId: stranger, jobId: ids.jobId } as never)).toMatchObject({ status: "no_access" });
  });

  test("listJobResults reaches handler", async () => {
    const { auth, ids } = await seedAndAuth();
    const res = await auth.query(api.extraction.queries.listJobResults, {
      jobId: ids.jobId,
      paginationOpts: { cursor: null, numItems: 200 },
      filters: {
        searchQuery: "",
        confidenceRange: [0, 100],
        statusFilters: [],
        questionFilters: [],
      },
      sortBy: "default",
    });
    expect(res.isDone).toBe(true);
  });

  test("subscribeToJobProgress returns ok with seeded totals", async () => {
    const { auth, ids } = await seedAndAuth();
    const res = await auth.query(
      api.extraction.queries.subscribeToJobProgress,
      { jobId: ids.jobId }
    );
    expect(res.status).toBe("ok");
    if (res.status !== "ok") throw new Error("unreachable");
    expect(res.job.name).toBe("Test Job");
    expect(res.totalPapers).toBe(1);
  });

});
