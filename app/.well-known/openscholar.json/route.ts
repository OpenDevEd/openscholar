import { getConvexSiteUrl } from "@/lib/convex-site";

// The app knows which Convex deployment it serves, including on a preview.
// Only publish the address. Credentials go directly to that deployment.
export function GET() {
  const site = getConvexSiteUrl();
  if (!site) return Response.json({ error: "unavailable" }, { status: 503 });
  return Response.json({ endpoint: new URL("/access", site).href });
}
