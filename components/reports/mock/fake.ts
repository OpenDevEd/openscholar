// The report and its payment as the flow's own screens read them (`Report`, `Terms`), made up from what the mock holds:
// the checks' step, the changes that wait and the PDF sent again are then the flow's own components, drawn for a report
// that was never saved.

import { ConvexError } from "convex/values";
import type { Quote, Report, Terms } from "@/components/reports/publish-flow";
import type { Funds } from "@/components/reports/payment-choice";
import type { Id } from "@/convex/_generated/dataModel";
import type { Upload } from "@/lib/files/upload";
import { CHECK_SAID, CHECK_WHERE, licenceName, sameStudySaid, stageOf, type CheckResult, type FileAccess, type Licence, type Metadata, type PayWith } from "@/lib/reports/report";
import { DEFAULT_CHECKS, checkSkipped } from "@/lib/reports/settings";
import type { Sample } from "./samples";
import { CODES, USED_CODE, type Situations } from "./situations";

/** The checks a report is run through: the series' own, as a new workspace has them, less the byline's where none is asked for. */
export const checksOf = (bylineOff: boolean) => DEFAULT_CHECKS.filter((check) => check.enabled && !checkSkipped(check, bylineOff));

/** What each check says of the report, by how the mock's bar says they go. */
export function resultsOf(situation: Situations["checks"], { bylineOff, byline, doi, licence, sample }: { bylineOff: boolean; byline: string; doi: string; licence: Licence; sample: Sample }): CheckResult[] {
  const fill = (words: string | undefined) => words?.replaceAll("{byline}", byline).replaceAll("{doi}", doi).replaceAll("{licence}", licenceName(licence));
  return checksOf(bylineOff).map((check): CheckResult => {
    const base = { checkId: check.id, name: check.name, blocking: check.blocking };
    const fix = fill(check.fix);
    if (check.id === "byline") return { ...base, pass: true, answer: "yes", confidence: 1, threshold: check.threshold, reasoning: CHECK_SAID.bylineFound };
    if (check.id === "published") {
      // The report is one Openscholar has already: a search for it finds its own page.
      return situation === "flagged"
        ? { ...base, pass: false, ...(fix && { fix }), evidence: { title: sample.metadata.title, url: `https://openscholar.ai/papers/${sample.key}`, where: CHECK_WHERE.ourIndex }, reasoning: sameStudySaid(96) }
        : { ...base, pass: true, detail: CHECK_SAID.notPublished };
    }
    if (check.id === "harm" && situation === "failed") return { ...base, pass: false, ...(fix && { fix }), answer: "no", confidence: 0.22, threshold: check.threshold, reasoning: "Two passages on page 4 name a group of people and call for them to be driven out." };
    if (check.id === "rights" && situation === "errored") return { ...base, blocking: false, pass: false, errored: true, detail: CHECK_SAID.unfinished };
    return { ...base, pass: true, answer: "yes", confidence: check.id === "harm" ? 0.99 : check.id === "rights" ? 0.96 : 0.98, threshold: check.threshold };
  });
}

/** Whether the checks' answers leave the report failed, and whether any found something. */
export const outcomeOf = (results: CheckResult[]) => ({ status: results.some((result) => !result.pass && result.blocking) ? ("failed" as const) : ("passed" as const), flagged: results.some((result) => !result.pass) });

export type Told = {
  sample: Sample;
  series: { name: string; issn: string; publisher: string };
  metadata: Metadata;
  licence: Licence;
  fileAccess: FileAccess;
  /** What it registers with. */
  gets: { crossref: boolean; zenodo: boolean; docid: boolean; paired: boolean };
  /** The DOI it is cited by, or none where it gets none. */
  doi: string;
  byline: string;
  bylineOff: boolean;
  bylineBy: "added" | "self";
  signer: string;
  signedAt: number;
  agreementVersion: number;
  humanReview: boolean;
};

/** The report as the flow reads one, standing as `over` says. */
export function reportOf({ sample, series, metadata, licence, fileAccess, gets, doi, byline, bylineOff, bylineBy, signer, signedAt, agreementVersion, humanReview }: Told, over: Partial<Report>): Report {
  const report: Report = {
    key: sample.key,
    title: metadata.title,
    step: "done",
    status: "passed",
    stage: "ready",
    withdrawn: false,
    registration: { crossref: gets.crossref, zenodo: gets.zenodo, policy: gets.crossref ? "reuse-crossref" : "mint-zenodo", ...(gets.docid && { docid: true }), ...(!gets.crossref && !gets.zenodo && gets.docid && { cited: "docid" as const }) },
    deposit: "none",
    archive: "none",
    updatedAt: signedAt,
    signer,
    coverUrl: sample.cover,
    coverShape: 0.707,
    mine: true,
    series,
    canSignAgain: false,
    bylineOff,
    doi,
    // Its DOI is never asked of doi.org again here, as the flow asks of one its author could change.
    doiEdit: "none",
    doiBack: false,
    doiTaken: false,
    byline,
    asked: false,
    reopened: false,
    signedAt,
    onBehalfOfAll: true,
    agreementVersion,
    licence,
    fileAccess,
    archiveIn: "openscholar",
    mayChange: true,
    checks: checksOf(bylineOff).map((check) => ({ id: check.id, name: check.name, blocking: check.blocking, ...(check.builtIn && { builtIn: check.builtIn }) })),
    pdf: { name: sample.file, bytes: sample.bytes, at: signedAt, pages: sample.pages, bylineBy, url: pdfOf(sample) },
    metadata,
    ...over,
  };
  return { ...report, stage: stageOf(report, humanReview) };
}

/** The report's PDF, as its page on Openscholar serves it. */
export const pdfOf = (sample: Sample) => `https://discover.openscholar.ai/papers/${sample.key}/report.pdf`;

/** What the report costs and what pays for it, by how the mock's bar says paying goes. */
export function termsOf({ funds, price, pay, organization, chosen, pending }: { funds: Funds; price: number; pay: Situations["pay"]; /** The organization the report belongs to; null in someone's own workspace. */ organization: string | null; chosen: { payWith: PayWith | null; voucher: Quote | null }; /** A payment begun on Stripe's page and not made yet. */ pending: string | null }): Terms {
  const saved = pay !== "nocard";
  return {
    admin: pay !== "member",
    organization: pay === "member" ? (organization ?? "Open Development & Education") : organization,
    card: saved ? { brand: "visa", last4: "4242" } : null,
    credit: funds.credit,
    cardSaved: saved,
    currency: funds.currency,
    price,
    addOns: [],
    balance: funds.balance,
    parts: funds.parts,
    payWith: chosen.payWith,
    voucher: chosen.voucher,
    sells: true,
    pending: pending ? { url: pending, checkout: true } : null,
    paying: null,
    refused: false,
    kept: false,
    paid: null,
    paused: false,
  };
}

/** What a promotion code takes off: the mock's own two, one used up, and any other unknown. */
export async function quoteOf(code: string): Promise<Quote> {
  await pause(700);
  const typed = code.trim().toUpperCase();
  if (typed === USED_CODE) throw new ConvexError({ code: "VALIDATION_ERROR", reason: "codeUsed" });
  const off = (CODES as Record<string, number>)[typed];
  if (off === undefined) throw new ConvexError({ code: "VALIDATION_ERROR", reason: "unknownCode" });
  return { code: typed, off };
}

/** A card the bank turns down. */
export const declined = () => new ConvexError({ code: "BILLING_PAYMENT_DECLINED" });

/**
 * Where the mock's files go: nowhere. Each takes a moment, as an upload does, is held in the browser under a made-up
 * id, and opens from there. (Dev storage also refuses uploads from the port the mock is served on.)
 */
export function holdUploads() {
  const held = new Map<string, string>();
  const upload: Upload = async (file, _purpose, { onProgress, signal } = {}) => {
    for (let part = 1; part <= 6; part++) {
      await pause(200);
      if (signal?.aborted) throw new DOMException("The upload was stopped.", "AbortError");
      onProgress?.(Math.round((file.size * part) / 6), file.size);
    }
    const id = `mock-${crypto.randomUUID()}` as Id<"storedFiles">;
    held.set(id, URL.createObjectURL(file));
    return id;
  };
  return { upload, addressOf: (file: string) => held.get(file), release: () => held.forEach((address) => URL.revokeObjectURL(address)) };
}

export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
