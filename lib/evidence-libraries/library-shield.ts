/**
 * The shield in front of Evidence Libraries answers 403 to a dynamic request without the cookie its browser check
 * sets, API routes included. OpenScholar's own server requests to a library carry it.
 */
const LIBRARY_SHIELD_COOKIE = "ode_browser_check=1";

/**
 * Proof that a request comes from OpenScholar, for a library that is checking its visitors with Turnstile: both sides
 * make it from the widget's secret key. The library reads it in new-el's src/lib/shield/pass.ts: change both together.
 */
async function serverProof(): Promise<Record<string, string>> {
  const secret = process.env.EL_TURNSTILE_SECRET_KEY;
  if (!secret) return {};
  const bytes = (text: string) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, bytes("evidence-library-shield-openscholar-v1"));
  const value = btoa(String.fromCharCode(...new Uint8Array(signature)));
  return { "x-openscholar-server": value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") };
}

export async function publicLibraryHeaders(accept: "application/json" | "text/html") {
  return { accept, cookie: LIBRARY_SHIELD_COOKIE, ...(await serverProof()) };
}
