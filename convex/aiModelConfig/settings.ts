import type { QueryCtx } from "../_generated/server";
import { AI_TASKS, PRESET_KEYS, PRESET_PREFIX } from "../../lib/ai/tasks";

export const presetSetting = (ctx: QueryCtx, key: string) =>
  ctx.db.query("aiModelConfig").withIndex("by_key", q => q.eq("key", key)).unique();

// One row per task and preset, enforced by setPresetPick and seed.
const MAX_PRESET_PICKS = PRESET_KEYS.length * AI_TASKS.length;

export async function presetSettings(ctx: QueryCtx) {
  const rows = await ctx.db.query("aiModelConfig")
    .withIndex("by_key", q => q.gte("key", PRESET_PREFIX).lt("key", PRESET_PREFIX + "\uffff"))
    .take(MAX_PRESET_PICKS + 1);
  const byKey = new Map(rows.map(row => [row.key, row]));
  // Fall back to individual unique reads if obsolete or duplicate keys could
  // hide a current choice. Never return a partial or ambiguous settings map.
  return rows.length > MAX_PRESET_PICKS || byKey.size !== rows.length ? null : byKey;
}
