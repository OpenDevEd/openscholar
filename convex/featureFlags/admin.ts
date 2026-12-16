import { assertFlagRoom } from "./internal";
import { flagByKey } from "./queries";
import { v } from "convex/values";
import { sessionMutation, sessionQuery } from "../lib/userActions";
import { FLAG_REGISTRY, switchSetting, type FlagDefault, type FlagName } from "../../lib/feature-flags/registry";
import { MAX_FEATURE_FLAGS } from "../lib/queryBounds";
import { requireAdmin } from "../admins/access";
import { createError } from "../lib/errors";
import { refuseApps } from "../lib/auth";

/**
 * Every switch with what it does and whether it's on, for an admin's connection: the page names
 * each in its own words (app/settings/admin/page.tsx), and this gives the registry's.
 */
export const { delegated: switchesForAccess } = sessionQuery({
  connection: {
    path: "featureFlags/admin:switches",
    description:
      "Lists every switch Openscholar's admins can turn on or off for everyone, each with its `key`, what it does, whether it's on now, and `planFeature` where a person's plan must also grant it. featureFlags/admin:setEnabled changes one by its key.",
  },
  args: {},
  returns: v.array(v.object({ key: v.string(), description: v.string(), enabled: v.boolean(), planFeature: v.optional(v.string()) })),
  handler: async (ctx) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const saved = new Map((await ctx.db.query("featureFlags").take(MAX_FEATURE_FLAGS)).map((row) => [row.key, row.enabled]));
    return (Object.keys(FLAG_REGISTRY) as FlagName[]).map((key) => {
      const flag: FlagDefault = FLAG_REGISTRY[key];
      return { key, description: flag.description, enabled: switchSetting(key, saved.get(key)), ...(flag.planFeature ? { planFeature: flag.planFeature } : {}) };
    });
  },
});

/** Turns a registered flag on or off for everyone. */
export const { browser: setEnabled, delegated: setEnabledForAccess } = sessionMutation({
  connection: {
    path: "featureFlags/admin:setEnabled",
    description:
      "Turns one switch on or off for everyone on Openscholar, at once: `key` as featureFlags/admin:switches lists it. These switch whole features, such as extraction, the research assistant, credits, subscriptions and which index search reads, so a change reaches every person the moment it's saved; read the switch's description first and be sure the person means it.",
    outsideEffect: true,
  },
  args: { key: v.string(), enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { key, enabled }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    if (!(key in FLAG_REGISTRY)) throw createError("NOT_FOUND", `No flag "${key}"`);
    const flag: FlagDefault = FLAG_REGISTRY[key as keyof typeof FLAG_REGISTRY];
    const row = await flagByKey(ctx, key);
    if (row) await ctx.db.patch("featureFlags", row._id, { enabled, updatedAt: Date.now() });
    else {
      await assertFlagRoom(ctx);
      await ctx.db.insert("featureFlags", {
        key,
        enabled,
        ...(flag.planFeature ? { planFeature: flag.planFeature } : {}),
        description: flag.description,
        updatedAt: Date.now(),
      });
    }
    return null;
  },
});
