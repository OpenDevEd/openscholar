import type { Id } from "@/convex/_generated/dataModel";
import { APPLICATIONS_SHOWN } from "./applications";

/** Public communities one page of the directory holds, read by the page's server and its cards alike. */
export const PUBLIC_PER_PAGE = 100;
/** Communities one page of the Communities sidebar holds, read by the page's server and the sidebar alike. */
export const SIDEBAR_PER_PAGE = 100;

/** In an organization, `here` means its own communities. */
export type CommunityFilter = "all" | "own" | "here" | "shared" | Id<"workspaces">;

/** The initial page and the live sidebar must ask for the same rows. */
export function sidebarArgs(filter: CommunityFilter, organization?: Id<"organizations">, search?: string) {
  return {
    ...(search ? { search } : {}),
    ...(organization ? { organization } : {}),
    ...(filter === "all" || filter === "here" ? {} : { from: filter }),
  };
}

export const showsInvitationsAndApplications = (personal: boolean, filter: CommunityFilter) =>
  personal && (filter === "all" || filter === "shared");

/** Ask for each state separately, so recent declines never hide a waiting application. */
export const firstApplications = (workspaceId: Id<"workspaces">, state: "waiting" | "declined") => ({
  workspaceId, state, paginationOpts: { numItems: APPLICATIONS_SHOWN, cursor: null },
});

/** Only owners and editors of active communities can have applications waiting for their review. */
export const communitiesToReview = (items: readonly { _id: Id<"evidenceLibraries">; role: string; status: string }[]) =>
  items.filter(item => (item.role === "owner" || item.role === "editor") && item.status === "active").map(item => item._id);
