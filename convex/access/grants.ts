import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { ADMIN, expiryDays, maxConnections, maxWorkspaces, offered, permissionIds, type Permission } from "../../lib/agent-access";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "../lib/functions";
import { refuseApps, requireAuth } from "../lib/auth";
import { writeAuditLogRecord } from "../lib/audit";
import { createError } from "../lib/errors";
import { rateLimit } from "../lib/rateLimit";
import { actorFor } from "../workspaces/actor";
import { isAdmin } from "../admins/access";
import { client, grantView, scope, secret, type Scope } from "./validators";

import { month } from "./budget";
import { requireAppUrl } from "../lib/env";

const day = 86400000;

const invalid = (message: string) => createError("VALIDATION_ERROR", message);
const unavailable = () => createError("NOT_FOUND", "This connection is no longer available.");
const audit = (ctx: MutationCtx, user: Doc<"users">, id: Id<"accessGrants">, action: string, fields?: Scope) =>
  writeAuditLogRecord(ctx, { userId: user.clerkId, action: "access." + action, metadata: { id, ...(fields && { permissions: fields.permissions.join(","), workspaces: fields.workspaces?.join(",") ?? "all", limit: String(fields.monthlyCredits ?? "") }) } });

function clean(value: string) {
  const text = value.trim();
  if (!text || text.length > 80 || /[\p{Cc}\p{Bidi_Control}]/u.test(text)) throw invalid("Use a name of up to 80 characters.");
  return text;
}
async function validate(ctx: QueryCtx, user: Doc<"users">, fields: Scope) {
  const { permissions, workspaces, monthlyCredits } = fields;
  if (!permissions.length || permissions.length > permissionIds.length || new Set(permissions).size !== permissions.length) throw invalid("Choose permissions.");
  // Site administration is an admin's to give, and nobody else is offered it.
  if (permissions.includes(ADMIN) && !(await isAdmin(ctx, user._id))) throw invalid("Choose permissions.");
  if (workspaces) {
    if (!workspaces.length || workspaces.length > maxWorkspaces || new Set(workspaces).size !== workspaces.length) throw invalid("Choose workspaces.");
    await Promise.all(workspaces.map((workspace) => actorFor(ctx, user, workspace)));
  }
  if (monthlyCredits !== undefined && (!permissions.includes("spend") || !Number.isSafeInteger(monthlyCredits) || monthlyCredits <= 0)) throw invalid("Enter a monthly credit limit greater than zero.");
  return { ...fields, name: clean(fields.name) };
}
async function own(ctx: QueryCtx, id: Id<"accessGrants">) {
  const user = await requireAuth(ctx);
  const grant = await ctx.db.get("accessGrants", id);
  if (!grant || grant.owner !== user._id || grant.revoked !== undefined) throw unavailable();
  return { grant, user };
}
const grants = (ctx: QueryCtx, user: Doc<"users">) => ctx.db.query("accessGrants").withIndex("by_owner_and_revoked", (q) => q.eq("owner", user._id).eq("revoked", undefined)).take(maxConnections);

async function issue(ctx: MutationCtx, fields: Scope, data: Pick<Doc<"accessGrants">, "client" | "prefix" | "expires" | "digest">) {
  const user = await requireAuth(ctx);
  const current = await grants(ctx, user);
  // A delayed scheduler cannot prevent a replacement key from being issued.
  const expired = current.filter(g => g.expires !== undefined && g.expires <= Date.now());
  for (const g of expired) await ctx.db.patch("accessGrants", g._id, { revoked: g.expires, digest: undefined });
  if (current.length - expired.length >= maxConnections) throw invalid("Revoke an unused connection first.");
  const id = await ctx.db.insert("accessGrants", { ...await validate(ctx, user, fields), ...data, owner: user._id, month: month(), used: 0, requests: 0 });
  if (data.expires) await ctx.scheduler.runAt(data.expires, internal.access.grants.expireKey, { id });
  await audit(ctx, user, id, data.client ? "connected" : "created", fields);
  return id;
}

export const expireKey = internalMutation({
  args: { id: v.id("accessGrants") }, returns: v.null(),
  handler: async (ctx, { id }) => {
    const grant = await ctx.db.get("accessGrants", id);
    if (grant?.expires && grant.expires <= Date.now() && grant.revoked === undefined) {
      await ctx.db.patch("accessGrants", id, { revoked: grant.expires, digest: undefined });
    }
    return null;
  },
});

export const list = query({
  args: { paginationOpts: paginationOptsValidator }, returns: paginationResultValidator(grantView),
  handler: async (ctx, { paginationOpts }) => {
    await refuseApps(ctx);
    const user = await requireAuth(ctx);
    const page = await ctx.db.query("accessGrants").withIndex("by_owner_and_revoked", q => q.eq("owner", user._id).eq("revoked", undefined)).order("desc").paginate(paginationOpts);
    // One given site administration by someone who has since stopped being an admin no longer has it (./calls.ts `authorize`), and is shown without it.
    const admin = await isAdmin(ctx, user._id);
    return { ...page, page: page.page.map(({ _id, _creationTime, owner, digest, revoked, ...view }) => ({ ...view, permissions: offered(view.permissions, admin), id: _id })) };
  },
});

export const save = mutation({
  args: { id: v.id("accessGrants"), fields: scope }, returns: v.null(),
  handler: async (ctx, { id, fields }) => {
    await refuseApps(ctx);
    const { user } = await own(ctx, id);
    await ctx.db.patch("accessGrants", id, { ...await validate(ctx, user, fields), monthlyCredits: fields.monthlyCredits });
    await audit(ctx, user, id, "updated", fields);
    return null;
  },
});
export const revoke = mutation({
  args: { id: v.id("accessGrants") }, returns: v.null(),
  handler: async (ctx, { id }) => {
    await refuseApps(ctx);
    const { user } = await own(ctx, id);
    await ctx.db.patch("accessGrants", id, { revoked: Date.now(), digest: undefined });
    await audit(ctx, user, id, "revoked");
    return null;
  },
});

export const keyRequest = v.union(v.object({ fields: scope, days: v.number() }), v.object({ rotate: v.id("accessGrants") }));
export const putKey = internalMutation({
  args: { request: keyRequest, ...secret }, returns: v.null(),
  handler: async (ctx, { request, ...token }) => {
    await refuseApps(ctx);
    if ("rotate" in request) {
      const { grant, user } = await own(ctx, request.rotate);
      if (!grant.prefix || !grant.expires || grant.expires <= Date.now()) throw unavailable();
      await ctx.db.patch("accessGrants", grant._id, token);
      await audit(ctx, user, grant._id, "rotated");
    } else {
      if (!expiryDays.some((d) => d === request.days)) throw invalid("Choose a key duration.");
      await issue(ctx, request.fields, { ...token, expires: Date.now() + request.days * day });
    }
    return null;
  },
});

/** Where the person approves a connection and changes what it may do. */
/** Where the person manages connections. With `open`, the address opens that connection with one more permission switched on, ready to save. */
export function settingsUrl(open?: { connection: Id<"accessGrants">; allow: Permission }) {
  const url = new URL("/settings/connections", requireAppUrl());
  if (open) for (const [key, value] of Object.entries(open)) url.searchParams.set(key, value);
  return url.href;
}
export const lifetime = 600;
export const interval = 5;
const recoveryDeadline = (row: Doc<"accessRequests">) => Math.max(row.expires, (row.lastPoll ?? 0) + 60_000);
export const begin = internalMutation({
  args: { source: v.string(), deviceHash: v.string(), code: v.string(), client }, returns: v.null(),
  handler: async (ctx, { deviceHash, code, client, source }) => {
    await rateLimit(ctx, { name: "access-device", key: source, throws: true });
    await rateLimit(ctx, { name: "access-device-total", key: "setup", throws: true });
    if (client.icon && !/^(?:[a-z0-9-]{1,32}|\p{Extended_Pictographic}\uFE0F?)$/u.test(client.icon)) throw invalid("Use an emoji or a short icon name.");
    const id = await ctx.db.insert("accessRequests", {
      client: { ...client, name: clean(client.name), device: client.device && clean(client.device) },
      deviceHash, code, expires: Date.now() + lifetime * 1000,
    });
    await ctx.scheduler.runAfter(lifetime * 1000, internal.access.grants.expire, { id });
    return null;
  },
});
export const expire = internalMutation({
  args: { id: v.id("accessRequests") }, returns: v.null(),
  handler: async (ctx, { id }) => {
    const request = await ctx.db.get("accessRequests", id);
    if (request) {
      if (request.grant) {
        const grant = await ctx.db.get("accessGrants", request.grant);
        if (grant && grant.revoked === undefined && grant.lastUsed === undefined) {
          // A last-second exchange still needs time to verify the credential.
          if (grant.digest && recoveryDeadline(request) > Date.now()) {
            await ctx.scheduler.runAt(recoveryDeadline(request), internal.access.grants.expire, { id });
            return;
          }
          await ctx.db.patch("accessGrants", grant._id, { revoked: Date.now(), digest: undefined });
        }
      }
      await ctx.db.delete("accessRequests", id);
    }
    return null;
  },
});
const byCode = (ctx: QueryCtx, code: string) =>
  ctx.db.query("accessRequests").withIndex("by_code", (q) => q.eq("code", code)).unique();
export const request = query({
  args: { code: v.string() }, returns: v.union(client, v.object({ grant: v.id("accessGrants") }), v.null()),
  handler: async (ctx, { code }) => {
    await refuseApps(ctx);
    const user = await requireAuth(ctx);
    const row = await byCode(ctx, code);
    if (!row || row.declined) return null;
    if (!row.grant) return row.client;
    const grant = await ctx.db.get("accessGrants", row.grant);
    return grant?.owner === user._id && grant.revoked === undefined ? { grant: grant._id } : null;
  },
});
export const decide = mutation({
  args: { code: v.string(), fields: v.union(scope, v.null()) }, returns: v.union(v.id("accessGrants"), v.null()),
  handler: async (ctx, { code, fields }) => {
    await refuseApps(ctx);
    await requireAuth(ctx);
    const row = await byCode(ctx, code);
    if (!row || row.grant || row.declined || row.expires <= Date.now()) throw unavailable();
    const grant = fields ? await issue(ctx, fields, { client: row.client }) : null;
    await ctx.db.patch("accessRequests", row._id, grant ? { grant } : { declined: true });
    return grant;
  },
});

export const exchange = internalMutation({
  args: { source: v.string(), deviceHash: v.string(), digest: v.string() }, returns: v.string(),
  handler: async (ctx, { deviceHash, digest, source }) => {
    await rateLimit(ctx, { name: "access-poll", key: source, throws: true });
    const row = await ctx.db.query("accessRequests").withIndex("by_deviceHash", (q) => q.eq("deviceHash", deviceHash)).unique();
    if (!row || recoveryDeadline(row) <= Date.now()) return "expired_token";
    if (row.declined) return "access_denied";
    if (!row.grant) {
      if (row.expires <= Date.now()) return "expired_token";
      if (row.lastPoll && Date.now() - row.lastPoll < interval * 1000) return "slow_down";
      await ctx.db.patch("accessRequests", row._id, { lastPoll: Date.now() });
      return "authorization_pending";
    }
    const grant = await ctx.db.get("accessGrants", row.grant);
    if (!grant || grant.revoked !== undefined) return "access_denied";
    if (grant.digest) return grant.lastUsed === undefined && grant.digest === digest ? "ok" : "expired_token";
    if (row.expires <= Date.now()) return "expired_token";
    await ctx.db.patch("accessGrants", grant._id, { digest });
    await ctx.db.patch("accessRequests", row._id, { lastPoll: Date.now() });
    return "ok";
  },
});
