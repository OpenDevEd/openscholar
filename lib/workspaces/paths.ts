// Where a page is, and where it is in another workspace (#651). Nothing here needs React or
// Convex, so the rules can be read by any component and checked against the app's own pages
// (paths.test.ts).

/** A page's path without its organization's prefix (/o/<slug>): the page each section reads itself as. */
export const bareWorkspacePath = (pathname: string) => pathname.replace(/^\/o\/[^/]+(?=\/|$)/, "") || "/";

/** The request header the proxy gives a page its own address in, path and query, which a layout isn't given. */
export const ADDRESS_HEADER = "x-page-address";

/**
 * The sections whose pages are a workspace's: their paths take an organization's prefix. Each is
 * a folder under app/o/[slug] and under app, and nothing else is: paths.test.ts fails when a
 * page is added to one side only.
 */
export const SECTIONS = ["/library", "/publish", "/history", "/results", "/screening", "/extraction", "/bookmarks", "/evidence-communities", "/authors", "/topics", "/settings", "/pricing", "/from-library"];
const within = (path: string, section: string) => path === section || path.startsWith(`${section}/`);

/** An organization's own settings, which a person's own workspace has no page for. */
const ORGANIZATION_ONLY = "/settings/workspace";

/**
 * Pages that are in no workspace, the same whichever one the person works in: a paper's page, the policy pages and
 * the pages for signing in. A tab that opens one stays in the workspace it was in (`addressWorkspace`), and opening
 * one is no use of a workspace: signing in must not make a person's own workspace the one they used last.
 */
const NO_WORKSPACE = ["/papers", "/privacy", "/terms", "/cookie-policy", "/credits", "/sign-in", "/sign-up"];

/**
 * The workspace a page's address names: an organization's slug under /o/<slug>, null for a person's own, and
 * undefined for a page that is in none. The site's own links, emails and payment pages name a person's own pages by
 * their bare address, so every bare address but those is theirs.
 */
export function addressWorkspace(pathname: string): string | null | undefined {
  const slug = /^\/o\/([^/]+)/.exec(pathname)?.[1];
  if (slug) return slug;
  return NO_WORKSPACE.some((page) => within(pathname, page)) ? undefined : null;
}

/** `path` in the workspace of `slug`: a workspace section's path, or the home page, under /o/<slug>; any other path as it is. */
export function workspaceHref(slug: string | undefined, path: string) {
  if (!slug || !path.startsWith("/") || path.startsWith(`/o/`)) return path;
  const bare = path.split(/[?#]/)[0]!;
  if (bare === "/") return `/o/${slug}${path.slice(1)}`;
  return SECTIONS.some((section) => within(bare, section)) ? `/o/${slug}${path}` : path;
}

type Item = { kind: "search" | "screening" | "extraction" | "collection" | "library" | "profile" | "report"; id: string };

/** The item a page shows, by its address: a search's results, a screening, an extraction, a collection, an Evidence Library, an author profile or a report being published. */
export function pageItem(path: string, params: URLSearchParams): Item | null {
  const [, section, id, page] = path.split("/");
  if (section === "results" && id) return { kind: "search", id: decodeURIComponent(id) };
  if (section === "extraction" && id && id !== "new") return { kind: "extraction", id };
  if (section === "evidence-communities" && id && id !== "new") return { kind: "library", id };
  if (section === "authors" && id) return { kind: "profile", id };
  if (section === "screening" && id && id !== "new") return { kind: "screening", id };
  // A link from before each screening had its own address.
  const job = path === "/screening" ? params.get("job") : null;
  if (job && job !== "new") return { kind: "screening", id: job };
  const collection = path === "/library" ? params.get("col") : null;
  if (collection) return { kind: "collection", id: collection };
  const report = path === "/publish" ? params.get("report") : null;
  return report && report !== "new" ? { kind: "report", id: report } : null;
}

/** The addresses that start something new: the home page, a search and a report. */
const STARTS = ["/", "/results", "/publish"];

/**
 * Where an address opens for someone who arrives at it from outside the site, and whose last workspace here was the
 * organization `slug`: the home page, a search not yet run and a report not yet started open in that organization.
 * Null for every other address: an organization's names it, an item opens where it is (`pageItem`, ItemHome), and a
 * person's own pages go by their bare address (`addressWorkspace`).
 */
export function startIn(slug: string, pathname: string, params: URLSearchParams): string | null {
  return isStart(pathname, params) ? workspaceHref(slug, pathname) : null;
}

// Only the sample request bypasses payment settlement and last-workspace routing.
export function isReportPreview({ agent, view, report, back }: { agent?: string | null; view?: string | null; report?: string | null; back?: string | null }) {
  return agent === "report" && view === "reports" && report == null && back == null;
}

/** Whether an address starts something new and names no workspace: the home page, a search not yet run, a report not yet started. */
export const isStart = (pathname: string, params: URLSearchParams) => STARTS.includes(pathname) && !pageItem(pathname, params) &&
  // The preview link opens a specific personal request, even when an organization was visited last.
  !(pathname === "/publish" && isReportPreview({ agent: params.get("agent"), view: params.get("view"), report: params.get("report"), back: params.get("back") }));

/** Where each kind of item's section starts. */
const SECTION_OF: Record<Item["kind"], string> = { search: "/", screening: "/screening", extraction: "/extraction", collection: "/library", library: "/evidence-communities", profile: "/authors", report: "/publish" };

/**
 * Where a switch to another workspace lands, which is always in that workspace, on a page it
 * has, and carrying nothing of the one left:
 * - the same page there, without what the address said after the `?`: a member picked, a search
 *   to screen and a job's costs are the old workspace's, and its page there starts fresh;
 * - where its section starts when the page shows an item, which is in one workspace only (Slack
 *   and Linear do the same);
 * - the workspace's home when the page has no place there at all. Shared with me and the policy
 *   pages are no organization's, and an organization's own settings aren't a person's: from
 *   those a switch used to go nowhere, and left the rail in one workspace and the page in the other.
 *   A page in no workspace stays in the organization its tab was in, so from it a switch to the
 *   person's own workspace goes to their home page too.
 */
/**
 * Where an organization's address takes someone who isn't its member (#653): the same page, item
 * and all, in their own workspace, where what the organization shared with them is; for the
 * organization's own settings, which aren't a person's, their own settings.
 */
export function outsiderTarget(pathname: string, search: string) {
  const path = bareWorkspacePath(pathname);
  return within(path, ORGANIZATION_ONLY) ? "/settings" : path + search;
}

export function switchTarget(slug: string | undefined, pathname: string, search: string) {
  const path = bareWorkspacePath(pathname);
  if (!slug && within(path, ORGANIZATION_ONLY)) return "/settings";
  if (!slug && addressWorkspace(pathname) === undefined) return "/";
  const item = pageItem(path, new URLSearchParams(search));
  const target = workspaceHref(slug, item ? SECTION_OF[item.kind] : path);
  return slug && !within(target, `/o/${slug}`) ? `/o/${slug}` : target;
}
