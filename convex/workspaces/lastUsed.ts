// The organization a person last worked in, kept on their account (users.lastWorkspace) as well as in each browser's
// cookie (lib/workspaces/look-cache.ts): a browser that has never been used, or has been cleared, asks here, so the
// person starts where they left off on another device rather than in their own workspace (proxy.ts).
import { v } from "convex/values";
import { mutation, query } from "../lib/functions";
import { getCurrentUser } from "../lib/auth";
import { createError } from "../lib/errors";
import { actorIn } from "./actor";
import { organizationAt } from "../organizations/read";

/** Slugs are short; a longer one isn't an organization's address. */
const SLUG_MAX = 200;

/** The slug of the organization the person last worked in, while they are still its member; null for their own workspace. */
export const get = query({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    const slug = user?.lastWorkspace;
    if (!user || !slug) return null;
    const organization = await organizationAt(ctx, slug);
    const workspace = organization && (await ctx.db.query("workspaces").withIndex("by_organizationId", (q) => q.eq("organizationId", organization._id)).unique());
    return workspace && (await actorIn(ctx, user, workspace._id)) ? slug : null;
  },
});

/** Keeps the workspace a page was opened in as the one the person last worked in: an organization by its slug, or null for their own. */
export const remember = mutation({
  args: { slug: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { slug }) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    if (slug !== null && (!slug || slug.length > SLUG_MAX)) throw createError("VALIDATION_ERROR", "That isn't an organization's address.");
    if ((user.lastWorkspace ?? null) !== slug) await ctx.db.patch("users", user._id, { lastWorkspace: slug ?? undefined });
    return null;
  },
});
