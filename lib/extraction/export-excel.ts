// The answers table as an Excel workbook. Apart from ./export.ts so that only what writes a workbook loads exceljs:
// the browser's download, and the server's own action for a connection (convex/extraction/exportsExcel.ts).

import type { PaperWithResults, Question } from "./filtering";
import { ExtractionExportError, downloadFile, exportRecord, wideTable, yesNoUnknown, type Cell, type ExportOptions } from "./export";

/** How a workbook is served. */
export const EXCEL_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The answers as an Excel workbook's bytes: the results, the questions, the job, each answer's evidence, and a summary by question. */
export async function excelOf(papers: PaperWithResults[], questions: Question[], options: ExportOptions = {}): Promise<ArrayBuffer> {
  options.signal?.throwIfAborted();
  if (options.includeCitations !== false) {
    const keys = new Set(questions.map(q => q.key));
    const evidenceRows = papers.reduce((total, paper) => total + paper.results.reduce((count, result) => count + (keys.has(result.questionKey) ? result.citations?.length ?? 0 : 0), 0), 0);
    if (evidenceRows > 1_048_575) throw new ExtractionExportError("excelRowLimit");
  }
  const data = exportRecord(papers, questions, options);
  const { headers, rows } = wideTable(data, options, "count");
  const mod = await import("exceljs");
  const ExcelJS = "default" in mod ? mod.default : mod;
  const workbook = new ExcelJS.Workbook();
  const addSheet = (name: string, values: Cell[][]) => {
    const sheet = workbook.addWorksheet(name);
    for (const row of values) {
      if (row.some(cell => typeof cell === "string" && cell.length > 32767)) throw new ExtractionExportError("excelCellLimit");
      sheet.addRow(row);
    }
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    return sheet;
  };
  addSheet("Results", [headers, ...rows]);
  addSheet("Questions", [["Key", "Question", "Type", "Description"], ...data.questions.map(q => [q.key, q.question, q.type, q.description ?? ""])]);
  addSheet("Job", [["Field", "Value"], ...Object.entries(data.job).map(([key, value]): Cell[] => [key, value == null ? "" : typeof value === "boolean" ? yesNoUnknown(value) : value]), ["Exported at", data.exportedAt], ["Exported papers", data.totalPapers]]);
  if (options.includeCitations !== false) {
    addSheet("Evidence", [
      ["Paper ID", "Question Key", "Source", "Evidence ID", "Source Hash", "Page", "Start", "End", "Quote"],
      ...data.papers.flatMap(p => p.results.flatMap(r => (r.citations ?? []).map(c => [p.id, r.questionKey, c.source ?? "pdf", c.evidenceId, c.sourceHash ?? "", c.source === "abstract" ? "" : c.page, c.charRange[0], c.charRange[1], c.quote]))),
    ]);
  }
  const summaryHeaders = ["Question Key", "Question", "Completed", "Answered", "Failed", "Missing", "Total Papers", "Completion Rate"];
  if (options.includeConfidence !== false) summaryHeaders.push("Average Confidence");
  addSheet("Summary", [summaryHeaders, ...data.questions.map(q => {
    const results = data.papers.map(p => p.results.find(r => r.questionKey === q.key)!);
    const completed = results.filter(r => r.status === "completed").length;
    const row: Cell[] = [q.key, q.question, completed, results.filter(r => r.answer !== null).length, results.filter(r => r.status === "failed").length, results.filter(r => r.status === "missing").length, data.totalPapers, data.totalPapers ? completed / data.totalPapers : 0];
    if (options.includeConfidence !== false) {
      const known = results.flatMap(r => r.status === "completed" && r.confidence != null ? [r.confidence] : []);
      row.push(known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : "");
    }
    return row;
  })]);
  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function exportToExcel(papers: PaperWithResults[], questions: Question[], options: ExportOptions = {}): Promise<void> {
  options.signal?.throwIfAborted();
  downloadFile(new Blob([await excelOf(papers, questions, options)], { type: EXCEL_TYPE }), "xlsx", EXCEL_TYPE, options.signal);
}
