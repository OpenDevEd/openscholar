import { cookies } from "next/headers";
import { SignIn } from "@clerk/nextjs";
import { lastOrganization, LOOK_COOKIE } from "@/lib/workspaces/look-cache";
import { startIn } from "@/lib/workspaces/paths";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ redirect_url?: string | string[] }> }) {
  const rawRedirect = (await searchParams).redirect_url;
  // Prevent open redirect — only allow relative paths within the same origin
  const redirectUrl = typeof rawRedirect === "string" && rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") ? rawRedirect : "/";
  // Signing in is arriving from outside: the home page, a search or a new report opens in the organization this
  // browser used last, as the proxy does for a page loaded while signed in (proxy.ts `lastWorkspaceStart`).
  const last = lastOrganization((await cookies()).get(LOOK_COOKIE)?.value);
  const asked = new URL(redirectUrl, "http://address");
  const start = last ? startIn(last, asked.pathname, asked.searchParams) : null;

  return (
    <div className="flex min-h-[calc(100dvh-2rem)] items-center justify-center p-6">
      <SignIn fallbackRedirectUrl={start ? start + asked.search : redirectUrl} signUpFallbackRedirectUrl={redirectUrl} />
    </div>
  );
}
