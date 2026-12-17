import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx } from "../_generated/server";
import {
  buildAIGenerationProperties,
  type AIGenerationParams,
  type AITrackingEntry,
  type ServerAIGenerationParams,
} from "../../lib/posthog-ai-shared";
import type { AIProvider } from "../../lib/types/ai.types";
import type { ExportEvent } from "../../lib/export-events";

export const analyticsEventValidator = v.object({
  distinctId: v.string(),
  event: v.string(),
  /** JSON: PostHog's own property names start with `$`, which a Convex value can't hold. */
  properties: v.string(),
  /** When it happened. It's sent after, and PostHog would otherwise date it then. */
  timestamp: v.number(),
});
export type AnalyticsEvent = Omit<Infer<typeof analyticsEventValidator>, "properties"> & { properties: Record<string, unknown> };

/** Who PostHog sees for work by someone who hasn't accepted analytics. */
export const UNNAMED_ACCOUNT = "no-analytics-consent";
const LEADS_TO_ACCOUNT = new Set(["$ai_session_id", "$ai_trace_id", "credits_remaining"]);
/**
 * Text we write ourselves from a short list, so it's safe in a total: besides the plan and the feature, the codes of the
 * lines under an Activity row, the parts of a screening's settings changed, a vote's result, which kind of reviewer was
 * added, the role people were invited as, what resumed an extraction, and what an export took out, as what and how
 * (lib/export-events.ts). Each name is its event's own, so no other event's text passes under it.
 */
const KNOWN_TEXT = new Set(["feature", "plan", "from_plan", "to_plan", "workspace_kind", "activity_parts", "settings_changed", "vote_result", "reviewer_kind", "invite_role", "resume_source", "export", "format", "delivery", "subset"]);

/**
 * An event from someone who hasn't accepted analytics: it keeps cost, tokens, timings, the feature and the plan, for
 * totals, and loses what leads back to them, such as a job's ID. Any other text may be theirs too.
 */
export function withoutAccount(properties: Record<string, unknown>): Record<string, unknown> {
  const kept = Object.entries(properties).filter(
    ([key, value]) => !LEADS_TO_ACCOUNT.has(key) && (key.startsWith("$") || KNOWN_TEXT.has(key) || typeof value === "number" || typeof value === "boolean"),
  );
  return { ...Object.fromEntries(kept), $process_person_profile: false };
}

/**
 * Schedules PostHog events (./analytics.ts). Analytics never fails the work it describes. A deployment with no PostHog
 * key, such as a test's, schedules nothing: the job would only find that out and stop.
 */
export async function captureLater(
  ctx: Pick<ActionCtx | MutationCtx, "scheduler">,
  events: AnalyticsEvent[],
): Promise<void> {
  if (events.length === 0 || !process.env.POSTHOG_KEY) return;
  await ctx.scheduler
    .runAfter(0, internal.lib.analytics.capture, {
      events: events.map((event) => ({ ...event, properties: JSON.stringify(event.properties) })),
    })
    .catch((error) => console.error("[analytics] scheduling events failed", { events: events.length, error }));
}

/**
 * Who did something, where, and how: themselves, through the assistant, or through an outside agent's connection. An
 * `automatic` change, such as a scheduled check, is the system's: it is counted under no person, so it never makes the
 * person it was for look active.
 */
export type Doer = { userId: Id<"users">; workspaceId?: Id<"workspaces">; viaAssistant?: boolean; viaConnection?: boolean; automatic?: boolean };

/**
 * The doer of a change from whoever its function runs as: a page's or a connection's caller (`delegated`, or the call
 * of a connection it carries, `accessCall`), or the assistant (`author`). A connection's call reaches the assistant's
 * twin of an action, so it is a connection's whatever author it carries. Every event counts it this one way.
 */
export function doerOf(actor: { userId: Id<"users">; author?: "user" | "assistant"; delegated?: true; accessCall?: unknown }, workspaceId?: Id<"workspaces">): Doer {
  const viaConnection = actor.delegated === true || actor.accessCall !== undefined;
  return { userId: actor.userId, ...(workspaceId ? { workspaceId } : {}), viaConnection, viaAssistant: !viaConnection && actor.author === "assistant" };
}

/** Events for what someone did, as PostHog knows them (their Clerk ID), with the kind of workspace they did it in and how. */
export async function eventsFor(ctx: Pick<MutationCtx, "db">, { userId, workspaceId, viaAssistant, viaConnection, automatic }: Doer, events: Array<{ event: string; properties?: Record<string, unknown> }>): Promise<AnalyticsEvent[]> {
  if (!events.length || !process.env.POSTHOG_KEY) return [];
  const [user, workspace] = await Promise.all([automatic ? null : ctx.db.get("users", userId), workspaceId ? ctx.db.get("workspaces", workspaceId) : null]);
  const timestamp = Date.now();
  return events.map(({ event, properties }) => ({
    distinctId: user?.clerkId ?? UNNAMED_ACCOUNT,
    event,
    properties: { ...properties, ...(workspace ? { workspace_kind: workspace.kind } : {}), via_assistant: viaAssistant === true, via_connection: viaConnection === true, ...(automatic ? { automatic: true } : {}) },
    timestamp,
  }));
}

/** Schedules events for what someone did in a mutation (`eventsFor`), sent only if the mutation commits. */
export async function captureForLater(ctx: Pick<MutationCtx, "db" | "scheduler">, doer: Doer, event: string, properties: Record<string, unknown> = {}) {
  await captureLater(ctx, await eventsFor(ctx, doer, [{ event, properties }]));
}

/** Schedules one event for what someone did in an action, which has no database of its own to read who they are from. */
export async function captureUserLater(ctx: Pick<ActionCtx, "scheduler" | "runQuery">, doer: Doer, event: string, properties: Record<string, unknown> = {}) {
  await captureAllLater(ctx, doer, event, [properties]);
}

/** Schedules one event of the same name for each of `many`, from an action run as `doer`. */
export async function captureAllLater(ctx: Pick<ActionCtx, "scheduler" | "runQuery">, { userId, viaAssistant, viaConnection }: Doer, event: string, many: Array<Record<string, unknown>>) {
  if (!many.length || !process.env.POSTHOG_KEY) return;
  const user = await ctx.runQuery(internal.users.internal.getUserById, { userId }).catch(() => null);
  const distinctId = user?.clerkId ?? UNNAMED_ACCOUNT;
  await captureLater(ctx, many.map((properties) => ({ distinctId, event, properties: { ...properties, via_assistant: viaAssistant === true, via_connection: viaConnection === true }, timestamp: Date.now() })));
}

/** Schedules an `export_completed` for each file the server wrote or emailed (lib/export-events.ts). */
export async function captureExportsLater(ctx: Pick<ActionCtx, "scheduler" | "runQuery">, doer: Doer, exports: ExportEvent[]) {
  await captureAllLater(ctx, doer, "export_completed", exports);
}

/** Schedules one `$ai_generation` event. */
export async function captureGenerationLater(ctx: Pick<ActionCtx, "scheduler">, { distinctId, ...params }: ServerAIGenerationParams) {
  await captureLater(ctx, [
    { distinctId, event: "$ai_generation", properties: buildAIGenerationProperties(params), timestamp: Date.now() },
  ]);
}

/** Schedules a `$ai_generation` for work run as `userId`, whom PostHog knows by their Clerk ID. */
export async function captureUserGenerationLater(ctx: Pick<ActionCtx, "scheduler" | "runQuery">, userId: Id<"users">, params: AIGenerationParams) {
  const user = await ctx.runQuery(internal.users.internal.getUserById, { userId }).catch(() => null);
  if (user?.clerkId) await captureGenerationLater(ctx, { distinctId: user.clerkId, ...params });
}

/** Schedules a batch's `$ai_generation` events, one per item, under one trace. */
export async function captureGenerationsLater(
  ctx: Pick<ActionCtx, "scheduler">,
  { distinctId, provider, modelId, entries }: { distinctId: string; provider: AIProvider; modelId: string; entries: AITrackingEntry[] },
) {
  const traceId = crypto.randomUUID();
  const timestamp = Date.now();
  await captureLater(
    ctx,
    entries.map((entry) => ({
      distinctId,
      event: "$ai_generation",
      properties: buildAIGenerationProperties({ provider, modelId, traceId, ...entry }),
      timestamp,
    })),
  );
}
