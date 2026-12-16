/**
 * Rate Limiting for Convex Functions
 *
 * Uses convex-helpers token-bucket algorithm backed by the rateLimits table.
 * Mutations call rateLimit(ctx, ...) directly; actions delegate to the
 * `consume` internal mutation via ctx.runMutation.
 */

import { defineRateLimits } from "convex-helpers/server/rateLimit";
import { internalMutation, type MutationCtx } from "./functions";
import { v } from "convex/values";
import { OPENALEX_REQUEST_LIMITS } from "../../lib/openalex/request-limiter";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const { checkRateLimit, rateLimit, resetRateLimit } = defineRateLimits({
  "access-device": { kind: "token bucket", rate: 30, period: MINUTE, capacity: 12 },
  "access-device-total": { kind: "token bucket", rate: 1200, period: MINUTE, capacity: 600 },
  "access-poll": { kind: "token bucket", rate: 240, period: MINUTE, capacity: 120 },
  "access-call": { kind: "token bucket", rate: 120, period: MINUTE, capacity: 60 },
  "access-catalogue": { kind: "token bucket", rate: 30, period: MINUTE, capacity: 12 },
  "library-digest": { kind: "token bucket", rate: 3, period: HOUR, capacity: 3 },
  "profile-invitation": { kind: "token bucket", rate: 20, period: HOUR, capacity: 20 },
  "library-invitation": { kind: "token bucket", rate: 20, period: HOUR, capacity: 20 },
  // Applications to join communities one person sends (OS-31), each emailing its owners and editors.
  "community-application": { kind: "fixed window", rate: 10, period: DAY, start: 0 },
  "item-invitation": { kind: "token bucket", rate: 20, period: HOUR, capacity: 20 },
  // A screening's files mailed to a colleague (convex/screening/sending.ts): files under Openscholar's name, a few a day from one person.
  "screening-files": { kind: "token bucket", rate: 20, period: DAY, capacity: 20 },
  // The contact form on openscholar.ai (convex/contact.ts): a few messages an hour from one visitor, and a ceiling on
  // what everyone together can send a day.
  "contact-address": { kind: "token bucket", rate: 5, period: HOUR, capacity: 5 },
  "contact-all": { kind: "token bucket", rate: 500, period: DAY, capacity: 500 },
  "start-extraction": {
    kind: "token bucket",
    rate: 30,
    period: HOUR,
    capacity: 30,
  },
  "api-key-save": {
    kind: "token bucket",
    rate: 5,
    period: MINUTE,
    capacity: 5,
  },
  "checkout-session": {
    kind: "token bucket",
    rate: 3,
    period: MINUTE,
    capacity: 3,
  },
  "wallet-generate": {
    kind: "token bucket",
    rate: 60,
    period: MINUTE,
    capacity: 10,
  },
  "wallet-connect": {
    kind: "token bucket",
    rate: 5,
    period: MINUTE,
    capacity: 3,
  },
  // Per-user request-frequency cap for interactive batch AI actions.
  // 15/min with a full burst capacity matches the screening reference
  // contract and is permissive enough for paginated dashboards that
  // legitimately fire one batch per page settle, while still gating
  // auto-fire storms (manual-run wedge, language switch loops).
  "batch-screening": {
    kind: "token bucket",
    rate: 15,
    period: MINUTE,
    capacity: 15,
  },
  "batch-translation": {
    kind: "token bucket",
    rate: 15,
    period: MINUTE,
    capacity: 15,
  },
  // Checking a custom domain costs several DNS, certificate and proxy
  // requests, so it is capped three ways: per person, per library, and per
  // domain. The per-domain bucket is the tightest, because repeating the
  // same check learns nothing new.
  "domain-check-user": {
    kind: "token bucket",
    rate: 30,
    period: MINUTE,
    capacity: 30,
  },
  "domain-check-library": {
    kind: "token bucket",
    rate: 20,
    period: MINUTE,
    capacity: 20,
  },
  "domain-check-host": {
    kind: "token bucket",
    rate: 6,
    period: MINUTE,
    capacity: 6,
  },
  // OpenAlex requests one account makes on OpenScholar's shared key (#355), from the
  // Next.js server actions and from Convex actions alike, keyed by Clerk user ID. The day
  // is a fixed window from midnight UTC, so a day never allows more than its total.
  "openalex-minute": {
    kind: "token bucket",
    rate: OPENALEX_REQUEST_LIMITS.account.perMinute,
    period: MINUTE,
    capacity: OPENALEX_REQUEST_LIMITS.account.perMinute,
  },
  "openalex-day": {
    kind: "fixed window",
    rate: OPENALEX_REQUEST_LIMITS.account.perDay,
    period: DAY,
    start: 0,
  },
  // A signed-out visitor, counted by their hashed address (a key starting "visitor:"), gets the visitor's smaller allowance.
  "openalex-visitor-minute": {
    kind: "token bucket",
    rate: OPENALEX_REQUEST_LIMITS.visitor.perMinute,
    period: MINUTE,
    capacity: OPENALEX_REQUEST_LIMITS.visitor.perMinute,
  },
  "openalex-visitor-day": {
    kind: "fixed window",
    rate: OPENALEX_REQUEST_LIMITS.visitor.perDay,
    period: DAY,
    start: 0,
  },
});

/**
 * Counts `count` OpenAlex requests against an account, by its Clerk user ID, or against a
 * signed-out visitor, by a key starting "visitor:", with the visitor's smaller allowance.
 * False, counting none, when its minute or its day doesn't have that many left.
 */
export async function spendOpenAlexRequests(ctx: MutationCtx, clerkId: string, count: number): Promise<boolean> {
  const visitor = clerkId.startsWith("visitor:");
  const limits = [
    { name: visitor ? "openalex-visitor-minute" : "openalex-minute", key: clerkId, count },
    { name: visitor ? "openalex-visitor-day" : "openalex-day", key: clerkId, count },
  ] as const;
  for (const limit of limits) if (!(await checkRateLimit(ctx, limit)).ok) return false;
  for (const limit of limits) await rateLimit(ctx, { ...limit, throws: true });
  return true;
}

/**
 * Internal mutation for action endpoints that lack ctx.db.
 * Actions call this via ctx.runMutation(internal.lib.rateLimit.consume, ...).
 * Throws ConvexError with { kind: "RateLimited", name, retryAt } on limit breach.
 */
export const consume = internalMutation({
  args: {
    name: v.union(
      v.literal("start-extraction"),
      v.literal("api-key-save"),
      v.literal("checkout-session"),
      v.literal("wallet-generate"),
      v.literal("wallet-connect"),
      v.literal("batch-screening"),
      v.literal("batch-translation"),
      v.literal("domain-check-user"),
      v.literal("domain-check-library"),
      v.literal("domain-check-host")
    ),
    key: v.string(),
    count: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rateLimit(ctx, {
      name: args.name,
      key: args.key,
      count: args.count,
      throws: true,
    });
    return null;
  },
});
