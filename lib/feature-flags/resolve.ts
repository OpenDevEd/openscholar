/**
 * Flag Resolution — pure functions that collapse a flag to a boolean.
 */

import type { FlagRows } from "@/convex/featureFlags/queries";
import { FLAG_REGISTRY, switchSetting, type FlagDefault, type FlagName } from "./registry";

export function flagIn(rows: FlagRows | undefined, key: FlagName) {
  return rows?.find((flag) => flag.key === key);
}

/** Admin screens show the configured switch, even when the viewer's plan lacks the feature. */
export function configuredSwitch(rows: FlagRows | undefined, key: FlagName) {
  return switchSetting(key, flagIn(rows, key)?.enabled);
}

/**
 * A flag is on when it's enabled and, if it names a plan feature, the user's
 * plans grant it. `planFeatures` is null while the user's plan is unknown.
 */
export function resolveFlag(
  enabled: boolean,
  planFeature: string | undefined,
  planFeatures: readonly string[] | null,
): boolean {
  if (!enabled) return false;
  if (!planFeature) return true;
  return planFeatures?.includes(planFeature) ?? false;
}

/** Resolve a flag from its static default (used during loading). */
export function resolveFlagDefault(name: FlagName, planFeatures: readonly string[] | null): boolean {
  const def: FlagDefault = FLAG_REGISTRY[name];
  return resolveFlag(def.enabled, def.planFeature, planFeatures);
}
