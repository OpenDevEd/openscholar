import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { Effort } from "../../lib/ai/core/call-options";
import { isDecisionModel } from "../../lib/ai/decisions";
import { usableFor, type AiTask } from "../../lib/ai/tasks";
import { createError } from "../lib/errors";
import { SERVER_MODEL_SLUG } from "../ai/config";

// ponytail: one transaction handles up to 2,000 active models. Increase only
// after checking Convex transaction limits; never add a self-scheduling loop.
export const MAX_CATALOG_MODELS = 2_000;

export function activeModels(ctx: QueryCtx, provider?: string) {
  return provider
    ? ctx.db.query("models").withIndex("by_provider_and_retiredAt", q => q.eq("provider", provider).eq("retiredAt", undefined))
    : ctx.db.query("models").withIndex("by_retiredAt", q => q.eq("retiredAt", undefined));
}

export const rowsForSlug = (ctx: Pick<QueryCtx, "db">, slug: string) =>
  ctx.db.query("models").withIndex("by_model_id", q => q.eq("modelId", slug));

/** The raw row, including retired models used to price earlier runs. */
export const modelBySlug = (ctx: QueryCtx, slug: string) => rowsForSlug(ctx, slug).unique();

export const modelOrDefault = (ctx: QueryCtx, id?: Id<"models"> | null) =>
  id ? ctx.db.get("models", id) : modelBySlug(ctx, SERVER_MODEL_SLUG);

/** Models users can pick: everything active that an admin hasn't hidden. */
export const availableModel = (model: Doc<"models"> | null): model is Doc<"models"> =>
  model !== null && model.retiredAt === undefined && !model.hidden;

export const pickable = (rows: Doc<"models">[]) => rows.filter(availableModel);

export const MODEL_UNAVAILABLE_MESSAGE = "Selected model is no longer available. Choose another model.";

export function requireAvailable(model: Doc<"models"> | null) {
  if (!availableModel(model)) {
    throw createError("VALIDATION_ERROR", MODEL_UNAVAILABLE_MESSAGE);
  }
  return model;
}

export async function requireAvailableModel(ctx: QueryCtx, modelId: Id<"models">) {
  return requireAvailable(await ctx.db.get("models", modelId));
}

/** Refuses an effort the model doesn't take ("none" included, where reasoning is mandatory). */
export function requireEffort(model: Doc<"models">, effort: Effort | undefined) {
  if (effort && !model.reasoningEfforts?.includes(effort)) {
    throw createError("VALIDATION_ERROR", `${model.name} doesn't take ${effort} reasoning effort.`);
  }
}

/** Refuses a model for a task it can't do. */
export function requireTaskModel(model: Doc<"models">, task: AiTask) {
  if (usableFor(model, task)) return;
  throw createError(
    "VALIDATION_ERROR",
    isDecisionModel(model.modelId) ? `${model.name} only answers screening questions.` : `${model.name} can't return the structured answers this task needs.`,
  );
}
