/**
 * A person's votes in a screening with reviewers (plans/screening-reviewers): their vote on a paper, and the
 * decision of whoever settles its conflicts. Each writes its own row and stamps the paper for the bookkeeping
 * worker, which alone works out where the paper stands (./settling.ts).
 */
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { captureForLater, doerOf } from "../lib/analyticsEvents";
import { createError } from "../lib/errors";
import { sharedMutation, type Calling } from "../lib/userActions";
import { givenReason, NAMED_REASONS, NO_REASON, type Answer } from "../../lib/screening/rules";
import { requireReviewer, standingOn } from "./access";
import { bookkeepLater } from "./bookkeeping";
import { countDealt, personRow, votesOf } from "./dealing";
import { answerValidator, decisionValidator, SCREENING_TEXT, voteAnswersValidator } from "./validators";

/** A paper of a screening, by its ID there. */
async function paperOf(ctx: Pick<MutationCtx, "db">, jobId: Id<"screeningJobs">, resultId: Id<"screeningResults">) {
  const paper = await ctx.db.get("screeningResults", resultId);
  if (paper?.jobId !== jobId) throw createError("NOT_FOUND", "Paper not found");
  // A paper whose source was taken out is in the screening no more: nobody votes on it or settles it.
  if (paper.withdrawn) throw createError("CONFLICT", "This paper left the screening with its source.");
  return paper;
}

/** Stamps a paper a person voted on or settled, for the bookkeeping worker: their vote or decision lets go of a result held through a change of settings. Answers given to a vote already cast only have it scored again: the vote is the one counted, and holds nothing open. */
const stamp = (ctx: MutationCtx, resultId: Id<"screeningResults">, release = true) => ctx.db.patch("screeningResults", resultId, { doneAt: ctx.db.vars.commitTs, ...(release ? { reopen: "vote" as const } : {}) });

/** A reason to exclude is one of the screening's criteria, or one of the others. Undo puts back a vote as it was cast, by a criterion taken off since too. */
function requireReason(job: Doc<"screeningJobs">, reason: string | undefined, undoing: boolean) {
  const criteria = [...(job.criteria ?? []), ...(undoing ? (job.retiredCriteria ?? []) : [])];
  if (reason !== undefined && !criteria.some((criterion) => criterion.key === reason) && !(NAMED_REASONS as readonly string[]).includes(reason)) throw createError("VALIDATION_ERROR", "Pick one of the reasons listed.");
}

const voteArgs = { jobId: v.id("screeningJobs"), paperId: v.id("screeningResults"), decision: v.union(decisionValidator, v.null()), answers: v.optional(voteAnswersValidator), reason: v.optional(v.string()), note: v.optional(v.string()), /** A vote on a selection: cast only where the place still waits for one, never over a vote cast since. */ onlyWaiting: v.optional(v.boolean()), /** A vote taken back by Undo or Take back: only while it is still the one cast at that moment, never one changed since. */ onlyAt: v.optional(v.number()), /** One answer given to a vote already cast, or taken back (null): it changes that answer of the vote as it stands now, and nothing else, so another tab's answer to another criterion stays. It is not a new vote, and a vote asked for again is still asked for. */ answered: v.optional(v.object({ key: v.string(), answer: v.union(answerValidator, v.null()) })) };

/** One person's vote on one paper, or their vote taken back. The paper is stamped: whoever calls wakes the worker once for all it cast. */
async function cast(ctx: MutationCtx, { job, reviewer }: { job: Doc<"screeningJobs">; reviewer: Doc<"screeningReviewers"> }, { paperId, decision, answers, reason, note, onlyWaiting, onlyAt, answered }: { paperId: Id<"screeningResults">; onlyWaiting?: boolean; onlyAt?: number; answered?: { key: string; answer: Answer | null }; decision: "include" | "maybe" | "exclude" | null; answers?: Record<string, Answer>; reason?: string; note?: string }) {
  const jobId = job._id;
  const paper = await paperOf(ctx, jobId, paperId);
  // An answer joining a vote keeps its reason, even one whose criterion was taken off since: only a vote cast names one.
  if (!answered) requireReason(job, reason, onlyAt !== undefined);
  if ((note?.length ?? 0) > SCREENING_TEXT.voteNote) throw createError("VALIDATION_ERROR", "That note is too long.");
  const mine = (await votesOf(ctx, paperId)).find((vote) => vote.reviewerId === reviewer._id);
  if (onlyWaiting && mine?.status !== "waiting") return false;
  if (onlyAt !== undefined && (mine?.status !== "cast" || (mine.edited ?? mine.at) !== onlyAt)) return false;
  // An answer to a vote taken back meanwhile, in another tab, casts nothing.
  if (answered && mine?.status !== "cast") return false;
  if (decision === null) {
    // Taken back: the place is theirs again to vote from. One with no vote to take back changes nothing.
    if (mine?.status !== "cast") return false;
    await ctx.db.patch("screeningVotes", mine._id, { status: "waiting", decision: undefined, answers: undefined, reason: undefined, note: undefined, at: undefined, edited: undefined, flagged: undefined });
    return void (await stamp(ctx, paperId));
  }
  // Undo puts back the answers as they were, to criteria taken off since too.
  const known = new Set([...(job.criteria ?? []), ...(onlyAt !== undefined ? (job.retiredCriteria ?? []) : [])].map((criterion) => criterion.key));
  // A criterion given as the reason to exclude is one the voter says is not met, so its answer is No wherever the vote was cast from.
  const given = { ...Object.fromEntries(Object.entries(answers ?? {}).filter(([key]) => known.has(key))), ...(decision === "exclude" && reason && known.has(reason) ? { [reason]: "no" as const } : {}) };
  // An answer joining a vote already cast changes only that answer, on the answers the vote holds now (those to criteria taken off since stay): it stays
  // the vote it was, whatever another tab saved meanwhile, cast when it was, which "first vote decides" reads, and asked for again if it was. An exclusion
  // that rested on that criterion failing now rests on what the answers say, and one that had no reason takes the must-have its answers now fail.
  const kept = answered && known.has(answered.key) ? mine : undefined;
  if (answered && !kept) return false;
  const keptAnswers = kept ? (({ [answered!.key]: _old, ...rest }) => (answered!.answer ? { ...rest, [answered!.key]: answered!.answer } : rest))({ ...(kept.answers as Record<string, Answer> | undefined) }) : given;
  const keptReason = kept?.decision === "exclude" ? ((kept.reason === answered!.key && answered!.answer !== "no") || (kept.reason === NO_REASON && answered!.answer === "no") ? (givenReason(job.criteria ?? [], keptAnswers, kept.note ?? "") ?? NO_REASON) : kept.reason) : undefined;
  const vote = kept
    ? { status: "cast" as const, decision: kept.decision!, answers: keptAnswers, reason: keptReason, note: kept.note, at: kept.at ?? Date.now(), edited: Date.now(), flagged: kept.flagged }
    : { status: "cast" as const, decision, answers: given, reason: decision === "exclude" ? reason : undefined, note: note?.trim() || undefined, at: Date.now(), edited: undefined, flagged: undefined };
  if (mine) await ctx.db.patch("screeningVotes", mine._id, vote);
  else {
    // A reviewer who votes on a paper that wasn't given to them is on it from then on.
    await ctx.db.insert("screeningVotes", { ...personRow(job, paper, reviewer), ...vote });
    await countDealt(ctx, new Map([[reviewer._id, 1]]));
  }
  await stamp(ctx, paperId, !kept);
  return vote.edited ?? vote.at;
}

/**
 * Counts votes a call cast, or took back, in analytics: how many, which way, on a selection or one paper, and
 * whether they came with a note or answers to the criteria, or put back what an Undo named (`onlyAt`). An answer given
 * to a vote already cast is a vote changed.
 */
async function countVotes(ctx: MutationCtx, actor: Calling, job: Doc<"screeningJobs">, { decision, answers, note, answered, onlyAt }: { decision: "include" | "maybe" | "exclude" | null; answers?: unknown; note?: string; answered?: unknown; onlyAt?: number }, count: number, selection = false) {
  const event = answered ? "screening_vote_answer_changed" : decision ? "screening_vote_cast" : "screening_vote_taken_back";
  await captureForLater(ctx, doerOf(actor, job.workspaceId), event, { item_id: job._id, count, selection, undo: onlyAt !== undefined, ...(decision && !answered ? { vote_result: decision, with_note: Boolean(note?.trim()), with_answers: Boolean(answers && Object.keys(answers).length) } : {}) });
}

/**
 * Casts the person's own vote on one paper of a screening they review: include, maybe or exclude, with a reason on
 * exclude (a criterion's key, `duplicate` or `other`), their answers to its criteria if they gave any, and a note.
 * `decision: null` takes their vote back.
 */
export const { browser: vote, delegated: voteForAccess } = sharedMutation({
  connection: {
    path: "screening/voting:vote",
    description:
      "Casts the person's own vote on one paper of a screening they review: `decision` \"include\", \"maybe\" or \"exclude\", with a `reason` on exclude (a criterion's key, \"duplicate\" or \"other\"), their `answers` to the criteria by key (\"yes\", \"no\" or \"unclear\") and a `note`. `decision: null` takes their vote back. " +
      "It is recorded as that person's judgement, which the other reviewers and the rule that settles the paper read: vote only as they would, on their instruction. Returns when the vote was cast, which `onlyAt` on a later call names to take back exactly that vote.",
    outsideEffect: true,
  },
  args: voteArgs,
  // When the vote it cast was cast, for an Undo to name (`onlyAt`); null where it took a vote back or changed nothing.
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, actor, args) => {
    const voter = await requireReviewer(ctx, actor, args.jobId);
    const at = await cast(ctx, voter, { ...args, answers: args.answers as Record<string, Answer> | undefined });
    await bookkeepLater(ctx);
    if (at !== false) await countVotes(ctx, actor, voter.job, args, 1);
    // The moment the vote stands stamped with, which an Undo names, or the moment one was taken back; null where nothing changed.
    return at === false ? null : (at ?? Date.now());
  },
});

/** The most papers one call votes on together. */
export const VOTE_MANY = 100;

/**
 * Casts the person's own vote on a selection of a screening's papers, the same vote on each, up to 100 at a time:
 * only on the papers that still wait for it, never over a vote cast since. `decision: null` with `onlyAt` takes back
 * the votes a selection cast at that moment, where each is still that vote. Returns the papers it changed, and the
 * moment its votes were cast.
 */
export const { browser: voteMany, delegated: voteManyForAccess } = sharedMutation({
  connection: {
    path: "screening/voting:voteMany",
    description:
      "Casts the person's own vote on up to 100 of a screening's papers, the same vote on each, and only on papers that still wait for their vote: never over a vote cast since. `decision: null` with `onlyAt` takes back the votes a call cast at that moment, where each is still that vote. Returns the papers it changed and the moment its votes were cast.",
    outsideEffect: true,
  },
  args: { jobId: v.id("screeningJobs"), paperIds: v.array(v.id("screeningResults")), decision: v.union(decisionValidator, v.null()), reason: v.optional(v.string()), note: v.optional(v.string()), onlyAt: v.optional(v.number()) },
  returns: v.object({ changed: v.array(v.id("screeningResults")), at: v.number() }),
  handler: async (ctx, actor, { jobId, paperIds, decision, onlyAt, ...same }) => {
    if (paperIds.length > VOTE_MANY) throw createError("VALIDATION_ERROR", `Vote on up to ${VOTE_MANY} papers at a time.`);
    if (decision === null && onlyAt === undefined) throw createError("VALIDATION_ERROR", "Say which votes to take back.");
    const voter = await requireReviewer(ctx, actor, jobId);
    const changed: Id<"screeningResults">[] = [];
    // A paper of the selection that left with its source is passed over: the others are voted on.
    for (const paperId of new Set(paperIds)) {
      if ((await ctx.db.get("screeningResults", paperId))?.withdrawn) continue;
      if ((await cast(ctx, voter, { ...same, paperId, decision, ...(decision === null ? { onlyAt } : { onlyWaiting: true }) })) !== false) changed.push(paperId);
    }
    await bookkeepLater(ctx);
    if (changed.length) await countVotes(ctx, actor, voter.job, { decision, onlyAt, ...same }, changed.length, true);
    // Every vote one call casts carries the same moment (a mutation's clock stands still), which its Undo names.
    return { changed, at: Date.now() };
  },
});

/**
 * Settles one paper of a screening, for the person its rule names to settle conflicts: their decision stands
 * whatever its votes say, with a reason on exclude and a note. `decision: null` takes it back, and the paper stands
 * where its votes put it.
 */
export const { browser: resolve, delegated: resolveForAccess } = sharedMutation({
  connection: {
    path: "screening/voting:resolve",
    description:
      "Settles one paper of a screening, for the person its rule names to settle conflicts: their decision stands whatever the votes say, with a `reason` on exclude and a `note`. `decision: null` takes it back, and the paper stands where its votes put it. Returns when it was settled, which `onlyAt` names to take back exactly that settlement.",
    outsideEffect: true,
  },
  args: { jobId: v.id("screeningJobs"), paperId: v.id("screeningResults"), decision: v.union(decisionValidator, v.null()), reason: v.optional(v.string()), note: v.optional(v.string()), /** A settlement taken back by Undo: only while it is still the one made at that moment. */ onlyAt: v.optional(v.number()) },
  // When the settlement was made, for an Undo to name; null where nothing changed.
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, actor, { jobId, paperId, decision, reason, note, onlyAt }) => {
    const standing = await standingOn(ctx, actor, jobId);
    if (!standing || standing.job.shape !== 2) throw createError("SCREENING_JOB_NOT_FOUND", "Screening not found");
    const { job } = standing;
    if (job.rule?.resolver !== actor.userId) throw createError("FORBIDDEN", "Only whoever settles this screening's conflicts decides a paper for everyone.");
    if (job.finishedAt !== undefined) throw createError("CONFLICT", "This screening is finished. Reopen it to settle a paper.");
    const paper = await paperOf(ctx, jobId, paperId);
    if (onlyAt !== undefined && paper.resolved?.at !== onlyAt) return null;
    requireReason(job, reason, onlyAt !== undefined);
    // A note too long is refused, as a vote's is: none is cut short without a word.
    if ((note?.length ?? 0) > SCREENING_TEXT.voteNote) throw createError("VALIDATION_ERROR", "That note is too long.");
    const at = Date.now();
    await ctx.db.patch("screeningResults", paperId, { resolved: decision ? { decision, by: actor.userId, at, ...(note?.trim() ? { note: note.trim() } : {}), ...(decision === "exclude" && reason ? { reason } : {}) } : undefined });
    await stamp(ctx, paperId);
    await bookkeepLater(ctx);
    // Taking back a settlement that was never made changed nothing, and isn't counted.
    if (decision || paper.resolved) await captureForLater(ctx, doerOf(actor, job.workspaceId), decision ? "screening_conflict_resolved" : "screening_resolution_taken_back", { item_id: jobId, undo: onlyAt !== undefined, ...(decision ? { vote_result: decision, with_note: Boolean(note?.trim()) } : {}) });
    return at;
  },
});
