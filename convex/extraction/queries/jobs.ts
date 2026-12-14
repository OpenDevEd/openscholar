/**
 * Job-scoped public queries: list the user's jobs, read a job's details,
 * subscribe to job-level progress counters.
 *
 * While a job runs, only the progress subscription follows counter changes.
 * Its questions and sharing details don't need to reload for every paper.
 */

import { query, type QueryCtx } from "../../_generated/server";
import { countsRow } from "../counts";
import { getDocumentSize, v, type Infer } from "convex/values";
import { paginationOptsValidator, paginationResultValidator, type PaginationOptions } from "convex/server";
import { mergedStream, stream } from "convex-helpers/server/stream";
import schema from "../../schema";
import { searchTerms } from "../../lib/searchText";
import type { Doc, Id } from "../../_generated/dataModel";
import { noAccess, ok, statusResultValidator, unauthenticated } from "../../lib/query_states";
import { jobToRead, resolveJobToRead, sharingOf, sharingValidators, type ReadableJobResolution } from "../access";
import { requireFeature } from "../../featureFlags/guard";
import { assistantQuery, defineUserQuery, userQuery, workspaceQuery } from "../../lib/userActions";
import { countRow } from "../../research/recordCounts";
import { readJobCounters } from "../jobCounters";
import { RUNNING_JOB_STATUSES_LIST, TERMINAL_JOB_STATUSES } from "../stateMachine";
import { extractionJobValidator, jobQuestionsValidator } from "../validators";
import { makersIn, makerValidator } from "../../workspaces/makers";

/** A job as its list shows it: in an organization, with who ran it (#656). */
/** A job as its list shows it: who ran it, in an organization, and its papers done so far, from the counts its workers keep. */
const listedJobValidator = v.object({ ...extractionJobValidator.fields, by: v.optional(makerValidator), done: v.number() });
import { MAX_QUESTIONS_PER_JOB } from "../validators";
import { papersArriving } from "../../../lib/extraction/arriving";

async function resolveReadableJob(
  ctx: QueryCtx,
  jobId: string,
): Promise<ReadableJobResolution> {
  const access = await resolveJobToRead(ctx, jobId);
  if (access.status !== "ok") return access;
  await requireFeature(ctx, "extraction.enabled");
  return access;
}

/** Most jobs one page of the list holds, and the bytes and rows one read of it takes. */
const JOBS_PAGE_MAX = 50;
const JOBS_PAGE_BYTES = 4 * 1024 * 1024;
const JOBS_FILTER_ROWS = 2_000;

/**
 * The groups the list's status sort puts jobs in: waiting and running first, then finished,
 * then the rest together. A chat has no status and lists with the waiting jobs.
 */
const STATUS_GROUPS = [[undefined, "pending"], ["downloading_pdfs"], ["extracting"], ["completed"], ["failed"], ["cancelled"], ["indexing", "creditsExhausted", "paused"]] as const;

export const jobSortValidator = v.union(v.literal("recent"), v.literal("oldest"), v.literal("name"), v.literal("status"));

export const listJobsAction = defineUserQuery({
  path: "extraction/queries:listJobs",
  description:
    "Lists the person's extraction jobs and chats, a page at a time: newest or oldest first, by name, or by status (waiting and running, then completed, failed and cancelled). " +
    "Given `text`, those whose name or description best match its words, best first. Given `by`, only the jobs that member ran (their `userId` from workspaces/makers:counts); in an organization each job names who ran it.",
  args: { paginationOpts: paginationOptsValidator, sort: jobSortValidator, text: v.optional(v.string()), by: v.optional(v.id("users")) },
  returns: paginationResultValidator(listedJobValidator),
  run: async (ctx, { userId, workspaceId }, { paginationOpts, sort, text, by }) => {
    await requireFeature(ctx, "extraction.enabled", userId);
    const read = await jobsPage(ctx, workspaceId, { paginationOpts, sort, text, by });
    const makerOf = await makersIn(ctx, workspaceId, userId);
    return {
      ...read,
      page: await Promise.all(read.page.map(async (job) => {
        const [maker, counts] = await Promise.all([makerOf(job.createdBy), readJobCounters(ctx, job._id)]);
        return { ...job, done: counts.processed + counts.failed, ...(maker ? { by: maker } : {}) };
      })),
    };
  },
});
export const listJobs = userQuery(listJobsAction);

/** A page of a workspace's jobs, as listJobs sorts and filters them. */
async function jobsPage(ctx: QueryCtx, workspaceId: Id<"workspaces">, { paginationOpts, sort, text, by }: { paginationOpts: PaginationOptions; sort: Infer<typeof jobSortValidator>; text?: string; by?: Id<"users"> }) {
    const opts = { ...paginationOpts, numItems: Math.min(paginationOpts.numItems, JOBS_PAGE_MAX), maximumBytesRead: JOBS_PAGE_BYTES };
    const needle = searchTerms(text);
    if (needle) return await ctx.db.query("extractionJobs").withSearchIndex("search_text", (q) => (by ? q.search("searchText", needle).eq("workspaceId", workspaceId).eq("createdBy", by) : q.search("searchText", needle).eq("workspaceId", workspaceId))).paginate(opts);
    // What a page by status has read so far: the statuses of one page share one allowance.
    let rows = 0;
    let bytes = 0;
    const matches = async (job: Doc<"extractionJobs">) => {
      rows++;
      bytes += getDocumentSize(job);
      return true;
    };
    if (sort === "status") {
      // One group of statuses after another in the list's order, each newest first. The cursor
      // says which group the page stopped in and where. A page is at most `numItems` jobs,
      // however many groups it takes them from.
      const from: { rank: number; after: string | null } = opts.cursor ? JSON.parse(opts.cursor) : { rank: 0, after: null };
      const readGroup = async (rank: number, cursor: string | null, room: number) => {
        const statuses = STATUS_GROUPS[rank].map((status) => (by
          ? stream(ctx.db, schema).query("extractionJobs").withIndex("by_workspace_and_createdBy_and_status", (q) => q.eq("workspaceId", workspaceId).eq("createdBy", by).eq("status", status))
          : stream(ctx.db, schema).query("extractionJobs").withIndex("by_workspace_status", (q) => q.eq("workspaceId", workspaceId).eq("status", status))).order("desc"));
        const read = await mergedStream(statuses, ["_creationTime"])
          .filterWith(matches)
          .paginate({ cursor, numItems: room, maximumBytesRead: JOBS_PAGE_BYTES - bytes, maximumRowsRead: JOBS_FILTER_ROWS - rows });
        return { jobs: read.page, after: read.isDone ? null : read.continueCursor };
      };
      const page: Doc<"extractionJobs">[] = [];
      for (let rank = from.rank; rank < STATUS_GROUPS.length; rank++) {
        const { jobs, after } = await readGroup(rank, rank === from.rank ? from.after : null, opts.numItems - page.length);
        page.push(...jobs);
        if (after !== null) return { page, isDone: false, continueCursor: JSON.stringify({ rank, after }) };
      }
      return { page, isDone: true, continueCursor: "" };
    }
    const order = sort === "recent" ? "desc" : "asc";
    if (by) return await ctx.db.query("extractionJobs").withIndex(sort === "name" ? "by_workspace_and_createdBy_and_sortName" : "by_workspace_and_createdBy", (q) => q.eq("workspaceId", workspaceId).eq("createdBy", by)).order(order).paginate(opts);
    return await ctx.db.query("extractionJobs").withIndex(sort === "name" ? "by_workspace_and_sortName" : "by_workspace", (q) => q.eq("workspaceId", workspaceId)).order(order).paginate(opts);
}
export const listJobsForAssistant = assistantQuery(listJobsAction);

export const countJobsAction = defineUserQuery({
  path: "extraction/queries:countJobs",
  description: "Says how many extraction jobs and chats the person has.",
  args: {},
  returns: v.number(),
  // Someone with no job has no count; one from before counts were kept gets theirs from migrations/pagedExtractionJobs.
  run: async (ctx, { workspaceId }) => (await countRow(ctx, "extractionJobs", workspaceId))?.count ?? 0,
});
export const countJobs = userQuery(countJobsAction);
export const countJobsForAssistant = assistantQuery(countJobsAction);

export const getJobDetailsAction = defineUserQuery({
  path: "extraction/queries:getJobDetails",
  description:
    "Reads an extraction job the person may read (one of their workspace's, or one shared with them) with its questions, in order: each question's `key`, text, `type` and `description`. " +
    "Use it to say what an extraction asks, and for a question's `key` to summarize or filter its answers by. " +
    "The job's `skippedPapers` is how many of the papers picked were left out: with full texts off, they had no abstract to read. Say so when its count is less than was picked. " +
    "One of the workspace's comes with `guests`: how many people outside the workspace it's shared with, invitations still waiting included. " +
    "A shared one comes with `guest`: what they may do with it and whose it is, and without what it holds or may spend, which are its workspace's.",
  args: { jobId: v.id("extractionJobs") },
  returns: statusResultValidator({
    job: extractionJobValidator,
    questions: jobQuestionsValidator,
    ...sharingValidators,
  }),
  run: async (ctx, actor, { jobId }) => {
    const read = await jobToRead(ctx, actor, jobId);
    if (!read) return noAccess();
    const { job } = read;
    await requireFeature(ctx, "extraction.enabled", actor.userId);
    const [questions, sharing] = await Promise.all([
      ctx.db
        .query("extractionQuestions")
        .withIndex("by_job", (q) => q.eq("jobId", jobId))
        .order("asc")
        .take(MAX_QUESTIONS_PER_JOB),
      sharingOf(ctx, job, read.guest),
    ]);
    return ok({ job, questions, ...sharing });
  },
});
export const getJobDetails = userQuery(getJobDetailsAction, { signedOut: unauthenticated() });
export const getJobDetailsForAssistant = assistantQuery(getJobDetailsAction);

const progress = v.object({
  totalPapers: v.number(),
  processedPapers: v.number(),
  failedPapers: v.number(),
});

async function progressOf(ctx: QueryCtx, job: Doc<"extractionJobs">) {
  const { processed, failed } = await readJobCounters(ctx, job._id);
  return { totalPapers: job.totalPapers ?? 0, processedPapers: processed, failedPapers: failed };
}

/** The job, how it's shared, and how many papers it processed and failed if it's finished. */
export const getJobShell = query({
  // The page reads the ID from its address: text that is no extraction's ID answers no_access, as a job that is gone does (#836).
  args: { jobId: v.string() },
  returns: statusResultValidator({
    job: extractionJobValidator,
    progress: v.optional(progress),
    ...sharingValidators,
  }),
  handler: async (ctx, args) => {
    const access = await resolveReadableJob(ctx, args.jobId);
    if (access.status !== "ok") return access;
    const { job, guest } = access;
    // A finished job can open with its counts. If it's retried, this query
    // drops the counts and the page follows the live subscription again.
    const [sharing, finished] = await Promise.all([
      sharingOf(ctx, job, guest),
      job.status && TERMINAL_JOB_STATUSES.has(job.status) ? progressOf(ctx, job) : undefined,
    ]);
    return ok({ job, ...sharing, progress: finished });
  },
});

export const subscribeToJobProgress = query({
  args: { jobId: v.id("extractionJobs") },
  returns: statusResultValidator({
    job: extractionJobValidator,
    ...progress.fields,
  }),
  handler: async (ctx, args) => {
    const access = await resolveReadableJob(ctx, args.jobId);
    if (access.status !== "ok") return access;
    const { job } = access;
    return ok({ job, ...(await progressOf(ctx, job)) });
  },
});


/** The workspace's newest running extraction, for the rail's ring around Extract (#651): its name and how many of its papers are done. */
export const runningJob = workspaceQuery({
  args: {},
  returns: v.union(v.null(), v.object({ jobId: v.id("extractionJobs"), name: v.string(), done: v.number(), total: v.number() })),
  signedOut: null,
  handler: async (ctx, { workspaceId }) => {
    const newest = await Promise.all(RUNNING_JOB_STATUSES_LIST.map((status) => ctx.db.query("extractionJobs").withIndex("by_workspace_status", (q) => q.eq("workspaceId", workspaceId).eq("status", status)).order("desc").first()));
    const job = newest.filter((row) => row !== null).sort((a, b) => b._creationTime - a._creationTime)[0];
    if (!job) return null;
    const counts = (await countsRow(ctx, job._id))?.counts;
    const done = counts ? (counts.processed ?? 0) + (counts.failed ?? 0) : (job.processedPapers ?? 0) + (job.failedPapers ?? 0);
    // While its papers are still arriving, the ring counts against the papers it was given, never "0 of 0".
    return { jobId: job._id, name: job.name, done, total: papersArriving(job)?.of ?? job.totalPapers ?? 0 };
  },
});
