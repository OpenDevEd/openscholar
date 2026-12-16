import { v } from "convex/values";
import { sessionMutation } from "../lib/userActions";
import { requireAdmin } from "../admins/access";
import { requireAvailableModel, requireEffort, requireTaskModel } from "../models/catalog";
import { presetConfigKey } from "../../lib/ai/tasks";
import { aiTaskValidator, effortValidator, presetKeyValidator } from "./validators";
import { refuseApps } from "../lib/auth";
import { presetSetting } from "./settings";

/** Sets the model and effort a preset runs a task on. */
export const { browser: setPresetPick, delegated: setPresetPickForAccess } = sessionMutation({
  connection: {
    path: "aiModelConfig/admin:setPresetPick",
    description:
      "Sets the model, and optionally the reasoning effort, one preset runs one task on, for everyone on that preset from their next run: `modelId` is a model's `_id` from models/admin:listModels or assistant/threads:models. Refused for a model that's hidden or retired, an effort the model doesn't take, or a model that can't do the task. It changes what those runs cost people in credits, so read the model's prices first.",
    outsideEffect: true,
  },
  args: { preset: presetKeyValidator, task: aiTaskValidator, modelId: v.id("models"), effort: v.optional(effortValidator) },
  returns: v.null(),
  handler: async (ctx, { preset, task, modelId, effort }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const model = await requireAvailableModel(ctx, modelId);
    requireEffort(model, effort);
    requireTaskModel(model, task);
    const key = presetConfigKey(preset, task);
    const row = await presetSetting(ctx, key);
    const fields = { modelId: model.modelId, effort, updatedAt: Date.now() };
    if (row) await ctx.db.patch("aiModelConfig", row._id, fields);
    else await ctx.db.insert("aiModelConfig", { key, ...fields });
    return null;
  },
});
