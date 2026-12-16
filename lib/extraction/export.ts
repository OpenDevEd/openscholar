import type { PaperWithResults, Question } from './filtering';
import { openalexWorkOfRow } from "../papers/paper-ref";

export class ExtractionExportError extends Error {
  constructor(readonly code: "exportChanged" | "excelCellLimit" | "excelRowLimit" | "searchTooBroad") { super(code); }
}

type ResultsPage<Item> = { page: Item[]; isDone: boolean; continueCursor: string };

/** Metadata and all pages belong to one saved revision, including same-count edits. */
export async function readExtractionExport<Item extends { _id: string }, Metadata extends object>(
  readPage: (cursor: string | null) => Promise<ResultsPage<Item>>,
  readState: () => Promise<{ matching: number; atLeast?: true; searchCapped?: true; revision: number | null }>,
  readMetadata: () => Promise<Metadata>,
  options: { attempts?: number; signal?: AbortSignal } = {},
): Promise<Metadata & { papers: Item[] }> {
  for (let attempt = 1; attempt <= (options.attempts ?? 3); attempt++) {
    options.signal?.throwIfAborted();
    const before = await readState();
    if (before.revision === null) throw new ExtractionExportError("exportChanged");
    // A search matching more papers than the search engine returns can't be exported whole.
    if (before.searchCapped) throw new ExtractionExportError("searchTooBroad");
    const metadata = await readMetadata();
    const items = await walkResultsPages(async cursor => { options.signal?.throwIfAborted(); return readPage(cursor); });
    const after = await readState();
    options.signal?.throwIfAborted();
    // A count that stopped short is only a floor: the revision alone says nothing changed meanwhile.
    if (items && (after.atLeast ? items.length >= after.matching : items.length === after.matching) && before.revision === after.revision) return { ...metadata, papers: items };
  }
  throw new ExtractionExportError("exportChanged");
}

/** A view's pages, one read each. */
async function* resultsPages<Item>(readPage: (cursor: string | null) => Promise<ResultsPage<Item>>) {
  let cursor: string | null = null;
  do {
    const result = await readPage(cursor);
    yield result.page;
    if (!result.isDone && (!result.continueCursor || result.continueCursor === cursor)) throw new ExtractionExportError("exportChanged");
    cursor = result.isDone ? null : result.continueCursor;
  } while (cursor !== null);
}

/**
 * One walk over every page, or null when a paper came back twice.
 * ponytail: the papers are held whole in the browser, as the file formats need: a job of tens
 * of thousands of papers needs an export built on the server in parts, as the library's is.
 */
async function walkResultsPages<Item extends { _id: string }>(readPage: (cursor: string | null) => Promise<ResultsPage<Item>>) {
  const items: Item[] = [];
  const seen = new Set<string>();
  for await (const page of resultsPages(readPage)) {
    for (const item of page) {
      if (seen.has(item._id)) return null;
      seen.add(item._id);
      items.push(item);
    }
  }
  return items;
}

/** All formats use the same saved facts. Missing historical facts stay null. */
export interface ExportOptions {
  includeMetadata?: boolean;
  includeConfidence?: boolean;
  includeReasoning?: boolean;
  includeCitations?: boolean;
  job?: Pick<import("@/convex/_generated/dataModel").Doc<"extractionJobs">, "_id" | "name" | "status" | "runEpoch" | "usePdfs" | "sourceType" | "serverModelId" | "serverEffort" | "decisionModelId" | "createdAt" | "updatedAt">;
  signal?: AbortSignal;
}

export type ExtractionExport = { papers: PaperWithResults[]; questions: Question[]; job?: ExportOptions["job"] };

export function exportRecord(papers: PaperWithResults[], questions: Question[], options: ExportOptions) {
  const { includeMetadata = true, includeConfidence = true, includeReasoning = true, includeCitations = true, job } = options;
  return {
    format: "openscholar.extraction",
    version: 2,
    exportedAt: new Date().toISOString(),
    totalPapers: papers.length,
    job: {
      id: job?._id ?? papers[0]?.jobId ?? null,
      name: job?.name ?? null,
      status: job?.status ?? null,
      runEpoch: job?.runEpoch ?? null,
      pdfEnabled: job?.usePdfs ?? null,
      sourceType: job?.sourceType ?? null,
      selectedModelId: job?.serverModelId ?? null,
      selectedEffort: job?.serverEffort ?? null,
      selectedDecisionModelId: job?.decisionModelId ?? null,
      createdAt: job?.createdAt ?? null,
      updatedAt: job?.updatedAt ?? null,
    },
    questions: questions.map(q => ({ key: q.key, question: q.question, type: q.type, description: q.description ?? null })),
    papers: papers.map(paper => ({
      id: paper._id,
      paper: paper.paperKey,
      openalexId: openalexWorkOfRow(paper),
      title: paper.title,
      doi: paper.doi ?? null,
      year: paper.publicationYear ?? null,
      sourceType: paper.sourceType ?? null,
      sourceId: paper.sourceId ?? null,
      screeningRevision: paper.screeningRevision ?? null,
      ...(includeMetadata && {
        authors: paper.authors ?? null,
        authorsUnparsed: paper.authorsUnparsed ?? null,
        abstract: paper.abstract ?? null,
        venue: paper.venueName ?? null,
        citedByCount: paper.citedByCount ?? null,
        workType: paper.workType ?? null,
        oaStatus: paper.oaStatus ?? null,
        oaUrl: paper.oaUrl ?? null,
        pdfUrl: paper.pdfUrl ?? null,
        openAccess: paper.isOpenAccess ?? null,
        pdfUsed: paper.pdfContentUsed ?? null,
      }),
      results: questions.map(q => {
        const r = paper.results.find(result => result.questionKey === q.key);
        const sources = [...new Set((r?.citations ?? []).map(c => c.source ?? "pdf"))];
        return {
          questionKey: q.key,
          questionType: q.type,
          answer: r?.answer ?? null,
          status: r ? r.status ?? "unknown" : "missing",
          citationStatus: r?.citationStatus ?? null,
          source: sources.length ? sources.join("+") : null,
          model: r?.model ?? null,
          provider: r?.provider ?? null,
          runEpoch: r?.runEpoch ?? null,
          processedAt: r?.processedAt ?? null,
          pdfUsed: r?.pdfContentUsed ?? null,
          ...(includeConfidence && { confidence: r?.confidence ?? null, modelConfidence: r?.modelConfidence ?? null }),
          ...(includeReasoning && { reasoning: r?.reasoning ?? null }),
          ...(includeCitations && { citations: r?.citations ?? [] }),
        };
      }),
    })),
  };
}

type ExportRecord = ReturnType<typeof exportRecord>;
export type Cell = string | number;
export const yesNoUnknown = (value: boolean | null | undefined) => value == null ? "Unknown" : value ? "Yes" : "No";

/** Arrays use JSON so commas, semicolons and Unicode survive a round trip. */
export function formatAnswerForCSV(answer: string | number | boolean | string[] | null | undefined, type: string): string {
  return String(formatAnswerForExcel(answer, type));
}

export function formatAnswerForExcel(answer: string | number | boolean | string[] | null | undefined, type: string): Cell {
  if (answer == null) return "";
  if (Array.isArray(answer)) return JSON.stringify(answer);
  if (type === "boolean" && typeof answer === "boolean") return answer ? "Yes" : "No";
  if (type === "number" && typeof answer === "number" && Number.isFinite(answer)) return answer;
  return String(answer);
}

export function wideTable(data: ExportRecord, options: ExportOptions, citationMode: "json" | "count" = "json") {
  const { includeMetadata = true, includeConfidence = true, includeReasoning = true, includeCitations = true } = options;
  const headers = ["Paper ID", "Paper", "OpenAlex ID", "Paper Title", "DOI", "Year", "Job ID", "Run Epoch", "PDF Enabled", "Job Name", "Job Status", "Source Type", "Selected Model ID", "Selected Effort", "Selected Decision Model ID", "Export Version", "Exported At"];
  headers.push("Paper Source Type", "Paper Source ID", "Screening Decision Revision");
  if (includeMetadata) headers.push("Authors", "Authors (unparsed)", "Abstract", "Open Access", "PDF Used", "Venue", "Citation Count", "Work Type", "Access Status", "Open Access URL", "PDF URL");
  for (const q of data.questions) {
    const label = "[" + q.key + "] " + q.question;
    headers.push(label, label + " (Type)", label + " (Status)", label + " (Evidence status)", label + " (Source)", label + " (Model)", label + " (Provider)", label + " (Run epoch)", label + " (Processed at)", label + " (PDF used)");
    if (includeConfidence) headers.push(label + " (Confidence)", label + " (Model confidence)");
    if (includeReasoning) headers.push(label + " (Reasoning)");
    if (includeCitations) headers.push(label + (citationMode === "count" ? " (Citation count)" : " (Citations)"));
  }
  const rows: Cell[][] = data.papers.map(paper => {
    const row: Cell[] = [paper.id, paper.paper, paper.openalexId ?? "", paper.title, paper.doi ?? "", paper.year ?? "", data.job.id ?? "", data.job.runEpoch ?? "", yesNoUnknown(data.job.pdfEnabled), data.job.name ?? "", data.job.status ?? "", data.job.sourceType ?? "", data.job.selectedModelId ?? "", data.job.selectedEffort ?? "", data.job.selectedDecisionModelId ?? "", data.version, data.exportedAt];
    row.push(paper.sourceType ?? "", paper.sourceId ?? "", paper.screeningRevision ?? "");
    if (includeMetadata) row.push(paper.authors == null ? "" : JSON.stringify(paper.authors), paper.authorsUnparsed ?? "", paper.abstract ?? "", yesNoUnknown(paper.openAccess), yesNoUnknown(paper.pdfUsed), paper.venue ?? "", paper.citedByCount ?? "", paper.workType ?? "", paper.oaStatus ?? "", paper.oaUrl ?? "", paper.pdfUrl ?? "");
    for (const r of paper.results) {
      row.push(formatAnswerForExcel(r.answer, r.questionType), r.questionType, r.status, r.citationStatus ?? "", r.source ?? "", r.model ?? "", r.provider ?? "", r.runEpoch ?? "", r.processedAt == null ? "" : new Date(r.processedAt).toISOString(), yesNoUnknown(r.pdfUsed));
      if (includeConfidence) row.push(r.confidence ?? "", r.modelConfidence ?? "");
      if (includeReasoning) row.push(r.reasoning ?? "");
      if (includeCitations) row.push(citationMode === "count" ? r.citations?.length ?? 0 : JSON.stringify(r.citations ?? []));
    }
    return row;
  });
  return { headers, rows };
}

/** What an answers file is saved as. */
export const extractionFileName = (extension: string, at: number) => "extraction-results-" + at + "." + extension;

export function downloadFile(content: string | Blob, extension: string, mimeType: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = extractionFileName(extension, Date.now());
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** The answers as a CSV file's text: a row a paper, with a byte-order mark so a spreadsheet reads it as UTF-8. */
export function csvOf(papers: PaperWithResults[], questions: Question[], options: ExportOptions = {}): string {
  const { headers, rows } = wideTable(exportRecord(papers, questions, options), options);
  return "\uFEFF" + [headers, ...rows].map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(",")).join("\r\n");
}

/** The answers as a JSON file's text: the job, its questions, and each paper with every answer and what it was read from. */
export function jsonOf(papers: PaperWithResults[], questions: Question[], options: ExportOptions = {}): string {
  return JSON.stringify(exportRecord(papers, questions, options), null, 2);
}

export function exportToCSV(papers: PaperWithResults[], questions: Question[], options: ExportOptions = {}): void {
  downloadFile(csvOf(papers, questions, options), "csv", "text/csv;charset=utf-8", options.signal);
}

export function exportToJSON(papers: PaperWithResults[], questions: Question[], options: ExportOptions = {}): void {
  downloadFile(jsonOf(papers, questions, options), "json", "application/json", options.signal);
}
