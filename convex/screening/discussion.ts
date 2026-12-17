import { sharedMutation } from "../lib/userActions";
/**
 * What a screening's reviewers say to each other about a paper (plans/screening-reviewers). A line can be put to one
 * person, and then waits with them until they write on the paper. What is written about a paper is kept from a
 * reviewer while the paper still waits for their own vote, as the other votes are.
 */
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { captureForLater } from "../lib/analyticsEvents";
import { createError } from "../lib/errors";
import { assistantQuery, defineUserQuery, userQuery } from "../lib/userActions";
import type { InWorkspace } from "../workspaces/actor";
import { standingOn } from "./access";
import { nameOf, reviewersOf, seesPaper, votesOf } from "./dealing";
import { personOf } from "./view";
import { logChange } from "./log";
import { SCREENING_TEXT } from "./validators";

/** Lines one page of a paper's discussion holds at most, and the questions to one person on one paper that one line answers. */
const LINES = 100;
const ANSWERED = 200;

/**
 * What the person is to a screening, worked out once, and a way to ask of any of its papers whether they may read
 * what was written about it: the paper with their standing, or null. Null for a screening they can't open.
 */
async function readerOf(ctx: Pick<QueryCtx, "db">, actor: InWorkspace, jobId: Id<"screeningJobs">) {
  const standing = await standingOn(ctx, actor, jobId);
  if (!standing || standing.job.shape !== 2) return null;
  const kinds = new Map((await reviewersOf(ctx, jobId)).map((one) => [one._id, one.kind]));
  return async (paperId: Id<"screeningResults">) => {
    const paper = await ctx.db.get("screeningResults", paperId);
    if (paper?.jobId !== jobId) return null;
    return seesPaper(standing.job, paper.result, await votesOf(ctx, paperId), (id) => kinds.get(id), standing.reviewer?._id) ? { ...standing, paper } : null;
  };
}

/** The people some lines name, each read once. */
async function peopleIn(ctx: Pick<QueryCtx, "db">, lines: Array<{ by: Id<"users">; to?: Id<"users"> }>) {
  const ids = [...new Set(lines.flatMap((line) => [line.by, ...(line.to ? [line.to] : [])]))];
  const users = await Promise.all(ids.map((id) => ctx.db.get("users", id)));
  return new Map(ids.map((id, at) => [id, personOf(users[at] ?? null, id)]));
}

const person = v.object({ id: v.id("users"), name: v.string(), imageUrl: v.optional(v.string()) });

export const threadAction = defineUserQuery({
  path: "screening/discussion:thread",
  description: "Reads what a screening's reviewers wrote to each other about one paper, a page at a time, the latest first, each line with who wrote it, when, and who it asks where it is a question that still waits. Empty for a reviewer while the paper waits for their own vote.",
  args: { jobId: v.id("screeningJobs"), paperId: v.id("screeningResults"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({ id: v.id("screeningMessages"), by: person, at: v.number(), text: v.string(), to: v.optional(person), open: v.optional(v.boolean()) })),
  run: async (ctx, actor, { jobId, paperId, paginationOpts }) => {
    if (!(await (await readerOf(ctx, actor, jobId))?.(paperId))) return { page: [], isDone: true, continueCursor: "" };
    const read = await ctx.db.query("screeningMessages").withIndex("by_result", (q) => q.eq("resultId", paperId)).order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, LINES) });
    const lines = read.page;
    const people = await peopleIn(ctx, lines);
    return { ...read, page: lines.map((line) => ({ id: line._id, by: people.get(line.by)!, at: line._creationTime, text: line.text, ...(line.to ? { to: people.get(line.to)! } : {}), ...(line.open ? { open: true } : {}) })) };
  },
});
export const thread = userQuery(threadAction);
export const threadForAssistant = assistantQuery(threadAction);

export const allAction = defineUserQuery({
  path: "screening/discussion:all",
  description: "Lists everything a screening's reviewers wrote to each other about its papers, a page at a time, each line with the paper it is about, who wrote it, when, and who it asks where it is a question. What was written about a paper is left out for a reviewer while that paper waits for their own vote.",
  args: { jobId: v.id("screeningJobs"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({ id: v.id("screeningMessages"), paperId: v.id("screeningResults"), by: person, at: v.number(), text: v.string(), to: v.optional(person), /** A question still waiting for its answer. */ open: v.optional(v.literal(true)) })),
  run: async (ctx, actor, { jobId, paginationOpts }) => {
    const readable = await readerOf(ctx, actor, jobId);
    if (!readable) return { page: [], isDone: true, continueCursor: "" };
    const read = await ctx.db.query("screeningMessages").withIndex("by_job", (q) => q.eq("jobId", jobId)).paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, LINES) });
    // Each paper the page speaks of is looked at once: whether the person may read what was written about it.
    const papers = [...new Set(read.page.map((line) => line.resultId))];
    const shown = await Promise.all(papers.map(readable));
    const seen = new Set(papers.filter((_, at) => shown[at] !== null));
    const lines = read.page.filter((line) => seen.has(line.resultId));
    const people = await peopleIn(ctx, lines);
    return { ...read, page: lines.map((line) => ({ id: line._id, paperId: line.resultId, by: people.get(line.by)!, at: line._creationTime, text: line.text, ...(line.to ? { to: people.get(line.to)! } : {}), ...(line.open ? { open: true as const } : {}) })) };
  },
});
export const all = userQuery(allAction);
export const allForAssistant = assistantQuery(allAction);

/**
 * Writes a line in the discussion of one paper of a screening, for one of its reviewers or whoever settles its
 * conflicts. With `to`, it is a question put to that person, who is on the screening: it waits on their list until
 * they write on the paper.
 */
export const { browser: say, delegated: sayForAccess } = sharedMutation({
  connection: {
    path: "screening/discussion:say",
    description:
      "Writes a line in the discussion of one paper of a screening, for one of its reviewers or whoever settles its conflicts; the others on the screening read it. With `to`, it is a question put to that person, who is on the screening: it waits on their list until they write on the paper.",
    outsideEffect: true,
  },
  args: { jobId: v.id("screeningJobs"), paperId: v.id("screeningResults"), text: v.string(), to: v.optional(v.id("users")) },
  returns: v.null(),
  handler: async (ctx, actor, { jobId, paperId, text, to }) => {
    const place = await (await readerOf(ctx, actor, jobId))?.(paperId);
    if (!place) throw createError("NOT_FOUND", "Paper not found");
    const { job, reviewer, paper } = place;
    if (!reviewer && job.rule?.resolver !== actor.userId) throw createError("FORBIDDEN", "Only this screening's reviewers, and whoever settles its conflicts, write here.");
    const words = text.trim();
    if (!words || words.length > SCREENING_TEXT.message) throw createError("VALIDATION_ERROR", "Write up to 4,000 characters.");
    if (to) {
      if (to === actor.userId) throw createError("VALIDATION_ERROR", "Ask someone else.");
      // A paper that left with its source asks nothing of anyone (`askedOf`): what is written about it is for everyone.
      if (place.paper.withdrawn) throw createError("VALIDATION_ERROR", "This paper left the screening with its source. Write to everyone.");
      const asked = await ctx.db.query("screeningReviewers").withIndex("by_job_and_user", (q) => q.eq("jobId", jobId).eq("userId", to)).first();
      if (job.rule?.resolver !== to && (!asked || asked.left !== undefined)) throw createError("VALIDATION_ERROR", "Only someone on this screening can be asked.");
      // Nobody is asked about a paper whose discussion is kept from them until they vote on it: they couldn't read the question.
      const [votes, reviewers] = await Promise.all([votesOf(ctx, paperId), reviewersOf(ctx, jobId)]);
      const kinds = new Map(reviewers.map((one) => [one._id, one.kind]));
      if (!seesPaper(job, paper.result, votes, (id) => kinds.get(id), asked?.left === undefined ? asked?._id : undefined)) throw createError("VALIDATION_ERROR", "They can read this paper's discussion once they vote on it. Ask them then.");
    }
    // Writing on the paper answers every question that waited there for the writer: the questions on this paper put to them are read by themselves, however many lines came after them or wait on other papers.
    for (const line of await ctx.db.query("screeningMessages").withIndex("by_result_and_to_and_open", (q) => q.eq("resultId", paperId).eq("to", actor.userId).eq("open", true)).take(ANSWERED)) await ctx.db.patch("screeningMessages", line._id, { open: undefined });
    await ctx.db.insert("screeningMessages", { jobId, resultId: paperId, by: actor.userId, text: words, ...(to ? { to, open: true as const } : {}) });
    await ctx.db.patch("screeningResults", paperId, { messages: (paper.messages ?? 0) + 1 });
    // A question put to someone is counted as its Activity row; any other line here only.
    if (!to) await captureForLater(ctx, { ...actor, workspaceId: job.workspaceId, viaConnection: actor.delegated }, "screening_comment_posted", { item_id: jobId, as_resolver: !reviewer });
    if (to) {
      // A question put to one reviewer is written into the screening's activity too, where someone looks for what was asked lately.
      const asked = await ctx.db.get("users", to);
      await logChange(ctx, actor, job, "asked", { detail: nameOf(asked), more: [{ code: "paper", detail: paper.title }, { code: "paperId", detail: paperId }] });
    }
    return null;
  },
});
