"use node";
/**
 * An extraction's answers as an Excel workbook, for a connection's file (./exports.ts): the workbook the page's
 * download writes (lib/extraction/export-excel.ts). A Node action, so what writes a workbook loads here alone.
 */
import { v } from "convex/values";
import { internalAction } from "../_generated/server";
import { keepFile } from "../files/kept";
import { createError } from "../lib/errors";
import { ExtractionExportError } from "../../lib/extraction/export";
import { EXCEL_TYPE, excelOf } from "../../lib/extraction/export-excel";
import { exportLeavesOut, extractionJobValidator, jobQuestionsValidator, paginatedPaperWithResultsValidator } from "./validators";

/** Why a workbook can't hold these answers, and what does. */
const TOO_MUCH = {
  excelCellLimit: "An answer or a quote here is longer than one cell of an Excel sheet holds. Ask for csv or json.",
  excelRowLimit: "These papers have more quoted evidence than an Excel sheet has rows. Ask for csv or json, or leave the quotes out with `citations` false.",
};

export const write = internalAction({
  args: { papers: v.array(paginatedPaperWithResultsValidator), questions: jobQuestionsValidator, job: extractionJobValidator, ...exportLeavesOut },
  returns: v.object({ url: v.string(), bytes: v.number() }),
  handler: async (ctx, { papers, questions, job, metadata, confidence, reasoning, citations }) => {
    try {
      const book = await excelOf(papers, questions.map((one) => ({ key: one.key, question: one.question, type: one.type, description: one.description })), { job, includeMetadata: metadata !== false, includeConfidence: confidence !== false, includeReasoning: reasoning !== false, includeCitations: citations !== false });
      return await keepFile(ctx, new Blob([book], { type: EXCEL_TYPE }));
    } catch (error) {
      if (error instanceof ExtractionExportError && (error.code === "excelCellLimit" || error.code === "excelRowLimit")) throw createError("VALIDATION_ERROR", TOO_MUCH[error.code]);
      throw error;
    }
  },
});
