import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { isVerifiedCrawler } from "@/lib/verified-crawler";
import { OPENALEX_REQUEST_LIMITS, RequestLimiter } from "./request-limiter";
import { OPENALEX_LIMITED, type OpenAlexLimited } from "./limited";

/** How long a search waits for Convex to count its requests before counting them here instead. */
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

/** Whether Convex counted the account's requests: true or false when it answered, null when it couldn't. */
async function spendInConvex(session: Awaited<ReturnType<typeof auth>>, count: number): Promise<boolean | null> {
  const timeout = new Promise<null>((resolve) => setTimeout(resolve, CONVEX_COUNT_TIMEOUT_MS, null));
  const counted = (async () => {
    const token = await convexToken(session);
    return token ? await fetchMutation(api.openalex.limits.spend, { count }, { token }) : null;
  })().catch((error: unknown) => {
    // Caught here, not around the race, so a call that fails after the timeout is caught too.
    console.error("[openalex] couldn't count requests in Convex", error);
    return null;
  });
  return await Promise.race([counted, timeout]);
}

/**
 * Counts `count` OpenAlex requests against the caller. A signed-in account's are counted
 * in Convex, which Convex actions spend from too; a visitor's by address, here. When
 * Convex can't answer in time, the account is counted here, so a search neither waits nor
 * goes uncounted. Returns the limit answer when they have none left, for the action to
 * return instead of asking OpenAlex.
 */
export async function spendOpenAlexRequests(count = 1): Promise<OpenAlexLimited | null> {
  return spendAs(await auth(), count);
}

async function spendAs(session: Awaited<ReturnType<typeof auth>>, count: number): Promise<OpenAlexLimited | null> {
  if (session.userId) {
    const counted = await spendInConvex(session, count);
    if (counted !== null) return counted ? null : OPENALEX_LIMITED;
    return limiter.take(`account:${session.userId}`, OPENALEX_REQUEST_LIMITS.account, count) ? null : OPENALEX_LIMITED;
  }
  const list = await headers();
  // A verified crawler fetches from a few addresses and would spend a visitor's day within hours, then get errors
  // (Googlebot on author pages, 19 November 2026). Its own crawl rate holds it back, as on paper pages.
  if (isVerifiedCrawler(list)) return null;
  return limiter.take(`visitor:${clientAddress(list)}`, OPENALEX_REQUEST_LIMITS.visitor, count) ? null : OPENALEX_LIMITED;
}

/** How long an account found out of requests is refused here, before asking the source, without asking Convex again. */
const REFUSED_FOR_MS = 60_000;

/** Accounts Convex last found out of requests, until when, on this server. */
const refusedUntil = new Map<string, number>();

/**
 * Runs `run` while its request is counted. An account is counted in Convex, a round trip that would otherwise come
 * before every search, so its search starts at once and the limit answer replaces its result when it had none left.
 * Once refused, it is refused here before asking for a minute, so an account past its limit reaches the source at most
 * once a minute on each server. A visitor is counted here at no cost, and before asking, so one past its limit never
 * reaches the source.
 */
export async function spendWhile<T>(run: () => Promise<T>, count = 1): Promise<OpenAlexLimited | T> {
  const session = await auth();
  if (!session.userId) return (await spendAs(session, count)) ?? run();
  const now = Date.now();
  if ((refusedUntil.get(session.userId) ?? 0) > now) return OPENALEX_LIMITED;
  const [limited, result] = await Promise.all([spendAs(session, count), run()]);
  if (limited) {
    for (const [id, until] of refusedUntil) if (until <= now) refusedUntil.delete(id);
    refusedUntil.set(session.userId, now + REFUSED_FOR_MS);
  }
  return limited ?? result;
}
