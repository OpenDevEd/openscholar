"use client";

import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@/convex/_generated/api";

// Both lists are public. Keep their subscriptions warm across pickers and
// chat openings. A person's choices and workspace defaults stay separate.
export function useModelCatalog(enabled = true) {
  return useQuery(api.models.queries.listCatalogOptions, enabled ? { forPicker: true } : "skip");
}

export function usePresetPicks(enabled = true) {
  return useQuery(api.aiModelConfig.queries.presetPicks, enabled ? {} : "skip");
}
