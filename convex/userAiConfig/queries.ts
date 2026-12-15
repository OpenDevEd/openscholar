import { query } from "../_generated/server";
import { v } from "convex/values";
import { modelChoiceValidator, taskPicksValidator } from "../aiModelConfig/validators";
import { taskModels, userAiConfig } from "../ai/serverModel";
import { getCurrentUser, refuseApps } from "../lib/auth";

/**
 * The signed-in user's choice and Custom picks, or null when signed out or
 * never set (the default preset). A pick whose model is gone shows as null.
 */
export const get = query({
  args: {},
  returns: v.union(v.null(), v.object({ choice: modelChoiceValidator, custom: taskPicksValidator })),
  handler: async (ctx) => {
    await refuseApps(ctx);
    const user = await getCurrentUser(ctx);
    const cfg = user ? await userAiConfig(ctx, user._id) : null;
    if (!cfg) return null;
    const models = taskModels(ctx);
    return {
      choice: cfg.choice,
      custom: await models.summaries(task => models.stored(cfg.custom?.[task], task)),
    };
  },
});
