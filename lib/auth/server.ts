import { auth } from "@clerk/nextjs/server";
import { cache } from "react";

// A page, its layouts and the reads they start use one session and request
// its Convex token only if needed. React drops both after this render.
export const serverSession = cache(async () => auth());

export const convexToken = cache(async (getToken: Awaited<ReturnType<typeof auth>>["getToken"]) =>
  (await getToken({ template: "convex" })) ?? undefined
);

export async function pageToken() {
  return convexToken((await serverSession()).getToken);
}
