/**
 * A screening's files for a connection: the files its Export page gives, built by the page's own builders
 * (lib/screening/export.ts) from the reads the page makes, as the person the connection acts for. So a file holds
 * what that person's download would, and what is hidden from them on a page is hidden in it. The page reads every
 * paper into the browser for one file; here a file holds one read of the list and says where the next begins.
 */
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { keepFile } from "../files/kept";
import { createError } from "../lib/errors";
import { forConnections } from "../lib/userActions";
import { captureExportsLater } from "../lib/analyticsEvents";
import { FORMAT_BY_ENDING, type ExportFormat, type ExportSubset } from "../../lib/export-events";
import { DAY, nameOn, slug, type Paper, type Result } from "../../components/screening/data";
import { bibOf, fileName, flowSvg, methodsOf, papersCsv, risOf, votesCsv, type Taken } from "../../lib/screening/export";
import { FILE_NAMES, PACE_DAYS, toScreening, type Figures, type View } from "../../lib/screening/view";
import { decisionValidator, paperResultValidator } from "./validators";

/** Papers one file holds at most: a page of the list (./paperViews.ts `PAGE_MAX`). */
const FILE_PAPERS = 100;
/** A papers file by its format: what it is served as, and what builds it. */
const PAPERS = {
  csv: { type: "text/csv", of: (out: Taken, papers: Paper[]) => papersCsv(out, papers) },
  ris: { type: "application/x-research-info-systems", of: (_: Taken, papers: Paper[]) => risOf(papers) },
  bib: { type: "application/x-bibtex", of: (_: Taken, papers: Paper[]) => bibOf(papers, true) },
};
/** The papers a file holds, in its name, as the Export page names them. */
const GROUP_FILE: Record<Result, string> = { include: "included", maybe: "maybe", exclude: "excluded", conflict: "in-conflict", waiting: "waiting" };

type Written = { url: string; name: string; bytes: number; papers?: number; next?: string; text?: string };

export const fileForAccess = forConnections(
  {
    path: "screening/exports:file",
    description:
      "Writes one of a screening's files, as its Export page gives them, and returns `url`, the address to download it from with a plain GET for the next hour (no token: the address is the key, so keep it out of anything shared), with a `name` to save it under and its `bytes`. " +
      "`what` is \"papers\" (each paper with its identifiers, authors, venue and abstract, the source that brought it and where it stands; `format` is csv for a spreadsheet, or ris or bib for a reference manager such as Zotero or EndNote), " +
      "\"votes\" (a CSV with a row for each paper a reviewer was given: their decision, their answer to each criterion, their reason and their note, and where the paper stands), " +
      "\"flow\" (the flow of its records as a PRISMA 2020 diagram, an SVG drawing) or \"methods\" (a paragraph for a review's methods section, a text file whose words also come back as `text`). " +
      "With nothing more a file is of every paper. `result` keeps the papers that stand one way (include, maybe, exclude, conflict or waiting). For papers, `reviewer` keeps the ones that reviewer has voted on, and `voted` with it the ones they voted one way, such as their own includes. " +
      "For votes, `reviewer` keeps that reviewer's rows alone, the papers they have yet to vote on among them. A reviewer is named by the `id` screening/view:get lists them under. " +
      `A file of papers or votes holds up to ${FILE_PAPERS} papers and comes with \`papers\`, how many: \`next\` then says there is more, and the same call with \`from\` set to it writes a file of what follows. ` +
      "A BibTeX entry's key is its first author, its year and the paper's ID, so files put together never give two papers one key. " +
      "A vote the person may not see yet is left out of every file, as it is on the pages. screening/sending:sendFiles emails files like these to someone.",
  },
  internalAction({
    args: {
      userId: v.id("users"),
      workspaceId: v.id("workspaces"),
      jobId: v.id("screeningJobs"),
      what: v.union(v.literal("papers"), v.literal("votes"), v.literal("flow"), v.literal("methods")),
      format: v.optional(v.union(v.literal("csv"), v.literal("ris"), v.literal("bib"))),
      result: v.optional(paperResultValidator),
      reviewer: v.optional(v.string()),
      voted: v.optional(decisionValidator),
      from: v.optional(v.union(v.string(), v.null())),
    },
    returns: v.object({ url: v.string(), name: v.string(), bytes: v.number(), papers: v.optional(v.number()), next: v.optional(v.string()), text: v.optional(v.string()) }),
    handler: async (ctx, { userId, workspaceId, jobId, what, format = "csv", result, reviewer, voted, from }): Promise<Written> => {
      const at = Date.now();
      const of = { userId, workspaceId, jobId };
      // The screening as the person sees it, in a file's English.
      const view: View | null = await ctx.runQuery(internal.screening.view.getForAssistant, of);
      if (!view) throw createError("SCREENING_JOB_NOT_FOUND", "Screening not found");
      const screening = toScreening(view, FILE_NAMES);
      const taken = { screening, counts: view.counts as Record<Result, number>, me: view.me as string, invited: view.invited ?? [], kept: view.keeps };
      const written = async (name: string, type: string, text: string) => ({ ...(await keepFile(ctx, new Blob([text], { type }))), name });
      // Each file a connection writes counts as the Export page's download of it does.
      const counted = async <File extends Written>(file: File, format: ExportFormat, subset?: ExportSubset): Promise<File> => {
        await captureExportsLater(ctx, { userId, workspaceId, viaConnection: true }, [{ export: what === "papers" ? "screening_papers" : what === "votes" ? "screening_votes" : what === "flow" ? "screening_flow" : "screening_methods", format, delivery: "download", ...(subset ? { subset } : {}), ...(file.papers === undefined ? {} : { count: file.papers }) }]);
        return file;
      };

      if (what === "flow" || what === "methods") {
        // Both count from the figures the server keeps of it: its excluded papers by reason, its checks, how far its reviewers agree.
        const figures: Figures | null = await ctx.runQuery(internal.screening.view.figuresForAssistant, { ...of, since: at - PACE_DAYS * DAY });
        if (!figures) throw createError("SCREENING_JOB_NOT_FOUND", "Screening not found");
        const out: Taken = { ...taken, figures };
        if (what === "flow") return counted(await written(fileName(out, "flow", "svg", at), "image/svg+xml", flowSvg(out, at)), "svg");
        const text = methodsOf(out);
        return counted({ ...(await written(fileName(out, "methods", "txt", at), "text/plain", text)), text }, "text");
      }

      const out: Taken = { ...taken, figures: undefined };
      if (voted && (what === "votes" || !reviewer)) throw createError("VALIDATION_ERROR", "`voted` keeps the papers one reviewer voted that way, in a file of papers: give `reviewer` with it.");
      // A reviewer by the ID the screening lists them under, or by their row, as the list takes either.
      const whose = reviewer ? screening.reviewers.find((one) => one.id === reviewer || one.row === reviewer)?.id : undefined;
      if (reviewer && !whose) throw createError("VALIDATION_ERROR", `No reviewer of this screening is ${reviewer}. screening/view:get lists them, each with its \`id\`.`);
      // A file of one reviewer's votes has a row for every paper they were given, voted on or not, as the page's has: its papers aren't narrowed to the ones they voted on, which is what the list keeps for a reviewer.
      const read: { page: Paper[]; isDone: boolean; continueCursor: string } = await ctx.runQuery(internal.screening.paperViews.listForAssistant, {
        ...of,
        ...(result ? { result } : {}),
        ...(whose && what === "papers" ? { reviewer: whose } : {}),
        ...(voted ? { voted } : {}),
        paginationOpts: { cursor: from || null, numItems: FILE_PAPERS },
      });
      const more = { papers: read.page.length, ...(read.isDone ? {} : { next: read.continueCursor }) };
      if (what === "votes") return counted({ ...(await written(fileName(out, whose ? `votes-${slug(nameOn(screening, whose))}` : "votes", "csv", at), "text/csv", votesCsv(screening, read.page, whose))), ...more }, "csv", whose ? "reviewer" : "all");
      const group = whose && voted ? `${voted}-by-${slug(nameOn(screening, whose))}` : whose ? `voted-on-by-${slug(nameOn(screening, whose))}` : result ? GROUP_FILE[result] : "all-papers";
      return counted({ ...(await written(fileName(out, group, format, at), PAPERS[format].type, PAPERS[format].of(out, read.page))), ...more }, FORMAT_BY_ENDING[format]!, whose ? "reviewer" : (result ?? "all"));
    },
  }),
);
