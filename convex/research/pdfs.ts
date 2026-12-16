/**
 * A paper's PDF as Openscholar holds it, for whoever asked: the built-in assistant, whose model is handed the stored
 * copy inside a reply (./papers.ts `readPdf`), and a connection, which is given an address to download it from. Kept
 * apart from ./papers.ts so the list of what a connection runs (../lib/connectionActions.ts) doesn't load the
 * assistant with it.
 */
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, type ActionCtx } from "../_generated/server";
import { requireAppUrl } from "../lib/env";
import { createError } from "../lib/errors";
import { paperPdf, storedLink, type PdfPayer } from "../lib/paperPdfs";
import { forConnections } from "../lib/userActions";
import { readWork } from "../paperSets/openalex";
import { spender, toPaper, type Work } from "../paperSets/search";
import type { screeningPaperInputValidator } from "../screening/validators";
import { parseSourceAddress } from "../../lib/evidence-libraries/source-address";
import { workUrl } from "../../lib/openalex/work-id";
import { paperLinkOf } from "../../lib/papers/paper-links";
import { ownWork, paperIdOf, parsePaperKey, reportKey } from "../../lib/papers/paper-ref";
import { PAPER_PDF_CREDITS } from "../../lib/pricing";
import { SEARCH_SOURCE_NAMES, sourceForId } from "../../lib/search/source";
import type { paperPdfValidator, paperRecordValidator } from "./searchValidators";

/** A paper by its OpenAlex ID or its DOI, as OpenAlex's address for one work takes it. */
export function workPath(id: string) {
  const given = id.trim();
  const work = workUrl(given);
  if (work) return work.split("/").at(-1)!;
  const own = ownWork(given);
  if (own) return own;
  // Any address that names a paper: Openscholar's own paper pages, with or without their title, included.
  const link = paperLinkOf(given);
  if (link?.kind === "work") return link.openalexId;
  if (link?.kind === "own") return link.work;
  // A DOI goes into the address as it is, so one that would change the address isn't taken: a "?" or "#", or a ".." that climbs out of the work's path.
  const doi = given.match(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:)?(10\.\d{4,9}\/[^\s?#]+)$/i)?.[1];
  if (doi && !doi.split("/").some((part) => part === "." || part === "..")) return `https://doi.org/${doi}`;
  throw createError("VALIDATION_ERROR", "That isn't an address or ID Openscholar can read a paper from. Give its link, its ID (such as W2741809807) or its DOI.");
}

/** The largest PDF a model's provider takes in a request: Claude's 32 MB, and no read holds more in memory. */
const PROVIDER_PDF_BYTES = 32 * 1024 * 1024;
/** Whether two titles name the same paper: the same words, or one the other's start, as a title with its subtitle is. */
function sameTitle(a: string, b: string) {
  const words = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const [x, y] = [words(a), words(b)];
  return x.length > 0 && y.length > 0 && (x.startsWith(y) || y.startsWith(x));
}

/**
 * A paper's PDF kept in the paper PDF store, by whatever names the paper: an ID or DOI of the index, a live report's
 * key or page, or an Evidence Community's record. `otherwise` ends a refusal with what the caller can do instead.
 */
export async function copyOf(ctx: ActionCtx, payer: PdfPayer, id: string, asked: string | undefined, otherwise: string): Promise<Infer<typeof paperPdfValidator>> {
  const { userId } = payer;
  const ref = parsePaperKey(id.trim()) ?? (await libraryRecordAt(ctx, id));
  if (ref?.source === "library") return await libraryRecordPdf(ctx, payer, ref, asked, otherwise);
  // A report published on Openscholar, by its key or its page's address, is read from its own page's PDF.
  const link = paperLinkOf(id.trim());
  const report = reportKey(id) ?? (link?.kind === "report" ? link.key : null);
  if (report) return await reportPdf(ctx, payer, report, asked, otherwise);
  const path = workPath(id);
  const person: { clerkId: string } | null = await ctx.runQuery(internal.users.internal.getUserById, { userId });
  if (!person) throw createError("UNAUTHENTICATED", "Authentication required");
  const source = sourceForId(path, await ctx.runQuery(internal.featureFlags.internal.searchSource, {}));
  const work = await readWork<Work>(path, "id,display_name,title,doi,best_oa_location,primary_location,has_content", spender(ctx, person.clerkId), source);
  if (!work) throw createError("NOT_FOUND", `${SEARCH_SOURCE_NAMES[source]} has no paper by that ID.`);
  const { paper, title, pdfUrl } = toPaper(work);
  const openalexId = paperIdOf(paper);
  // The person was asked about the paper by the title the model gave: one that isn't this ID's reads nothing.
  if (asked && !sameTitle(asked, title)) throw createError("VALIDATION_ERROR", `${id} is "${title}" in the index, not "${asked}". Check the paper's ID, and read it again.`);
  // The model is sent the stored copy, never the file through here.
  const got = await paperPdf(ctx, payer, { openalexId, doi: work.doi ?? undefined, url: pdfUrl ?? undefined, hasCopy: work.has_content?.pdf === true }, { maxBytes: PROVIDER_PDF_BYTES, bytes: false, charge: "self", allowHttp: true });
  if ("error" in got) throw createError(got.credits ? "INSUFFICIENT_CREDITS" : "VALIDATION_ERROR", got.error + otherwise);
  if (!got.key) throw createError("VALIDATION_ERROR", `This paper's PDF can't be kept to send.${otherwise}`);
  // A paper with no link of its own is cited at the address its copy was found at; one read from OpenAlex's copy
  // alone by its record, the only address of it a person can open.
  return { id: openalexId, title, paperPdf: pdfUrl ?? got.url ?? openalexId, stored: got.key };
}
/** A live report's PDF, from the address its page offers it at: one whose file its readers don't get has none to read. */
async function reportPdf(ctx: ActionCtx, payer: PdfPayer, key: string, asked: string | undefined, otherwise: string): Promise<Infer<typeof paperPdfValidator>> {
  const found: Infer<typeof paperRecordValidator> | null = await ctx.runQuery(internal.reports.paper.record, { key });
  if (!found) throw createError("NOT_FOUND", "Openscholar has no live report by that key.");
  if (asked && !sameTitle(asked, found.title)) throw createError("VALIDATION_ERROR", `${key} is "${found.title}" on Openscholar, not "${asked}". Check the report's key, and read it again.`);
  // Asked before it is fetched, so a file held back is never looked for elsewhere, nor remembered as missing once it opens.
  if (!(await ctx.runQuery(internal.reports.paper.offersPdf, { key }))) throw createError("VALIDATION_ERROR", `This report's page offers no PDF: its file is kept for the people who can change the report, or held until a date.${otherwise}`);
  const url = `${requireAppUrl()}/papers/${key}/report.pdf`;
  // Its own address alone: a copy found by its DOI elsewhere isn't the file its page offers.
  const got = await paperPdf(ctx, payer, { url }, { maxBytes: PROVIDER_PDF_BYTES, bytes: false, charge: "self", allowHttp: false });
  if ("error" in got) throw createError(got.credits ? "INSUFFICIENT_CREDITS" : "VALIDATION_ERROR", got.error + otherwise);
  if (!got.key) throw createError("VALIDATION_ERROR", `This report's PDF can't be kept to send.${otherwise}`);
  return { id: found.id, title: found.title, paperPdf: url, stored: got.key };
}

/** A record of a library OpenScholar runs, from its page's address (`<library>/lib/<key>`); null for any other address. */
async function libraryRecordAt(ctx: ActionCtx, address: string): Promise<{ source: "library"; libraryId: string; key: string } | null> {
  const parsed = parseSourceAddress(address.trim().slice(0, 4_000));
  if ("error" in parsed || !("records" in parsed.source) || parsed.source.records.length !== 1) return null;
  const libraryId: Id<"evidenceLibraries"> | null = await ctx.runQuery(internal.evidenceLibraries.sources.at, { origin: parsed.origin });
  return libraryId ? { source: "library", libraryId, key: parsed.source.records[0]! } : null;
}

/** An Evidence Library record's PDF, as the person may read the record: the library's own file, or OpenAlex's copy of the work. */
async function libraryRecordPdf(ctx: ActionCtx, payer: PdfPayer, ref: { libraryId: string; key: string }, asked: string | undefined, otherwise: string): Promise<Infer<typeof paperPdfValidator>> {
  const read: { papers: Array<Infer<typeof screeningPaperInputValidator>> } = await ctx.runAction(internal.evidenceLibraries.sourceActions.page, { libraryId: ref.libraryId as Id<"evidenceLibraries">, userId: payer.userId, source: { records: [ref.key] }, first: 1, last: 1 });
  const paper = read.papers[0];
  if (!paper) throw createError("NOT_FOUND", "The community shows no record by that key.");
  if (asked && !sameTitle(asked, paper.title)) throw createError("VALIDATION_ERROR", `That record is "${paper.title}" in the community, not "${asked}". Check its key, and read it again.`);
  const openalexId = paper.crossRefs?.openalexId;
  if (!paper.pdfUrl && !openalexId) throw createError("VALIDATION_ERROR", `The community lets readers download no PDF of this record.${otherwise}`);
  // The library's own file when it has one, and nothing else in its place, so the page citations open the PDF read.
  const from = paper.pdfUrl ? { url: paper.pdfUrl } : { openalexId, doi: paper.crossRefs?.doi };
  const got = await paperPdf(ctx, payer, from, { maxBytes: PROVIDER_PDF_BYTES, bytes: false, charge: "self", allowHttp: true });
  if ("error" in got) throw createError(got.credits ? "INSUFFICIENT_CREDITS" : "VALIDATION_ERROR", got.error + otherwise);
  if (!got.key) throw createError("VALIDATION_ERROR", `This record's PDF can't be kept to send.${otherwise}`);
  return { id: paper.paper, title: paper.title, paperPdf: paper.pdfUrl ?? workUrl(openalexId!) ?? paper.paper, stored: got.key };
}

/**
 * The copy for a connection, which downloads it itself: an address of the stored copy, for an hour. The built-in
 * assistant's read hands the copy to its model inside a reply instead (lib/access-operations.ts `withheld`).
 */
export const addressForAccess = forConnections(
  {
    path: "research/pdfs:address",
    description:
      "Gives an address to download a paper's PDF from, for an hour: for a paper by its ID as results give it (such as W2741809807) or its DOI, a report published on Openscholar by its key or its page's address, or an Evidence Community's record by its `paper` as evidenceLibraries/library:records gives it or its page's address on the community. " +
      "`url` is the file, fetched with a plain GET and no key, and `cite` the paper's own address for it, to cite it by. Search results, a paper's record and saved papers say `pdf` when the index knows of one; a copy may still be held of one without. Refused, with why, when none can be got. " +
      `A copy already kept costs ${PAPER_PDF_CREDITS} credits each call, one fetched from the paper's own link nothing, and one bought from the index what it charged, about the same. ` +
      "The index sometimes links the wrong file: check the PDF is the paper asked for. One request against the person's search allowance.",
    estimate: async () => PAPER_PDF_CREDITS,
  },
  internalAction({
    args: { userId: v.id("users"), workspaceId: v.id("workspaces"), accessCall: v.id("accessCalls"), approvedCredits: v.number(), id: v.string() },
    returns: v.object({ id: v.string(), title: v.string(), url: v.string(), cite: v.string() }),
    handler: async (ctx, { userId, workspaceId, accessCall, id }) => {
      const { stored, paperPdf: cite, ...paper } = await copyOf(ctx, { userId, workspaceId, kind: "chat", accessCall }, id, undefined, "");
      return { ...paper, url: await storedLink(stored), cite };
    },
  }),
);
