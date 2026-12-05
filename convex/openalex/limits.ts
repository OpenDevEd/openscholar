import { v } from "convex/values";
import { mutation } from "../lib/functions";
import { createError } from "../lib/errors";
import { getIdentity } from "../lib/auth";
import { spendOpenAlexRequests } from "../lib/rateLimit";

function checkCount(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 1_000) throw createError("VALIDATION_ERROR", "Count whole requests, from 1 to 1,000");
}

/**
 * Counts OpenAlex requests a server action is about to make for the signed-in account.
 * False when the account's minute or day is spent; the action then answers with the
 * limit instead of asking OpenAlex.
 */
export const spend = mutation({
  args: { count: v.number() },
  returns: v.boolean(),
  handler: async (ctx, { count }) => {
    const identity = await getIdentity(ctx);
    if (!identity) throw createError("UNAUTHENTICATED", "Sign in to search");
    checkCount(count);
    return await spendOpenAlexRequests(ctx, identity.subject, count);
  },
});

/**
 * Counts OpenAlex requests a server action is about to make for a signed-out visitor, by their hashed address, against
 * the visitor's smaller allowance. The app runs as several server processes, and one that counted in its own memory
 * would give a visitor the whole allowance on each. Only the app's server calls this, with the shared secret: it is
 * what knows the address, and a function anyone could call could spend any address's allowance.
 */
export const spendAsVisitor = mutation({
  args: { secret: v.string(), address: v.string(), count: v.number() },
  returns: v.boolean(),
  handler: async (ctx, { secret, address, count }) => {
    const expected = process.env.FREE_QUERIES_SECRET;
    if (!expected || secret !== expected) throw createError("FORBIDDEN", "Not allowed");
    checkCount(count);
    return await spendOpenAlexRequests(ctx, `visitor:${address}`, count);
  },
});
