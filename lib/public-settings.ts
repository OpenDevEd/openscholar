import "server-only";
import { preloadQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";

// Only the two public, argument-free snapshots shared by every page. Once in the
// browser, usePreloadedQuery subscribes to changes. Never share account reads.
const SNAPSHOT_MS = 1_000;

function publicSnapshot<T>(read: () => Promise<T>) {
  let ready: { at: number; value: T } | undefined;
  let pending: { at: number; value: Promise<T> } | undefined;
  return async (maxAgeMs = SNAPSHOT_MS) => {
    const now = Date.now();
    // A search can still use the previous snapshot during a page refresh.
    if (ready && now - ready.at < maxAgeMs) return ready.value;
    if (pending && now - pending.at < SNAPSHOT_MS) return pending.value;
    const request = { at: now, value: read() };
    pending = request;
    try {
      const value = await request.value;
      if (!ready || ready.at < now) ready = { at: now, value };
      return value;
    } finally {
      // A slow read mustn't evict a newer one.
      if (pending === request) pending = undefined;
    }
  };
}

export const publicFlags = publicSnapshot(() => preloadQuery(api.featureFlags.queries.list));
export const publicCatalog = publicSnapshot(() => preloadQuery(api.billing.catalog.get));
