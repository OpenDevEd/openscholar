import { NextFetchEvent, NextRequest, NextResponse } from "next/server";
import { clerkMiddleware, type ClerkMiddlewareAuth } from "@clerk/nextjs/server";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { inFlow, isPage, SETUP_DONE_COOKIE, SETUP_HEADER, SETUP_PATH } from "@/lib/profile/setup";
import { isLocale, localeCookie, type Locale } from "@/i18n/config";
import { detectLocaleFromAcceptLanguage } from "@/i18n/locale-detection";
import { languageFromLink } from "@/i18n/link-language";
import { convexToken } from "@/lib/auth/server";
import { shouldProtectPath } from "@/lib/auth/proxy-policy";
import { isPublicFile } from "@/lib/auth/public-routes";
import { bareWorkLink } from "@/lib/search-params/bare-work-link";
import { KEPT_S, LOOK_COOKIE, cookieIsTheirs, readCache, savedValue, slugOf, toldValue, unsaved, WORKSPACE_HEADER } from "@/lib/workspaces/look-cache";
import { ADDRESS_HEADER, isStart, startIn } from "@/lib/workspaces/paths";
import { CITATION_FILES, type CitationFile } from "@/lib/citations/formats";
import { citeFilePath } from "@/lib/papers/page-address";
import { LINKED_CODE_COOKIE, LINKED_CODE_MAX_AGE, linkedCode } from "@/lib/reports/linked-code";

const ONE_YEAR = 60 * 60 * 24 * 365;

const authMiddleware = clerkMiddleware(
  async (auth, request) => {
    if (shouldProtectPath(request.nextUrl.pathname)) {
      await auth.protect();
    }
    // Someone who arrives at the home page, a search or a new report starts in the organization they used last.
    const start = await lastWorkspaceStart(auth, request);
    const keep = (response: NextResponse) => {
      if (start?.kept) setLook(response, start.kept);
      return response;
    };
    if (start?.to) return keep(NextResponse.redirect(new URL(start.to, request.url)));
    // The workspace the address is in, for the root layout, which gets no route params: it draws
    // the rail as that workspace looked last time (lib/workspaces/look-cache.ts).
    const headers = new Headers(request.headers);
    headers.set(WORKSPACE_HEADER, slugOf(request.nextUrl.pathname) ?? "");
    // And the address itself, for an organization's layout to send someone outside it to the same page in their own workspace.
    headers.set(ADDRESS_HEADER, request.nextUrl.pathname + request.nextUrl.search);
    // Only this proxy says a page is the profile setup.
    headers.delete(SETUP_HEADER);
    const setup = await profileSetup(auth, request);
    // When setup is due, the requested page never renders and the address stays as it is.
    if (setup.due) headers.set(SETUP_HEADER, "due");
    const response = setup.due
      ? NextResponse.rewrite(new URL(SETUP_PATH, request.url), { request: { headers } })
      : NextResponse.next({ request: { headers } });
    // Next includes cookies set here in this render's cookies(), before the first language pack loads.
    if (setup.locale && setup.locale !== request.cookies.get(localeCookie.name)?.value) {
      response.cookies.set({ ...localeCookie, value: setup.locale });
    }
    if (setup.due) return response;
    if (setup.doneFor) response.cookies.set(SETUP_DONE_COOKIE, setup.doneFor, { maxAge: ONE_YEAR, path: "/", sameSite: "lax", httpOnly: true });
    const told = await keepOnAccount(auth, request);
    if (told) setLook(response, told);
    return keep(response);
  },
  {
    // The session's active organization follows the address (#651): an organization's pages sit
    // under /o/<slug>, every other page is the person's own. Convex reads its own memberships.
    organizationSyncOptions: { organizationPatterns: ["/o/:slug", "/o/:slug/(.*)"], personalAccountPatterns: ["/(.*)"] },
  },
);

/**
 * Check the account's saved language and whether to show setup (convex/users/profileSetup.ts). Once setup is
 * complete, the browser remembers whose check it has made in a cookie, `doneFor`. Skip requests inside a flow
 * (signing in, an app's request, an invitation, a hand-off), a server action, a file or route that isn't a page
 * (`isPage`) or a request that isn't a GET: the setup comes on the next page.
 * An answer that can't be had lets the page through: the setup must never stand in the way of the site.
 */
async function profileSetup(auth: ClerkMiddlewareAuth, request: NextRequest): Promise<PageSetup> {
  const path = request.nextUrl.pathname;
  if (request.method !== "GET" || request.headers.has("next-action") || !isPage(path) || path === SETUP_PATH || inFlow(path)) return { due: false };
  const { userId, sessionId, getToken } = await auth();
  if (!userId || request.cookies.get(SETUP_DONE_COOKIE)?.value === userId) return { due: false };

  // Several prefetches can arrive before the first response sets a cookie. Share only a pending
  // read from the same session and browser language. A full page load always checks for itself.
  if (!sessionId || request.headers.get("sec-fetch-dest") === "document") return readSetup(userId, getToken);
  const language = request.cookies.get(localeCookie.name)?.value;
  const key = `${sessionId}:${userId}:${isLocale(language) ? language : ""}`;
  const pending = opening.get(key);
  if (pending) {
    const setup = await pending;
    // A refresh after Finish or Skip can overlap a read that still saw setup as due.
    return setup.due ? readSetup(userId, getToken) : setup;
  }
  const read = readSetup(userId, getToken).finally(() => opening.delete(key));
  opening.set(key, read);
  return read;
}

type PageSetup = { due: boolean; doneFor?: string; locale?: Locale };
const opening = new Map<string, Promise<PageSetup>>();

async function readSetup(userId: string, getToken: Parameters<typeof convexToken>[0]): Promise<PageSetup> {
  try {
    const token = await convexToken(getToken);
    if (!token) return { due: false };
    const first = await fetchQuery(api.users.profileSetup.due, { withLocale: true }, { token }).catch(async (error: unknown) => {
      // Until every Convex deployment accepts withLocale, its existing profile read gives us
      // both answers for active accounts. Only due can distinguish new accounts from inactive ones.
      if (!(error instanceof Error && /ArgumentValidationError: .*withLocale/.test(error.message))) throw error;
      return (await fetchQuery(api.users.profileSetup.get, {}, { token })) ?? fetchQuery(api.users.profileSetup.due, {}, { token });
    });
    const { due, locale } = typeof first === "boolean" ? { due: first, locale: null } : first;
    return { due, doneFor: due ? undefined : userId, locale: isLocale(locale) ? locale : undefined };
  } catch (error) {
    console.error(JSON.stringify({ event: "profile-setup-due-failed", error: String(error).slice(0, 300) }));
    return { due: false };
  }
}

/**
 * Sets the rail's cookie, `value` as `writeCache` encodes it, through the response's own cookies: a Set-Cookie header
 * added by hand was dropped when a later `cookies.set` (the language, a linked code) rewrote them.
 */
const setLook = (response: NextResponse, value: string) => response.cookies.set(LOOK_COOKIE, decodeURIComponent(value), { maxAge: KEPT_S, path: "/", sameSite: "lax" });

/**
 * Whether a request was made from the sign-in page, which the browser says in its Referer. Only its path is read:
 * behind the host's proxy this server doesn't know the site's own address to compare the rest with.
 */
function fromSignIn(request: NextRequest) {
  const referer = request.headers.get("referer");
  return !!referer && URL.canParse(referer) && /^\/sign-in(\/|$)/.test(new URL(referer).pathname);
}

/**
 * Whether a request was made from a page of this site. A link from an organization's page to the person's own workspace,
 * or back, changes the session's active organization, which Clerk does through its handshake on its own domain: the
 * request that finally arrives is then `cross-site`, and its Referer keeps only this site's origin. So besides a
 * `same-origin` request, one whose Referer names the host the browser asked for counts, the host read as Next reads it
 * for a server action's Origin (`x-forwarded-host`, else `host`). A link from another site, a typed address or a
 * bookmark doesn't.
 */
function fromThisSite(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "same-origin") return true;
  const referer = request.headers.get("referer");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return !!referer && !!host && URL.canParse(referer) && new URL(referer).host === host;
}

/**
 * Where a page request goes instead, for someone who arrives from outside the site at an address that starts
 * something new and names no workspace (lib/workspaces/paths.ts `startIn`): the same address in the organization this
 * browser's rail drew last for them, or their account remembers. Null for any other request. Only when the browser
 * loads the page itself (`Sec-Fetch-Dest: document`) from outside the site (`fromThisSite`), or comes from signing in:
 * a link followed inside the site stays in the workspace it names, so a tab in a person's own workspace is never moved
 * by what another tab did. Publish's "Open them" for a person's own reports, followed from an organization's Publish,
 * went straight back to the organization (16 December 2026). An organization they are no longer in, or an answer that
 * can't be had, lets the page through as it is: its layout would send them straight back here. `kept` is the cookie's
 * new value once the account has been asked, for the response to set.
 */
async function lastWorkspaceStart(auth: ClerkMiddlewareAuth, request: NextRequest): Promise<{ to: string | null; kept: string | null } | null> {
  if (request.method !== "GET" || request.headers.has("next-action") || !(fromSignIn(request) || (request.headers.get("sec-fetch-dest") === "document" && !fromThisSite(request)))) return null;
  const { pathname, searchParams, search } = request.nextUrl;
  if (!isStart(pathname, searchParams)) return null;
  const { userId, getToken } = await auth();
  if (!userId) return null;
  // A browser remembers this person once its cookie names an organization, or holds what their account said
  // (`saved`): its own memory, even of their own workspace. One that doesn't asks the account, so they start where
  // they last worked: a new device, cleared cookies, another person's cookie, or a cookie the rail wrote for their own
  // workspace before anything asked, as it does when they sign in on a page.
  const cache = readCache(request.cookies.get(LOOK_COOKIE)?.value, userId);
  if (cache.saved && !cache.last) return null;
  try {
    const token = await convexToken(getToken);
    if (!token) return null;
    if (cache.last) return (await fetchQuery(api.workspaces.queries.bySlug, { slug: cache.last }, { token })) ? { to: startIn(cache.last, pathname, searchParams) + search, kept: null } : null;
    const last = await fetchQuery(api.workspaces.lastUsed.get, {}, { token });
    // The answer is kept in the cookie, so the browser asks no more.
    return { to: last ? startIn(last, pathname, searchParams) + search : null, kept: toldValue(cache, userId, last) };
  } catch (error) {
    console.error(JSON.stringify({ event: "last-workspace-start-failed", error: String(error).slice(0, 300) }));
    return null;
  }
}

/**
 * Tells the person's account which organization their browser remembers them last working in, when the account hasn't
 * been told yet: a new browser then opens there (`lastWorkspaceStart`). Only on a page load, and only when the cookie's
 * `last` differs from what it says it told (`saved`), so a person who stays in one workspace sends nothing more. Their
 * own workspace is never told from here: a new browser shows it on its first page before it has asked, and would wipe
 * the organization the account remembers. Moving back to it is told by the workspace switch itself (rail.tsx). The
 * cookie's new value, with `saved`, is returned for the response to set; null when nothing was sent. A failure is
 * logged and lets the page through: it is tried again on the next page.
 */
async function keepOnAccount(auth: ClerkMiddlewareAuth, request: NextRequest): Promise<string | null> {
  if (request.method !== "GET" || request.headers.get("sec-fetch-dest") !== "document") return null;
  const raw = request.cookies.get(LOOK_COOKIE)?.value;
  const { userId, getToken } = await auth();
  if (!userId || !cookieIsTheirs(raw, userId)) return null;
  const cache = readCache(raw, userId);
  const slug = unsaved(cache);
  if (!slug) return null;
  try {
    const token = await convexToken(getToken);
    if (!token) return null;
    await fetchMutation(api.workspaces.lastUsed.remember, { slug }, { token });
    return savedValue(cache, userId);
  } catch (error) {
    console.error(JSON.stringify({ event: "last-workspace-keep-failed", error: String(error).slice(0, 300) }));
    return null;
  }
}

export default async function proxy(
  request: NextRequest,
  event: NextFetchEvent
) {
  // A file or redirect a route serves to anyone never meets Clerk: Clerk sends a browser with no session token, or a
  // stale one, to its handshake first, and Cloudflare keeps that redirect for hours on a `.pdf` address, which loops.
  if (isPublicFile(request.nextUrl.pathname)) return NextResponse.next();
  const bareLink = bareWorkLink(request.nextUrl);
  if (bareLink) return NextResponse.redirect(bareLink);
  // Our index names each record by an address, openscholar.ai/OS… or /OSA…, and a report is named openscholar.ai/R…
  // (lib/papers/paper-ref.ts `reportKey`), which reach here: the paper's, the author's or the report's page. With a
  // trailing slash too, as every other page takes one (`skipTrailingSlashRedirect`), and with its query.
  const ownRecord = /^\/(OSA?\d+|R\d{6,})\/?$/i.exec(request.nextUrl.pathname)?.[1]?.toUpperCase();
  if (ownRecord) return NextResponse.redirect(new URL(`/${ownRecord.startsWith("OSA") ? "authors" : "papers"}/${ownRecord}${request.nextUrl.search}`, request.url), 308);

  // A link from a community site names the language its reader chose (`?hl=fr`): someone with no language here yet
  // starts in that one, and the address drops it. A language they already have here stays theirs.
  const hasLanguage = isLocale(request.cookies.get(localeCookie.name)?.value);
  const linked = languageFromLink(request.nextUrl, hasLanguage);
  if (linked) {
    const redirect = NextResponse.redirect(linked.clean);
    if (linked.locale) redirect.cookies.set({ ...localeCookie, value: linked.locale });
    return redirect;
  }

  // A Publish link's promotion code outlasts the address it came in: signing in, a new tab, a later visit.
  const code = request.method === "GET" && !request.headers.has("next-action") ? linkedCode(request.nextUrl, request.cookies.get(LINKED_CODE_COOKIE)?.value) : null;
  if (code && "back" in code) return NextResponse.redirect(code.back);

  const authResponse = await authMiddleware(request, event);
  const response = authResponse ?? NextResponse.next();

  // A paper page says, in its headers, where its citation files are and what it is (signposting.org), for tools that read headers, not pages.
  const paperPage = /^\/papers\/((?:OS|W)\d+)(?:\/[^/.]*)?$/i.exec(request.nextUrl.pathname)?.[1];
  if (paperPage) response.headers.append("Link", [
    ...(Object.keys(CITATION_FILES) as CitationFile[]).map((kind) => `<${citeFilePath(paperPage.toUpperCase(), kind)}>; rel="describedby"; type="${CITATION_FILES[kind].type}"`),
    '<https://schema.org/ScholarlyArticle>; rel="type"',
  ].join(", "));

  if (code && response instanceof NextResponse) response.cookies.set(LINKED_CODE_COOKIE, code.keep, { maxAge: LINKED_CODE_MAX_AGE, path: "/", sameSite: "lax" });

  if (!hasLanguage && !response.headers.getSetCookie().some(cookie => cookie.startsWith(`${localeCookie.name}=`))) {
    const value = detectLocaleFromAcceptLanguage(request.headers.get("accept-language"));
    if (response instanceof NextResponse) {
      response.cookies.set({ ...localeCookie, value });
    } else {
      response.headers.append("Set-Cookie", `${localeCookie.name}=${encodeURIComponent(value)}; Path=${localeCookie.path}; Max-Age=${localeCookie.maxAge}; SameSite=${localeCookie.sameSite}`);
    }
  }

  return response;
}

export const config = {
  // Clerk-recommended matcher shape:
  // 1) Skip Next internals + static files.
  // 2) Always run middleware for API/TRPC routes.
  matcher: [
    "/((?!_next|citation-styles/|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
