import { getConvexSiteUrl } from "@/lib/convex-site";

/**
 * How many reports a few named organisations have handed in that aren't live yet, counted by day: what
 * openscholar.ai's timeline of DOIs shows as awaiting a DOI. Convex names the organisations and counts
 * (convex/reports/awaiting.ts); nothing here says who asks.
 */
export async function GET() {
  const reply = (status: number, body: object, cache = "no-store") => Response.json(body, { status, headers: { "Cache-Control": cache } });
  const site = getConvexSiteUrl();
  if (!site) {
    console.error("[reports] the Convex site address is not set");
    return reply(503, { failed: true });
  }
  const answer = await fetch(`${site}/reports/awaiting`, { signal: AbortSignal.timeout(15_000) }).catch((error: unknown) => {
    console.error("[reports] Convex didn't answer how many reports are waiting", error);
    return null;
  });
  if (!answer?.ok) return reply(502, { failed: true });
  return reply(200, (await answer.json()) as object, "public, max-age=300");
}
