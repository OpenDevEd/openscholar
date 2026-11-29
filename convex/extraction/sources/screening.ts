import { v } from "convex/values";
import type { Id } from "../../_generated/dataModel";
import { internalQuery, type QueryCtx } from "../../lib/functions";
import { createError } from "../../lib/errors";
import { screeningRevision } from "../../screening/accounting";
import { progressRow } from "../../screening/bookkeeping";
import { personalWorkspaceOf } from "../../workspaces/personal";

/** Counts come from the workspace's own job, never from the browser's bucket. */
export async function checkScreeningSelection(ctx: QueryCtx, workspaceId: Id<"workspaces">, jobId: Id<"screeningJobs">, revision: string) {
  const job = await ctx.db.get("screeningJobs", jobId);
  if (!job || !(job.workspaceId === workspaceId)) throw createError("NOT_FOUND", "Screening not found");
  // One the old-screening migration is still bringing over holds only some of its papers as they will stand: nothing is read from it until it is whole.
  if (job.shape !== 2) throw createError("CONFLICT", "This screening is being updated. Try again in a minute.");
  // A screening stays open while its people vote: its included papers are extracted from as they stand.
  if (revision !== await screeningRevision(ctx, job)) {
    throw createError("CONFLICT", "Screening decisions changed. Remove this source and select it again to review the current Included papers.");
  }
  const included = (await progressRow(ctx, job._id))?.counts?.include ?? 0;
  if (included < 1) throw createError("VALIDATION_ERROR", "This screening has no Included papers.");
  return included;
}

export const check = internalQuery({
  // `workspaceId` is optional only for a call from an action already running when this deployed (#650), which reads its person's own; required again in slice 8.
  args: { userId: v.id("users"), workspaceId: v.optional(v.id("workspaces")), jobId: v.id("screeningJobs"), revision: v.string() },
  returns: v.number(),
  handler: async (ctx, { userId, workspaceId, jobId, revision }) => checkScreeningSelection(ctx, workspaceId ?? (await personalWorkspaceOf(ctx, userId)), jobId, revision),
});
