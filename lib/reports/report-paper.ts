// A live report shaped like a record of our index, for its paper page and the Cite menu (plans/publish-reports).
import type { PaperResult } from "@/lib/types/search.types";
import { SDGS } from "@/lib/openalex/vocabulary";
import { catalogAncestors } from "@/lib/topics/search";
import { LICENCES, fullTitle, isAuthor, licenceOpen, personName, type FileAccess, type Metadata } from "./report";
import { issnOf, namedOf, type Series } from "./settings";

type Topic = Metadata["topics"][number];

/**
 * A topic with the domain, field and subfield above it, as OpenAlex gives a paper's: a report keeps only the topic
 * itself, and its parents come from our catalogue, so its page leads down to it as any paper's does.
 */
function withParents(topic: Topic) {
  const parents = Object.fromEntries(catalogAncestors(topic.id).map((node) => [node.level, { id: node.id, display_name: node.name }]));
  return { id: topic.id, display_name: topic.name, score: topic.score, ...parents };
}

/**
 * Its copy on Zenodo, as OpenAlex lists a paper's copy there: the record, and its file while anyone may have it. Zenodo
 * shows a restricted or embargoed record's details without the file, which the copy says (`restricted`).
 */
function zenodoLocation(key: string, home: string, access: FileAccess, hasFile: boolean, license: string | null) {
  // `hasFile`: whether its readers here get a file, which for an open one means it has one.
  const open = access.mode === "open";
  return {
    is_oa: open && hasFile,
    landing_page_url: home,
    // The archive is sent the file as `<key>.pdf` (convex/reports/registrar.ts).
    pdf_url: open && hasFile ? `${home}/files/${key}.pdf` : null,
    license,
    source: { id: null, display_name: "Zenodo", type: "repository", issn_l: null, host_organization_name: "CERN" },
    ...(!open && { restricted: { until: access.mode === "embargo" ? access.until : null } }),
  };
}

export function reportPaper(report: { key: string; doi: string; pdfUrl: string | null; updatedAt: number; fileAccess?: FileAccess; zenodoUrl?: string | undefined }, m: Metadata, series: Pick<Series, "name" | "issn" | "publisher">): PaperResult {
  // Free to read while its readers get the file: gold under a licence that lets anyone share it, bronze under one that doesn't.
  const free = report.pdfUrl !== null;
  const location = {
    is_oa: free,
    // Its DOI's address, or its own page for a report that only has a DOCiD.
    landing_page_url: report.doi ? `https://doi.org/${report.doi}` : `/papers/${report.key}`,
    // Its own lasting address, which leads to the file while the report is live (app/papers/[id]/report.pdf).
    pdf_url: report.pdfUrl ? `/papers/${report.key}/report.pdf` : null,
    // As OpenAlex writes a licence: the author's own has no such code, and the report's page names it (`extra.licence`).
    license: typeof m.licence === "string" ? LICENCES[m.licence].zenodo : null,
    // A report with no series is its publisher's alone: the publisher is then the source itself, with no host named
    // over it, which is how a citation tells the two apart (lib/citations/paper-data.ts) even when a series and its
    // publisher share a name.
    source: { id: null, display_name: namedOf(series), type: "repository", issn_l: issnOf(series) || null, host_organization_name: series.name ? series.publisher : null },
  };
  const year = Number(m.date.slice(0, 4));
  const title = fullTitle(m);
  return {
    // Named as a paper of our index is (lib/papers/paper-ref.ts), so it is saved and cited by its key.
    id: `https://openscholar.ai/${report.key}`,
    openscholar_id: report.key,
    title,
    display_name: title,
    abstract: m.abstract,
    doi: report.doi ? `https://doi.org/${report.doi}` : null,
    publication_date: m.date,
    // When its details last changed, as our index stamps a record: a correction shows as one.
    updated_date: new Date(report.updatedAt).toISOString(),
    publication_year: year,
    type: m.type,
    language: m.language,
    cited_by_count: 0,
    counts_by_year: [],
    keywords: m.keywords.map((k) => ({ id: k, display_name: k, score: 1 })),
    topics: m.topics.map(withParents),
    ...(m.topics[0] ? { primary_topic: withParents(m.topics[0]) } : {}),
    sustainable_development_goals: m.sdgs.map((goal) => ({ id: `https://metadata.un.org/sdg/${goal}`, display_name: SDGS.find((g) => g.id === goal)?.name.replace(/^\d+\. /, "") ?? goal, score: 1 })),
    funders: m.funding.map((f) => ({ id: f.funder.id, display_name: f.funder.name })),
    awards: m.funding.flatMap((f) => f.awards.map((award) => ({ funder_id: f.funder.id, funder_display_name: f.funder.name, funder_award_id: award }))),
    // Its authors, as its citation names them: an editor or a translator is named on its page, not as an author.
    authorships: m.authors.filter(isAuthor).map((a, i) => ({
      author_position: i === 0 ? "first" : "middle",
      // With the name as a catalogue cites it, which its citations take (lib/citations/paper-data.ts).
      author: { id: a.openalexId, display_name: a.name, orcid: a.orcid ? `https://orcid.org/${a.orcid}` : null, ...(personName(a) ?? { organisation: true }) },
      institutions: a.affiliations.map((inst) => ({ id: inst.id, display_name: inst.name, country_code: inst.country || null, ror: inst.ror ?? null })),
      is_corresponding: a.corresponding,
    })),
    primary_location: location,
    // Ours first, then its archived copy.
    locations: report.zenodoUrl && report.fileAccess ? [location, zenodoLocation(report.key, report.zenodoUrl, report.fileAccess, free, location.license)] : [location],
    open_access: { is_oa: free, oa_status: !free ? "closed" : licenceOpen(m.licence) ? "gold" : "bronze", oa_url: location.pdf_url },
    ids: {},
  } as unknown as PaperResult;
}
