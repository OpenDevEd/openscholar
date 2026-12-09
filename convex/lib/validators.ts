import { v, type Infer, type Validator } from "convex/values";
import type { Doc, TableNames } from "../_generated/dataModel";
import { MAX_METADATA_FIELDS, MAX_VERIFIED_EMAILS, capped } from "./listCaps";
import { locales } from "../../i18n/config";

/**
 * Compile-time invariant: the runtime row type for `T` is exactly the
 * `Infer<>` shape of the mirror validator `V`. Drift in either direction
 * collapses this type to a string literal that fails to assign to `true`,
 * surfacing the bug under `tsc --noEmit`.
 *
 * Used as:
 *   const _check_xValidator: AssertExactDoc<"x", typeof xValidator> = true;
 *
 * Place the `_check_` line directly under each mirror validator — it is
 * the structural contract.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AssertExactDoc<T extends TableNames, V extends Validator<any, any, any>> =
  [Doc<T>] extends [Infer<V>]
    ? [Infer<V>] extends [Doc<T>]
      ? true
      : "validator has fields the table does not (validator is wider)"
    : "table has fields the validator does not (validator is narrower)";

export const planValidator = v.union(
  v.literal("free"),
  v.literal("go"),
  v.literal("pro"),
  v.literal("enterprise")
);
export type PlanType = "free" | "go" | "pro" | "enterprise";

export const subscriptionStatusValidator = v.union(
  v.literal("active"),
  v.literal("past_due"),
  v.literal("canceled"),
  v.literal("trialing"),
  v.literal("incomplete"),
  v.literal("incomplete_expired"),
  v.literal("unpaid"),
  v.literal("paused")
);
export type SubscriptionStatus =
  | "active"
  | "past_due"
  | "canceled"
  | "trialing"
  | "incomplete"
  | "incomplete_expired"
  | "unpaid"
  | "paused";

export const userStateValidator = v.union(
  v.literal("active"),
  v.literal("suspended"),
  v.literal("deleted")
);

export const creditTransactionTypeValidator = v.union(
  v.literal("purchase"),
  v.literal("usage"),
  v.literal("grant"),
  v.literal("refund"),
  v.literal("expiry")
);

export const apiKeyProviderValidator = v.union(
  v.literal("openai"),
  v.literal("anthropic"),
  v.literal("google"),
  v.literal("openrouter")
);
/** Most API keys one person stores: saving a provider's key replaces the one before. */
export const MAX_API_KEYS_PER_USER = apiKeyProviderValidator.members.length;

export const analyticsChoiceValidator = v.union(v.literal("granted"), v.literal("denied"));

/** An institution a person or a report's author was at: OpenAlex's where it has it (I…), with its country, and its ROR ID where OpenAlex or ROR know it. */
export const affiliationValidator = v.object({ id: v.union(v.string(), v.null()), name: v.string(), country: v.string(), ror: v.optional(v.string()) });
/** The most institutions a person's profile lists. */
export const PROFILE_AFFILIATIONS_MAX = 10;
/** What the profile setup asks (users/profileSetup.ts): their institutions, ORCID iD and the emails they want from Openscholar. */
export const profileValidator = v.object({
  affiliations: capped(v.array(affiliationValidator), PROFILE_AFFILIATIONS_MAX),
  orcid: v.string(),
  emails: v.object({ updates: v.boolean(), news: v.boolean(), research: v.boolean() }),
});

export const userFields = {
  clerkId: v.string(),
  email: v.string(),
  /** Every address Clerk has verified on the account, in lower case, its own among them: an invitation to any of them is theirs. Kept by the Clerk webhook. */
  verifiedEmails: capped(v.optional(v.array(v.string())), MAX_VERIFIED_EMAILS),
  firstName: v.optional(v.string()),
  lastName: v.optional(v.string()),
  avatarUrl: v.optional(v.string()),
  state: userStateValidator,
  lastLoginAt: v.optional(v.number()),
  /** Their latest answer to the cookie banner, on any device. Without "granted", analytics from the server don't name them (./analytics.ts). */
  analyticsConsent: v.optional(v.object({ choice: analyticsChoiceValidator, at: v.number() })),
  profile: v.optional(profileValidator),
  /** The language they chose, on any device: every browser they are signed in on follows it (components/profile/profile-setup.tsx). */
  locale: v.optional(v.string()),
  /** When they finished or skipped the profile setup. Until either, a new account gets it in front of every page. */
  onboarding: v.optional(v.object({ finishedAt: v.optional(v.number()), skippedAt: v.optional(v.number()) })),
  /** The organization, by its address's slug, the person last worked in; none for their own workspace. A browser that has never been used remembers nothing, so it opens there (convex/workspaces/lastUsed.ts, proxy.ts). */
  lastWorkspace: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

/** Accounts one read of Clerk's lists (../users/verifiedEmails.ts), each with the addresses Clerk verified on it. */
export const CLERK_USERS_PAGE = 100;
export const verifiedEmailsPageValidator = capped(v.array(v.object({ clerkId: v.string(), verifiedEmails: capped(v.array(v.string()), MAX_VERIFIED_EMAILS) })), CLERK_USERS_PAGE);

export const userValidator = v.object({
  _id: v.id("users"),
  _creationTime: v.number(),
  ...userFields,
});

const _check_userValidator: AssertExactDoc<"users", typeof userValidator> = true;
void _check_userValidator;

// The credits row is a pure anchor — a per-user pointer that gives the
// balance sharded counters a stable key. Balances (`free`, `paid`) are
// the live counts of `balanceFreeCounter` / `balancePaidCounter` (see
// `convex/credits/balanceCounter.ts`), each updated by signed deltas in
// `recordTransactionCounters` when a `creditTransactions` row inserts.
// Schema kept minimal on purpose — anything that previously read
// `credits.{freeBalance|paidBalance|lifetimeUsed}` now calls `readBalance`.
export const creditsFields = {
  userId: v.id("users"),
  createdAt: v.number(),
};

export const creditsValidator = v.object({
  _id: v.id("credits"),
  _creationTime: v.number(),
  ...creditsFields,
});

const _check_creditsValidator: AssertExactDoc<"credits", typeof creditsValidator> = true;
void _check_creditsValidator;

export const creditBalanceValidator = v.object({
  free: v.number(),
  paid: v.number(),
  total: v.number(),
});

export const subscriptionFields = {
  userId: v.id("users"),
  stripeSubscriptionId: v.optional(v.string()),
  stripeCustomerId: v.optional(v.string()),
  plan: planValidator,
  status: subscriptionStatusValidator,
  currentPeriodStart: v.optional(v.number()),
  currentPeriodEnd: v.optional(v.number()),
  cancelAtPeriodEnd: v.optional(v.boolean()),
  canceledAt: v.optional(v.number()),
  pastDueSince: v.optional(v.number()),
  creditsPerMonth: v.optional(v.number()),
  seats: v.optional(v.number()),
  pendingFromPlan: v.optional(planValidator),
  pendingToPlan: v.optional(planValidator),
  pendingChangeTimestamp: v.optional(v.number()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const subscriptionValidator = v.object({
  _id: v.id("subscriptions"),
  _creationTime: v.number(),
  ...subscriptionFields,
});

const _check_subscriptionValidator: AssertExactDoc<"subscriptions", typeof subscriptionValidator> = true;
void _check_subscriptionValidator;

export const billingTypeValidator = v.union(
  v.literal("extraction_llm"),
  v.literal("embedding"),
  v.literal("screening"),
  v.literal("chat"),
  v.literal("search"),
  v.literal("translation"),
  v.literal("wallet_api"),
);

export const creditTransactionFields = {
  creditsId: v.id("credits"),
  userId: v.optional(v.id("users")),
  type: creditTransactionTypeValidator,
  creditType: v.union(v.literal("free"), v.literal("paid")),
  // `amount` is a signed ledger entry: positive for grants / purchases /
  // refund-in, negative for usage / refund-out. The sharded balance counters sum these
  // to produce the current balance, so no `balanceAfter` snapshot is recorded (it would
  // be stale the instant a concurrent insert lands).
  amount: v.number(),
  description: v.optional(v.string()),
  // Plan-04 first-class scoping columns. Present on all usage rows
  // created after the plan-04 schema refactor; optional on legacy rows.
  jobId: v.optional(v.id("extractionJobs")),
  paperId: v.optional(v.id("extractionPapers")),
  resultId: v.optional(v.id("extractionResults")),
  billingType: v.optional(billingTypeValidator),
  metadata: capped(v.optional(v.record(v.string(), v.string())), MAX_METADATA_FIELDS),
  stripeInvoiceId: v.optional(v.string()),
  stripePaymentIntentId: v.optional(v.string()),
  stripeChargeId: v.optional(v.string()),
  stripeCheckoutSessionId: v.optional(v.string()),
  createdAt: v.number(),
  // billing-txn-perf plan-02: precomputed search string for the
  // `search_transactions` searchIndex.
  searchableText: v.optional(v.string()),
};

export const creditTransactionValidator = v.object({
  _id: v.id("creditTransactions"),
  _creationTime: v.number(),
  ...creditTransactionFields,
});

const _check_creditTransactionValidator: AssertExactDoc<
  "creditTransactions",
  typeof creditTransactionValidator
> = true;
void _check_creditTransactionValidator;

export const chatGenerationUsageSourceValidator = v.union(
  v.literal("openrouter_response_id"),
  v.literal("sdk_usage"),
  v.literal("openrouter_generation_api"),
);

export const chatGenerationUsageStatusValidator = v.union(
  v.literal("captured"),
  v.literal("retrying"),
  v.literal("billed"),
  v.literal("failed"),
);

export const chatGenerationUsageFields = {
  generationId: v.string(),
  jobId: v.id("extractionJobs"),
  threadId: v.string(),
  userId: v.id("users"),
  requestedModel: v.optional(v.string()),
  authoritativeModel: v.optional(v.string()),
  providerName: v.optional(v.string()),
  source: chatGenerationUsageSourceValidator,
  status: chatGenerationUsageStatusValidator,
  cancelled: v.optional(v.boolean()),
  finishReason: v.optional(v.string()),
  nativeFinishReason: v.optional(v.string()),
  promptTokens: v.optional(v.number()),
  completionTokens: v.optional(v.number()),
  reasoningTokens: v.optional(v.number()),
  cachedPromptTokens: v.optional(v.number()),
  totalCostUsd: v.optional(v.number()),
  billedCredits: v.optional(v.number()),
  attemptCount: v.number(),
  lastAttemptAt: v.optional(v.number()),
  nextRetryAt: v.optional(v.number()),
  authoritativeAt: v.optional(v.number()),
  billedAt: v.optional(v.number()),
  lastError: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const chatGenerationUsageValidator = v.object({
  _id: v.id("chatGenerationUsages"),
  _creationTime: v.number(),
  ...chatGenerationUsageFields,
});

const _check_chatGenerationUsageValidator: AssertExactDoc<
  "chatGenerationUsages",
  typeof chatGenerationUsageValidator
> = true;
void _check_chatGenerationUsageValidator;

/** The languages the app speaks, as a page names its own. */
export const localeValidator = v.union(...locales.map((locale) => v.literal(locale)));
