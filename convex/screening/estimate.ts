import type { Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import type { ActionCtx, QueryCtx } from "../_generated/server";
import { libraryCountRow } from "../library/counter";
import { collectionAllowed } from "../library/collections";
import { requestOf, snapshotOf } from "../paperSets/search";
import { findSearch } from "../research/records";
import { type InWorkspace } from "../workspaces/actor";
import { currentSearch } from "../../lib/research/records";
import { MAX_QUESTIONS } from "../lib/listCaps";
import { taskPricing } from "../ai/serverModel";
import { checkRequestPapers } from "../billing/accounts";
import { screeningPaperCredits } from "../../lib/pricing";
import { createError } from "../lib/errors";
import { prunable, type paperSetValidator, type saveToValidator, type screeningScoringConfigValidator } from "./validators";
import { checkZoteroSet } from "../zotero/libraryValidators";
import { requireRunningLibrary } from "../evidenceLibraries/sources";

/**
 * How many papers a set holds, where the account keeps count: a collection, the library, a
 * screening's included papers. Null when it doesn't, or the set isn't the person's. A
 * search's papers are OpenAlex's to count: the figure its page last saw can be behind, and
 * is 0 on a search not counted yet, so it says nothing about what a job would read.
 */
export async function papersIn(ctx: QueryCtx, { userId, workspaceId }: InWorkspace, set: Infer<typeof paperSetValidator>): Promise<number | null> {
  if (set.kind === "collection") {
    const collection = await ctx.db.get("collections", set.collectionId);
    return collection?.workspaceId === workspaceId ? collection.itemCount : null;
  }
  if (set.kind === "saved") return (await libraryCountRow(ctx, workspaceId))?.count ?? null;
  if (set.kind === "screening") {
    const job = await ctx.db.get("screeningJobs", set.jobId);
    if (!job || !(job.workspaceId === workspaceId)) return null;
    return (await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", set.jobId)).unique())?.qualified ?? null;
  }
  return null;
}

/** Reads the first paper of a Zotero range through the person's account, refusing a range Zotero has none in. */
export async function firstZoteroPaper(ctx: ActionCtx, userId: Id<"users">, { collectionKey, groupId }: { collectionKey?: string; groupId?: string }, first: number) {
  const read: { papers: unknown[] } = await ctx.runAction(internal.zotero.actions.papersOf, { userId, ...(collectionKey !== undefined ? { collectionKey } : {}), ...(groupId !== undefined ? { groupId } : {}), first, last: first });
  if (!read.papers.length) throw createError("VALIDATION_ERROR", "There are no Zotero items in that range.");
}
