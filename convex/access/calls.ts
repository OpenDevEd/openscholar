import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { CHANGE_PAPERS_NEEDS, administers, bulkNeeds, bulkable, isCall, noAction, operations, personal, uploadNeeds } from "../../lib/access-operations";
import { ADMIN, offered, permissions, usedThisMonth, type Permission } from "../../lib/agent-access";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { internalMutation, internalQuery } from "../lib/functions";
import { isAdmin } from "../admins/access";
import { requireActiveUser } from "../lib/auth";
import { writeAuditLogRecord } from "../lib/audit";
import { createError } from "../lib/errors";
import { rateLimit } from "../lib/rateLimit";
import { workspaceValidator, workspacesAction } from "../organizations/queries";
import { actorFor, actorIn, personalWorkspaceOf } from "../workspaces/actor";
import { adjust } from "./budget";
import { settingsUrl } from "./grants";
import { scope } from "./validators";

const denied = () => createError("FORBIDDEN", "No access to this workspace or resource.");
function requirePermission(grant: Doc<"accessGrants">, key: Permission) {
  if (!grant.permissions.includes(key)) throw createError("FORBIDDEN", `This connection lacks the permission "${permissions[key]}". Only the person can switch it on. Give them this link, which opens the connection with it ready to save: ${settingsUrl({ connection: grant._id, allow: key })}`);
}

/**
 * The workspace that owns what a call names by ID, for what an action checks against the person and not against the
 * workspace it runs in: a community, or what stands for one (an invitation or an application to it, a hand-off it
 * made), an author profile, and an organization. Null for the ID of anything else, and for one that's gone.
 */
async function homeOf(ctx: Pick<QueryCtx, "db">, id: string) {
  const applicationId = ctx.db.normalizeId("libraryApplications", id);
  const handoffId = ctx.db.normalizeId("evidenceLibraryHandoffs", id);
  const invitationId = ctx.db.normalizeId("itemInvitations", id);
  // An invitation to anything but a community is to the person, and is theirs to answer (`personal`).
  const invitation = invitationId ? await ctx.db.get("itemInvitations", invitationId) : null;
  const libraryId =
    (applicationId ? (await ctx.db.get("libraryApplications", applicationId))?.libraryId : null) ??
    (handoffId ? (await ctx.db.get("evidenceLibraryHandoffs", handoffId))?.libraryId : null) ??
    ctx.db.normalizeId("evidenceLibraries", invitation?.kind === "library" ? invitation.item : id);
  if (libraryId) return (await ctx.db.get("evidenceLibraries", libraryId))?.workspaceId ?? null;
  const profileId = ctx.db.normalizeId("authorProfiles", id);
  if (profileId) return (await ctx.db.get("authorProfiles", profileId))?.workspaceId ?? null;
  const organizationId = ctx.db.normalizeId("organizations", id);
  return organizationId ? ((await ctx.db.query("workspaces").withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId)).unique())?._id ?? null) : null;
}

/**
 * Checks a call before anything runs: the credential, the workspace, the permissions the
 * action needs, and what a connection limited to some workspaces may not reach from them.
 * A change, a bulk change and a call that spends get a row of their own, which a retry of
 * the same requestId is answered from. `of` is the action a run_many call runs, and `change`
 * the requestId of the bulk change an undo call puts back.
 */
export const authorize = internalMutation({
  args: {
    digest: v.string(), operation: v.string(), workspaceId: v.optional(v.id("workspaces")),
    requestId: v.optional(v.string()), fingerprint: v.optional(v.string()), maximum: v.optional(v.number()),
    screening: v.optional(v.id("screeningJobs")), report: v.optional(v.string()), organize: v.optional(v.boolean()),
    charge: v.optional(v.boolean()), readsModels: v.optional(v.boolean()), sends: v.optional(v.string()),
    of: v.optional(v.string()), change: v.optional(v.string()), named: v.optional(v.array(v.string())), destinations: v.optional(v.array(v.string())), helper: v.optional(v.string()),
  },
  returns: v.object({
    userId: v.id("users"), grant: v.id("accessGrants"), call: v.optional(v.id("accessCalls")), replay: v.optional(v.string()), failed: v.optional(v.boolean()),
    /** The call of the bulk change an undo puts back. */
    undoes: v.optional(v.id("accessCalls")),
    name: v.string(), person: v.string(), permissions: scope.fields.permissions, monthlyCredits: v.optional(v.number()), used: v.number(), expires: v.optional(v.number()),
    /** Given some of the person's workspaces, not every one they are in. */
    limited: v.optional(v.boolean()),
    /** The person is one of Openscholar's admins: site administration exists for this connection. */
    admin: v.optional(v.boolean()),
  }),
  handler: async (ctx, { digest, operation, workspaceId, requestId, fingerprint, maximum, screening, report, organize, charge, readsModels, sends, of, change, named, destinations, helper }) => {
    const grant = await ctx.db.query("accessGrants").withIndex("by_digest", q => q.eq("digest", digest)).unique();
    if (!grant || grant.revoked !== undefined || (grant.expires && grant.expires <= Date.now())) throw createError("UNAUTHENTICATED", "Credential expired or revoked.");
    const user = await requireActiveUser(ctx, grant.owner);
    await rateLimit(ctx, { name: "access-call", key: grant._id, throws: true });
    const entry = operations.get(operation);
    const own = isCall(operation) ? operation : undefined;
    const bulk = own === "run_many" || own === "change_papers";
    // Site administration is an admin's alone, by the admin list as it stands at this call: for anyone else it is a
    // name no action has, whatever their connection was once given.
    const admin = await isAdmin(ctx, user._id);
    const site = administers(entry);
    if (!admin && (site || administers(of === undefined ? undefined : operations.get(of)))) throw createError("VALIDATION_ERROR", noAction(of ?? operation));
    let undoes: Id<"accessCalls"> | undefined;
    // workspaces, brief and find are about the connection itself, and name no workspace.
    if (entry || bulk || own === "undo") {
      if (!workspaceId || (grant.workspaces && !grant.workspaces.includes(workspaceId))) throw denied();
      await actorFor(ctx, user, workspaceId);
      let needs: Permission[] | undefined = entry?.needs;
      if (own === "run_many") needs = of === undefined ? undefined : bulkable(of)?.needs;
      if (own === "change_papers") needs = CHANGE_PAPERS_NEEDS;
      if (own === "undo") {
        const made = change === undefined ? null : await ctx.db.query("accessCalls").withIndex("by_grant_and_requestId", q => q.eq("grant", grant._id).eq("requestId", change)).unique();
        if (!made?.of || made.workspace !== workspaceId) throw createError("NOT_FOUND", "This connection made no bulk change with that requestId in this workspace.");
        needs = bulkNeeds(made.of);
        undoes = made._id;
      }
      if (!needs) throw denied();
      // A reviewer sends a report's files as its author does (reports/nextPdf:attachNextPdfAsReviewer): for sending one, site administration stands in for Prepare reports.
      const sendsAsReviewer = admin && grant.permissions.includes(ADMIN) && operation.startsWith("files/uploads:");
      for (const key of needs) if (!(sendsAsReviewer && key === "prepare")) requirePermission(grant, key);
      if (charge) requirePermission(grant, "card");
      if (organize) requirePermission(grant, "organize");
      if (readsModels) requirePermission(grant, "spend");
      // A file is sent under the permission of what it is for.
      if (entry?.policy === "upload") {
        const need = uploadNeeds.get(sends ?? "");
        if (!need) throw denied();
        if (!(sendsAsReviewer && need === "prepare")) requirePermission(grant, need);
      }
      if (screening && (await ctx.db.get("screeningJobs", screening))?.workspaceId !== workspaceId) throw denied();
      // Site administration is about all of Openscholar: the workspace its call names limits nothing it reaches.
      if (report && !site) {
        const row = await ctx.db.query("reports").withIndex("by_key", q => q.eq("key", report)).unique();
        if (row && row.workspaceId !== workspaceId) throw denied();
      }
      if (grant.workspaces && !site) {
        // A move's destination is a workspace this connection was given too.
        for (const to of destinations ?? []) {
          const destination = ctx.db.normalizeId("workspaces", to);
          if (destination && !grant.workspaces.includes(destination)) throw denied();
        }
        // What is the person's own wherever it is belongs with their own workspace.
        const own = grant.workspaces.includes(await personalWorkspaceOf(ctx, grant.owner));
        if (!own && personal.has(of ?? operation)) throw createError("FORBIDDEN", "This is about what is the person's own, which a connection reaches only when their own workspace is one of its workspaces.");
        // A community is the person's whichever workspace a call names (evidenceLibraries/assistant.ts), and so is an
        // author profile, so a connection limited to some workspaces reaches only the ones in them. One shared with the
        // person from a workspace they aren't in is theirs alone: it is managed, or changed, only by a connection given
        // their own workspace.
        const manages = (entry?.write ?? true) || needs.includes("communities");
        for (const id of named ?? []) {
          const home = await homeOf(ctx, id);
          if (!home || grant.workspaces.includes(home)) continue;
          if (await actorIn(ctx, user, home)) throw denied();
          if (manages && !own) throw denied();
        }
      }
    }
    const info = {
      userId: user._id, grant: grant._id, name: grant.name, person: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email,
      permissions: offered(grant.permissions, admin), monthlyCredits: grant.monthlyCredits, used: usedThisMonth(grant, new Date(Date.now())), ...(grant.expires ? { expires: grant.expires } : {}), ...(undoes ? { undoes } : {}), ...(grant.workspaces ? { limited: true } : {}), ...(admin ? { admin: true } : {}),
    };
    const changes = entry?.write || bulk;
    if (changes) {
      if (!requestId || !fingerprint) throw createError("VALIDATION_ERROR", "Supply a unique requestId for each change.");
      const past = await ctx.db.query("accessCalls").withIndex("by_grant_and_requestId", q => q.eq("grant", grant._id).eq("requestId", requestId)).unique();
      if (past) {
        if (past.fingerprint !== fingerprint) throw createError("CONFLICT", "This requestId belongs to a different request.");
        if (past.result === undefined) throw createError("CONFLICT", Date.now() - past._creationTime > 15 * 60_000 ? "The outcome of this request is unknown. Check its state before using a new ID." : "Request in progress. Check its status before retrying.");
        return { ...info, replay: past.result, failed: past.failed };
      }
    }
    await ctx.db.patch("accessGrants", grant._id, { lastUsed: Date.now(), requests: grant.requests + 1, ...(helper && helper !== grant.helper ? { helper } : {}) });
    await writeAuditLogRecord(ctx, { userId: user.clerkId, action: "access.call", metadata: { grant: grant._id, name: grant.name, operation, ...(of && { of }), ...(workspaceId && { workspaceId }), ...(requestId && changes && { requestId }), ...(change && { change }) } });
    // A read that spends has a row too, for what it holds to be counted against (./budget.ts). Nothing is answered from it again.
    if (!changes && entry?.policy !== "spend") return info;
    const call = await ctx.db.insert("accessCalls", { grant: grant._id, workspace: workspaceId, operation, ...(changes ? { requestId, fingerprint } : {}), maximum, ...(bulk ? { of: own === "run_many" ? of : own } : {}) });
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

/**
 * Whether a credential's person is one of Openscholar's admins, asked before a call that names site administration is
 * looked at any further (./http.ts): no for a credential that no longer counts, as for anyone else.
 */
export const admin = internalQuery({
  args: { digest: v.string() }, returns: v.boolean(),
  handler: async (ctx, { digest }) => {
    const grant = await ctx.db.query("accessGrants").withIndex("by_digest", q => q.eq("digest", digest)).unique();
    return !!grant && grant.revoked === undefined && !(grant.expires && grant.expires <= Date.now()) && (await isAdmin(ctx, grant.owner));
  },
});

/** Counts a read of the public catalogue against its reader's address: it is open to anyone, and loads every action's definition. */
export const browse = internalMutation({
  args: { source: v.string() }, returns: v.null(),
  handler: async (ctx, { source }) => {
    await rateLimit(ctx, { name: "access-catalogue", key: source, throws: true });
    return null;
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
