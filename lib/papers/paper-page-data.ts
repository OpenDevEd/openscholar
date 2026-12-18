import "server-only";
import { cache } from "react";
import type { createFormatter } from "next-intl";
import { unstable_cache } from "next/cache";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { readOpenAlexWork, readOpenAlexWorks, readWorkById } from "@/lib/openalex/read-works";
import type { Visitor } from "@/lib/openalex/request-url";
import { SearchError } from "@/lib/search/search-error";
import { isOwnId, paperSources, readHeld } from "@/lib/search/source";
import { MAX_LOCATIONS, normalizeDoi } from "@/lib/topics/identity";
import { readPublicationPdf } from "@/lib/evidence-libraries/publication-card";
import { addressFields, readReferenceRows, readSimilarRows, type SimilarPaper } from "./paper-lists";
import type { PaperResult } from "@/lib/types/search.types";
import { ownIdOf, paperAddress, paperPageId } from "./page-address";
import { openalexWork } from "./paper-ref";
import { paperDetail, paperDetailFields, paperExtras, type PaperDetail } from "@/lib/papers/paper-detail";
import { displayNames } from "@/lib/i18n/display-names";
import { readReport } from "@/lib/reports/paper-data";
import { reportPaper } from "@/lib/reports/report-paper";
import { dateMoment, dateStyleOf, VIA_DOI } from "@/lib/reports/report";
import { copyOf, copyRequest, locationsOf, type CommunityCopy } from "./community-copies";

/** Next includes the function text in its key. The page and download bundles give imports
 * different names, so keep them out of that text. Each read has its own key plus its arguments.
 * Change the key if the cached result changes shape. */
function daily<Args extends unknown[], T>(key: string, read: (...args: Args) => Promise<T>) {
  return unstable_cache((...args: Args) => read(...args), [key], { revalidate: 86_400 });
}

// Paper pages let crawlers read our index without the per-visitor request limits.
// Keep successful reads for a day and rate-limit at Cloudflare if someone walks the IDs.

/** A paper as our index holds it, by our ID or its OpenAlex ID. Null when our index has none. */
const readPaperForPage = daily(
  "paper-page",
  async (id: string): Promise<PaperResult | null> => {
    // Our index answers 400 for an ID no work can have (an OS number past its range): no such paper, so the page is a 404.
    // Anything else it can't answer still throws, so an outage is never kept as a missing paper.
    const work = await readWorkById(id, "openscholar").catch((error: unknown) => {
      if (error instanceof SearchError && error.status === 400) return null;
      throw error;
    });
    return work as PaperResult | null;
  },
);

/** Cache the page's lists separately for crawlers and people. Focus mode reads on demand. */
const readSimilarForPage = daily("paper-page-similar", readSimilarRows);
const readReferencesForPage = daily("paper-page-references", readReferenceRows);

export type PaperLists = { similar: SimilarPaper[]; references: SimilarPaper[] };

/** A paper page's two lists: the papers closest in meaning to it, and the most cited of the ones it cites. One that can't be read is empty. A crawler's are read with the crawler key (`searchHeaders`). */
export async function readPaperLists(paper: PaperResult, visitor: Visitor): Promise<PaperLists> {
  const id = ownIdOf(paper);
  const cited = (paper.referenced_works ?? []).slice(0, 100).map((reference) => reference.split("/").at(-1)!);
  const [similar, references] = await Promise.all([
    // Only a paper our index holds, by its OS ID, has papers like it there. A report, or a paper read from OpenAlex because
    // our index lacks it, has none, and asking only got a refusal logged as an error on every crawl (15 December 2026).
    isOwnId(id) ? readSimilarForPage(id, visitor).catch(quietly("similar papers", id, [])) : [],
    cited.length ? readReferencesForPage(cited, visitor).catch(quietly("references", id, [])) : [],
  ]);
  return { similar, references };
}

/** When our index lacks the paper, OpenAlex provides the record itself. */
const readOpenAlexForPage = daily(
  "paper-page-openalex",
  (work: string): Promise<PaperResult | null> => readOpenAlexWork(work),
);

/** Extra fields never stand in for the full record. The selection also distinguishes requests for an abstract. */
const readExtrasForPage = daily("paper-page-extras", async (work: string, select: string) => {
  const extra = await readOpenAlexWork(work, select);
  return extra && paperExtras(extra, select);
});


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

/**
 * The paper a DOI names, as the address of its page, or null: the one our index holds, or OpenAlex's where ours has none
 * yet, whose page then reads it from OpenAlex. Kept a day, as the page's own read is.
 */
export const readPaperPathByDoi = daily(
  "paper-page-by-doi-or-openalex",
  async (doi: string): Promise<string | null> => {
    const address = `https://doi.org/${doi}`;
    const found = await readHeld(paperSources(address, "openscholar"), async (source) => {
      // Encoded, so no character of a DOI is read as part of the request's address.
      if (source === "openalex") return readOpenAlexWork(`https://doi.org/${encodeURIComponent(doi)}`, addressFields);
      return (await readOpenAlexWorks({ filter: { doi }, cursor: "*", perPage: 1, select: addressFields }, source)).results[0];
    });
    return found && paperAddress(found.paper).path;
  },
);

/** Logs a read that failed and gives the page what it can show without it. */
export const quietly = <T,>(what: string, id: string, fallback: T) => (error: unknown) => (console.error(`[paper page] ${what} unavailable`, { id, error }), fallback);

/**
 * The paper an address asks for, or null. A paper our index doesn't hold yet, by its OpenAlex ID, is read from OpenAlex, so
 * no OpenAlex result's link ends in a 404. So is one whose index read fails (the index is down, or not set up where search
 * runs on OpenAlex); an OS ID has nowhere else to come from.
 */
export async function readPageRecord(raw: string) {
  const asked = paperPageId(raw);
  if (!asked) return null;
  // A report published on Openscholar (R…) is Convex's to give, and only while it is live.
  if (asked.startsWith("R")) {
    const report = await readReport(asked);
    return report?.state === "live" ? pageRecord(reportPaper(report, report.metadata, report.series)) : null;
  }
  const sources = paperSources(asked, "openscholar");
  const found = await readHeld(sources, (source) => {
    if (source === "openalex") return readOpenAlexForPage(asked).catch(quietly("OpenAlex record", asked, null));
    // With OpenAlex still to ask, our index failing to answer is logged and passed over.
    return readPaperForPage(asked).catch((error: unknown) => { if (sources.length === 1) throw error; return quietly("our index's record", asked, null)(error); });
  });
  return found && pageRecord(found.paper, found.source === "openalex" ? asked : undefined);
}

/** The slug as the title gives it: Next passes some slugs still percent-encoded, and a stray `%` mustn't throw. */
function slugOf(given: string) {
  try {
    return decodeURIComponent(given);
  } catch {
    return given;
  }
}

function pageRecord(paper: PaperResult, readFromOpenAlex?: string) {
  const id = ownIdOf(paper);
  const work = openalexWork((paper.ids as { openalex?: string } | undefined)?.openalex ?? "");
  // A live report and a full OpenAlex fallback already supply their own details.
  return { paper, id, work, hasDetails: work ? work === readFromOpenAlex : id.startsWith("R") };
}

/** Preserve the DOI mark exactly once on the way to a report's official page. */
export function paperDestination(path: string, via: string | string[] | undefined) {
  return via === VIA_DOI ? `${path}?via=${VIA_DOI}` : path;
}

/** The layout, metadata and page share a read. Extra segments retain a slash, which a title slug never has. */
export const readPaperRoute = cache(async function readPaperRoute(raw: string, slug: string) {
  const record = await readPageRecord(raw);
  if (!record) return null;
  const address = paperAddress(record.paper);
  if (raw !== address.id || slugOf(slug) !== address.slug) return { redirect: address.path };
  return { ...record, title: address.title, path: address.path };
});

/** Covers and citation files need the full record regardless of the address used. */
export async function readPaperPage(raw: string) {
  const record = await readPageRecord(raw);
  return record && completePaperPage(record);
}

export async function completePaperPage({ paper, id, work, hasDetails }: ReturnType<typeof pageRecord>) {
  const openalex = hasDetails ? paper : work
    ? await readExtrasForPage(work, paperDetailFields(paper)).catch(quietly("OpenAlex record", id, null))
    : null;
  // What kind of work it is and whether it's free to read, as OpenAlex says when it says: our index has called journal
  // articles book chapters and left open ones closed, which the badges and the citation then repeated.
  const shown = openalex ? { ...paper, type: openalex.type ?? paper.type, open_access: openalex.open_access ?? paper.open_access } : paper;
  return { paper: shown, id, work, detail: paperDetail(shown, openalex, id, new Date().getUTCFullYear()) };
}

/** Even capitalisation of a language name can differ across browsers. Send the labels we rendered so
 * React can reuse the page. Metadata and downloads keep the original values. */
export function pageDetailOf(paper: PaperResult, detail: PaperDetail, locale: string, format: ReturnType<typeof createFormatter>) {
  const { language, charge, ...fields } = detail;
  // Keep the precision the paper gives. A report may state only a month or a year.
  const dated = paper.publication_date ? dateMoment(paper.publication_date) : null;
  return {
    ...fields,
    dateLabel: dated ? format.dateTime(dated.at, dateStyleOf(dated.parts, "short")) : paper.publication_year ? String(paper.publication_year) : null,
    languageLabel: language && language !== locale.split("-")[0] ? displayNames(locale, "language").of(language) ?? null : null,
    chargeLabel: charge && format.number(charge.amount, { style: "currency", currency: charge.currency, maximumFractionDigits: 0 }),
  };
}

export type PageDetail = ReturnType<typeof pageDetailOf>;
