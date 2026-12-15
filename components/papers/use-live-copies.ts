"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useHeld } from "@/lib/hooks/use-held";
import { copyOf, copyRequest, locationsOf, type CommunityCopy } from "@/lib/papers/community-copies";

/** Use the server list only until the first complete live answer for this paper. */
export function useLiveCopies(initial: CommunityCopy[], keys: readonly string[]) {
  const first = useQuery(api.topics.locations.paperLocations, copyRequest(keys));
  const second = useQuery(api.topics.locations.paperLocations, first ? copyRequest(keys, first) : "skip");
  // If the second group grows and needs its own subscription, show the current
  // first group while it connects. The server list can contain a removed copy.
  const { value: liveFor } = useHeld(first && (!first.separate || second) ? keys[0] : undefined);
  if (!keys.length) return [];
  if (!first || liveFor !== keys[0]) return initial;
  const read = new Map(initial.map((copy) => [copy.id, copy]));
  return locationsOf(first, second).map((location) => copyOf(location, read.get(location.id)));
}
