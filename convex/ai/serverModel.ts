import { internalQuery } from "../_generated/server";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { v } from "convex/values";
import { AI_TASKS, DEFAULT_PRESET, presetConfigKey, usableFor, type AiTask, type PresetKey } from "../../lib/ai/tasks";
import type { Effort } from "../../lib/ai/core/call-options";
import { isDecisionModel } from "../../lib/ai/decisions";
import { aiTaskValidator, taskPickValidator } from "../aiModelConfig/validators";
import type { ExtractionPricing, Pricing } from "../../lib/pricing";
import { pricingOf as catalogPricing } from "../../lib/pricing/estimate";
import { availableModel, modelBySlug, modelOrDefault } from "../models/catalog";
import { presetSetting } from "../aiModelConfig/settings";

/** A model a task runs on, and its reasoning effort (none: the model's default). */
export type TaskPick = { modelId: Id<"models">; effort?: Effort };

type Model = Doc<"models">;
type Settings = ReadonlyMap<string, Doc<"aiModelConfig">>;
type Choice = Pick<Doc<"userAiConfig">, "choice" | "custom"> | null;
type Working = { userId: Id<"users">; workspaceId: Id<"workspaces"> };

/** Recheck every task and effort, even when several choices share a catalog row. */
function offeredPick(model: Model | null, effort: Effort | undefined, task: AiTask): TaskPick | null {
  if (!availableModel(model) || !usableFor(model, task)) return null;
  return effort && model.reasoningEfforts?.includes(effort) ? { modelId: model._id, effort } : { modelId: model._id };
}

/** Share rows only within one read of the settings. Concurrent tasks share the
 * pending read too. The caller still decides which settings the viewer may see. */
export function taskModels(ctx: QueryCtx, settings: Settings | null = null) {
  const byId = new Map<Id<"models">, Promise<Model | null>>();
  const bySlug = new Map<string, Promise<Model | null>>();

  function row(id: Id<"models"> | null) {
    if (!id) return null;
    const read = byId.get(id) ?? ctx.db.get("models", id);
    byId.set(id, read);
    return read;
  }

  async function slug(name: string, effort: Effort | undefined, task: AiTask) {
    const read = bySlug.get(name) ?? modelBySlug(ctx, name);
    bySlug.set(name, read);
    const model = await read;
    if (model) byId.set(model._id, read);
    return offeredPick(model, effort, task);
  }

  async function preset(key: PresetKey, task: AiTask) {
    const name = presetConfigKey(key, task);
    const cfg = settings ? settings.get(name) : await presetSetting(ctx, name);
    return cfg ? slug(cfg.modelId, cfg.effort, task) : null;
  }

  async function stored(pick: TaskPick | undefined, task: AiTask) {
    return pick ? offeredPick(await row(pick.modelId), pick.effort, task) : null;
  }

  /** A missing or unavailable choice gives way to the default preset. */
  async function choose(cfg: Choice, task: AiTask) {
    const choice = cfg?.choice ?? DEFAULT_PRESET;
    const picked = choice === "custom" ? await stored(cfg?.custom?.[task], task) : await preset(choice, task);
    return picked ?? (choice === DEFAULT_PRESET ? null : preset(DEFAULT_PRESET, task));
  }

  const summary = async (id: Id<"models"> | null) => modelSummary(await row(id));
  const summaries = (read: (task: AiTask) => Promise<TaskPick | null>) =>
    Promise.all(AI_TASKS.map(async task => {
      const pick = await read(task);
      return { task, model: await summary(pick?.modelId ?? null), effort: pick?.effort ?? null };
    }));

  return { row, slug, preset, stored, choose, summary, summaries };
}

export function presetPick(ctx: QueryCtx, preset: PresetKey, task: AiTask) {
  return taskModels(ctx).preset(preset, task);
}

export function slugPick(ctx: QueryCtx, modelId: string, effort: Effort | undefined, task: AiTask) {
  return taskModels(ctx).slug(modelId, effort, task);
}

export async function userAiConfig(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  return await ctx.db
    .query("userAiConfig")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

/** The preset an organization's work runs on, which its admins pick (#651); null in a person's own workspace, which runs on their own settings. */
export async function organizationPreset(ctx: QueryCtx | MutationCtx, workspaceId: Id<"workspaces">): Promise<PresetKey | null> {
  const workspace = await ctx.db.get("workspaces", workspaceId);
  if (workspace?.kind !== "organization") return null;
  return (await ctx.db.get("organizations", workspace.organizationId))?.aiPreset ?? DEFAULT_PRESET;
}

/** An organization's preset takes precedence over a person's own settings. */
export async function workspaceModels(ctx: QueryCtx, { userId, workspaceId }: Working) {
  const choice = await organizationPreset(ctx, workspaceId);
  const models = taskModels(ctx);
  // A personal chat with a pinned model doesn't need the person's settings.
  let own: ReturnType<typeof userAiConfig> | undefined;
  const config = () => choice ? { choice } : (own ??= userAiConfig(ctx, userId));
  const resolve = async (task: AiTask) => models.choose(await config(), task);
  const custom = async () => (await config())?.choice === "custom";
  const { row, summary, preset } = models;
  return { row, summary, preset, organization: choice !== null, resolve, custom };
}

export type WorkspaceModels = Awaited<ReturnType<typeof workspaceModels>>;

/** Job fields that record what a background run uses. */
export const serverStamp = (pick: TaskPick | null) =>
  pick ? { serverModelId: pick.modelId, ...(pick.effort && { serverEffort: pick.effort }) } : {};

/**
 * Job fields for an extraction run: what its questions run on, and the decision
 * model (Jev) its yes/no questions go to when the user screens with one.
 */
export async function extractionStamp(ctx: QueryCtx, working: Working) {
  const models = await workspaceModels(ctx, working);
  const [screen, extraction] = await Promise.all([models.resolve("screenAll"), models.resolve("extraction")]);
  const screenModel = screen ? await models.row(screen.modelId) : null;
  return {
    ...serverStamp(extraction),
    ...(screenModel && isDecisionModel(screenModel.modelId) && { decisionModelId: screenModel._id }),
  };
}

/** Resolve one workspace task on behalf of an action, which has no ctx.db. */
export const resolveForUser = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), task: aiTaskValidator },
  returns: v.union(taskPickValidator, v.null()),
  handler: async (ctx, { userId, workspaceId, task }) => (await workspaceModels(ctx, { userId, workspaceId })).resolve(task),
});

/** The fields the settings map shows for a model, or null when there's none. */
function modelSummary(model: Model | null) {
  if (!model) return null;
  const { _id, modelId, name, inputPricePerMillion, outputPricePerMillion, longPrompt, contextLength, reasoningEfforts, defaultEffort, reasoningMandatory, intelligenceIndex, inputModalities } = model;
  return { _id, modelId, name, inputPricePerMillion, outputPricePerMillion, longPrompt, contextLength, reasoningEfforts, defaultEffort, reasoningMandatory, intelligenceIndex, inputModalities };
}

/** A model's price for an estimate (lib/pricing/estimate.ts `pricingOf`), or the server model's when there's none: what `resolveOpenRouterModel` runs. */
export async function pricingOf(ctx: QueryCtx | MutationCtx, id: Id<"models"> | null | undefined): Promise<Pricing> {
  const model = await modelOrDefault(ctx, id);
  return model ? catalogPricing(model) : { input: 0, output: 0 };
}

/** The price of what `task` runs on for someone working in a workspace. */
export async function taskPricing(ctx: QueryCtx, working: Working, task: AiTask): Promise<Pricing> {
  const models = await workspaceModels(ctx, working);
  const picked = await models.resolve(task);
  const model = picked && await models.row(picked.modelId);
  return model ? catalogPricing(model) : pricingOf(ctx, null);
}

/** The prices of the models an extraction sends its questions to (`extractionStamp`, or a job stamped with it). */
export async function extractionPricing(ctx: QueryCtx | MutationCtx, stamp: { serverModelId?: Id<"models">; decisionModelId?: Id<"models"> }): Promise<ExtractionPricing> {
  return { model: await pricingOf(ctx, stamp.serverModelId), ...(stamp.decisionModelId && { decision: await pricingOf(ctx, stamp.decisionModelId) }) };
}
