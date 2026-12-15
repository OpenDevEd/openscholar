import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { operations } from "../../lib/access-operations";
import { permissions, usedThisMonth, type Permission } from "../../lib/agent-access";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, internalQuery } from "../lib/functions";
import { requireActiveUser } from "../lib/auth";
import { writeAuditLogRecord } from "../lib/audit";
import { createError } from "../lib/errors";
import { rateLimit } from "../lib/rateLimit";
import { workspaceValidator, workspacesAction } from "../organizations/queries";
import { actorFor, personalWorkspaceOf } from "../workspaces/actor";
import { adjust } from "./budget";
import { scope } from "./validators";

const denied = () => createError("FORBIDDEN", "No access to this workspace or resource.");
function requirePermission(grant: Doc<"accessGrants">, key: Permission) {
  if (!grant.permissions.includes(key)) throw createError("FORBIDDEN", "Missing permission: " + permissions[key]);
}

export const authorize = internalMutation({
  args: {
    digest: v.string(), operation: v.string(), workspaceId: v.optional(v.id("workspaces")),
    requestId: v.optional(v.string()), fingerprint: v.optional(v.string()), maximum: v.optional(v.number()),
    screening: v.optional(v.id("screeningJobs")), report: v.optional(v.string()), organize: v.optional(v.boolean()),
    charge: v.optional(v.boolean()), readsModels: v.optional(v.boolean()),
  },
  returns: v.object({ userId: v.id("users"), grant: v.id("accessGrants"), call: v.optional(v.id("accessCalls")), replay: v.optional(v.string()), failed: v.optional(v.boolean()), name: v.string(), permissions: scope.fields.permissions, monthlyCredits: v.optional(v.number()), used: v.number() }),
  handler: async (ctx, { digest, operation, workspaceId, requestId, fingerprint, maximum, screening, report, organize, charge, readsModels }) => {
    const grant = await ctx.db.query("accessGrants").withIndex("by_digest", q => q.eq("digest", digest)).unique();
    if (!grant || grant.revoked !== undefined || (grant.expires && grant.expires <= Date.now())) throw createError("UNAUTHENTICATED", "Credential expired or revoked.");
    const user = await requireActiveUser(ctx, grant.owner);
    await rateLimit(ctx, { name: "access-call", key: grant._id, throws: true });
    const entry = operations.get(operation);
    if (operation !== "workspaces") {
      if (!entry || !workspaceId || (grant.workspaces && !grant.workspaces.includes(workspaceId))) throw denied();
      await actorFor(ctx, user, workspaceId);
      for (const key of entry.needs) requirePermission(grant, key);
      if (charge) requirePermission(grant, "card");
      if (organize) requirePermission(grant, "organize");
      if (readsModels) requirePermission(grant, "spend");
      if (screening && (await ctx.db.get("screeningJobs", screening))?.workspaceId !== workspaceId) throw denied();
      if (report) {
        const row = await ctx.db.query("reports").withIndex("by_key", q => q.eq("key", report)).unique();
        if (row && row.workspaceId !== workspaceId) throw denied();
      }
    }
    const info = { userId: user._id, grant: grant._id, name: grant.name, permissions: grant.permissions, monthlyCredits: grant.monthlyCredits, used: usedThisMonth(grant, new Date(Date.now())) };
    if (entry?.write) {
      if (!requestId || !fingerprint) throw createError("VALIDATION_ERROR", "Supply a unique requestId for each change.");
      const past = await ctx.db.query("accessCalls").withIndex("by_grant_and_requestId", q => q.eq("grant", grant._id).eq("requestId", requestId)).unique();
      if (past) {
        if (past.fingerprint !== fingerprint) throw createError("CONFLICT", "This requestId belongs to a different request.");
        if (past.result === undefined) throw createError("CONFLICT", Date.now() - past._creationTime > 15 * 60_000 ? "The outcome of this request is unknown. Check its state before using a new ID." : "Request in progress. Check its status before retrying.");
        return { ...info, replay: past.result, failed: past.failed };
      }
    }
    await ctx.db.patch("accessGrants", grant._id, { lastUsed: Date.now(), requests: grant.requests + 1 });
    await writeAuditLogRecord(ctx, { userId: user.clerkId, action: "access.call", metadata: { grant: grant._id, name: grant.name, operation, ...(workspaceId && { workspaceId }), ...(requestId && { requestId }) } });
    if (!entry?.write) return info;
    const call = await ctx.db.insert("accessCalls", { grant: grant._id, workspace: workspaceId, operation, requestId, fingerprint, maximum });
    return { ...info, call };
  },
});

export const workspaces = internalQuery({
  args: { grant: v.id("accessGrants"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(workspaceValidator),
  handler: async (ctx, { grant, paginationOpts }) => {
    const row = await ctx.db.get("accessGrants", grant);
    if (!row || row.revoked !== undefined) throw denied();
    const user = await requireActiveUser(ctx, row.owner);
    const actor = await actorFor(ctx, user, await personalWorkspaceOf(ctx, row.owner));
    const result = await workspacesAction.run(ctx, { ...actor, author: "user" }, { paginationOpts });
    return { ...result, page: result.page.filter(w => !row.workspaces || row.workspaces.includes(w.workspaceId)) };
  },
});

export const reserve = internalMutation({
  args: { call: v.id("accessCalls"), amount: v.number(), reservedIn: v.optional(v.string()) }, returns: v.string(),
  handler: async (ctx, args) => adjust(ctx, args.call, args.amount, args.reservedIn),
});
export const complete = internalMutation({
  args: { call: v.id("accessCalls"), result: v.string(), failed: v.optional(v.boolean()) }, returns: v.null(),
  handler: async (ctx, { call, result, failed }) => {
    const row = await ctx.db.get("accessCalls", call);
    if (!row) throw denied();
    await ctx.db.patch("accessCalls", call, { result, failed });
    return null;
  },
});
