import { Migrations } from "@convex-dev/migrations";
import { v } from "convex/values";
import { components, internal } from "../_generated/api";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { SERVER_MODEL_SLUG } from "../ai/config";
import { internalMutation } from "../lib/functions";
import { defaultStars, shortOf, type Answer } from "../../lib/screening/rules";
import { unglued } from "../../lib/papers/abstract-sections";
import { bookkeepLater } from "../screening/bookkeeping";
import { doiKeyOf, titleKeyOf } from "../screening/checks";
import { jobModel } from "../screening/accounting";
import { moveResultAnswers } from "../screening/drain";
import { NO_RESULTS } from "../screening/settling";

/**
 * Brings the screenings from before a screening had reviewers into that shape (plans/screening-reviewers): the model
 * that ran each becomes its one reviewer, with a vote on every paper it read that holds its answers, and each paper
 * keeps the result it had (`kept`, which the bookkeeping worker reads until someone votes on the paper or asks for
 * its settled papers to be checked again). The result is written and counted here, so settling sees no paper move:
 * nothing is saved to a collection again, and an extraction from it keeps its revision. Its questions become its criteria, with their points and stars, and the
 * set it read its one source. It is finished, as it was, and can be reopened. One still running stops where it got
 * to: the engine that ran it is gone, so the credits held for the rest are let go, its chat no longer docks it, and
 * the papers it hadn't read wait for its model, which reads them once someone reopens it. Safe to run again: a
 * screening that has reviewers is passed over. A screening stays hidden until its last paper is brought over; one left
 * hidden by a step that failed is taken up again by running it once more from the start (`{"reset": true}`).
 *
 *   npx convex run migrations/screeningReviewers:run '{"dryRun": true}'
 *   npx convex run migrations/screeningReviewers:run
 *   npx convex run migrations/screeningReviewers:run '{"reset": true}'   (after a failed step)
 */
const migrations = new Migrations<DataModel>(components.migrations, { internalMutation });

/** Papers one step brings over: each is a vote made and a paper patched. */
const STEP = 100;
/** How long a running screening's hold waits before it is settled, for the spending its last readings recorded to reach it, as its engine waited. */
const SETTLE_AFTER_MS = 30_000;
/** The most chat rows docking one screening: the chat that started it has one. */
const DOCKED = 10;
const KEPT = { included: "include", unclear: "maybe", excluded: "exclude" } as const;
const answerOf = (value: boolean | null): Answer => (value === true ? "yes" : value === false ? "no" : "unclear");

/** A source whose reading the retired engine hadn't finished: it offers Read again, which goes on from where it stopped. */
const cutShort = (read: number) => ({ state: "failed" as const, failure: "Reading this source stopped part way. Read it again to go on from where it stopped.", failureCode: "stopped" as const, read, taken: read });

/** The screening itself: its criteria, its rule, its one reviewer, its source and the look that brought its papers. Its papers follow a step at a time. */
async function bring(ctx: MutationCtx, job: Doc<"screeningJobs">) {
  const rules = new Map(job.scoringConfig.rules.map((rule) => [rule.questionKey, rule]));
  const criteria = job.questions.map(({ key, question }) => {
    const rule = rules.get(key);
    return { key, text: question, short: shortOf(question), must: rule?.required === true, terms: [], points: { yes: rule?.yesPoints ?? 1, no: rule?.noPoints ?? 0, unclear: rule?.nullPoints ?? 0 }, addedAt: job.createdAt };
  });
  const thresholds = [1, 2, 3, 4, 5].map((stars) => job.scoringConfig.starThresholds.find((one) => one.stars === stars)?.minScore);
  const stars = thresholds.every((one): one is number => one !== undefined) ? thresholds : defaultStars(criteria.length);
  const ended = job.completedAt ?? job.updatedAt;
  const model = job.serverModelId ? await ctx.db.get("models", job.serverModelId) : await ctx.db.query("models").withIndex("by_model_id", (q) => q.eq("modelId", SERVER_MODEL_SLUG)).unique();
  // A run cut short is taken up again: what it made is used, and the papers it placed are passed over (`papers`).
  const made = {
    reviewer: (await ctx.db.query("screeningReviewers").withIndex("by_job", (q) => q.eq("jobId", job._id)).first())?._id,
    source: (await ctx.db.query("screeningSources").withIndex("by_job", (q) => q.eq("jobId", job._id)).first()) ?? undefined,
    check: (await ctx.db.query("screeningChecks").withIndex("by_job", (q) => q.eq("jobId", job._id)).first())?._id,
  };
  const reviewerId = made.reviewer ?? (await ctx.db.insert("screeningReviewers", { jobId: job._id, kind: "model", ...(model ? { modelId: model._id } : {}), ...(job.serverEffort ? { effort: job.serverEffort } : {}), addedAt: job.createdAt, addedBy: job.createdBy, dealt: 0 }));
  const sourceId = made.source?._id ?? (job.set
    ? await ctx.db.insert("screeningSources", { jobId: job._id, set: job.set, name: job.label ?? job.name ?? "Papers", ...(job.first === undefined ? {} : { first: job.first }), ...(job.last === undefined ? {} : { last: job.last }), addedAt: job.createdAt, addedBy: job.createdBy, ...(job.reading ? cutShort(job.readPlace?.read ?? 0) : { state: "done" as const, read: job.totalPapers, taken: job.totalPapers }), duplicates: 0, left: 0, total: job.totalPapers, checkedAt: ended })
    : undefined);
  const checkId = made.check ?? (await ctx.db.insert("screeningChecks", { jobId: job._id, at: job.createdAt, by: job.createdBy, state: "done", from: 0, found: job.totalPapers, added: job.totalPapers, beat: ended, endedAt: ended }));
  const partial = job.reading === true || made.source?.failureCode === "stopped";
  // It becomes a screening with reviewers once its last paper is brought over (`papers`): no page, list or extraction reads it half done.
  await ctx.db.patch("screeningJobs", job._id, {
    name: job.name ?? job.label ?? "Screening",
    criteria,
    stars,
    // The model's vote alone settled a paper, and still does. Conflicts, should people join and split, go to whoever ran it.
    rule: { each: 0, settle: "one", resolver: job.createdBy, blind: "after" },
    status: "completed",
    finishedAt: ended,
    activeAt: job.updatedAt,
    reading: undefined,
  });
  // Its hold is settled whatever it came to: one that ended just before its engine went had its settling scheduled there, and a hold settled already is gone.
  if (job.spendHold) await ctx.scheduler.runAfter(0, internal.billing.charge.laterSpent, { chargeId: job.spendHold, attempt: 0, delay: SETTLE_AFTER_MS });
  if (job.status === "processing") {
    // The slots its readings held in the workspace are let go: the engine that would have freed them is gone, and they would hold back every other screening's models.
    const progress = await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", job._id)).unique();
    if (progress?.running) {
      const slots = await ctx.db.query("screeningSlots").withIndex("by_workspace", (q) => q.eq("workspaceId", job.workspaceId)).unique();
      if (slots) await ctx.db.patch("screeningSlots", slots._id, { running: Math.max(0, slots.running - progress.running) });
      await ctx.db.patch("screeningJobProgress", progress._id, { running: 0 });
    }
    for (const row of await ctx.db.query("assistantJobs").withIndex("by_job", (q) => q.eq("jobId", job._id)).take(DOCKED)) await ctx.db.delete("assistantJobs", row._id);
  }
  await ctx.scheduler.runAfter(0, internal.migrations.screeningReviewers.papers, { jobId: job._id, reviewerId, checkId, ...(sourceId ? { sourceId } : {}), cursor: null, place: 0, ...(partial ? { partial: true as const } : {}) });
}

/** A step of a screening's papers: each gets its place, its source and the result it keeps, and the model's vote on it. */
export const papers = internalMutation({
  args: { jobId: v.id("screeningJobs"), reviewerId: v.id("screeningReviewers"), checkId: v.id("screeningChecks"), sourceId: v.optional(v.id("screeningSources")), cursor: v.union(v.string(), v.null()), place: v.number(), /** Its reading was cut short: it holds the papers it took, not the number it asked for. */ partial: v.optional(v.literal(true)) },
  returns: v.null(),
  handler: async (ctx, { jobId, reviewerId, checkId, sourceId, cursor, place, partial }) => {
    const page = await ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId)).paginate({ cursor, numItems: STEP });
    const job = (await ctx.db.get("screeningJobs", jobId))!;
    const counts = { ...NO_RESULTS };
    let made = 0;
    for (const [at, paper] of page.page.entries()) {
      // A step run twice, after a retry, passes over what it brought the first time.
      if (paper.place !== undefined) continue;
      // What it was scored on: the model's answers, with whatever a person or the assistant changed among them.
      // Answers kept only in the screening of the search the job read are taken from there, as of its version.
      const held = paper.counted?.answers ?? paper.answers ? undefined : await jobModel(ctx, job, paper);
      const given = paper.counted?.answers ?? paper.answers ?? held?.answers;
      const confidences = paper.confidences ?? held?.confidences;
      const read = paper.status === "completed" && given !== undefined;
      const kept = paper.outcome && paper.outcome !== "failed" ? KEPT[paper.outcome] : undefined;
      await ctx.db.insert("screeningVotes", {
        jobId,
        resultId: paper._id,
        reviewerId,
        place: place + at,
        status: read ? "cast" : paper.status === "failed" ? "failed" : "waiting",
        ...(read ? { answers: Object.fromEntries(Object.entries(given).map(([key, value]) => [key, answerOf(value)])), ...(confidences ? { confidences } : {}), at: paper.completedAt ?? paper.createdAt } : {}),
        ...(paper.creditsUsed ? { credits: paper.creditsUsed } : {}),
      });
      made++;
      await ctx.db.patch("screeningResults", paper._id, {
        place: place + at,
        checkId,
        ...(sourceId ? { sourceId } : {}),
        ...(kept ? { kept, result: kept } : {}),
        titleKey: titleKeyOf(paper.title, paper.publicationYear),
        // Section headings an index ran into the sentence after them are set apart, as they are for a paper that arrives now.
        ...(paper.abstract && unglued(paper.abstract) !== paper.abstract ? { abstract: unglued(paper.abstract) } : {}),
        ...(doiKeyOf(paper.doi) ? { doiKey: doiKeyOf(paper.doi) } : {}),
        // One still waiting for its engine to read it waits for its model's vote now.
        ...(paper.waitingSince !== undefined || paper.waitingWorkspace !== undefined ? { waitingSince: undefined, waitingWorkspace: undefined } : {}),
      });
      if (kept) counts[kept]++;
      // Answers a reading left on the paper for the search's screening, which the retired engine moved there, reach it now.
      if (paper.pendingAnswers) await moveResultAnswers(ctx, (await ctx.db.get("screeningResults", paper._id))!);
    }
    const progress = await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique();
    if (progress && made) {
      const was = progress.counts ?? NO_RESULTS;
      await ctx.db.patch("screeningJobProgress", progress._id, { counts: { include: was.include + counts.include, maybe: was.maybe + counts.maybe, exclude: was.exclude + counts.exclude, conflict: was.conflict } });
    }
    const reviewer = await ctx.db.get("screeningReviewers", reviewerId);
    if (reviewer && made) await ctx.db.patch("screeningReviewers", reviewerId, { dealt: reviewer.dealt + made });
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.screeningReviewers.papers, { jobId, reviewerId, checkId, ...(sourceId ? { sourceId } : {}), cursor: page.continueCursor, place: place + page.page.length, ...(partial ? { partial } : {}) });
    else {
      // All its papers are brought over: it is a screening with reviewers now. One cut short holds the papers it took, and its source reads on from where it stopped.
      const held = place + page.page.length;
      await ctx.db.patch("screeningJobs", jobId, { shape: 2, ...(partial ? { totalPapers: held } : {}) });
      if (partial && sourceId) await ctx.db.patch("screeningSources", sourceId, { taken: held });
      // Only now are its papers stamped for the bookkeeping worker, which counts their votes: before, the worker passed over a screening it couldn't settle, and dropped the stamps.
      await ctx.scheduler.runAfter(0, internal.migrations.screeningReviewers.stamp, { jobId, cursor: null });
    }
    return null;
  },
});

/** Stamps a brought-over screening's papers for the bookkeeping worker, a step at a time, once it is a screening with reviewers. */
export const stamp = internalMutation({
  args: { jobId: v.id("screeningJobs"), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { jobId, cursor }) => {
    const page = await ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId)).paginate({ cursor, numItems: STEP });
    for (const paper of page.page) await ctx.db.patch("screeningResults", paper._id, { doneAt: ctx.db.vars.commitTs });
    if (page.page.length) await bookkeepLater(ctx);
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.screeningReviewers.stamp, { jobId, cursor: page.continueCursor });
    return null;
  },
});

export const screenings = migrations.define({
  table: "screeningJobs",
  migrateOne: async (ctx, job) => {
    if (job.shape === 2) return;
    await bring(ctx, job);
  },
});

export const run = migrations.runner(internal.migrations.screeningReviewers.screenings);
/** One screening by its ID, for a rehearsal on a single one. */
export const one = internalMutation({
  args: { jobId: v.id("screeningJobs") },
  returns: v.null(),
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get("screeningJobs", jobId);
    if (job && job.shape !== 2) await bring(ctx, job);
    return null;
  },
});
