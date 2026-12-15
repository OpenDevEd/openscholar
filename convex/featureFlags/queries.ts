import { paginationResultValidator } from "convex/server";
import { pick } from "convex-helpers";
import type { Doc } from "../_generated/dataModel";
import { query, type QueryCtx } from "../_generated/server";
import { MAX_FEATURE_FLAGS } from "../lib/queryBounds";
import schema from "../schema";
import { switchSetting, type FlagName } from "../../lib/feature-flags/registry";

export function flagByKey(ctx: Pick<QueryCtx, "db">, key: string) {
  return ctx.db.query("featureFlags").withIndex("by_key", (q) => q.eq("key", key)).unique();
}

export async function readSwitch(ctx: Pick<QueryCtx, "db">, key: FlagName) {
  return switchSetting(key, (await flagByKey(ctx, key))?.enabled);
}

// Every page carries these switches. Descriptions, IDs and timestamps stay in the database.
const fields = ["key", "enabled", "planFeature"] satisfies (keyof Doc<"featureFlags">)[];
export type FlagRows = Pick<Doc<"featureFlags">, (typeof fields)[number]>[];

/**
 * The browser resolves each switch against the user's plan.
 * The table holds at most MAX_FEATURE_FLAGS (./internal.ts refuses more), so the page is always the last.
 */
export const list = query({
  args: {},
  returns: paginationResultValidator(schema.doc("featureFlags").pick(...fields)),
  handler: async (ctx) => {
    const flags = await ctx.db.query("featureFlags").take(MAX_FEATURE_FLAGS);
    return { page: flags.map((flag) => pick(flag, fields)), isDone: true, continueCursor: "" };
  },
});
