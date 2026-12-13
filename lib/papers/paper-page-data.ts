import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { readOpenAlexWork, readOpenAlexWorks } from "@/lib/openalex/read-works";
import type { Visitor } from "@/lib/openalex/request-url";
import { SearchError } from "@/lib/search/search-error";
import { MAX_LOCATIONS, normalizeDoi } from "@/lib/topics/identity";
import { readPublicationPdf } from "@/lib/evidence-libraries/publication-card";
import { addressFields, readReferenceRows, readSimilarRows, type SimilarPaper } from "./paper-lists";
import type { PaperResult } from "@/lib/types/search.types";
import { ownIdOf, paperAddress, paperPageId } from "./page-address";
import { paperDetail } from "@/lib/papers/paper-detail";
import { readReport } from "@/lib/reports/paper-data";
import { reportPaper } from "@/lib/reports/report-paper";
import { VIA_DOI } from "@/lib/reports/report";
import { copyOf, copyRequest, locationsOf, type CommunityCopy } from "./community-copies";

/** How long a paper page reuses what it read: a paper's record barely changes, and crawlers read many pages once each. */
const DAY = 60 * 60 * 24;

// ponytail: paper pages read our index without the per-visitor request limits, so crawlers can read them; each ID is
// read once a day at most, and an ID that isn't ours costs one read. Rate-limit at Cloudflare if someone walks the IDs.

/** A paper as our index holds it, by our ID or its OpenAlex ID. Null when our index has none. */
const readPaperForPage = unstable_cache(
  async (id: string): Promise<PaperResult | null> => {
    // Our index answers 400 for an ID no work can have (an OS number past its range): no such paper, so the page is a 404.
    // Anything else it can't answer still throws, so an outage is never kept as a missing paper.
    const read = await readOpenAlexWorks({ filter: { openalex_id: id }, cursor: "*", perPage: 1 }, "openscholar").catch((error: unknown) => {
      if (error instanceof SearchError && error.status === 400) return null;
      throw error;
    });
    return (read?.results[0] as PaperResult | undefined) ?? null;
  },
  ["paper-page"],
  { revalidate: DAY },
);

/** Cache the page's lists separately for crawlers and people. Focus mode reads on demand. */
const readSimilarForPage = unstable_cache(readSimilarRows, ["paper-page-similar"], { revalidate: DAY });
const readReferencesForPage = unstable_cache(readReferenceRows, ["paper-page-references"], { revalidate: DAY });

export type PaperLists = { similar: SimilarPaper[]; references: SimilarPaper[] };

/** A paper page's two lists: the papers closest in meaning to it, and the most cited of the ones it cites. One that can't be read is empty. A crawler's are read with the crawler key (`searchHeaders`). */
export async function readPaperLists(paper: PaperResult, visitor: Visitor): Promise<PaperLists> {
  const id = ownIdOf(paper);
  const cited = (paper.referenced_works ?? []).slice(0, 100).map((reference) => reference.split("/").at(-1)!);
  const [similar, references] = await Promise.all([
    // A report isn't in our index, so nothing is like it there yet.
    id.startsWith("R") ? [] : readSimilarForPage(id, visitor).catch(quietly("similar papers", id, [])),
    cited.length ? readReferencesForPage(cited, visitor).catch(quietly("references", id, [])) : [],
  ]);
  return { similar, references };
}

/** The paper as OpenAlex holds it, for what our index leaves out: authors' institutions and ORCID iDs, keywords, citations by year, copies, grants, MeSH. */
const readOpenAlexForPage = unstable_cache(
  async (work: string): Promise<PaperResult | null> => (await readOpenAlexWork(work)) as PaperResult | null,
  ["paper-page-openalex"],
  { revalidate: DAY },
);


/** The keys a paper's records in communities are found by, as topic pages find them. */
export function copyKeysOf(doi: string | null, openalexId: string | null) {
  const normalized = normalizeDoi(doi);
  return [normalized && `doi:${normalized}`, openalexId && `openalex:${openalexId}`].filter((key): key is string => !!key);
}

/** Read currently published records. Only the fallback PDF read from an older community is cached for a minute. */
export async function readCommunityCopies(keys: readonly string[]): Promise<CommunityCopy[]> {
  const request = copyRequest(keys);
  if (request === "skip") return [];
  const first = await fetchQuery(api.topics.locations.paperLocations, request);
  const other = copyRequest(keys, first);
  const second = other === "skip" ? undefined : await fetchQuery(api.topics.locations.paperLocations, other);
  if (!first.isDone || first.extraAtLimit || second?.isDone === false) console.error("[paper page] a paper has more community copies than one page lists", { keys, listed: MAX_LOCATIONS });
  return Promise.all(locationsOf(first, second).map(async (location) => {
    if (location.pdf !== undefined) return copyOf(location);
    const { library, itemKey } = location;
    const pdf = await readPublicationPdf(library.id, itemKey, library.url).catch(quietly("community record", `${library.id}/${itemKey}`, null));
    return copyOf({ ...location, pdf });
  }));
}

/** The paper our index holds for a DOI, as the address of its page, or null. Kept a day, as the page's own read is. */
export const readPaperPathByDoi = unstable_cache(
  async (doi: string): Promise<string | null> => {
    const read = await readOpenAlexWorks({ filter: { doi }, cursor: "*", perPage: 1, select: addressFields }, "openscholar");
    const paper = read.results[0];
    return paper ? paperAddress(paper).path : null;
  },
  ["paper-page-by-doi"],
  { revalidate: DAY },
);

/** Logs a read that failed and gives the page what it can show without it. */
export const quietly = <T,>(what: string, id: string, fallback: T) => (error: unknown) => (console.error(`[paper page] ${what} unavailable`, { id, error }), fallback);

/**
 * The paper an address asks for, or null. A paper our index doesn't hold yet, by its OpenAlex ID, is read from OpenAlex, so
 * no OpenAlex result's link ends in a 404. So is one whose index read fails (the index is down, or not set up where search
 * runs on OpenAlex); an OS ID has nowhere else to come from.
 */
export async function readAskedPaper(asked: string | null): Promise<PaperResult | null> {
  if (!asked) return null;
  // A report published on Openscholar (R…) is Convex's to give, and only while it is live.
  if (asked.startsWith("R")) {
    const report = await readReport(asked);
    return report?.state === "live" ? reportPaper(report, report.metadata, report.series) : null;
  }
  const openalexId = asked.startsWith("W") ? asked : null;
  const indexed = await readPaperForPage(asked).catch((error: unknown) => { if (!openalexId) throw error; return quietly("our index's record", asked, null)(error); });
  return indexed ?? (openalexId ? await readOpenAlexForPage(openalexId).catch(quietly("OpenAlex record", openalexId, null)) : null);
}

/** The slug as the title gives it: Next passes some slugs still percent-encoded, and a stray `%` mustn't throw. */
function slugOf(given: string) {
  try {
    return decodeURIComponent(given);
  } catch {
    return given;
  }
}

const pageRecord = (paper: PaperResult, id: string) => ({ paper, id, work: openalexIdOf(paper) });

/** Preserve the DOI mark exactly once on the way to a report's official page. */
export function paperDestination(path: string, via: string | string[] | undefined) {
  return via === VIA_DOI ? `${path}?via=${VIA_DOI}` : path;
}

/** The layout, metadata and page share a read. Extra segments retain a slash, which a title slug never has. */
export const readPaperRoute = cache(async function readPaperRoute(raw: string, slug: string) {
  const paper = await readAskedPaper(paperPageId(raw));
  if (!paper) return null;
  const address = paperAddress(paper);
  if (raw !== address.id || slugOf(slug) !== address.slug) return { redirect: address.path };
  return { ...pageRecord(paper, address.id), title: address.title, path: address.path };
});

/** Covers and citation files need the full record regardless of the address used. */
export async function readPaperPage(raw: string) {
  const paper = await readAskedPaper(paperPageId(raw));
  return paper && completePaperPage(pageRecord(paper, ownIdOf(paper)));
}

export async function completePaperPage({ paper, id, work }: ReturnType<typeof pageRecord>) {
  // A report is its own fullest record, so its goals and grant numbers show as OpenAlex's would.
  const openalex = work ? await readOpenAlexForPage(work).catch(quietly("OpenAlex record", id, null)) : id.startsWith("R") ? paper : null;
  // What kind of work it is and whether it's free to read, as OpenAlex says when it says: our index has called journal
  // articles book chapters and left open ones closed, which the badges and the citation then repeated.
  const shown = openalex ? { ...paper, type: openalex.type ?? paper.type, open_access: openalex.open_access ?? paper.open_access } : paper;
  return { paper: shown, id, work, detail: paperDetail(shown, openalex, id, new Date().getUTCFullYear()) };
}

/** The OpenAlex work a record of ours is paired with, bare, if any. */
export const openalexIdOf = (paper: PaperResult) => (paper.ids as { openalex?: string } | undefined)?.openalex?.split("/").at(-1) ?? null;
