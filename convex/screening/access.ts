import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { guestRole } from "../sharing/items";
import type { InWorkspace } from "../workspaces/actor";
import { createError } from "../lib/errors";
import { readingModel, reviewersOf } from "./dealing";

/** A job's result for a paper, by its key. */
export async function resultOf(ctx: Pick<QueryCtx, "db">, jobId: Id<"screeningJobs">, key: string) {
  return await ctx.db.query("screeningResults").withIndex("by_job_paperKey", (q) => q.eq("jobId", jobId).eq("paperKey", key)).first();
}

/**
 * What someone is to a screening with reviewers (plans/screening-reviewers). A member of its workspace sees it and
 * changes it, and votes where they are one of its reviewers. Someone from outside has it only once it is shared with
 * them, while they act in their own workspace: to vote, as a guest who edits, or to look. Null for anyone else.
 */
export type Standing = { job: Doc<"screeningJobs">; member: boolean; guest: "viewer" | "editor" | null; reviewer: Doc<"screeningReviewers"> | null };
export async function standingOn(ctx: Pick<QueryCtx, "db">, actor: InWorkspace, jobId: Id<"screeningJobs">): Promise<Standing | null> {
  const job = await ctx.db.get("screeningJobs", jobId);
  // One not started yet is the business of whoever is filling its form.
  if (!job || (job.status === "draft" && job.createdBy !== actor.userId)) return null;
  const member = job.workspaceId === actor.workspaceId;
  const guest = member ? null : await guestRole(ctx, actor, job);
  if (!member && !guest) return null;
  const row = await ctx.db.query("screeningReviewers").withIndex("by_job_and_user", (q) => q.eq("jobId", jobId).eq("userId", actor.userId)).first();
  // A guest votes only while their place lets them: one whose role went back to looking keeps their row and loses their vote.
  const reviewer = row && row.left === undefined && (member || guest === "editor") ? row : null;
  return { job, member, guest, reviewer };
}

const GONE = "Screening not found";
/** The screening, for a member of its workspace: only they change it. Anyone else learns nothing of it. */
export async function requireMember(ctx: Pick<QueryCtx, "db">, actor: InWorkspace, jobId: Id<"screeningJobs">) {
  const job = await ctx.db.get("screeningJobs", jobId);
  if (!job || job.workspaceId !== actor.workspaceId || job.shape !== 2) throw createError("SCREENING_JOB_NOT_FOUND", GONE);
  return job;
}
/** The screening and the place of whoever votes on it. */
export async function requireReviewer(ctx: Pick<QueryCtx, "db">, actor: InWorkspace, jobId: Id<"screeningJobs">) {
  const standing = await standingOn(ctx, actor, jobId);
  if (!standing || standing.job.shape !== 2) throw createError("SCREENING_JOB_NOT_FOUND", GONE);
  if (!standing.reviewer) throw createError("FORBIDDEN", "Only this screening's reviewers vote on its papers.");
  if (standing.job.finishedAt !== undefined) throw createError("CONFLICT", "This screening is finished. Reopen it to vote.");
  return { ...standing, reviewer: standing.reviewer };
}

/**
 * Who pays for what a change sets a screening's models to read, as fields for the screening's row. A page's change
 * names nobody: its payer stays as it is. A connection's change (`accessCall`, lib/access-operations.ts `readings`) to
 * a screening that has a reading model, or that `adds` one, puts the readings from then on under that call, held to the
 * maxCredits it gave, as a screening a connection starts or resumes is (./screenings.ts): reached, the models pause
 * (./readings.ts `pauseAtLimit`). One that gave no maxCredits is refused before anything is written.
 */
export async function payer(ctx: Pick<QueryCtx, "db">, actor: { accessCall?: Id<"accessCalls"> }, job: Doc<"screeningJobs">, adds = false): Promise<{ accessCall?: Id<"accessCalls"> }> {
  if (!actor.accessCall) return {};
  if (!adds && !(await reviewersOf(ctx, job._id)).some(readingModel)) return {};
  const call = await ctx.db.get("accessCalls", actor.accessCall);
  if (!call?.maximum) throw createError("VALIDATION_ERROR", "This screening's AI models read what this changes. Supply maxCredits at the top level of the call: the most the screening's readings may hold from now on.");
  return { accessCall: actor.accessCall };
}
