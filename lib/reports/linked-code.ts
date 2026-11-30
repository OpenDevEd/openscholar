// A promotion code a Publish link carries (`/publish?code=…`, handed out at an event) is kept in the browser too, so
// signing in, a new tab or a later visit to Publish brings it back. The proxy keeps it and puts it back in the
// address; the page forgets it once it is kept with a report, taken off, or refused for good (publish-flow.tsx).
import { bareWorkspacePath } from "@/lib/workspaces/paths";
import { CODE_MAX } from "./report";

export const LINKED_CODE_COOKIE = "os-publish-code";
/** An event lasts days: a month covers signing up after it. */
export const LINKED_CODE_MAX_AGE = 60 * 60 * 24 * 30;

/**
 * What the proxy does for a Publish page: keep the code its address carries, or put back the one kept when the address
 * has none. Null anywhere else, and when there is nothing to do.
 */
export function linkedCode(url: URL, kept: string | undefined): { keep: string } | { back: URL } | null {
  if (bareWorkspacePath(url.pathname) !== "/publish") return null;
  const carried = url.searchParams.get("code")?.trim();
  if (carried) return carried !== kept && carried.length <= CODE_MAX ? { keep: carried } : null;
  if (!kept) return null;
  const back = new URL(url);
  back.searchParams.set("code", kept);
  return { back };
}

/** Forgets the kept code, in the browser. */
export function forgetLinkedCode() {
  document.cookie = `${LINKED_CODE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}
