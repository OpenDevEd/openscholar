"use client";

import { createContext, useContext } from "react";
import { parseAsString, useQueryState } from "nuqs";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { APPLY_PARAM } from "@/lib/evidence-libraries/applications";
import { cardOwner, type CommunityOwner, type DirectoryCard } from "../community-identity";

/** Every dialog about joining a community is this one, open while the address names it: `?apply=<community>`. */
export const useApplyParam = () => useQueryState(APPLY_PARAM, parseAsString);

/** Where the person stands with a community: in it already, and their application to it, if any. */
export type Standing = FunctionReturnType<typeof api.evidenceLibraries.applications.standing>["page"][number];
/** The community an application is for, as its card and the sidebar draw it. */
export type AppliedCommunity = {
  libraryId: DirectoryCard["_id"];
  name: string;
  faviconUrl: string | null;
  address: string;
  owner: CommunityOwner;
  applicationsOpen: boolean;
};
export const fromCard = (card: DirectoryCard): AppliedCommunity => ({
  libraryId: card._id, name: card.name, faviconUrl: card.faviconUrl, address: card.address, applicationsOpen: card.applicationsOpen,
  owner: cardOwner(card.owner),
});

/** What the card or row that opens the dialog knows, so it opens with everything in it rather than filling in. */
export type ApplySeed = { community: AppliedCommunity; standing: Standing | null; returnTo?: HTMLElement | null };
const Seeds = createContext<(seed: ApplySeed) => void>(() => {});
export const ApplySeedProvider = Seeds.Provider;
/** Opens the dialog for a community, with what the caller knows of it. */
export function useOpenApply() {
  const [, open] = useApplyParam();
  const seed = useContext(Seeds);
  // The button that opened it gets the focus back when it closes, as a dialog's own trigger would.
  return (given: ApplySeed) => {
    seed({ ...given, returnTo: document.activeElement instanceof HTMLElement ? document.activeElement : null });
    void open(given.community.libraryId);
  };
}
