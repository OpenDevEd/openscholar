"use client";

// A workspace switch, told to the person's account as it is made (convex/workspaces/lastUsed.ts), so another browser
// opens there too. The cookie then notes what the account was told (`saved`), which the proxy reads to tell it again
// only when the browser moves on without a switch (proxy.ts `keepOnAccount`).
import { useAuth } from "@clerk/nextjs";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { lookCookieIn, lookCookieOut, readCache, toldValue } from "./look-cache";

/** Tells the account the person now works in `slug`'s organization, or their own workspace for null. A failure is the proxy's to make up for on a later page load. */
export function useRememberWorkspace() {
  const { userId } = useAuth();
  const remember = useMutation(api.workspaces.lastUsed.remember);
  return (slug: string | null) =>
    void remember({ slug })
      .then(() => {
        if (!userId) return;
        const next = toldValue(readCache(lookCookieIn(document.cookie), userId), userId, slug);
        if (next) document.cookie = lookCookieOut(next);
      })
      .catch(() => undefined);
}
