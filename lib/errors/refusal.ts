import { readConvexErrorData } from "@/convex/lib/errors";

/** Our own refusal as written, such as a creator choosing Publish; anything else, including a community's own words, as `fallback`. */
export function refusalOr(error: unknown, fallback: string) {
  const refusal = readConvexErrorData(error);
  return refusal?.code === "FORBIDDEN" && refusal.message ? refusal.message : fallback;
}
