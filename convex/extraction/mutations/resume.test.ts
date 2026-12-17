/**
 * Plan-06 — resumeExtraction public mutation behavior tests.
 *
 * Covers: restore-from-pausedFromStatus, credit pre-flight on
 * creditsExhausted, idempotent no-op on non-paused, ownership + mode
 * guards. Full end-to-end coverage is exercised by queue worker tests
 * and the resume requeue integration below.
 */

import { convexTest } from "convex-test";
import { describe, it, expect, vi } from "vitest";
import { api, internal } from "../../_generated/api";
import schema from "../../schema";
import type { Id } from "../../_generated/dataModel";
import {
  seedCreditsForTest,
} from "../../billing/billing.test-support";
import { extractionPaperCredits } from "../../../lib/pricing";
import { setupExtractionPaperWorkpool } from "../queue/workpool.test-support";
import { rowFromBucketItem } from "../jobSources";
import { installFakeAutumn } from "../../billing/billing.test-support";
import { paperOf } from "../../lib/paperRef.test-support";

/** The price of the model the jobs are stamped with: GPT-6 Luna's. */
const PRICE = { input: 0.1, output: 0.5 };

const CLERK = "clerk_resume_owner";
const OWNER_IDENTITY = {
  subject: CLERK,
  tokenIdentifier: `${CLERK}|test`,
};

async function seedUserAndCredits(
  t: ReturnType<typeof convexTest>,
  opts: { paid?: number; free?: number } = {},
): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      
      clerkId: CLERK,
      email: "resume@test.com",
      state: "active" as const,
      createdAt: now,
      updatedAt: now,
    });
    await seedCreditsForTest(ctx, {
      userId,
      free: opts.free ?? 0,
      paid: opts.paid ?? 100_000,
      now,
    });
    // Carrying a job on asks extraction's master switch, like starting one.
    await ctx.db.insert("featureFlags", { key: "extraction.enabled", enabled: true, updatedAt: now });
    return userId;
  });
}

type ResumeSeedOpts = {
  jobStatus:
    | "paused"
    | "creditsExhausted"
    | "extracting"
    | "completed"
    | "failed"
    | "cancelled";
  pausedFromStatus?:
    | "pending"
    | "downloading_pdfs"
    | "indexing"
    | "extracting";
  usePdfs?: boolean;
  /** How many questions the job asks; the creditsExhausted pre-flight
   *  checks the balance covers one paper's worth. */
  questions?: number;
  runEpoch?: number;
};

async function seedJob(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
  opts: ResumeSeedOpts,
): Promise<Id<"extractionJobs">> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const serverModelId = await ctx.db.insert("models", { modelId: "test/extraction", name: "Extraction model", provider: "test", inputPricePerMillion: PRICE.input, outputPricePerMillion: PRICE.output, costMarkup: 1.3, isServed: true, sortOrder: 1, supportedParameters: ["structured_outputs"], syncedAt: 1, createdAt: 1, updatedAt: 1 });
    const jobId = await ctx.db.insert("extractionJobs", {
      userId,
      serverModelId,
      name: "Resume Test Job",
      sourceType: "history" as const,
      status: opts.jobStatus,
      totalPapers: 10,
      runEpoch: opts.runEpoch ?? 1,
      usePdfs: opts.usePdfs ?? false,
      pausedFromStatus: opts.pausedFromStatus,
      pausedAt: opts.jobStatus === "paused" ? now : undefined,
      createdAt: now,
      updatedAt: now,
    });

    for (let i = 0; i < (opts.questions ?? 0); i++) {
      await ctx.db.insert("extractionQuestions", {
        jobId,
        key: `q_${i}`,
        question: `Q ${i}?`,
        type: "string" as const,
        order: i,
        createdAt: now,
      });
    }

    return jobId;
  });
}

describe("resumeExtraction — happy paths", () => {
  it("resumes 'paused' back to the captured pausedFromStatus", async () => {
    const t = convexTest(schema);
    const userId = await seedUserAndCredits(t);
    const jobId = await seedJob(t, userId, {
      jobStatus: "paused",
      pausedFromStatus: "downloading_pdfs",
    });
    const auth = t.withIdentity(OWNER_IDENTITY);

    const result = await auth.mutation(
      api.extraction.mutations.resume.resumeExtraction,
      { jobId },
    );
    // Pausing it again is its undo (#342).
    expect(result).toEqual({ resumed: true, undo: { path: "extraction/mutations/pause:pauseExtraction", args: { jobId } } });

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.status).toBe("downloading_pdfs");
    expect(job?.pausedAt).toBeUndefined();
    expect(job?.pausedFromStatus).toBeUndefined();
    expect(job?.error).toBeUndefined();
    expect(job?.runEpoch).toBe(2);
  });

  it("falls back to 'extracting' when pausedFromStatus is missing", async () => {
    const t = convexTest(schema);
    const userId = await seedUserAndCredits(t);
    const jobId = await seedJob(t, userId, {
      jobStatus: "paused",
      // pausedFromStatus intentionally unset (legacy row simulation)
    });
    const auth = t.withIdentity(OWNER_IDENTITY);

    const result = await auth.mutation(
      api.extraction.mutations.resume.resumeExtraction,
      { jobId },
    );
    expect(result.resumed).toBe(true);

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.status).toBe("extracting");
    expect(job?.runEpoch).toBe(2);
  });

  it("carries a job that stopped at the credits it was allowed on without that figure, so it isn't stopped by it again", async () => {
    const t = convexTest(schema);
    setupExtractionPaperWorkpool(t);
    const userId = await seedUserAndCredits(t, { paid: 100_000 });
    const jobId = await seedJob(t, userId, { jobStatus: "creditsExhausted", usePdfs: false, questions: 5 });
    await t.run((ctx) => ctx.db.patch(jobId, { spendHold: "extraction-job:1", spendCap: 50 }));

    await t.withIdentity(OWNER_IDENTITY).mutation(api.extraction.mutations.resume.resumeExtraction, { jobId });

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job).toMatchObject({ status: "extracting" });
    expect(job?.spendCap).toBeUndefined();
    expect(job?.spendHold).toBeUndefined();
  });

  it("makes a job wait to be carried on while the hold it was approved with is still being settled", async () => {
    const t = convexTest(schema);
    setupExtractionPaperWorkpool(t);
    const userId = await seedUserAndCredits(t, { paid: 100_000 });
    const jobId = await seedJob(t, userId, { jobStatus: "creditsExhausted", usePdfs: false, questions: 5 });
    await t.run((ctx) => ctx.db.patch(jobId, { spendHold: "extraction-job:1", spendCap: 50 }));
    // The hold still has the credits the job's next papers would hold, and its last papers are being recorded under it.
    await t.mutation(internal.billing.charge.hold, { userId, chargeId: "extraction-job:1", credits: 50, expiresAt: Date.now() + 86_400_000, spend: true });
    const resume = () => t.withIdentity(OWNER_IDENTITY).mutation(api.extraction.mutations.resume.resumeExtraction, { jobId });

    await expect(resume()).rejects.toThrow(/still being settled/);
    expect(await t.run((ctx) => ctx.db.get(jobId))).toMatchObject({ status: "creditsExhausted", spendCap: 50 });

    // Settled, the hold is gone, and the job carries on by its papers' own holds.
    await t.run(async (ctx) => {
      for (const held of await ctx.db.query("billingHolds").collect()) await ctx.db.delete(held._id);
    });
    await resume();
    expect(await t.run((ctx) => ctx.db.get(jobId))).toMatchObject({ status: "extracting" });
  });

  it("resumes 'creditsExhausted' to 'extracting' when balance covers the estimate", async () => {
    const t = convexTest(schema);
    setupExtractionPaperWorkpool(t);
    const userId = await seedUserAndCredits(t, { paid: 100_000 });
    const jobId = await seedJob(t, userId, {
      jobStatus: "creditsExhausted",
      usePdfs: false,
      questions: 5,
    });
    const auth = t.withIdentity(OWNER_IDENTITY);

    const result = await auth.mutation(
      api.extraction.mutations.resume.resumeExtraction,
      { jobId },
    );
    expect(result.resumed).toBe(true);

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.status).toBe("extracting");
    expect(job?.runEpoch).toBe(2);
  });

  it("requeues non-terminal papers through the paper queue", async () => {
    const t = convexTest(schema);
    setupExtractionPaperWorkpool(t);
    const userId = await seedUserAndCredits(t);
    const jobId = await seedJob(t, userId, {
      jobStatus: "paused",
      pausedFromStatus: "extracting",
      runEpoch: 3,
    });
    const paperId = await t.run(async (ctx) => {
      return await ctx.db.insert("extractionPapers", {
        jobId,
        ...paperOf("oa:resume_queue"),
        title: "Resume Queue Paper",
        status: "pending" as const,
        processable: true,
      });
    });
    const auth = t.withIdentity(OWNER_IDENTITY);

    await auth.mutation(api.extraction.mutations.resume.resumeExtraction, {
      jobId,
    });

    await t.run(async (ctx) => {
      const job = await ctx.db.get(jobId);
      const queueRows = await ctx.db
        .query("extractionPaperQueue")
        .withIndex("by_paper_and_epoch_and_kind", (q) =>
          q.eq("paperId", paperId).eq("runEpoch", 4).eq("kind", "initial"),
        )
        .collect();
      const scheduledFunctions = await ctx.db.system
        .query("_scheduled_functions")
        .collect();

      expect(job?.status).toBe("extracting");
      expect(job?.runEpoch).toBe(4);
      expect(queueRows).toHaveLength(1);
      expect(queueRows[0].status).toBe("leased");
      expect(queueRows[0].workId).toBeDefined();
      expect(
        scheduledFunctions.some((sf) =>
          sf.name.includes("setupExtractionQueueJob"),
        ),
      ).toBe(false);
    });
  });
});

describe("resumeExtraction — credit pre-flight (creditsExhausted path)", () => {
  it("throws INSUFFICIENT_CREDITS when the balance cannot cover the next paper", async () => {
    const t = convexTest(schema);
    // A credit short of the next paper's five questions on the job's model.
    const userId = await seedUserAndCredits(t, { paid: 0, free: extractionPaperCredits({ model: PRICE }, Array.from({ length: 5 }, () => ({ type: "string" })), false) - 1 });
    const jobId = await seedJob(t, userId, {
      jobStatus: "creditsExhausted",
      usePdfs: false,
      questions: 5,
    });
    const auth = t.withIdentity(OWNER_IDENTITY);

    await expect(
      auth.mutation(api.extraction.mutations.resume.resumeExtraction, {
        jobId,
      }),
    ).rejects.toThrow(/INSUFFICIENT_CREDITS|credits/i);

    // State unchanged.
    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.status).toBe("creditsExhausted");
  });

  it("counts PDF indexing in the next paper's cost", async () => {
    const t = convexTest(schema);
    const userId = await seedUserAndCredits(t, { paid: 0, free: 0 });
    const jobId = await seedJob(t, userId, {
      jobStatus: "creditsExhausted",
      usePdfs: true,
    });
    const auth = t.withIdentity(OWNER_IDENTITY);

    await expect(
      auth.mutation(api.extraction.mutations.resume.resumeExtraction, {
        jobId,
      }),
    ).rejects.toThrow(/INSUFFICIENT_CREDITS|credits/i);
  });

  it("ignores balance on user-paused jobs (pause is not a credit state)", async () => {
    const t = convexTest(schema);
    const userId = await seedUserAndCredits(t, { paid: 0, free: 0 });
    const jobId = await seedJob(t, userId, {
      jobStatus: "paused",
      pausedFromStatus: "extracting",
    });
    const auth = t.withIdentity(OWNER_IDENTITY);

    const result = await auth.mutation(
      api.extraction.mutations.resume.resumeExtraction,
      { jobId },
    );
    expect(result.resumed).toBe(true);
  });
});

describe("resumeExtraction — idempotency + refusals", () => {
  it("returns resumed:false with reason 'not_paused' on an already-running job", async () => {
    const t = convexTest(schema);
    const userId = await seedUserAndCredits(t);
    const jobId = await seedJob(t, userId, { jobStatus: "extracting" });
    const auth = t.withIdentity(OWNER_IDENTITY);

    const result = await auth.mutation(
      api.extraction.mutations.resume.resumeExtraction,
      { jobId },
    );
    expect(result).toEqual({ resumed: false, reason: "not_paused" });
  });

  it("double-resume is a no-op — second call returns not_paused", async () => {
    const t = convexTest(schema);
    const userId = await seedUserAndCredits(t);
    const jobId = await seedJob(t, userId, {
      jobStatus: "paused",
      pausedFromStatus: "indexing",
    });
    const auth = t.withIdentity(OWNER_IDENTITY);

    const first = await auth.mutation(
      api.extraction.mutations.resume.resumeExtraction,
      { jobId },
    );
    expect(first.resumed).toBe(true);

    const second = await auth.mutation(
      api.extraction.mutations.resume.resumeExtraction,
      { jobId },
    );
    expect(second).toEqual({ resumed: false, reason: "not_paused" });
  });

  it.each(["completed", "failed", "cancelled"] as const)(
    "returns not_paused on terminal status '%s'",
    async (status) => {
      const t = convexTest(schema);
      const userId = await seedUserAndCredits(t);
      const jobId = await seedJob(t, userId, { jobStatus: status });
      const auth = t.withIdentity(OWNER_IDENTITY);
      const result = await auth.mutation(
        api.extraction.mutations.resume.resumeExtraction,
        { jobId },
      );
      expect(result).toEqual({ resumed: false, reason: "not_paused" });
    },
  );
});

describe("resumeExtraction — auth + mode guards", () => {
  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema);
    const userId = await seedUserAndCredits(t);
    const jobId = await seedJob(t, userId, {
      jobStatus: "paused",
      pausedFromStatus: "extracting",
    });
    await expect(
      t.mutation(api.extraction.mutations.resume.resumeExtraction, { jobId }),
    ).rejects.toThrow();
  });

  it("rejects foreign users with NOT_FOUND shape", async () => {
    const t = convexTest(schema);
    const userId = await seedUserAndCredits(t);
    const jobId = await seedJob(t, userId, {
      jobStatus: "paused",
      pausedFromStatus: "extracting",
    });
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("users", {
        clerkId: "clerk_resume_other",
        email: "other@test.com",
        state: "active" as const,
        createdAt: now,
        updatedAt: now,
      });
    });
    const foreign = t.withIdentity({
      subject: "clerk_resume_other",
      tokenIdentifier: "clerk_resume_other|test",
    });
    await expect(
      foreign.mutation(api.extraction.mutations.resume.resumeExtraction, {
        jobId,
      }),
    ).rejects.toThrow(/NOT_FOUND|not found/i);
  });
});

describe("resumeExtraction — nothing left to run", () => {
  it("finishes a job whose papers all finished before the pause took effect", async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema);
      setupExtractionPaperWorkpool(t);
      const userId = await seedUserAndCredits(t);
      const jobId = await seedJob(t, userId, { jobStatus: "paused", pausedFromStatus: "extracting" });
      await t.run(async (ctx) => {
        await ctx.db.patch(jobId, { totalPapers: 2 });
        for (const [i, status] of (["completed", "failed"] as const).entries()) {
          await ctx.db.insert("extractionPapers", { jobId, ...paperOf(`oa:done${i}`), title: `Done ${i}`, status, processable: true });
        }
      });

      await t.withIdentity(OWNER_IDENTITY).mutation(api.extraction.mutations.resume.resumeExtraction, { jobId });
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      expect((await t.run((ctx) => ctx.db.get(jobId)))?.status).toBe("completed");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("resumeExtraction — from the chat", () => {
  it("holds the credits the person allowed, counting the papers its setup had still to read", async () => {
    const t = convexTest(schema);
    setupExtractionPaperWorkpool(t);
    installFakeAutumn();
    try {
      const userId = await seedUserAndCredits(t);
      const jobId = await seedJob(t, userId, { jobStatus: "paused", pausedFromStatus: "pending", questions: 1 });
      // Paused while its setup read its one source, a search of 40 papers, it had saved none of them yet.
      await t.run(async (ctx) => {
        await ctx.db.patch("extractionJobs", jobId, { totalPapers: 0, setup: { position: 0, read: 0, papers: 0, processable: 0 } });
        await ctx.db.insert("extractionJobSources", rowFromBucketItem(jobId, 0, { source: "history", bucketKey: "search", sourceRefId: "search-1", title: "tutor", authors: [], searchFilters: { limit: 40 } }));
      });
      const { workspaceId } = (await t.run((ctx) => ctx.db.get("extractionJobs", jobId)))!;
      const resume = (allowed: { approved?: boolean; approvedCredits?: number }) => t.action(internal.extraction.start.resumeForAssistant, { userId, workspaceId, jobId, ...allowed });

      // Unasked, it doesn't run; allowed a credit, it would hold past it. The page's resume, from a chat, won't spend what it doesn't hold.
      await expect(resume({})).rejects.toThrow(/say first/);
      await expect(resume({ approved: true, approvedCredits: 1 })).rejects.toThrow(/more than the 1 approved/);
      await expect(t.mutation(internal.extraction.mutations.resume.resumeExtractionForAssistant, { userId, workspaceId, jobId })).rejects.toThrow(/extraction\/start:resume/);
      expect((await t.run((ctx) => ctx.db.get("extractionJobs", jobId)))!.status).toBe("paused");
      expect(await resume({ approved: true, approvedCredits: 50_000 })).toMatchObject({ resumed: true });
      expect(await t.run((ctx) => ctx.db.get("extractionJobs", jobId))).toMatchObject({ spendCap: 50_000, spendHold: expect.stringMatching(/^extraction-job:/) });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("resumes, as Undo of a pause, one the person pressed it for, as its page would", async () => {
    const t = convexTest(schema);
    setupExtractionPaperWorkpool(t);
    const userId = await seedUserAndCredits(t);
    const jobId = await seedJob(t, userId, { jobStatus: "paused", pausedFromStatus: "extracting", questions: 1 });
    const { workspaceId } = (await t.run((ctx) => ctx.db.get("extractionJobs", jobId)))!;
    expect(await t.mutation(internal.extraction.mutations.resume.resumeExtractionForAssistant, { userId, workspaceId, jobId, approved: true })).toMatchObject({ resumed: true });
  });

  it("counts a resume made through a connection as the connection's, not the assistant's", async () => {
    vi.stubEnv("POSTHOG_KEY", "phc_test");
    try {
      const t = convexTest(schema);
      setupExtractionPaperWorkpool(t);
      const userId = await seedUserAndCredits(t);
      const jobId = await seedJob(t, userId, { jobStatus: "paused", pausedFromStatus: "extracting", questions: 1 });
      const { workspaceId } = (await t.run((ctx) => ctx.db.get("extractionJobs", jobId)))!;
      const accessCall = await t.run(async (ctx) => {
        const grant = await ctx.db.insert("accessGrants", { owner: userId, name: "Lab assistant", permissions: ["extract"], workspaces: [workspaceId!], month: "", requests: 1, used: 0 });
        return await ctx.db.insert("accessCalls", { operation: "extraction/mutations/resume:resumeExtraction", grant, workspace: workspaceId });
      });
      expect(await t.mutation(internal.extraction.mutations.resume.resumeExtractionForAssistant, { userId, workspaceId, jobId, approved: true, accessCall })).toMatchObject({ resumed: true });

      const sent = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((job) => job.name === "lib/analytics:capture").flatMap((job) => (job.args[0] as { events: Array<{ event: string; properties: string }> }).events));
      expect(sent.filter((one) => one.event === "extraction_job_resumed").map((one) => JSON.parse(one.properties))).toEqual([expect.objectContaining({ item_id: jobId, via_assistant: false, via_connection: true })]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
