import { searchHeaders, type Visitor } from "./request-url";

/** How long a search or a count may take before it fails, as the results page's reads do. */
export const OPENALEX_TIMEOUT_MS = 12_000;
/** Times a request OpenAlex throttles is made in all. */
const TRIES = 4;
/** The longest wait OpenAlex can ask for that is still waited out. A longer one is the day's budget, which no retry outlasts. */
const RETRY_WAIT_MAX_S = 5;
/** Spread added to the wait, so requests refused together don't come back together. */
const RETRY_SPREAD_MS = 300;
/** How long to wait before asking our index again after a passing failure. */
const PASSING_FAILURE_WAIT_S = 0.5;

/** Public searches previously handled by the SDK get its five GET attempts, one second apart.
 * Keep these reads fresh and leave the existing timeouts for other requests alone. */
export const OPENALEX_SEARCH_GET = { retry: "search", next: { revalidate: 0 } } as const;
type FetchOptions = RequestInit & { timeoutMs?: number; visitor?: Visitor; retry?: "search" };

function retryDelay(response: Response, tries: number, ownIndex: boolean, retry: FetchOptions["retry"]) {
  const status = response.status;
  const gateway = status === 502 || status === 503 || status === 504;
  if (retry === "search") {
    return tries < 5 && (status === 429 || status === 500 || gateway) ? 1000 : null;
  }
  if (tries === TRIES || (status !== 429 && !(ownIndex && gateway))) return null;
  const wait = gateway ? PASSING_FAILURE_WAIT_S : Number(response.headers.get("retry-after"));
  return wait <= RETRY_WAIT_MAX_S ? wait * 1000 + Math.random() * RETRY_SPREAD_MS : null;
}

/**
 * A request to OpenAlex, made again when OpenAlex throttles it. A search with more than 5
 * boolean operators is refused (429) when it arrives within about 0.04 s of another such
 * search on OpenScholar's key, whoever sent that one, so spacing one's own requests doesn't
 * prevent it. OpenAlex says how long to wait: 1 s for that limit. Measured on 2026-10-05,
 * five pages of a 19-operator search all refused at once came back within three tries each.
 * Each try gets its own `timeoutMs`. A request to our index carries its key, the crawler key for a `visitor` that is
 * one, and Access's token (`searchHeaders`).
 */
export async function openAlexFetch(url: URL | string, { timeoutMs, visitor, retry, ...init }: FetchOptions = {}): Promise<Response> {
  const { headers: own, redirect } = searchHeaders(url, visitor);
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(own)) headers.set(name, value);
  for (let tries = 1; ; tries += 1) {
    const response = await fetch(url, { ...init, headers, ...(redirect ? { redirect } : {}), ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}) });
    const delay = retryDelay(response, tries, redirect !== undefined, retry);
    if (delay === null) return response;
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

/** OpenAlex's own words for refusing a request. An OQL search's are in its validation errors. */
export function openAlexReason(body: { validation?: { errors?: Array<{ message?: unknown }> }; message?: unknown } | null): string | undefined {
  const reason = body?.validation?.errors?.[0]?.message ?? body?.message;
  return typeof reason === "string" && reason ? reason : undefined;
}
