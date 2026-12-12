import { auth } from "@clerk/nextjs/server";
import { fetchQuery, preloadedQueryResult, preloadQuery } from "convex/nextjs";
import type { Preloaded } from "convex/react";
import { redirect } from "next/navigation";
import { LibraryList } from "@/components/evidence-libraries/library-list";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { APPLY_PARAM, applySignInPath, SUBMISSIONS_SIGN_IN_PATH } from "@/lib/evidence-libraries/applications";
import {
  communitiesToReview, firstApplications, showsInvitationsAndApplications, sidebarArgs,
  PUBLIC_PER_PAGE, SIDEBAR_PER_PAGE, type CommunityFilter,
} from "@/lib/evidence-libraries/directory";

// These optional first pages fall back to their live reads in the browser.
const optional = <T,>(promise: Promise<T>) => promise.catch(() => undefined);

async function sidebar(workspaceId: Id<"workspaces">, token: string, filter: CommunityFilter, slug?: string) {
  const organization = slug ? (await fetchQuery(api.organizations.queries.workspace, { workspaceId }, { token })).organizationId : undefined;
  const list = await optional(preloadQuery(api.evidenceLibraries.queries.listLibraries, {
    ...sidebarArgs(filter, organization), paginationOpts: { numItems: SIDEBAR_PER_PAGE, cursor: null },
  }, { token }));
  if (!list) return;
  const libraryIds = communitiesToReview(preloadedQueryResult(list).page);
  const waitingCounts = libraryIds.length ? await optional(preloadQuery(api.evidenceLibraries.applications.waitingCounts, { workspaceId, libraryIds }, { token })) : undefined;
  return { filter, list, ...(waitingCounts ? { waitingCounts } : {}) };
}

async function forVisitor(token: string, slug: string | undefined, filter: CommunityFilter, directory: Promise<Preloaded<typeof api.evidenceLibraries.directory.directory>>) {
  const workspaceId = slug
    ? await fetchQuery(api.workspaces.queries.bySlug, { slug }, { token })
    : await fetchQuery(api.workspaces.queries.personal, {}, { token });
  // An address naming no workspace of theirs reads nothing private.
  if (!workspaceId) return;
  const personal = showsInvitationsAndApplications(!slug, filter);
  const mine = (state: "waiting" | "declined") => personal
    ? optional(preloadQuery(api.evidenceLibraries.applications.mine, firstApplications(workspaceId, state), { token })) : undefined;
  // Only standing needs the directory. Only the sidebar needs the organization.
  const [opens, first, invitations, applicationsWaiting, applicationsDeclined, standing] = await Promise.all([
    preloadQuery(api.organizationFeatures.opens, { workspaceId }, { token }),
    sidebar(workspaceId, token, filter, slug),
    personal ? preloadQuery(api.evidenceLibraries.invitations.listInvitations, {}, { token }) : undefined,
    mine("waiting"),
    mine("declined"),
    directory.then(page => {
      const libraryIds = preloadedQueryResult(page).page.map(card => card._id);
      return libraryIds.length ? optional(preloadQuery(api.evidenceLibraries.applications.standing, { workspaceId, libraryIds }, { token })) : undefined;
    }),
  ]);
  return {
    opens, standing,
    sidebar: first ? {
      ...first,
      ...(invitations ? { invitations } : {}),
      ...(applicationsWaiting ? { applicationsWaiting } : {}),
      ...(applicationsDeclined ? { applicationsDeclined } : {}),
    } : undefined,
  };
}

/** The public directory and the visitor's workspace load together. */
export default async function EvidenceLibrariesPage({ params, searchParams }: { params: Promise<{ slug?: string }>; searchParams: Promise<{ from?: string; view?: string; [APPLY_PARAM]?: string }> }) {
  const [token, { slug }, { from, view, [APPLY_PARAM]: applyTo }] = await Promise.all([
    auth().then(session => session.getToken({ template: "convex" })), params, searchParams,
  ]);
  // A signed-out link to apply or see submissions goes straight to sign-in.
  if (!token && applyTo) redirect(applySignInPath(applyTo));
  if (!token && view === "submissions") redirect(SUBMISSIONS_SIGN_IN_PATH);
  const filter = (from || "all") as CommunityFilter;
  const directory = preloadQuery(api.evidenceLibraries.directory.directory, { sort: "newest", paginationOpts: { numItems: PUBLIC_PER_PAGE, cursor: null } }, token ? { token } : {});
  const [firstPublic, visitor] = await Promise.all([directory, token ? forVisitor(token, slug, filter, directory) : undefined]);
  return (
    <LibraryList
      signedIn={Boolean(token)}
      preloadedOpens={visitor?.opens}
      preloadedPublic={firstPublic}
      preloadedStanding={visitor?.standing}
      preloadedSidebar={visitor?.sidebar}
    />
  );
}
