import { sessionQuery } from "../lib/userActions";
import { taskModels } from "../ai/serverModel";
import { PRESET_KEYS, type PresetKey } from "../../lib/ai/tasks";
import { presetPicksValidator } from "./validators";
import { presetSettings } from "./settings";
import { refuseApps } from "../lib/auth";

/** What each preset runs every task on. A missing or unavailable model shows as null. */
export const { browser: presetPicks, delegated: presetPicksForAccess } = sessionQuery({
  connection: {
    path: "aiModelConfig/queries:presetPicks",
    description:
      "Gives what each of the four presets people choose between (cheap, fast, balanced, intelligent) runs every AI task on: for each task the model, with its `_id`, name and prices, and the reasoning effort. Prices are the model's own, in US dollars for a million tokens: what a paper costs to screen in credits is in screening/screenings:models, under the same `modelId`. Both screening tasks read a paper for a yes or no to each question asked of it: `screenAll` is Screen all on a search's results and the yes or no questions of an extraction, and `screening` a batch of results screened on the search page. A task whose model is missing, hidden or retired shows `model: null`, and people on that preset then run it on Balanced's.",
  },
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
