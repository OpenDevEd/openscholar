"use client";

import { collectionHref } from "@/lib/library/links";
import { useTranslations } from "next-intl";
import { Building2, FileSearch, Folder, ListFilter, MessageSquare, Search, UserRound, type AppIcon } from "@/components/icons";
import { RoleLabel } from "@/components/ui/identity";
import type { GuestRole, SharedKind } from "@/convex/sharing/validators";
import { openChat } from "@/lib/assistant/place";
import { screeningPath } from "@/lib/screening/links";

/** Each kind's look, where one opens in your own workspace, and the roles its guests can be given (convex/sharing/items.ts). `open` opens one that has no page of its own, over whatever page the person is on. */
export const SHARED_KINDS: Record<SharedKind, { icon: AppIcon; tint: string; href: (id: string) => string; open?: (id: string) => void; roles: readonly GuestRole[] }> = {
  collection: { icon: Folder, tint: "#e8890c", href: collectionHref, roles: ["viewer", "editor"] },
  // A screening's editor votes on its papers as one of its reviewers.
  screening: { icon: ListFilter, tint: "#34d399", href: screeningPath, roles: ["viewer", "editor"] },
  extraction: { icon: FileSearch, tint: "#818cf8", href: (id) => `/extraction/${id}`, roles: ["viewer"] },
  // A search shared with you goes by its document's ID, and opens with its own query and filters.
  search: { icon: Search, tint: "#60a5fa", href: (id) => `/results/${id}`, roles: ["viewer", "editor"] },
  // An author profile is public: what's shared is editing it, from its own page.
  author: { icon: UserRound, tint: "#f472b6", href: (id) => `/authors/${id}`, roles: ["editor"] },
  // A chat opens in the assistant's panel. The panel reads the address once a page load, so its address only opens it from outside the app or in a new tab.
  chat: { icon: MessageSquare, tint: "#a78bfa", href: (id) => `/?chat=${id}`, open: openChat, roles: ["viewer", "editor"] },
};

export type From = { name: string; organization: boolean };

/**
 * What a guest is told of an item wherever they see it: the organization it's in, and what they
 * may do with it. One in a person's own workspace names them with `person`, where nothing beside
 * it says who shared it.
 */
export function GuestChips({ from, role, person = false, votes = false }: { from: From; role: "viewer" | "editor"; person?: boolean; /** A screening: whoever may change other things votes on it, and changes nothing else. */ votes?: boolean }) {
  const t = useTranslations("workspaces.share");
  const Icon = from.organization ? Building2 : UserRound;
  return (
    <>
      {from.organization || person ? (
        <span className="inline-flex h-6 min-w-0 max-w-full items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs text-muted-foreground">
          <Icon className="size-3.5 shrink-0" />
          <span className="min-w-0 truncate">{from.name}</span>
        </span>
      ) : null}
      <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-primary/10 px-2.5">
        <RoleLabel role={role === "viewer" ? "view" : "edit"} className="text-primary">
          {t(roleWord(role, votes ? "screening" : "collection"))}
        </RoleLabel>
      </span>
    </>
  );
}

/** The word for what a guest may do with an item: a screening's editor votes on its papers, and changes nothing else. */
export const roleWord = (role: GuestRole, kind: SharedKind) => (role === "viewer" ? "canView" : kind === "screening" ? "canVote" : "canEdit");

/**
 * Opens what an invitation was to, once taken up: a chat in the assistant's panel over the page, anything else as a
 * page of its own. From the invitation's own page, which is left either way, a chat's address is opened under it too.
 */
export function openShared(item: { kind: keyof typeof SHARED_KINDS; id: string }, push: (href: string) => void, { leave = false } = {}) {
  const { open, href } = SHARED_KINDS[item.kind];
  open?.(item.id);
  if (leave || !open) push(href(item.id));
}
