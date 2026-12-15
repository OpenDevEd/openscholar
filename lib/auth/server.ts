import { auth } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { cache } from "react";

type Session = Awaited<ReturnType<typeof auth>>;

/** Clerk's proxy marks each request it reads with this header, and auth() refuses a request without it, or with it empty. */
const CLERK_READ = "x-clerk-auth-status";

/** A session as a request the proxy never saw has it: nobody signed in. */
const signedOut = {
  userId: null, sessionId: null, sessionStatus: null, sessionClaims: null, actor: null,
  orgId: null, orgRole: null, orgSlug: null, orgPermissions: null, factorVerificationAge: null,
  getToken: async () => null,
} satisfies Partial<Session>;

// A page, its layouts and the reads they start use one session and request
// its Convex token only if needed. React drops both after this render.
// The proxy's matcher skips addresses that end like a file (proxy.ts), and an address no file answers draws the 404 page
// in the root layout: scanners asking for /wp-login.html or /backup.zip got a 500 from auth() instead (15 December 2026).
export const serverSession = cache(async (): Promise<Session | typeof signedOut> =>
  (await headers()).get(CLERK_READ) ? auth() : signedOut
);

export const convexToken = cache(async (getToken: Session["getToken"] | typeof signedOut.getToken) =>
  (await getToken({ template: "convex" })) ?? undefined
);

export async function pageToken() {
  return convexToken((await serverSession()).getToken);
}
