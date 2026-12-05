import type { PaperResult } from "@/lib/types/search.types";
import type { CitationData } from "./formats";
import { PUBLISHER } from "@/lib/reports/settings";

const types: Record<string, string> = {
  "journal-article": "article-journal", "posted-content": "article", "proceedings-article": "paper-conference",
  "book-chapter": "chapter", "book-section": "chapter", "book-part": "chapter", "book-track": "chapter",
  "reference-entry": "entry-encyclopedia", "edited-book": "book", "reference-book": "book", monograph: "book",
  book: "book", dissertation: "thesis", dataset: "dataset", report: "report", standard: "standard",
};

// DOI content negotiation can retain the registration agency's type names.
export function normalizeCitationType(type: string) {
  return types[type] ?? type;
}

export function paperToCitationData(paper: PaperResult): CitationData | null {
  const title = (paper.title || paper.display_name)?.trim();
  // An Openscholar Report (R…) is cited like any paper of ours.
  const id = paper.id.match(/(?:^|\/)(?:W|OS|R)\d+$/)?.[0].replace(/^\//, "");
  if (!title || !id) return null;
  const source = paper.primary_location?.source;
  const data: CitationData = {
    id, title, "citation-key": `os_${id}`,
    type: types[paper.type_crossref ?? ""] ?? types[paper.type ?? ""] ?? (source?.type === "journal" ? "article-journal" : "document"),
  };
  // OpenAlex does not provide given/family fields. Never guess a surname by
  // splitting the display name; DOI metadata can supply structured names later.
  // An Openscholar Report's authors carry the given and family names they are cited by (lib/reports/report-paper.ts),
  // so APA can give "Ramírez, D."; anyone else's name stays whole, as OpenAlex gives no parts and a surname is never guessed.
  const author = paper.authorships?.flatMap(({ author }) => {
    const name = author.display_name?.trim();
    if (!name) return [];
    const { family, given } = author as { family?: string; given?: string };
    return [family ? { family, ...(given && { given }) } : { literal: name }];
  });
  if (author?.length) data.author = author;
  // A year, a month or a day, as precisely as the work states it: a report's PDF may give only a month.
  if (paper.publication_date && /^\d{4}(?:-\d{2}){0,2}$/.test(paper.publication_date)) {
    data.issued = { "date-parts": [paper.publication_date.split("-").map(Number)] };
  } else if (paper.publication_year) data.issued = { "date-parts": [[paper.publication_year]] };
  // A report is numbered in the series its publisher publishes, and is cited as such: "Title (Openscholar Reports
  // R100022). Openscholar." BibTeX and RIS carry the series as `series` and T2. A container title as well printed the
  // series twice ("In Openscholar Reports (Openscholar Reports)"). The publisher is the report's own: the host its
  // source names (lib/reports/report-paper.ts). A report with no series says so with a host of null: its source is
  // then its publisher, and it is cited by its number and that publisher alone. A record that names no host at all,
  // as our index gives a report, is in a series Openscholar publishes.
  if (source?.display_name && id.startsWith("R")) {
    const host = (source as { host_organization_name?: string | null }).host_organization_name;
    Object.assign(data, { ...(host !== null && { "collection-title": source.display_name }), "collection-number": id, publisher: host === null ? source.display_name : host || PUBLISHER });
    // A presentation is cited as a report in the series, as Crossref registers it: its number stays in every format.
    if ((paper.type as string | undefined) === "presentation") data.type = "report";
    // A thesis is cited with the university that awarded it, its first author's first institution, as Zenodo files it
    // (lib/reports/registration-record.ts). Without one, a dissertation is cited as a report.
    const university = paper.authorships?.[0]?.institutions?.[0]?.display_name;
    if (data.type === "thesis") Object.assign(data, university ? { publisher: university } : { type: "report" });
  } else if (source?.display_name) data["container-title"] = source.display_name;
  if (source?.issn_l) data.ISSN = source.issn_l;
  if (paper.language) data.language = paper.language;
  if (paper.biblio?.volume) data.volume = paper.biblio.volume;
  if (paper.biblio?.issue) data.issue = paper.biblio.issue;
  if (paper.biblio?.first_page) data.page = [...new Set([paper.biblio.first_page, paper.biblio.last_page].filter(Boolean))].join("-");
  const doi = paper.doi?.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").trim();
  if (doi && /^10\.\d{4,9}\/\S+$/i.test(doi)) data.DOI = doi;
  return data;
}
