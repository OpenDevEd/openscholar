/**
 * A screening's papers and votes counted by what its Papers page narrows to, so a tab's count under any one narrowing
 * is a few counted reads, never a read of every paper (plans/screening-reviewers). Namespaces of the
 * `screeningFacetCounts` aggregate:
 *
 * - `${jobId}:source:${sourceId}` and `${jobId}:check:${checkId}`: each paper by where it stands.
 * - `${jobId}:reason`: each excluded paper by why.
 * - `${reviewerId}`: each paper a reviewer is on, by how they stand on it and where the paper stands:
 *   `include|conflict` is a paper they voted include on that is in conflict.
 * - `${reviewerId}:at`: each vote they cast, by when.
 * - `${reviewerId}:settled`: each place they were given to check a settled paper, by how their check of it stands
 *   (`Checked`): `other|exclude|conflict` is a paper settled another way that they voted exclude on, now in conflict.
 *
 * A paper that left with its source counts nowhere but in its reviewers' votes by when, as its card does
 * (./cards.ts). Triggers on screeningResults and screeningVotes keep them, queued once per mutation
 * (../lib/countQueue.ts). This module holds no Convex functions, so the triggers can load it.
 */
import { DirectAggregate } from "@convex-dev/aggregate";
import type { Change } from "convex-helpers/server/triggers";
import { components } from "../_generated/api";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { queueCounts, type QueueingCtx } from "../lib/countQueue";
import { NO_REASON } from "../../lib/screening/rules";
import { MAX_REVIEWERS } from "./validators";

type Key = string | number;
export const screeningCounts = new DirectAggregate<{ Namespace: string; Key: Key; Id: string }>(components.screeningFacetCounts);

const RESULTS = ["include", "maybe", "exclude", "conflict", "waiting"] as const;
type Result = (typeof RESULTS)[number];
export type Tally = Record<Result, number>;
/**
 * How a reviewer stands on a paper: the way they voted, or that they haven't (`waiting`), or that a model couldn't
 * (`failed`). A model's vote is cast before the bookkeeping works out its decision: until then it is `cast`.
 */
export type Way = "include" | "maybe" | "exclude" | "cast" | "waiting" | "failed";

const reviewerOf = (reviewerId: Id<"screeningReviewers">) => `${reviewerId}`;
const castOf = (reviewerId: Id<"screeningReviewers">) => `${reviewerId}:at`;
const checkedOf = (reviewerId: Id<"screeningReviewers">) => `${reviewerId}:settled`;
/**
 * How a reviewer's check of a paper settled before they came stands (`screeningVotes.check`): their vote still to
 * come (`waiting`), a model's reading that failed, a vote cast before the bookkeeping worked out its decision
 * (`cast`), one that agrees with what the paper was settled as (`same`), or one that doesn't, by the vote and where
 * the paper stands now: `other|<vote>|<result>`.
 */
export type Checked = "waiting" | "failed" | "cast" | "same" | `other|${"include" | "maybe" | "exclude"}|${Result}`;
/**
 * What a count is narrowed to beside its screening or its reviewer: a source, a check, both, or neither. Every one
 * of them is counted, with and without a reason to exclude, so Papers narrowed any way at all reads a few counts.
 */
export type Narrow = { source?: Id<"screeningSources">; check?: Id<"screeningChecks"> };
/** The counts of a screening (`base` its ID) or of one reviewer (their ID) under a narrowing: `<base>`, `<base>:source:<id>`, `<base>:check:<id>`, `<base>:source:<id>:check:<id>`, each with `:reason` for the excluded by why. */
const under = (base: string, narrow: Narrow) => `${base}${narrow.source ? `:source:${narrow.source}` : ""}${narrow.check ? `:check:${narrow.check}` : ""}`;
/** Each narrowing a paper is counted under: none, its source, its check, and both, where it has them. */
const narrowingsOf = (paper: Pick<Paper, "sourceId" | "checkId">): Narrow[] => [
  {},
  ...(paper.sourceId ? [{ source: paper.sourceId }] : []),
  ...(paper.checkId ? [{ check: paper.checkId }] : []),
  ...(paper.sourceId && paper.checkId ? [{ source: paper.sourceId, check: paper.checkId }] : []),
];

type Entry = { namespace: string; key: Key; id: string };
type Paper = Pick<Doc<"screeningResults">, "_id" | "jobId" | "place" | "withdrawn" | "result" | "sourceId" | "checkId" | "reason">;
const resultOf = (paper: Pick<Paper, "result">): Result => paper.result ?? "waiting";
/** Whether a paper counts in its screening's lists: one with a place, still in it. */
const counted = (paper: Pick<Paper, "place" | "withdrawn"> | null): paper is Pick<Paper, "place" | "withdrawn" | "result"> => Boolean(paper && paper.place !== undefined && !paper.withdrawn);

const same = (a: Entry, b: Entry) => a.namespace === b.namespace && a.key === b.key && a.id === b.id;
/** Queues what moved between two sets of entries. Inserting twice or deleting what isn't there does nothing, so a backfill just counts every row again. */
async function move(ctx: QueueingCtx, was: Entry[], now: Entry[]) {
  await queueCounts(ctx, screeningCounts, [
    ...was.filter((entry) => !now.some((other) => same(entry, other))).map((entry) => ({ type: "deleteIfExists" as const, ...entry })),
    ...now.filter((entry) => !was.some((other) => same(entry, other))).map((entry) => ({ type: "insertIfDoesNotExist" as const, ...entry })),
  ]);
}

/** A paper's entries: where it stands under its source, its check and both, and why it is excluded, under each of them and none. The screening's own totals are its progress row's. */
export function paperEntries(paper: Paper | null): Entry[] {
  if (!paper || !counted(paper)) return [];
  const result = resultOf(paper);
  return narrowingsOf(paper).flatMap((narrow) => [
    ...(narrow.source || narrow.check ? [{ namespace: under(paper.jobId, narrow), key: result, id: paper._id }] : []),
    ...(result === "exclude" ? [{ namespace: `${under(paper.jobId, narrow)}:reason`, key: paper.reason ?? NO_REASON, id: paper._id }] : []),
  ]);
}

type Vote = Pick<Doc<"screeningVotes">, "_id" | "reviewerId" | "status" | "decision" | "at" | "check">;
/** Where a reviewer's check of a settled paper stands (`Checked`), for a place given to check one, on a paper still counted. */
const checkedKey = (vote: Vote, paper: Pick<Paper, "place" | "withdrawn" | "result"> | null): Checked | null => {
  if (!vote.check || !counted(paper)) return null;
  if (vote.status === "waiting" || vote.status === "failed") return vote.status;
  if (vote.status !== "cast") return null;
  if (!vote.decision) return "cast";
  return vote.decision === vote.check ? "same" : `other|${vote.decision}|${resultOf(paper)}`;
};
/** A vote's entries: how its reviewer stands on its paper with where the paper stands, and, cast, when it was. */
export function voteEntries(vote: Vote | null, paper: Pick<Paper, "place" | "withdrawn" | "result" | "sourceId" | "checkId" | "reason"> | null): Entry[] {
  if (!vote) return [];
  // A place nobody will vote from (closed) or one that counts for nothing (discarded) is no way any count reads (`Way`).
  const way = vote.status === "cast" ? (vote.decision ?? "cast") : vote.status === "closed" || vote.status === "discarded" ? null : vote.status;
  const on = way && counted(paper) ? `${way}|${resultOf(paper)}` : null;
  const checked = checkedKey(vote, paper);
  return [
    // How they stand on it, under each narrowing of the paper, and why it is excluded under each.
    ...(on ? narrowingsOf(paper!).flatMap((narrow) => [
      { namespace: under(reviewerOf(vote.reviewerId), narrow), key: on, id: vote._id },
      ...(resultOf(paper!) === "exclude" ? [{ namespace: `${under(reviewerOf(vote.reviewerId), narrow)}:reason`, key: `${way}|${paper!.reason ?? NO_REASON}`, id: vote._id }] : []),
    ]) : []),
    ...(vote.status === "cast" && vote.at !== undefined ? [{ namespace: castOf(vote.reviewerId), key: vote.at, id: vote._id }] : []),
    ...(checked ? [{ namespace: checkedOf(vote.reviewerId), key: checked, id: vote._id }] : []),
  ];
}

/**
 * The papers one mutation has written or read, by id, while it runs: a step of a reading deals hundreds of votes on
 * the papers it just made, and each vote's entries need its paper. Read once each, a step stays inside a
 * transaction's reads (4,096 index ranges). Kept by the mutation's count queue, which lives as long as it does, and
 * kept current by the papers' own trigger.
 */
const papersOf = new WeakMap<object, Map<string, Paper | null>>();
const known = (ctx: QueueingCtx) => {
  if (!ctx.countQueue) return null;
  let papers = papersOf.get(ctx.countQueue);
  if (!papers) papersOf.set(ctx.countQueue, (papers = new Map()));
  return papers;
};
async function paperOf(ctx: QueueingCtx, id: Id<"screeningResults">) {
  const papers = known(ctx);
  if (papers?.has(id)) return papers.get(id)!;
  const paper = await ctx.db.get("screeningResults", id);
  papers?.set(id, paper);
  return paper;
}

/** Keeps a paper's entries, and its votes' where the paper's standing in them moved. */
export async function countPaperFacets(ctx: QueueingCtx, change: Change<DataModel, "screeningResults">) {
  const [was, now] = [change.oldDoc, change.newDoc];
  known(ctx)?.set(change.id, now);
  await move(ctx, paperEntries(was), paperEntries(now));
  // Its votes are counted under where it stands, its source, its check and its reason: they move when any of those does.
  const standing = (paper: Paper | null) => (counted(paper) ? `${resultOf(paper!)}|${paper!.sourceId}|${paper!.checkId}|${paper!.reason}` : null);
  const before = standing(was);
  const after = standing(now);
  // A paper just made has no votes yet: they are dealt after it, and counted by their own trigger.
  if (before === after || !was) return;
  const votes = await ctx.db.query("screeningVotes").withIndex("by_result", (q) => q.eq("resultId", change.id)).take(MAX_REVIEWERS);
  await move(ctx, votes.flatMap((vote) => voteEntries(vote, was)), votes.flatMap((vote) => voteEntries(vote, now)));
}

/** Keeps a vote's entries where how it stands, or when it was cast, changed. */
export async function countVoteFacets(ctx: QueueingCtx, change: Change<DataModel, "screeningVotes">) {
  const [was, now] = [change.oldDoc, change.newDoc];
  if (was && now && was.reviewerId === now.reviewerId && was.status === now.status && was.decision === now.decision && was.at === now.at && was.check === now.check) return;
  const paper = await paperOf(ctx, (now ?? was)!.resultId);
  await move(ctx, voteEntries(was, paper), voteEntries(now, paper));
}

/** Counts every entry of a row that may predate the counts: what the backfill does. */
export const countEntries = (ctx: QueueingCtx, entries: Entry[]) => move(ctx, [], entries);

/**
 * The waiting entries a vote has that it shouldn't: a model's reading that came back through the pool before its
 * completion ran with the triggers (../lib/functions.ts `withAppWrites`) left its vote counted as waiting, under where
 * its paper stood then, whatever the vote has done since, waited again included.
 */
export const staleWaiting = (vote: Vote, paper: Pick<Paper, "place" | "withdrawn" | "result" | "sourceId" | "checkId" | "reason"> | null): Entry[] => {
  const kept = new Set(voteEntries(vote, paper).map((entry) => `${entry.namespace}\n${entry.key}`));
  // Under every narrowing of its paper, its reasons included: the reading counted it under all of them.
  const spaces = counted(paper) ? narrowingsOf(paper as Paper).map((narrow) => under(reviewerOf(vote.reviewerId), narrow)) : [reviewerOf(vote.reviewerId)];
  return [...spaces.flatMap((namespace) => [...RESULTS.map((result) => ({ namespace, key: `waiting|${result}` })), { namespace: `${namespace}:reason`, key: `waiting|${paper?.reason ?? NO_REASON}` }]), ...(vote.check ? [{ namespace: checkedOf(vote.reviewerId), key: "waiting" }] : [])]
    .filter((entry) => !kept.has(`${entry.namespace}\n${entry.key}`))
    .map((entry) => ({ ...entry, id: vote._id }));
};

/** Takes out a vote's stale waiting entries, and counts it as it stands. */
export async function recountVote(ctx: QueueingCtx, vote: Vote, paper: Pick<Paper, "place" | "withdrawn" | "result" | "sourceId" | "checkId" | "reason"> | null) {
  await queueCounts(ctx, screeningCounts, staleWaiting(vote, paper).map((entry) => ({ type: "deleteIfExists" as const, ...entry })));
  await countEntries(ctx, voteEntries(vote, paper));
}

const none = (): Tally => ({ include: 0, maybe: 0, exclude: 0, conflict: 0, waiting: 0 });
/** One count for each key, in order. A moment behind the writes. */
const countEach = (ctx: QueryCtx, namespace: string, keys: Key[]) =>
  screeningCounts.countBatch(ctx, keys.map((key) => ({ namespace, bounds: { eq: key } })) as never, { stale: true });

/**
 * How many of a screening's papers stand each way under a narrowing (a source, a check or both), or, with `reason`,
 * how many are excluded for it, narrowed or not: they are the only ones that stand that way.
 */
export async function tallyUnder(ctx: QueryCtx, jobId: Id<"screeningJobs">, narrow: Narrow, reason?: string): Promise<Tally> {
  if (reason !== undefined) return { ...none(), exclude: (await countEach(ctx, `${under(jobId, narrow)}:reason`, [reason]))[0]! };
  const counts = await countEach(ctx, under(jobId, narrow), [...RESULTS]);
  return Object.fromEntries(RESULTS.map((result, at) => [result, counts[at]!])) as Tally;
}

/** How many of a screening's papers are excluded for each of `reasons`, those with none left out. */
export async function excludedFor(ctx: QueryCtx, jobId: Id<"screeningJobs">, reasons: string[]): Promise<Record<string, number>> {
  const counts = await countEach(ctx, `${jobId}:reason`, reasons);
  return Object.fromEntries(reasons.flatMap((reason, at) => (counts[at] ? [[reason, counts[at]!]] : [])));
}

/**
 * How many of the papers a reviewer stands one of `ways` on stand each way: all of them, or those under a narrowing (a
 * source, a check or both), or, with `reason`, how many of those are excluded for it.
 */
export async function tallyOfReviewer(ctx: QueryCtx, reviewerId: Id<"screeningReviewers">, ways: Way[], narrow: Narrow = {}, reason?: string): Promise<Tally> {
  const base = under(reviewerOf(reviewerId), narrow);
  if (reason !== undefined) return { ...none(), exclude: (await countEach(ctx, `${base}:reason`, ways.map((way) => `${way}|${reason}`))).reduce((sum, n) => sum + n, 0) };
  const keys = ways.flatMap((way) => RESULTS.map((result) => `${way}|${result}`));
  const counts = await countEach(ctx, base, keys);
  const tally = none();
  keys.forEach((key, at) => (tally[key.split("|")[1] as Result] += counts[at]!));
  return tally;
}

const DECIDED = ["include", "maybe", "exclude"] as const;
const CHECKED: Checked[] = ["waiting", "failed", "cast", "same", ...DECIDED.flatMap((decision) => RESULTS.map((result): Checked => `other|${decision}|${result}`))];
/**
 * Where one reviewer's check of the settled papers stands: the papers they were given to check, the ones they have got
 * through (voted on, or a model couldn't read), the ones they voted on another way than they were settled (`differs`,
 * by where each stands now), how many of those that sent back to be settled again (`back`, in conflict or waiting
 * for votes), and how many kept their result (`marked`: settled by hand, or a vote that is advice or comes after the
 * one that decided). A few counted reads.
 */
export async function checkOfReviewer(ctx: QueryCtx, reviewerId: Id<"screeningReviewers">) {
  const counts = await countEach(ctx, checkedOf(reviewerId), CHECKED);
  const of = (key: Checked) => counts[CHECKED.indexOf(key)]!;
  const differs = none();
  let marked = 0;
  for (const decision of DECIDED) {
    for (const result of RESULTS) {
      const n = of(`other|${decision}|${result}`);
      differs[result] += n;
      if (result !== "conflict" && result !== "waiting" && result !== decision) marked += n;
    }
  }
  const papers = counts.reduce((sum, n) => sum + n, 0);
  return { papers, done: papers - of("waiting"), differs, back: differs.conflict + differs.waiting, marked };
}

/** How many votes a reviewer cast from `since` on. */
export const castSince = (ctx: QueryCtx, reviewerId: Id<"screeningReviewers">, since: number) =>
  screeningCounts.count(ctx, { namespace: castOf(reviewerId), bounds: { lower: { key: since, inclusive: true } }, stale: true });
