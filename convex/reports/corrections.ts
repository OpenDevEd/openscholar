// Changes to a live report's details (plans/publish-reports). Its author corrects them and the checks run again; a
// reviewer may edit them directly. Either way the report stays live as it was until the changes are its details.
import { forget } from "./flow";
import { dropNextPdf } from "./nextPdf";
import { dropUnlisted } from "./supplements";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../lib/functions";
import { changesOf, pdfChangeableUntil, supplementsOver, type CheckResult, type Metadata } from "../../lib/reports/report";
import { register } from "./registering";
import { internal } from "../_generated/api";

type Kept = CheckResult & { model: string };

/**
 * Makes checked changes a live report's details, and queues its registrations again, in the order it first
 * registered in, so Crossref and Zenodo come to hold them too.
 */
export async function applyChanges(ctx: MutationCtx, report: Doc<"reports">, details: Doc<"reportDetails">, changes: { metadata: Metadata; results: Kept[]; checksVersion: number }, { pageWritten = false }: { /** The page Openscholar added to its PDF says these changes already (a reviewer's edit). */ pageWritten?: boolean } = {}) {
  // A new PDF sent with them replaces the report's only while Zenodo still lets the record's file change: decided
  // after that, the changes go live without it and it goes.
  const next = report.nextPdf && Date.now() <= (pdfChangeableUntil(report) ?? 0) ? report.nextPdf : undefined;
  if (report.nextPdf && !next) {
    console.info(JSON.stringify({ event: "report-new-pdf-too-late", reportId: report._id, key: report.key }));
    await dropNextPdf(ctx, report);
  }
  // What the change is, for the email that tells its author it is live.
  const changed = [...(details.metadata ? changesOf(details.metadata, changes.metadata).map((change) => change.label) : []), ...(next ? ["PDF"] : [])].join(", ");
  // Later than the report's last change and the last time its details were set, so a form opened before this is told from one opened after.
  const now = Math.max(Date.now(), report.updatedAt + 1, (liveSince(report) ?? 0) + 1);
  // A supplement it had that the changes leave out is kept, removed: its readers see it was there (#1697).
  const metadata = { ...changes.metadata, ...((details.metadata?.supplements || changes.metadata.supplements) && { supplements: supplementsOver(details.metadata?.supplements, changes.metadata.supplements, now) }) };
  // A run still reading other changes was started over the details as they were: it ends here, so its answer can't put those over these.
  await ctx.db.patch("reportDetails", details._id, { metadata, results: changes.results, correction: undefined, running: undefined, trying: undefined, nextRead: undefined });
  // A supplement's file goes once it is no longer the report's.
  await dropUnlisted(ctx, report._id, metadata);
  // A new PDF sent with the changes is the report's now: the one it replaces goes, and the registrars that keep the
  // file are sent it (./registrar.ts), Zenodo under the same DOI.
  if (next) await forget(ctx, report.pdf?.file, report.pdf?.original, report.pdf?.text, report.cover?.file);
  await ctx.db.patch("reports", report._id, {
    ...(next && { pdf: next, cover: report.nextCover, nextPdf: undefined, nextCover: undefined, filePending: report.registration.zenodo || report.registration.docid ? { at: next.at, ...(report.registration.zenodo && { zenodo: true as const }), ...(report.registration.docid && { docid: true as const }) } : undefined }),
    title: changes.metadata.title.trim() || undefined,
    checksVersion: changes.checksVersion,
    flagged: changes.results.some((result) => !result.pass) || undefined,
    changes: undefined,
    run: undefined,
    correctedAt: now,
    updatedAt: now,
  });
  // Its registrars take the record again: Crossref the corrected deposit under the same DOI, Zenodo an edit of its
  // record. A page Openscholar added to its PDF says the details too: they wait for it to be written again, so none is
  // sent the old PDF. A new PDF going live with them was given its page by their checks.
  if (report.pdf?.stamped && !next && !pageWritten) await ctx.scheduler.runAfter(0, internal.reports.checks.redoPage, { reportId: report._id });
  else await register(ctx, report);
  return changed;
}

/**
 * What a form of changes was opened on, by the number that tells one state from the next: the changes that wait,
 * which the form shows when there are any, else the report's details as they were last set.
 */
export const formVersion = (report: Pick<Doc<"reports">, "activatedAt" | "correctedAt">, details: Pick<Doc<"reportDetails">, "correction">) => details.correction?.at ?? liveSince(report);

/** When a live report's details were last set: what a form of changes started from. */
export const liveSince = (report: Pick<Doc<"reports">, "activatedAt" | "correctedAt">) => report.correctedAt ?? report.activatedAt;

/** What a check that passed on the report and failed on its changes tells the author: it read the same PDF. */
export const SAME_PDF_ADVICE = "Your report passed this check before, and its PDF is the same. If your changes to the title or the abstract could be why it fails now, put them right and send them again. Otherwise request a human review.";
