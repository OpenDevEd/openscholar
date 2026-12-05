"use client";

import { useEffect, useState, type ReactNode } from "react";
import { redirect, usePathname, useSearchParams } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { KeptWorkspace, useWorkspaceSlug, workspaceHref } from "@/lib/workspaces/href";
import { cookieIsTheirs, lookCookieIn, lookCookieOut, lookKey, readCache, usedLast, writeCache } from "@/lib/workspaces/look-cache";
import { addressWorkspace, bareWorkspacePath, outsiderTarget, pageItem } from "@/lib/workspaces/paths";
import { useWorkspace } from "@/lib/workspaces/url";

type Item = NonNullable<ReturnType<typeof pageItem>>;

/** The workspace an item is in, when it's one of the person's: an organization's address, or none for their own. Undefined while it's read, null when it's none of theirs. */
export function useItemHome(item: Item | null) {
  const here = useWorkspace();
  return useProtectedQuery(api.workspaces.queries.homeOf, item && here ? { ...item, here } : "skip").data;
}

/**
 * Opens a link to an item in the workspace it's in (#651), when that's another of the person's
 * workspaces than the address names: a search shared in an organization opens there, whichever
 * workspace the link was opened from. A search's link carries its document's ID (#653): a
 * guest's page goes by that, in their own workspace, and a member's by the ID it has in its.
 */
export function ItemHome() {
  const slug = useWorkspaceSlug();
  const pathname = usePathname();
  const params = useSearchParams();
  const path = bareWorkspacePath(pathname);
  const item = pageItem(path, params);
  const home = useItemHome(item);
  if (home && item && (home.slug !== slug || home.id !== undefined)) {
    const query = params.toString();
    // Only a search goes by another ID, and its address is its results page.
    redirect(workspaceHref(home.slug, home.id === undefined ? path : `/results/${encodeURIComponent(home.id)}`) + (query ? `?${query}` : ""));
  }
  return null;
}

/**
 * Keeps a tab in its workspace on a page that is in none, such as a paper's: the organization its address last
 * named, or for a tab that opened on such a page, the one this browser's rail drew last (`first`, read from the
 * rail's cookie as the page was drawn). An organization the person is no longer in gives way to their own workspace.
 */
export function TabWorkspace({ first, children }: { first: string | null; children: ReactNode }) {
  const named = addressWorkspace(usePathname());
  const [last, setLast] = useState(named === undefined ? first : named);
  if (named !== undefined && named !== last) setLast(named);
  const kept = named === undefined ? last : null;
  const member = useProtectedQuery(api.workspaces.queries.memberAt, kept ? { slug: kept } : "skip").data;
  return <KeptWorkspace value={kept && member !== false ? kept : undefined}>{children}</KeptWorkspace>;
}

/**
 * Says in the rail's cookie which workspace this tab is in, on every page of one that it opens, an item opened by the
 * address's query included: an address that names no workspace opens in the one used last (proxy.ts
 * `lastWorkspaceStart`, `TabWorkspace`). A page that is in no workspace says nothing, so signing in leaves it as it
 * was. Apart from the rail, which a phone mounts only while its sheet is open, and which redraws in a tab left open
 * behind.
 */
export function LastWorkspace() {
  const pathname = usePathname();
  const named = addressWorkspace(pathname);
  const query = useSearchParams().toString();
  const { userId } = useAuth();
  const remember = useMutation(api.workspaces.lastUsed.remember);
  // The browser's cookies are the outside system: the proxy and the server read them on the next page load. A change
  // of workspace is kept on the account too, for a browser that remembers nothing (proxy.ts): only when the cookie's
  // memory changes, so a page opened in the same workspace again sends nothing.
  useEffect(() => {
    if (!userId || named === undefined) return;
    const raw = lookCookieIn(document.cookie);
    const was = cookieIsTheirs(raw, userId) ? (readCache(raw, userId).last ?? null) : undefined;
    const next = writeCache(usedLast(readCache(raw, userId), lookKey(named)), userId, lookKey(named), undefined, undefined);
    if (next && next !== raw) document.cookie = lookCookieOut(next);
    if (was !== (named ?? null)) void remember({ slug: named ?? null }).catch(() => undefined);
  }, [userId, named, pathname, query, remember]);
  return null;
}

/**
 * Leaves an organization's page once the person can't act in it any more: they were removed,
 * they left in another tab, or it was deleted. They go to the same page in their own workspace, item and all,
 * as the organization's layout sends someone who was never its member (app/o/[slug]/layout.tsx): the page there
 * says the item isn't theirs, where the section's start would say nothing of what happened to it.
 */
export function WorkspaceGone() {
  const slug = useWorkspaceSlug();
  const pathname = usePathname();
  const params = useSearchParams();
  // False once the server says they aren't in it; undefined while it's still being read. One being deleted is still theirs: the deletion may fail.
  const member = useProtectedQuery(api.workspaces.queries.memberAt, slug ? { slug } : "skip").data;
  // Only from an address that names the organization: a page in no workspace stays, in their own (`TabWorkspace`).
  if (slug && member === false && addressWorkspace(pathname) === slug) redirect(outsiderTarget(pathname, params.size ? `?${params.toString()}` : ""));
  return null;
}
