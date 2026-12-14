/**
 * Feature Flag Registry
 * =====================
 * Type-safe registry of all feature flags. The Convex `featureFlags` table
 * is the runtime source of truth; this registry provides:
 *   1. Compile-time autocomplete via the FlagName type
 *   2. Static defaults used as fallback while the DB query is loading
 *   3. The rows `featureFlags/internal:seed` inserts
 *
 * A flag is an on/off switch for everyone. `planFeature` also requires the
 * user's plan in Autumn to grant that feature; which plans do is set in
 * Autumn's dashboard.
 */

export type FlagDefault = {
  enabled: boolean;
  planFeature?: string;
  description: string;
};

export const FLAG_REGISTRY = {
  "extraction.enabled": { enabled: true, description: "Master switch for the extraction feature" },
  "extraction.pdf": { enabled: true, description: "PDF processing capability gate (per-job toggle visibility)" },
  "extraction.start": { enabled: true, description: "Start new extraction jobs" },
  "assistant.enabled": { enabled: false, description: "The research assistant and its chats" },
  "search.openscholar": { enabled: false, description: "Search our own index instead of OpenAlex, across the whole site" },
  "search.freeQuestions": { enabled: true, description: "Write a search query from a research question free for people who can't pay for it" },
  "overviews.signedOut": { enabled: true, description: "AI overviews on results pages for signed-out visitors, 20 a day each" },
  "credits.enabled": { enabled: true, description: "Credit system master switch" },
  "credits.topups": { enabled: true, description: "On-demand credit top-up purchases" },
  "subscriptions.enabled": { enabled: true, description: "Subscription/billing system master switch" },
  "subscriptions.team": { enabled: false, description: "Sell the Team plan and its seats. While off, organizations have no member limit and every one has member caps" },
  "subscriptions.plan.enterprise": { enabled: true, description: "Show the Enterprise plan on the pricing page" },
} as const satisfies Record<string, FlagDefault>;

export type FlagName = keyof typeof FLAG_REGISTRY;

/** Settings screens and switches with a registry default can work before seeding. */
export function switchSetting(key: FlagName, enabled: boolean | undefined) {
  return enabled ?? FLAG_REGISTRY[key].enabled;
}
