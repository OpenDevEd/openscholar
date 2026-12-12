"use client";

import { useState } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { useWorkspaces, WorkspaceTile, type WorkspaceLook } from "@/components/workspaces/parts";
import { cn } from "@/lib/utils";
import { LibraryImage } from "./library-image";

export type DirectoryCard = FunctionReturnType<typeof api.evidenceLibraries.directory.directory>["page"][number];

/** Who a community belongs to, for the badge on its icon: an organization's logo, or a person's photo. */
export type CommunityOwner = { name: string; imageUrl: string | null; kind: "person" | "organization"; workspaceId?: string };

export const ROLE_KINDS = { owner: "owner", editor: "editor", creator: "creator", viewer: "view" } as const;

/** A card, application or icon can show the owner without loading the directory. */
export function cardOwner({ name, imageUrl, kind, workspaceId }: DirectoryCard["owner"]): CommunityOwner {
  return { name: name ?? "", imageUrl, kind, workspaceId };
}

/** Older submissions may only have the community name for the badge. */
export function submissionOwner(community: { name: string; owner?: CommunityOwner | null }): CommunityOwner {
  return community.owner ?? { name: community.name, imageUrl: null, kind: "organization" };
}

export function ownerLook(owner: CommunityOwner | DirectoryCard["owner"], colour?: string | null): WorkspaceLook {
  return {
    kind: owner.kind === "organization" ? "organization" : "personal",
    name: owner.name ?? "",
    workspaceId: owner.workspaceId,
    ...(owner.imageUrl ? { imageUrl: owner.imageUrl } : {}),
    ...(colour ? { colour } : {}),
  };
}

/** A community with no icon of its own shows Openscholar's, as its page's header does. */
function Tile() {
  // The icon fades in where its place is held, as a country flag does, in place of appearing in one frame.
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-inset">
      {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon */}
      <img
        ref={(image) => { if (image?.complete && image.naturalWidth > 0) setLoaded(true); }}
        src="/icon.svg"
        alt=""
        onLoad={() => setLoaded(true)}
        className={cn("size-4 object-contain transition-opacity duration-200", loaded ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}

/** The community's icon, with who it belongs to on its corner: the organization's logo, or the person's photo. */
export function CommunityIcon({ community, fadeIn = false, className }: {
  community: { faviconUrl?: string | null; owner: CommunityOwner };
  /** Fades the icon in once it loads, for a row drawn after the page, such as Your submissions. */
  fadeIn?: boolean;
  className?: string;
}) {
  const { owner } = community;
  // The person's own workspaces, with the colours their admins picked, as the switcher has them.
  const { byId } = useWorkspaces();
  return (
    <div className={cn("relative shrink-0", className)}>
      {community.faviconUrl ? <LibraryImage fadeIn={fadeIn} src={community.faviconUrl} className="flex size-8 overflow-hidden rounded-lg bg-inset" imageClassName="size-full object-cover" fallback={<Tile />} /> : <Tile />}
      {/* Its owner as the switcher draws a workspace: its logo, or the mark made for it in its colour; a person's photo. */}
      <span className="absolute -bottom-1 -end-1 flex rounded-[0.35rem] bg-background ring-2 ring-background transition-shadow group-hover/row:ring-muted group-has-[[data-state=open]]/row:ring-muted">
        <WorkspaceTile workspace={byId.get(owner.workspaceId ?? "") ?? ownerLook(owner)} size="xxs" />
      </span>
    </div>
  );
}
