import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { isVerifiedCrawler } from "@/lib/verified-crawler";
import { OPENALEX_REQUEST_LIMITS, RequestLimiter, type RequestLimit } from "./request-limiter";
import { OPENALEX_LIMITED, type OpenAlexLimited } from "./limited";

/** How long a search waits for Convex to count its requests before counting them in this process instead. */
const CONVEX_COUNT_TIMEOUT_MS = 2_000;

const limiter = new RequestLimiter();

/** The address a request came from: Cloudflare's header first, then the proxies'. */
export function clientAddress(list: Headers) {
  return list.get("cf-connecting-ip") ?? list.get("x-forwarded-for")?.split(",")[0]?.trim() ?? list.get("x-real-ip") ?? "unknown";
}

/** That address hashed with a secret, as the limits on signed-out visitors keep it, so it isn't stored. */
export function hashedClientAddress(secret: string, list: Headers) {
  return createHash("sha256").update(`${secret}:${clientAddress(list)}`).digest("hex");
}

/** The session's Convex token, chosen as `ConvexProviderWithClerk` chooses it. */
async function convexToken(session: Awaited<ReturnType<typeof auth>>) {
  return session.sessionClaims?.aud === "convex" ? session.getToken() : session.getToken({ template: "convex" });
}

/** Whose requests are counted: the key they're counted under here, their allowance, and how Convex counts them. */
type Spender = { key: string; limit: RequestLimit; inConvex: (count: number) => Promise<boolean | null> };

/**
 * Who a request is counted against: the signed-in account, or a signed-out visitor by address. Both are counted in
 * Convex, which Convex actions spend from too, and which every one of the app's server processes shares. Null for a
 * crawler Cloudflare has verified: it fetches from a few addresses and would spend a visitor's day within hours, then
 * get errors (Googlebot on author pages, 19 November 2026). Its own crawl rate holds it back, as on paper pages.
 */
async function spender(): Promise<Spender | null> {
  const session = await auth();
  if (session.userId) {
    return {
      key: `account:${session.userId}`,
      limit: OPENALEX_REQUEST_LIMITS.account,
      inConvex: async (count) => {
        const token = await convexToken(session);
        return token ? await fetchMutation(api.openalex.limits.spend, { count }, { token }) : null;
      },
    };
  }
  const list = await headers();
  if (isVerifiedCrawler(list)) return null;
  // The secret the free questions share with Convex, which lets only this server count for an address.
  const secret = process.env.FREE_QUERIES_SECRET;
  return {
    key: `visitor:${clientAddress(list)}`,
    limit: OPENALEX_REQUEST_LIMITS.visitor,
    inConvex: async (count) => (secret ? await fetchMutation(api.openalex.limits.spendAsVisitor, { secret, address: hashedClientAddress(secret, list), count }) : null),
  };
}

/**
 * Counts `count` requests against `who` in Convex. When Convex can't answer in time they are counted in this process
 * instead, so a search neither waits nor goes uncounted.
 */
async function spendAs(who: Spender, count: number): Promise<OpenAlexLimited | null> {
  const timeout = new Promise<null>((resolve) => setTimeout(resolve, CONVEX_COUNT_TIMEOUT_MS, null));
  const counted = who.inConvex(count).catch((error: unknown) => {
    // Caught here, not around the race, so a call that fails after the timeout is caught too.
    console.error("[openalex] couldn't count requests in Convex", error);
    return null;
  });
  const allowed = (await Promise.race([counted, timeout])) ?? limiter.take(who.key, who.limit, count);
  return allowed ? null : OPENALEX_LIMITED;
}

/**
 * Counts `count` OpenAlex requests against the caller. Returns the limit answer when they have none left, for the
 * action to return instead of asking OpenAlex.
 */
export async function spendOpenAlexRequests(count = 1): Promise<OpenAlexLimited | null> {
  const who = await spender();
  return who ? spendAs(who, count) : null;
}

/** How long an account found out of requests is refused here, before asking the source, without asking Convex again. */
const REFUSED_FOR_MS = 60_000;

/** Accounts Convex last found out of requests, until when, in this process. */
const refusedUntil = new Map<string, number>();

/**
 * Runs `run` with its request counted. A visitor is counted first, a round trip to Convex before the search, so one
 * past its limit never reaches the source however many requests it sends at once. An account's search starts while
 * it is counted, and the limit answer replaces its result when it had none left; once refused, it is refused here
 * for a minute without asking, so an account past its limit reaches the source at most once a minute from each
 * server process.
 */
export async function spendWhile<T>(run: () => Promise<T>, count = 1): Promise<OpenAlexLimited | T> {
  const who = await spender();
  if (!who) return run();
  if (who.limit === OPENALEX_REQUEST_LIMITS.visitor) return (await spendAs(who, count)) ?? run();
  const now = Date.now();
  if ((refusedUntil.get(who.key) ?? 0) > now) return OPENALEX_LIMITED;
  // Noted as soon as Convex answers, not when the search ends: the search may take seconds, or fail.
  const counting = spendAs(who, count).then((limited) => {
    if (limited) {
      for (const [key, until] of refusedUntil) if (until <= now) refusedUntil.delete(key);
      refusedUntil.set(who.key, now + REFUSED_FOR_MS);
    }
    return limited;
  });
  const [limited, result] = await Promise.all([counting, run()]);
  return limited ?? result;
}
