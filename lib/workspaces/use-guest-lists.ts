"use client";

import { useEffect, useState } from "react";
import { usePaginatedQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { api } from "@/convex/_generated/api";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";

export const GUEST_PAGE = 25;

type Item = FunctionArgs<typeof api.sharing.guests.room>;

/** The people and pending invitations for Share and a screening's People dialog. */
export function useGuestLists(item: Item | "skip", count: number, open: boolean) {
  const room = useProtectedQuery(api.sharing.guests.room, item).data;
  // Both counts include pending invitations. Either can arrive first.
  const key = item === "skip" ? null : `${item.workspaceId}/${item.kind}/${item.id}`;
  const wanted = open || count > 0 || (room?.used ?? 0) > 0;
  const [reading, setReading] = useState(wanted ? key : null);
  const next = wanted || key === reading ? key : null;
  if (next !== reading) setReading(next);

  // Give a quick reopen the same pages. The browser timer only runs while
  // the panel is closed and empty. Access and item changes drop them at once.
  useEffect(() => {
    if (wanted || !next) return;
    const timer = window.setTimeout(() => setReading(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [next, wanted]);

  const lists = next ? item : "skip";
  const guests = usePaginatedQuery(api.sharing.guests.list, lists, { initialNumItems: GUEST_PAGE });
  const invited = usePaginatedQuery(api.sharing.guests.invited, lists, { initialNumItems: GUEST_PAGE });
  const more = [guests, invited].find((list) => list.status === "CanLoadMore");
  return { room, guests, invited, loadMore: more ? () => more.loadMore(GUEST_PAGE) : undefined };
}
