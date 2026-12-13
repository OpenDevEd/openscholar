import { query } from "../_generated/server";
import { taskModels } from "../ai/serverModel";
import { PRESET_KEYS, type PresetKey } from "../../lib/ai/tasks";
import { presetPicksValidator } from "./validators";
import { presetSettings } from "./settings";
import { refuseApps } from "../lib/auth";

/** What each preset runs every task on. A missing or unavailable model shows as null. */
export const presetPicks = query({
  args: {},
  returns: presetPicksValidator,
  handler: async (ctx) => {
    await refuseApps(ctx);
    const models = taskModels(ctx, await presetSettings(ctx));
    const picks = await Promise.all(PRESET_KEYS.map(async preset =>
      [preset, await models.summaries(task => models.preset(preset, task))] as const,
    ));
    return Object.fromEntries(picks) as Record<PresetKey, (typeof picks)[number][1]>;
  },
});
