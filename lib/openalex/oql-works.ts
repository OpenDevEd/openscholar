import { abstractFromIndex } from "@/lib/papers/abstract-text";
import type { Work, Works } from "@sickrin/openalex-sdk/dist/src/types/work";
import { describeQueryError, type QueryErrorDetail } from "@/lib/search/search-error";
import { OPENALEX_TIMEOUT_MS, openAlexFetch, openAlexReason } from "./fetch";
import { servedOql, type SearchSource } from "../search/source";
import { searchUrl } from "./request-url";
import { appWork } from "./work-id";
import { isOqlSentence, OQL_SENTENCE_REFUSAL, oqlForOwnIndex } from "./oql-for-own-index";

type OqlResponse = Works & {
  validation?: { errors?: { type?: string; message?: string; position?: number | null }[] };
  message?: string;
  error?: string;
};

export type OqlWorksResult =
  | { ok: true; data: Works }
  | { ok: false; status: number | null; message: string; detail?: QueryErrorDetail };

/**
 * Runs an OQL query. SERVER SIDE ONLY: it reads the OpenAlex API key.
 * POST, because OQL queries outgrow OpenAlex's URL limit.
 * Works come back shaped like the SDK's, with the abstract as text.
 */
export async function fetchOqlWorks(
  oql: string,
  view: { perPage: number; sort?: string; cursor?: string },
  source: SearchSource = "openalex",
): Promise<OqlWorksResult> {
  if (isOqlSentence(oql)) return { ok: false, status: 400, message: OQL_SENTENCE_REFUSAL.problem, detail: OQL_SENTENCE_REFUSAL };
  // Our index is strict about how a query is written: errors point into what it was sent.
  // On our index, without the sidebar's filters it can't serve, which would fail the whole search.
  const sent = source === "openscholar" ? oqlForOwnIndex(servedOql(oql, source)) : oql;
  let response: Response;
  try {
    // Inside the try: a request that can't be built, with our index's address unset, is answered like one that failed.
    const url = searchUrl(source, "", { "per-page": String(view.perPage), cursor: view.cursor, sort: view.sort });
    response = await openAlexFetch(url, {
      timeoutMs: OPENALEX_TIMEOUT_MS,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oql: sent }),
    });
  } catch (error) {
    console.error("OpenAlex OQL request failed:", error);
    return { ok: false, status: null, message: "Search request failed" };
  }
  const body = (await response.json().catch(() => null)) as OqlResponse | null;

  if (!response.ok || !body) {
    const errors = body?.validation?.errors ?? [];
    console.error("OpenAlex OQL error:", response.status, JSON.stringify(body)?.slice(0, 1000));
    const message = openAlexReason(body) ?? body?.error ?? `Search request failed (${response.status})`;
    return {
      ok: false,
      status: response.status,
      message,
      ...(response.status === 400 ? { detail: describeQueryError(sent, errors[0] ?? { message }) } : {}),
    };
  }

  // `group by` answers with groups, which a list of works cannot show.
  if (!Array.isArray(body.results)) {
    const message = "The results page lists works, so group by is not supported.";
    return { ok: false, status: 400, message, detail: { problem: message } };
  }

  return {
    ok: true,
    data: {
      meta: body.meta,
      results: body.results.map(({ abstract_inverted_index, ...work }: Work) => appWork({
        ...work,
        ...(abstract_inverted_index ? { abstract: abstractFromIndex(abstract_inverted_index) } : {}),
      })),
    } as Works,
  };
}
