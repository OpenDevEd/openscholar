/**
 * An extraction's answers table for a connection: the file its Export gives, built by the page's own builders
 * (lib/extraction/export.ts) from the reads the page makes, as the person the connection acts for. The page reads
 * every paper into the browser for one file; here a file holds one read of the results and says where the next
 * begins. A workbook is written by a Node action (./exportsExcel.ts), which alone loads what writes one.
 */
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { keepFile } from "../files/kept";
import { createError } from "../lib/errors";
import { forConnections } from "../lib/userActions";
import { csvOf, extractionFileName, jsonOf, type ExportOptions } from "../../lib/extraction/export";
import type { PaperWithResults, Question } from "../../lib/extraction/filtering";
import { RESULTS_PAGE_SIZE_MAX } from "../../lib/extraction/limits";
import { exportLeavesOut, resultsPageFiltersValidator, resultsSortByValidator } from "./validators";

/** Every paper of a job: the filters that keep them all. */
const EVERY_PAPER = { searchQuery: "", confidenceRange: [0, 100], statusFilters: [], questionFilters: [] };

type Written = { url: string; name: string; papers: number; bytes: number; next?: string };

export const fileForAccess = forConnections(
  {
    path: "extraction/exports:file",
    description:
      "Writes an extraction job's answers as a file, as its Export gives them, and returns `url`, the address to download it from with a plain GET for the next hour (no token: the address is the key, so keep it out of anything shared), with a `name` to save it under, its `papers` and `bytes`. " +
      "`format` is csv (a row a paper, with a group of columns for each question: the answer, its status, its confidence and the model's own before its evidence was weighed, the model's reasoning and the quotes it rests on), json (the job, its questions, and each paper with every answer) " +
      "or xlsx (an Excel workbook with sheets for the results, the questions, the job, every quoted piece of evidence and a summary by question). " +
      "`metadata`, `confidence`, `reasoning` and `citations` are each in unless set false: the papers' authors, abstract, venue and access details, the confidence scores, the models' reasoning, and the quoted evidence. " +
      "The papers are narrowed and ordered as extraction/queries:listJobResults narrows them, by the same `filters` and `sortBy`: with neither it is every paper, in the order they were added. A search too broad to list whole is refused. A job still running gives the answers it has so far. " +
      `A file holds up to ${RESULTS_PAGE_SIZE_MAX} papers: \`next\` then says there is more, and the same call with \`from\` set to it writes a file of what follows.`,
  },
  internalAction({
    args: {
      userId: v.id("users"),
      workspaceId: v.id("workspaces"),
      jobId: v.id("extractionJobs"),
      format: v.union(v.literal("csv"), v.literal("json"), v.literal("xlsx")),
      filters: v.optional(resultsPageFiltersValidator),
      sortBy: v.optional(resultsSortByValidator),
      ...exportLeavesOut,
      from: v.optional(v.union(v.string(), v.null())),
    },
    returns: v.object({ url: v.string(), name: v.string(), papers: v.number(), bytes: v.number(), next: v.optional(v.string()) }),
    handler: async (ctx, { userId, workspaceId, jobId, format, filters = EVERY_PAPER, sortBy = "default", metadata, confidence, reasoning, citations, from }): Promise<Written> => {
      const at = Date.now();
      const of = { userId, workspaceId, jobId };
      const details = await ctx.runQuery(internal.extraction.queries.getJobDetailsForAssistant, of);
      if (details.status !== "ok") throw createError("NOT_FOUND", "No extraction job you can read has that ID. extraction/queries:listJobs lists them.");
      // A search lists only so many matches (./queries/results.ts): a file of one that matched more would end early and say nothing.
      if (filters.searchQuery.trim() && (await ctx.runQuery(internal.extraction.queries.countJobResultsForAssistant, { ...of, filters })).searchCapped)
        throw createError("VALIDATION_ERROR", "That search matches more papers than a search can list, so a file of them would miss some. Narrow the search, or leave it out and narrow by status, confidence or an answer.");
      const read = await ctx.runQuery(internal.extraction.queries.listJobResultsForAssistant, { ...of, filters, sortBy, paginationOpts: { cursor: from || null, numItems: RESULTS_PAGE_SIZE_MAX } });
      const { job } = details;
      const questions: Question[] = details.questions.map((one) => ({ key: one.key, question: one.question, type: one.type, description: one.description }));
      const papers: PaperWithResults[] = read.page;
      const more = { name: extractionFileName(format, at), papers: papers.length, ...(read.isDone ? {} : { next: read.continueCursor }) };
      if (format === "xlsx") {
        const kept: { url: string; bytes: number } = await ctx.runAction(internal.extraction.exportsExcel.write, { papers: read.page, questions: details.questions, job, ...(metadata === false ? { metadata } : {}), ...(confidence === false ? { confidence } : {}), ...(reasoning === false ? { reasoning } : {}), ...(citations === false ? { citations } : {}) });
        return { ...kept, ...more };
      }
      const options: ExportOptions = { job, includeMetadata: metadata !== false, includeConfidence: confidence !== false, includeReasoning: reasoning !== false, includeCitations: citations !== false };
      const file = format === "csv" ? new Blob([csvOf(papers, questions, options)], { type: "text/csv;charset=utf-8" }) : new Blob([jsonOf(papers, questions, options)], { type: "application/json" });
      return { ...(await keepFile(ctx, file)), ...more };
    },
  }),
);
