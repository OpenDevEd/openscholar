// Reads the library's own data (collections, institutions, reviewed
// publications, home page questions) through the
// runtime's OpenScholar read API, using the library's machine credential.

import { publicLibraryHeaders } from "../../lib/evidence-libraries/library-shield";

export const RUNTIME_READ_PAGE_SIZE = 50;
const REQUEST_TIMEOUT_MS = 15_000;
/** A screening trial grades 200 records, 16 at a time: about a minute, more when OpenRouter is slow. */
const TRIAL_TIMEOUT_MS = 5 * 60_000;

export type RuntimeCollection = {
  id: string;
  title: string;
  count: number;
  source: string;
  parentId: string | null;
  /** True when a live collection sits under this one. Only those render on the site. */
  hasChildren: boolean;
};

export type RuntimeCollectionsPage = {
  items: RuntimeCollection[];
  nextCursor: string | null;
};

export type RuntimeInstitution = { name: string; count: number };

/** What the library knows about one collection the owner already shows. */
export type RuntimeCollectionFacts = {
  id: string;
  title: string;
  source: string;
  count: number;
};

/** Ascending or descending, as the library orders a list. */
export type RuntimeSortDirection = "asc" | "desc";

/** How the library orders institutions: most records first, or by name. */
export type RuntimeInstitutionSort = "count" | "name";

export type RuntimeInstitutionsPage = {
  items: RuntimeInstitution[];
  nextCursor: string | null;
};

/**
 * A publication with a PDF the home timeline can follow. When `reviewed`,
 * `publishedAt` is the approval and `reviewer` the approver's Clerk user id;
 * otherwise `publishedAt` is when it was added and `reviewer` is empty.
 */
export type RuntimeReviewedPublication = {
  key: string;
  title: string;
  publishedAt: string;
  reviewer: string;
  reviewed: boolean;
};

export type RuntimeReviewedPublicationsPage = {
  items: RuntimeReviewedPublication[];
  nextCursor: string | null;
};

export class RuntimeReadError extends Error {
  constructor(
    readonly code:
      | "RUNTIME_READ_REFUSED"
      | "RUNTIME_READ_INVALID"
      | "RUNTIME_READ_UNAVAILABLE",
    message: string,
    /** The library's HTTP status, when it answered at all. */
    readonly status?: number,
  ) {
    super(message);
    this.name = "RuntimeReadError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCollection(value: unknown): RuntimeCollection | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.title !== "string" ||
    typeof value.count !== "number" ||
    typeof value.source !== "string" ||
    (value.parentId !== null && typeof value.parentId !== "string") ||
    typeof value.hasChildren !== "boolean"
  ) {
    return null;
  }
  return {
    id: value.id,
    title: value.title,
    count: value.count,
    source: value.source,
    parentId: value.parentId ?? null,
    hasChildren: value.hasChildren,
  };
}

// The ids answer carries the same rows as a page of the catalogue.
function readCollectionFacts(value: unknown): RuntimeCollectionFacts | null {
  const collection = readCollection(value);
  return collection
    ? {
        id: collection.id,
        title: collection.title,
        source: collection.source,
        count: collection.count,
      }
    : null;
}

function readInstitution(value: unknown): RuntimeInstitution | null {
  if (
    !isRecord(value) ||
    typeof value.name !== "string" ||
    typeof value.count !== "number"
  ) {
    return null;
  }
  return { name: value.name, count: value.count };
}

function readReviewedPublication(
  value: unknown,
): RuntimeReviewedPublication | null {
  if (
    !isRecord(value) ||
    typeof value.key !== "string" ||
    typeof value.title !== "string" ||
    typeof value.publishedAt !== "string" ||
    Number.isNaN(Date.parse(value.publishedAt)) ||
    typeof value.reviewer !== "string" ||
    // Older libraries list only what editors approved, without saying so.
    ("reviewed" in value && typeof value.reviewed !== "boolean")
  ) {
    return null;
  }
  return {
    key: value.key,
    title: value.title,
    publishedAt: value.publishedAt,
    reviewer: value.reviewer,
    reviewed: typeof value.reviewed === "boolean" ? value.reviewed : true,
  };
}

/**
 * One call to the library with its machine credential; any refusal or failure throws, except an answer in `accept`,
 * which the caller reads.
 */
async function runtimeFetch(
  fetchImpl: typeof fetch,
  target: { baseUrl: string; credential: string },
  url: URL,
  method: "GET" | "POST" | "DELETE" = "GET",
  { body, timeoutMs = REQUEST_TIMEOUT_MS, accept = [] }: { body?: unknown; timeoutMs?: number; accept?: readonly number[] } = {},
): Promise<Response> {
  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${target.credential}`,
        ...(await publicLibraryHeaders("application/json")),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new RuntimeReadError(
      "RUNTIME_READ_UNAVAILABLE",
      `The community did not answer: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw new RuntimeReadError(
      "RUNTIME_READ_REFUSED",
      "The community refused the machine credential",
      response.status,
    );
  }
  if (!response.ok && !accept.includes(response.status)) {
    throw new RuntimeReadError(
      "RUNTIME_READ_UNAVAILABLE",
      `The community answered ${response.status}`,
      response.status,
    );
  }
  return response;
}

async function runtimeGet(
  fetchImpl: typeof fetch,
  target: { baseUrl: string; credential: string },
  path: string,
  params: Record<string, string | undefined>,
): Promise<unknown> {
  const url = new URL(path, target.baseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, value);
  }
  const response = await runtimeFetch(fetchImpl, target, url);
  try {
    return await response.json();
  } catch {
    throw new RuntimeReadError(
      "RUNTIME_READ_INVALID",
      "The community did not answer with JSON",
    );
  }
}

/**
 * One page of a list answer. A library that answers without `nextCursor`
 * has given its whole list, so the page is the only one. With `most`, a page
 * longer than was asked for is refused, so no read returns more than it says.
 */
function readPage<T>(
  body: unknown,
  readItem: (value: unknown) => T | null,
  what: string,
  most?: number,
): { items: T[]; nextCursor: string | null } {
  const items =
    isRecord(body) && Array.isArray(body.items)
      ? body.items.map(readItem)
      : null;
  const nextCursor = isRecord(body) ? body.nextCursor : undefined;
  if (
    !items ||
    (most !== undefined && items.length > most) ||
    items.some((item) => item === null) ||
    (nextCursor !== undefined &&
      nextCursor !== null &&
      typeof nextCursor !== "string")
  ) {
    throw new RuntimeReadError(
      "RUNTIME_READ_INVALID",
      `The community's ${what} has an unexpected shape`,
    );
  }
  return {
    items: items as T[],
    nextCursor: typeof nextCursor === "string" ? nextCursor : null,
  };
}

export async function readRuntimeCollections(
  fetchImpl: typeof fetch,
  input: {
    baseUrl: string;
    credential: string;
    query?: string;
    cursor?: string;
    pageSize?: number;
  },
): Promise<RuntimeCollectionsPage> {
  const body = await runtimeGet(
    fetchImpl,
    input,
    "/api/openscholar/collections",
    {
      query: input.query,
      cursor: input.cursor,
      pageSize: String(input.pageSize ?? RUNTIME_READ_PAGE_SIZE),
    },
  );
  return readPage(body, readCollection, "collection list", input.pageSize ?? RUNTIME_READ_PAGE_SIZE);
}

type NameCountInput = {
  baseUrl: string;
  credential: string;
  query?: string;
  cursor?: string;
  sort?: RuntimeInstitutionSort;
  direction?: RuntimeSortDirection;
  pageSize?: number;
};

/** One page of names on the library's records with how many records carry each: institutions, or tags. */
async function readRuntimeNameCounts(fetchImpl: typeof fetch, input: NameCountInput, path: string, label: string): Promise<RuntimeInstitutionsPage> {
  const body = await runtimeGet(fetchImpl, input, path, {
    query: input.query,
    cursor: input.cursor,
    sort: input.sort,
    direction: input.direction,
    pageSize: String(input.pageSize ?? RUNTIME_READ_PAGE_SIZE),
  });
  return readPage(body, readInstitution, label, input.pageSize ?? RUNTIME_READ_PAGE_SIZE);
}

export function readRuntimeInstitutions(fetchImpl: typeof fetch, input: NameCountInput): Promise<RuntimeInstitutionsPage> {
  return readRuntimeNameCounts(fetchImpl, input, "/api/openscholar/institutions", "institution list");
}

/** The tags on the library's public records and their counts, for the tag filter settings. */
export function readRuntimeTags(fetchImpl: typeof fetch, input: NameCountInput): Promise<RuntimeInstitutionsPage> {
  return readRuntimeNameCounts(fetchImpl, input, "/api/openscholar/tags", "tag list");
}

/** The most ids one call may ask about, as the runtime allows. */
export const RUNTIME_RESOLVE_MAX_IDS = 200;
/**
 * The most collections a site can show, from the pinned configuration
 * schema (`/properties/collections`, `maxItems`). Asking about more than
 * that is a mistake, not a long list.
 */
export const RUNTIME_RESOLVE_MAX_TOTAL_IDS = 500;

/**
 * The names and record counts of collections the owner already shows.
 * `ids` is the only parameter the library accepts here; it answers the rows
 * it knows and leaves the rest out. A library that does not read `ids` yet
 * answers with its own first page, and only rows that were asked for are
 * kept, so the page falls back to the id instead of showing the wrong name.
 */
export async function readRuntimeCollectionsByIds(
  fetchImpl: typeof fetch,
  input: { baseUrl: string; credential: string; ids: readonly string[] },
): Promise<{ items: RuntimeCollectionFacts[] }> {
  if (input.ids.length === 0) return { items: [] };
  // Asking for more than the library allows would quietly lose the rest, so
  // the caller has to split the list itself.
  if (input.ids.length > RUNTIME_RESOLVE_MAX_IDS) {
    throw new Error(
      `Ask the community about at most ${RUNTIME_RESOLVE_MAX_IDS} collections at a time`,
    );
  }
  const body = await runtimeGet(
    fetchImpl,
    input,
    "/api/openscholar/collections",
    {
      ids: input.ids.join(","),
    },
  );
  const rows =
    isRecord(body) && Array.isArray(body.items)
      ? body.items.map(readCollectionFacts)
      : null;
  if (!rows || rows.some((row) => row === null)) {
    throw new RuntimeReadError(
      "RUNTIME_READ_INVALID",
      "The community's collection list has an unexpected shape",
    );
  }
  // A library that does not read `ids` answers with its own first page, so
  // only the rows that were asked for are kept.
  const asked = new Set(input.ids);
  return {
    items: (rows as RuntimeCollectionFacts[]).filter((row) =>
      asked.has(row.id),
    ),
  };
}

/**
 * One page of the publications editors approved, newest first. With `ids`
 * the library answers just those publications; it does not combine them
 * with a search or a cursor.
 */
export async function readRuntimeReviewedPublications(
  fetchImpl: typeof fetch,
  input: {
    baseUrl: string;
    credential: string;
    query?: string;
    cursor?: string;
    ids?: readonly string[];
    pageSize?: number;
  },
): Promise<RuntimeReviewedPublicationsPage> {
  const body = await runtimeGet(
    fetchImpl,
    input,
    "/api/openscholar/reviewed-publications",
    input.ids
      ? { ids: input.ids.join(",") }
      : {
          query: input.query,
          cursor: input.cursor,
          pageSize: String(input.pageSize ?? RUNTIME_READ_PAGE_SIZE),
        },
  );
  return readPage(body, readReviewedPublication, "reviewed publication list", input.ids ? input.ids.length : (input.pageSize ?? RUNTIME_READ_PAGE_SIZE));
}

/**
 * The most questions kept from one answer. The home page has three slots
 * (`/properties/home/properties/questions`, `maxItems`); the rest is room.
 */
export const RUNTIME_HOME_QUESTIONS_MAX = 10;

/**
 * The questions the home page asks when the owner leaves a slot empty, one
 * per slot. `null` means the library has nothing to ask in that slot.
 */
export async function readRuntimeHomeQuestions(
  fetchImpl: typeof fetch,
  target: { baseUrl: string; credential: string },
): Promise<(string | null)[]> {
  const body = await runtimeGet(
    fetchImpl,
    target,
    "/api/openscholar/home-questions",
    {},
  );
  const questions =
    isRecord(body) && Array.isArray(body.questions) ? body.questions : null;
  if (
    !questions ||
    questions.some((question) => question !== null && typeof question !== "string")
  ) {
    throw new RuntimeReadError(
      "RUNTIME_READ_INVALID",
      "The community's home page questions have an unexpected shape",
    );
  }
  return (questions as (string | null)[]).slice(0, RUNTIME_HOME_QUESTIONS_MAX);
}

/** Asks the library to import one source now instead of at its next sweep. */
export async function requestRuntimeSourceRun(
  fetchImpl: typeof fetch,
  target: { baseUrl: string; credential: string },
  sourceKey: string,
): Promise<void> {
  const url = new URL(
    `/api/openscholar/sources/${encodeURIComponent(sourceKey)}/sync`,
    target.baseUrl,
  );
  await runtimeFetch(fetchImpl, target, url, "POST");
}

const screeningUrl = (target: { baseUrl: string }, sourceKey: string, step: "grade" | "trial") =>
  new URL(`/api/openscholar/sources/${encodeURIComponent(sourceKey)}/screening/${step}`, target.baseUrl);

/**
 * Asks the library to grade a screening source's records not graded against `subject`. "not-ready" until the library
 * has applied that subject; a library that screens against another subject by then, has no OpenRouter key, or whose
 * source doesn't screen, refuses.
 */
export async function requestRuntimeScreeningGrade(
  fetchImpl: typeof fetch,
  target: { baseUrl: string; credential: string },
  sourceKey: string,
  subject: string,
): Promise<"queued" | "not-ready"> {
  const response = await runtimeFetch(fetchImpl, target, screeningUrl(target, sourceKey, "grade"), "POST", { body: { subject }, accept: [409] });
  if (response.ok) return "queued";
  const body: unknown = await response.json().catch(() => null);
  const refusal = isRecord(body) && isRecord(body.error) ? body.error : null;
  if (refusal?.code === "not_ready") return "not-ready";
  throw new RuntimeReadError(
    "RUNTIME_READ_REFUSED",
    typeof refusal?.message === "string" ? refusal.message : "The community refused to grade the source",
    409,
  );
}

/** Asks the library to grade 200 of a source's records against a proposed subject; it keeps nothing. */
export async function tryRuntimeScreeningSubject(
  fetchImpl: typeof fetch,
  target: { baseUrl: string; credential: string },
  sourceKey: string,
  subject: string,
): Promise<unknown> {
  const response = await runtimeFetch(fetchImpl, target, screeningUrl(target, sourceKey, "trial"), "POST", {
    body: { subject },
    timeoutMs: TRIAL_TIMEOUT_MS,
  });
  try {
    return await response.json();
  } catch {
    throw new RuntimeReadError("RUNTIME_READ_INVALID", "The community did not answer with JSON");
  }
}

/**
 * Removes a deleted OpenScholar account's reader data from the library. A 404
 * means the library has no such reader, or runs software without readers, so
 * there is nothing left to remove.
 */
export async function deleteRuntimeReader(
  fetchImpl: typeof fetch,
  target: { baseUrl: string; credential: string },
  clerkUserId: string,
): Promise<void> {
  const url = new URL(
    `/api/v1/openscholar/readers/${encodeURIComponent(clerkUserId)}`,
    target.baseUrl,
  );
  try {
    await runtimeFetch(fetchImpl, target, url, "DELETE");
  } catch (error) {
    if (error instanceof RuntimeReadError && error.status === 404) return;
    throw error;
  }
}
