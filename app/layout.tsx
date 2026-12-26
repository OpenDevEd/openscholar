import type { Metadata } from "next";
import { Suspense } from "react";
import { QUESTION_STAGE_SCRIPT } from "@/lib/search/question-stage-script";
import { Ubuntu } from "next/font/google";
import { DirectionProvider } from "@/components/ui/direction";
import { isRightToLeft } from "@/lib/i18n/locale-map";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { QuerySyncProvider } from "@/components/query-sync-provider";
import { Toaster } from "@/components/ui/sonner";
import { ConfirmationHost } from "@/lib/confirmation";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileNavbar } from "@/components/mobile-navbar";
import { LogoArtwork } from "@/components/logo";
import { AlphaStrip } from "@/components/alpha-notices";
import { cn } from "@/lib/utils";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import ConfigProvider from "@/components/config-provider";
import { ConvexClientProvider } from "@/components/providers/convex-provider";
import { AuthRouteGate } from "@/components/auth/auth-route-gate";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CookieConsentBanner } from "@/components/cookie-consent-banner";
import { ConsentAwareGoogleAnalytics } from "@/components/google-analytics";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { LocaleMessages } from "@/components/i18n/locale-messages";
import { publicCatalog, publicFlags } from "@/lib/public-settings";
import { cookies, headers } from "next/headers";
import { permanentRedirect, redirect } from "next/navigation";
import { indexAuthorAt } from "@/lib/openalex/author-filter";
import { barePaperRequest } from "@/lib/papers/page-address";
import { currentUser } from "@clerk/nextjs/server";
import { serverSession } from "@/lib/auth/server";
import type { InitialState } from "@clerk/nextjs/types";
import { ProfileSetupGate } from "@/components/profile/profile-setup-gate";
import { PostHogIdentify } from "@/components/posthog-identify";
import { ResearchStateProvider } from "@/lib/research/provider";
import { SETUP_HEADER } from "@/lib/profile/setup";
import { LOOK_COOKIE, lookKey, readCache, WORKSPACE_HEADER } from "@/lib/workspaces/look-cache";
import { ADDRESS_HEADER, addressWorkspace } from "@/lib/workspaces/paths";
import { AssistantPanel } from "@/components/assistant/lazy-panel";
import { ItemHome, LastWorkspace, TabWorkspace, WorkspaceGone } from "@/components/workspaces/item-home";
import { WorkspacesProvider } from "@/components/workspaces/parts";
import { QueryHighlightProvider } from "@/components/query-highlight";
import { QUERY_HIGHLIGHT_COOKIE } from "@/lib/search/boolean-query";
import { previewDefaults, SITE_URL } from "@/lib/seo/page-metadata";
import { isVerifiedCrawler } from "@/lib/verified-crawler";

// The brand typeface. To change it, swap the family here; --font-app feeds
// --font-sans in globals.css.
const appFont = Ubuntu({
  variable: "--font-app",
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const [t, defaults] = await Promise.all([getTranslations("metadata"), previewDefaults()]);

  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t("defaultTitle"), template: `%s | ${t("siteName")}` },
    description: t("defaultDescription"),
    appleWebApp: {
      title: t("siteName"),
    },
    openGraph: { ...defaults.openGraph, title: t("defaultTitle"), description: t("defaultDescription") },
    twitter: { ...defaults.twitter, title: t("defaultTitle"), description: t("defaultDescription") },
    // Out of search engines unless a page says otherwise (lib/seo/page-metadata.ts).
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [locale, preloadedFlags, preloadedCatalog, session, requestHeaders, requestCookies] = await Promise.all([
    getLocale(),
    publicFlags(),
    publicCatalog(),
    serverSession(),
    headers(),
    cookies(),
  ]);
  // Skip the shell for common redirects. The page handles any missing record or error,
  // sharing the lookup and its request allowance through React's request cache.
  // This runs while the profile setup is due too, so the setup stands at the page's own address: the refresh after
  // Finish or Skip must not meet this redirect, which then sends the browser back for the page without end.
  const address = requestHeaders.get(ADDRESS_HEADER) ?? "/";
  const [pathname = "/"] = address.split("?", 1);
  if (!requestHeaders.has("next-action")) {
    const bare = barePaperRequest(pathname, address.slice(pathname.length));
    const author = indexAuthorAt(pathname);
    if (bare) {
      const { readPaperRoute, paperDestination } = await import("@/lib/papers/paper-page-data");
      const route = await readPaperRoute(bare.id, "").catch(() => null);
      if (route?.redirect) permanentRedirect(paperDestination(route.redirect, bare.via));
    } else if (author) {
      const { readAuthorRoute } = await import("@/lib/authors/card");
      const route = await readAuthorRoute(author).catch(() => null);
      if (route?.redirect) redirect(route.redirect);
    }
  }
  const { userId } = session;
  // Who is signed in, as the server read it, for Clerk in the browser. Without it every check reads "not known yet" until
  // Clerk's script loads, and a signed-in person's press in that first second went the signed-out way. Clerk's own server
  // provider passes the same fields, and casts as here: the type has no signed-out shape, whose nulls say "signed out".
  const { sessionId, sessionStatus, sessionClaims, actor, orgId, orgRole, orgSlug, orgPermissions, factorVerificationAge } = session;
  const clerkState = { userId, sessionId, sessionStatus, sessionClaims, actor, orgId, orgRole, orgSlug, orgPermissions, factorVerificationAge } as InitialState;
  // The rail as this browser last saw it, drawn from the first frame: the person and the address's workspace. None signed out.
  const { me, looks, last } = readCache(requestCookies.get(LOOK_COOKIE)?.value, userId);
  // A page in no workspace, such as a paper's, is drawn in the organization the rail drew last (`TabWorkspace`).
  const kept = addressWorkspace(pathname) === undefined ? (last ?? null) : null;
  const slug = requestHeaders.get(WORKSPACE_HEADER) || kept;
  const look = looks[lookKey(slug)];
  // Whether this page is a new account's profile setup instead, as the proxy decided before anything was rendered.
  const setupFirst = !!userId && requestHeaders.get(SETUP_HEADER) === "due";
  // Signing out (app/sign-out) is the whole page too: the rail and everything else signed in would change under it as the session ends.
  const signingOut = pathname === "/sign-out";
  const setupUser = setupFirst ? await currentUser() : null;
  const setupPerson = setupUser ? { name: setupUser.fullName ?? "", imageUrl: setupUser.imageUrl } : null;

  // A signed-out browser that came through Cloudflare without its pass: the page earns one once it has loaded, so
  // the visitor's first search isn't held for the check (lib/visitor-pass.ts). A crawler never searches.
  const passWanted = !userId && requestHeaders.has("cf-ray") && !requestCookies.has("cf_clearance") && !isVerifiedCrawler(requestHeaders);

  const direction = isRightToLeft(locale) ? "rtl" : "ltr";

  return (
    <html lang={locale} dir={direction} suppressHydrationWarning className={cn(appFont.variable, "antialiased")} data-pass={passWanted ? "wanted" : undefined}>
      <head>
        {/* In the head: a browser only lets a script hold back the first paint while the body hasn't started. */}
        {/* Not when the profile setup takes the page: the address stays the same, but no stage comes. */}
        {/* eslint-disable-next-line react/no-danger -- has to run before the first paint */}
        {!setupFirst && <script dangerouslySetInnerHTML={{ __html: QUESTION_STAGE_SCRIPT }} />}
      </head>
      <body>
        <DirectionProvider dir={direction}>
        {/* The locale, clock and time zone come from here; the translations are a script of their own (LocaleMessages). */}
        <NextIntlClientProvider locale={locale} messages={{}}>
        <LocaleMessages>
          <ThemeProvider>
            <ConvexClientProvider preloadedFlags={preloadedFlags} preloadedCatalog={preloadedCatalog} clerkState={clerkState}>
              <ConfigProvider>
                <NuqsAdapter>
                  <TooltipProvider>
                  {/* While a new account's profile setup is due, it is the whole page: nothing below it runs, not even the
                      app's own providers, analytics or research state. */}
                  {signingOut ? children : (
                  <>
                  <LogoArtwork />
                  <ProfileSetupGate due={setupFirst} person={setupPerson}>
                  <TabWorkspace first={kept}>
                  <PostHogIdentify />
                  <ResearchStateProvider>
                  <QuerySyncProvider>
                      <WorkspacesProvider>
                        <QueryHighlightProvider initial={requestCookies.get(QUERY_HIGHLIGHT_COOKIE)?.value !== "off"}>
                          <div className="flex min-h-screen">
                            {/* Sidebar */}
                            <AppSidebar firstWorkspace={{ slug, ...(userId ? { user: userId } : {}), ...(me ? { me } : {}), ...(look ? { look } : {}) }} />

                            {/* Main Content Area */}
                            <div className="flex-1 flex flex-col min-w-0 min-h-0 [--app-navbar-height:5.5rem] md:[--app-navbar-height:2rem]">
                              <AlphaStrip />
                              {/* Mobile Navbar */}
                              <MobileNavbar />

                              <AuthRouteGate>{children}</AuthRouteGate>
                            </div>
                          </div>
                          <Toaster />
                          <ConfirmationHost />
                          {/* A link to an item in another of the person's workspaces opens there (#651), and a page of an organization they're no longer in gives way to their own. */}
                          <Suspense fallback={null}>
                            <ItemHome />
                            <WorkspaceGone />
                            <LastWorkspace />
                          </Suspense>
                          <AssistantPanel signedIn={!!userId} />
                          <CookieConsentBanner />
                          <ConsentAwareGoogleAnalytics />
                        </QueryHighlightProvider>
                      </WorkspacesProvider>
                  </QuerySyncProvider>
                  </ResearchStateProvider>
                  </TabWorkspace>
                  </ProfileSetupGate>
                  </>
                  )}
                  </TooltipProvider>
                </NuqsAdapter>
              </ConfigProvider>
            </ConvexClientProvider>
          </ThemeProvider>
        </LocaleMessages>
        </NextIntlClientProvider>
        </DirectionProvider>
      </body>
    </html>
  );
}
