// A report from its agreement to ready to activate (plans/publish-reports): what the Publish page reads and the
// changes its author makes. A report is its workspace's. Every member of an organisation's workspace sees its
// reports; the report's owner, who started it, and the workspace's admins change them.
import { dropNextPdf, nextPdfOut } from "./nextPdf";
import { dropUnlisted, takeSupplements } from "./supplements";
import { reportHolder, nextPdfOutValidator } from "./validators";
import { fileAddress, inConvex } from "../files/read";
import { dropFile, freshUpload, holdFile } from "../files/uploads";
import type { FileRef } from "../files/validators";
import { chosenOf, citedOf, connectedOf, identifierName, pickProblem, routeOf, withAccounts, type Identifiers, type ServiceId } from "../../lib/reports/identifiers";
import { v, type Infer } from "convex/values";
import { fundsOf, readAccount } from "../billing/accounts";
import { balancePartsValidator } from "../billing/validators";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "../lib/functions";
import { refuseApps } from "../lib/auth";
import { captureForLater } from "../lib/analyticsEvents";
import { createError } from "../lib/errors";
import { MAX_ORGANIZATIONS_PER_PERSON } from "../lib/queryBounds";
import { sharedQuery, sharedMutation, assistantQuery, defineUserQuery, userQuery, type Calling } from "../lib/userActions";
import { actorIn, type Actor } from "../workspaces/actor";
import { workspacesOf } from "../workspaces/personal";
import { placeCatalog } from "../../lib/constants";
import { SDGS, STUDY_DESIGNS } from "../../lib/openalex/vocabulary";
import { PENDING_DOCID, PENDING_DOI, bylineOf, canRegister, doisUnder, keyedDoi, numberedUnder, type DoiEdit, type Landings } from "../../lib/reports/settings";
import { requireAppUrl } from "../lib/env";
import { choosesLicence } from "../../lib/reports/agreement";
import { printedOf, liveSupplements, SUPPLEMENTS_KEPT_MAX, SUPPLEMENTS_MAX, withFoundDois, costOf, DETAILS_MAX_BYTES, DETAIL_CAPS, REPORT_TYPES, REPORT_LANGUAGES, DETAIL_TEXT, EARLIEST_YEAR, FILE_NAME_MAX, REPORTS_PER_PAGE, REVIEW_TEXT_MAX, SIGNER_NAME_MAX, STAGES, CODE_MAX, listedStage, waitsOnSomeone, DEFAULT_LICENCE, withNames, canDiscard, licenceOf, ownLicence, type Licence, fileAccessOf, fileHidden, fileOut, isCalendarDay, keptAccess, keptFileAddress, openFilePath, opensFurther, pdfChangeableUntil, readersGetFile, utcDay, type FileAccess, isOrcid, keyOf, providersOf, stageOf, type Metadata, type Stage, doiIn, linkHref, dateParts, isAuthor, landingPlaceOf, landingProblem } from "../../lib/reports/report";
import { isCoverShape } from "../../lib/papers/cover";
import { countStart, startsLeft } from "./limits";
import { refuseClosed } from "./intake";
import { REPORT_PDF_BYTES, REPORT_PDF_MB } from "../../lib/files/limits";
import { formVersion } from "./corrections";
import { notify } from "./mail";
import { register } from "./registering";
import { accountsFor, checkNames, checksOf, humanReviewOf, limitsOf, reportSettings, reviewedIn, seriesFor, seriesReader, settingsRow, type ReportSettings } from "./settings";
import { ELSEWHERE_WORKSPACES, landingValidator, doiEditValidator, authorRowValidator, checkNamesValidator, bylineByValidator, bylineTroubleValidator, mismatchValidator, fileAccessValidator, licenceValidator, metadataValidator, optionalPlainResults, pdfTroubleValidator, plainResults, referenceLookupValidator, reportRowsValidator, signedAgreementValidator, stageValidator, waitingWorkspacesValidator, payWithValidator, serviceIdValidator, voucherValidator } from "./validators";

/** What an upload is told while its report's numbered DOI is still being reserved: the line its PDF carries names it. */
const DOI_WAITS = "This report's DOI is still being reserved. Upload its PDF once it shows.";
/** What someone who sees a workspace's report but may not change it is told. */
export const OWNERS_ONLY = "Only this report's owner and the workspace's admins can change it.";
/** What a change is told when the report moved on in another tab or under a reviewer's hand. The page follows by itself. */
export const MOVED_ON = "This report has moved on, so that can't be done any more.";
/** The largest picture of a report PDF's first page. A report's PDF takes the app's PDF limit (lib/files/limits.ts). */
export const COVER_MAX_BYTES = 2 * 1024 * 1024;
/** The most reports a workspace holds, which `sign` enforces: its list and its counts read them all. */
export const MAX_WORKSPACE_REPORTS = 1_000;

export const byKey = (ctx: QueryCtx, key: string) => ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique();
export const detailsOf = async (ctx: QueryCtx, reportId: Id<"reports">) => (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!;
export const mayChange = (actor: Pick<Actor, "userId" | "role">, report: Pick<Doc<"reports">, "ownerId">) => actor.role === "admin" || report.ownerId === actor.userId;

/**
 * What its author may change of a report's DOI now: what its series allows, while the DOI the report prints is a
 * Crossref DOI it has, and it isn't live. "none" for a report whose DOI is still being numbered or that prints a DOCiD.
 */
export function doiEditOf(report: Doc<"reports">, edit: DoiEdit): DoiEdit {
  const printsDoi = report.registration.crossref && report.registration.cited !== "docid" && !!report.doi && !report.doiUnder;
  return printsDoi && report.status !== "live" && report.activatedAt === undefined ? edit : "none";
}

/**
 * Whether its author can go back to the DOI a report was reserved, having chosen another: whatever its series allows
 * now, so a DOI chosen while it allowed more is never one they're stuck with. The DOI page and Checks offer it by this,
 * and changing the DOI (./ownDoi.ts) allows it by this.
 */
export const doiBackOf = (report: Doc<"reports">) => !!report.reservedDoi && doiEditOf(report, "suffix") !== "none";

/**
 * The report other than `except` that holds a DOI: as its DOI, or as the DOI it was reserved while its author uses
 * another, which it can go back to. Signing, numbering and changing a DOI all ask here, so no DOI is two reports'.
 */
export async function doiHolder(ctx: QueryCtx, doi: string, except?: Id<"reports">) {
  const asDoi = await ctx.db.query("reports").withIndex("by_doi", (q) => q.eq("doi", doi)).take(2);
  const asReserved = await ctx.db.query("reports").withIndex("by_reservedDoi", (q) => q.eq("reservedDoi", doi)).take(2);
  return [...asDoi, ...asReserved].find((report) => report._id !== except) ?? null;
}


/**
 * A report's owner, as the one who activates it: in their own workspace, or an admin of its organisation, with an
 * account in use. Null for anyone else (an organisation's member, someone who left it, an account suspended or
 * deleted, an organisation being deleted): the report then waits for the organisation's admins, whatever it costs,
 * since publishing a DOI can't be undone and that is theirs to decide. The reviewers' list, an approval that puts a
 * report live, and the email telling the admins one waits all ask here.
 */
export async function activatingOwner(ctx: Pick<QueryCtx, "db">, report: Pick<Doc<"reports">, "ownerId" | "workspaceId">): Promise<Actor | null> {
  const owner = await ctx.db.get("users", report.ownerId);
  if (owner?.state !== "active") return null;
  const actor = await actorIn(ctx, owner, report.workspaceId);
  return actor?.role === "admin" ? actor : null;
}

/**
 * Who is told a PDF's details are ready if they left its page before its reading finished (./readingState.ts
 * `mailIfAway`): the person who sent it from the page. A connection that sent it reads the report itself, and nobody
 * has the page open to be found gone, so nobody is emailed.
 */
const sentBy = (actor: Calling) => (actor.accessCall ? {} : { by: actor.userId });

/** A report of the workspace the person acts in, by its key, that they may change. */
export async function changing(ctx: QueryCtx, actor: Actor, key: string) {
  const report = await byKey(ctx, key);
  if (!report || report.workspaceId !== actor.workspaceId) throw createError("NOT_FOUND", "This report isn't one of this workspace's, or it was discarded.");
  if (!mayChange(actor, report)) throw createError("FORBIDDEN", OWNERS_ONLY);
  return report;
}

/** A code as a report keeps it: trimmed and cut to length, its share between nothing and all; none clears both. */
export const keptVoucher = (applied: { code: string; off: number } | null | undefined) => {
  const code = applied?.code.trim().slice(0, CODE_MAX);
  return code ? { voucher: code, voucherOff: Math.min(Math.max(applied!.off, 0), 1) } : { voucher: undefined, voucherOff: undefined };
};

/** When a report changes now: always later than its last change, since a form is told from the report it was opened on by this. */
export const changedAt = (report: Pick<Doc<"reports">, "updatedAt">) => Math.max(Date.now(), report.updatedAt + 1);
export const touch = (ctx: MutationCtx, report: Doc<"reports">, patch: Partial<Doc<"reports">>) => ctx.db.patch("reports", report._id, { ...patch, updatedAt: changedAt(report) });

/** The workspace's reports looked through for a reservation its signer left untouched: it is among the last few changed. */
const RECENT = 20;
async function recentOf(ctx: QueryCtx, workspaceId: Id<"workspaces">, userId: Id<"users">) {
  const recent = await ctx.db.query("reports").withIndex("by_workspaceId_and_updatedAt", (q) => q.eq("workspaceId", workspaceId)).order("desc").take(RECENT);
  const mine = recent.filter((report) => report.ownerId === userId);
  const untouched = mine.find((report) => report.step === "doi" && !report.pdf && !report.reservedDoi && report.status === "draft");
  return { untouched, lastLicence: mine[0] && licenceOf(mine[0]) };
}

const listed = (list: ReadonlyArray<{ id: string }>) => (id: string) => list.some((entry) => entry.id === id);

const ids = (list: ReadonlyArray<{ id: string }>) => "one of " + list.map((entry) => entry.id).join(", ");

/**
 * The details whose values come from a list, with what each list holds. The form offers only these, and the
 * registrars and our index take nothing else, so a value from any other caller is refused before the checks.
 * `takes` says what the list holds, for a caller that has no form to choose from.
 */
const FROM_A_LIST: Array<[what: string, values: (metadata: Metadata) => string[], known: (value: string) => boolean, takes: () => string]> = [
  ["a type of work", (metadata) => [metadata.type], listed(REPORT_TYPES), () => ids(REPORT_TYPES)],
  // A report may leave its language out.
  ["a language", (metadata) => (metadata.language ? [metadata.language] : []), (code) => REPORT_LANGUAGES.includes(code), () => "a two-letter ISO 639-1 code, such as en or sw"],
  ["a goal", (metadata) => metadata.sdgs, listed(SDGS), () => "the number of a Sustainable Development Goal, 1 to " + SDGS.length],
  ["a study design", (metadata) => metadata.studyDesigns, listed(STUDY_DESIGNS), () => ids(STUDY_DESIGNS)],
  ["a place", (metadata) => metadata.countries, (id) => placeCatalog().places.has(id), () => "a country's two-letter code, such as GH, or a region as the search's `about` filter names it"],
];
/** What each of those details takes, in a sentence, for the actions a connection saves and checks details with. */
const LISTED_DETAILS = "`type` is " + ids(REPORT_TYPES) + ". `language` is a two-letter ISO 639-1 code. `sdgs` are the numbers of Sustainable Development Goals, `studyDesigns` are " + ids(STUDY_DESIGNS).slice(7) + ", and `countries` are two-letter country codes. A value outside its list is refused when the checks run.";

/**
 * A report's details as they may be checked and published: kept, with every link a web address or a DOI and every
 * value that has a list taken from it. A link still being typed is saved as it is; one that leads nowhere holds the
 * checks, and one left empty is dropped.
 */
export function checkedDetails(metadata: Metadata, licence: Licence) {
  // A draft may be saved without one, but nothing is checked or published undated: Crossref takes no record without a year.
  if (!metadata.date) throw createError("VALIDATION_ERROR", "Give the report's date: its year at least.");
  for (const [what, values, known, takes] of FROM_A_LIST) {
    const stray = values(metadata).find((value) => !known(value));
    if (stray !== undefined) throw createError("VALIDATION_ERROR", `"${stray.slice(0, 80)}" isn't ${what} a report can have. Choose one from the list: it takes ${takes()}.`);
  }
  // One of each: the same link given twice is the same link, as a DOI and as its doi.org address too.
  const address = (target: string) => doiIn(target) ?? target.trim();
  const relations = metadata.relations.filter((relation, i, all) => relation.target.trim() !== "" && all.findIndex((other) => other.kind === relation.kind && address(other.target) === address(relation.target)) === i);
  const dead = relations.find((relation) => !linkHref(relation.target));
  if (dead) throw createError("VALIDATION_ERROR", `"${dead.target.slice(0, 80)}" isn't a web address or a DOI. Put the link right, or remove it.`);
  // A supplement is a file or a link: a link row left empty is no supplement, and one with no title is called by its file or address.
  const supplements = metadata.supplements?.filter((supplement) => supplement.file || supplement.removedAt !== undefined || supplement.url?.trim()).map((supplement) => ({ ...supplement, title: supplement.title.trim() || supplement.file?.name || supplement.url!.trim(), description: supplement.description.trim(), ...(supplement.url !== undefined && { url: supplement.url.trim() }) }));
  const unlinked = supplements?.find((supplement) => supplement.removedAt === undefined && (supplement.file ? supplement.url !== undefined : !linkHref(supplement.url!)));
  if (unlinked) throw createError("VALIDATION_ERROR", unlinked.file ? "A supplement is a file or a link, not both." : `"${unlinked.url!.slice(0, 80)}" isn't a web address or a DOI. Put the supplement's link right, or remove it.`);
  // The official page a DOI leads on to: a page of its own on the web, never back to Openscholar or doi.org. Its page
  // here is kept as none, with any address typed for another place.
  const { landing: picked, ...rest } = metadata;
  const landing = picked && picked.place !== "page" ? { ...picked, url: picked.url.trim() } : undefined;
  const wrongPage = landing && landingProblem(landing.url, new URL(requireAppUrl()).hostname);
  if (wrongPage) throw createError("VALIDATION_ERROR", LANDING_PROBLEM[wrongPage]);
  return keptDetails({ ...rest, relations, ...(supplements && { supplements }), ...(landing && { landing }) }, licence);
}

const LANDING_PROBLEM = {
  missing: "Give the official page's address.",
  long: "The official page's address is too long. Keep it to 500 characters.",
  invalid: "The official page's address isn't a web address. It starts with https://.",
  ours: "Give an official page outside Openscholar and doi.org, or the DOI would lead back to itself.",
} as const;

/**
 * Refuses a place for a report's DOI that it can't have: anything past its page without a Crossref DOI, or a place its
 * series doesn't allow, unless it is where the live report's DOI already leads, which it keeps until changed.
 */
export function requireLanding(sent: Pick<Metadata, "landing">, report: Pick<Doc<"reports">, "registration">, landings: Landings, live: Pick<Metadata, "landing"> | undefined) {
  const place = landingPlaceOf(sent);
  if (!report.registration.crossref) {
    if (place !== "page") throw createError("VALIDATION_ERROR", "Only a Crossref DOI can lead past the report's page here.");
    return;
  }
  if (landings[place] || (live && landingPlaceOf(live) === place)) return;
  throw createError("VALIDATION_ERROR", place === "page" ? "This report's DOI leads to its official page. Give the page's address." : "That place for the DOI to lead isn't allowed here any more. Choose another.");
}

/**
 * A report's details as they may be kept: each list within its cap, said in words, and the whole within its size. The
 * licence is the report's own (`licenceOf`), chosen when it was signed: whatever a form or a reading sent is replaced.
 */
export function keptDetails(sent: Metadata, licence: Licence) {
  // Every person is saved with the names they are cited by, as the details form shows them. A degree is kept trimmed,
  // within what Crossref takes (2 to 255 characters), and not at all when empty.
  const { degree: typed, ...rest } = sent;
  const degree = typed?.trim();
  if (degree && (degree.length < 2 || degree.length > DETAIL_TEXT.degree)) throw createError("VALIDATION_ERROR", `Give the degree in 2 to ${DETAIL_TEXT.degree} characters, or leave it empty.`);
  const metadata: Metadata = { ...rest, ...(degree && { degree }), licence, authors: sent.authors.map(withNames) };
  const over = (Object.keys(DETAIL_CAPS) as Array<keyof typeof DETAIL_CAPS>).find((list) => list in metadata && (metadata[list as keyof Metadata] as unknown[]).length > DETAIL_CAPS[list]);
  if (over) throw createError("VALIDATION_ERROR", `A report holds at most ${DETAIL_CAPS[over].toLocaleString("en")} ${over === "studyDesigns" ? "study designs" : over === "sdgs" ? "goals" : over === "relations" ? "links" : over}.`);
  for (const text of ["title", "subtitle", "abstract"] as const) if (metadata[text].length > DETAIL_TEXT[text]) throw createError("VALIDATION_ERROR", `Keep the ${text} to ${DETAIL_TEXT[text].toLocaleString("en")} characters.`);
  const long = [...metadata.keywords, ...metadata.funding.flatMap((funding) => funding.awards)].find((word) => word.length > DETAIL_TEXT.keyword);
  if (long) throw createError("VALIDATION_ERROR", `Keep each keyword and grant number to ${DETAIL_TEXT.keyword} characters.`);
  if ((metadata.landing?.url.length ?? 0) > DETAIL_TEXT.link) throw createError("VALIDATION_ERROR", `Keep the official page's address to ${DETAIL_TEXT.link} characters.`);
  if ((metadata.citations?.length ?? 0) > DETAIL_CAPS.references) throw createError("VALIDATION_ERROR", `A report holds at most ${DETAIL_CAPS.references.toLocaleString("en")} references.`);
  if (metadata.citations?.some((c) => c.text.length > DETAIL_TEXT.citation)) throw createError("VALIDATION_ERROR", `Keep each reference to ${DETAIL_TEXT.citation.toLocaleString("en")} characters.`);
  if (metadata.citations?.some((c) => !c.text.trim() && !c.doi)) throw createError("VALIDATION_ERROR", "A reference needs its words or its DOI.");
  const notDoi = metadata.citations?.find((c) => c.doi !== undefined && !doiIn(c.doi));
  if (notDoi) throw createError("VALIDATION_ERROR", `"${notDoi.doi}" isn't a DOI. One looks like 10.1234/abcd.`);
  // Its supplements: as many of its own as Zenodo keeps for it, each within its words, together within one Zenodo record.
  const own = liveSupplements(metadata);
  if (own.length > SUPPLEMENTS_MAX) throw createError("VALIDATION_ERROR", `A report carries at most ${SUPPLEMENTS_MAX} supplements.`);
  if ((metadata.supplements?.length ?? 0) > SUPPLEMENTS_KEPT_MAX) throw createError("VALIDATION_ERROR", "This report has had too many supplements to keep another.");
  if (new Set(metadata.supplements?.map((supplement) => supplement.id)).size !== (metadata.supplements?.length ?? 0)) throw createError("VALIDATION_ERROR", "Two supplements share one id.");
  if (own.some((supplement) => supplement.title.length > DETAIL_TEXT.title || supplement.description.length > DETAIL_TEXT.supplement || (supplement.url?.length ?? 0) > DETAIL_TEXT.link)) throw createError("VALIDATION_ERROR", `Keep a supplement's title to ${DETAIL_TEXT.title} characters and its description to ${DETAIL_TEXT.supplement.toLocaleString("en")}.`);
  const wrong = metadata.authors.find((author) => author.orcid && !isOrcid(author.orcid));
  if (wrong) throw createError("VALIDATION_ERROR", `${wrong.orcid} isn't an ORCID iD. One looks like 0000-0002-1825-0097.`);
  // Today as the calendar furthest ahead has it (UTC+14): a date past that is in the future everywhere.
  if (metadata.date > new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10)) throw createError("VALIDATION_ERROR", "A report can't be dated in the future.");
  // A year, a month or a day, as the PDF states it (dateParts). Crossref takes no year before 1400: a date it would
  // refuse is refused here, before anything goes live.
  const dated = metadata.date ? dateParts(metadata.date) : undefined;
  if (dated === null) throw createError("VALIDATION_ERROR", "Give the date as a year, a month or a whole date, such as 2026, 2026-10 or 2026-10-11.");
  if (dated && dated.year < EARLIEST_YEAR) throw createError("VALIDATION_ERROR", "A report can't be dated before 1400.");
  if (JSON.stringify(metadata).length > DETAILS_MAX_BYTES) throw createError("VALIDATION_ERROR", "These details are too long to save. Shorten the abstract or the lists.");
  return metadata;
}

const claimOf = (ctx: QueryCtx, file: FileRef) => ctx.db.query("reportFiles").withIndex("by_file", (q) => q.eq("file", file)).unique();

/** Deletes files that are a report's, with the rows that say so: one in R2 (convex/files), or in Convex storage from before. */
export async function forget(ctx: MutationCtx, ...files: Array<FileRef | undefined>) {
  for (const file of files) {
    if (!file) continue;
    const claim = await claimOf(ctx, file);
    if (claim) await ctx.db.delete("reportFiles", claim._id);
    const kept = ctx.db.normalizeId("storedFiles", file);
    if (kept) await dropFile(ctx, kept);
    const stored = inConvex(ctx, file);
    if (stored && (await ctx.db.system.get(stored))) await ctx.storage.delete(stored);
  }
}

/** A report's PDF as it is kept before its reading: the file, and what is known of it before it is read. */
type UnreadPdf = Pick<NonNullable<Doc<"reports">["pdf"]>, "file" | "name" | "bytes" | "by" | "bylineBy" | "stamped" | "original">;

/**
 * Reads a report's PDF again: `pdf`, as the caller keeps it, with what its reading found given up. Its text is let
 * go, its moment moves on so a reading under way for it saves nothing, it no longer returns to checks it left, and
 * its reading is booked. `patch` is the rest of what changes with it.
 */
export async function readPdfAgain(ctx: MutationCtx, report: Doc<"reports">, pdf: UnreadPdf, patch: Partial<Doc<"reports">> = {}) {
  await forget(ctx, report.pdf?.text);
  const at = Math.max(Date.now(), (report.pdf?.at ?? 0) + 1);
  const { file, name, bytes, by, bylineBy, stamped, original } = pdf;
  await touch(ctx, report, { ...patch, pdf: { file, name, bytes, at, by, ...(bylineBy && { bylineBy }), ...(stamped && { stamped }), ...(original && { original }) }, reopened: undefined });
  await ctx.scheduler.runAfter(0, internal.reports.reading.read, { reportId: report._id, at });
}

/** A new DOI or licence changes the line on the PDF. Always stamp from the original upload. */
export async function changeByline(ctx: MutationCtx, report: Doc<"reports">, patch: Partial<Doc<"reports">>) {
  const { pdf } = report;
  if (!pdf) return await touch(ctx, report, { ...patch, reopened: undefined });
  const original = pdf.stamped && pdf.original;
  if (original) await forget(ctx, pdf.file);
  await readPdfAgain(ctx, report, original ? { ...pdf, file: original, stamped: undefined, original: undefined } : pdf, patch);
}

/** Makes a file the report's, so it is kept: one in R2 is held by it; one in Convex storage, from before, is claimed. */
export async function keepFor(ctx: MutationCtx, reportId: Id<"reports">, file: FileRef) {
  const kept = ctx.db.normalizeId("storedFiles", file);
  if (kept) await holdFile(ctx, kept, reportHolder(reportId));
  else await ctx.db.insert("reportFiles", { file, reportId });
}

/** A removed report's reviewer decisions, and the emails about it, deleted a step. */
const REVIEWS_REMOVED = 100;

/** Deletes one step of a removed report's decisions and emails. Whether a full step went, so more may be left. */
async function sweepStep(ctx: MutationCtx, reportId: Id<"reports">) {
  const reviews = await ctx.db.query("reportReviews").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).take(REVIEWS_REMOVED);
  const emails = await ctx.db.query("reportEmails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).take(REVIEWS_REMOVED);
  for (const review of reviews) await ctx.db.delete("reportReviews", review._id);
  for (const email of emails) await ctx.db.delete("reportEmails", email._id);
  return reviews.length === REVIEWS_REMOVED || emails.length === REVIEWS_REMOVED;
}

/** The rest of a removed report's decisions and emails, a step at a time until none is left. */
export const sweep = internalMutation({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    if (await sweepStep(ctx, reportId)) await ctx.scheduler.runAfter(0, internal.reports.flow.sweep, { reportId });
    return null;
  },
});

/** Deletes a report with everything kept for it: its PDF and the one its author uploaded, the PDF's text, its cover, its details, what reviewers said of it and the emails about it. */
export async function removeReport(ctx: MutationCtx, report: Doc<"reports">) {
  await forget(ctx, report.pdf?.file, report.pdf?.original, report.pdf?.text, report.cover?.file);
  await dropUnlisted(ctx, report._id);
  // Only a deleted workspace's report has any: one its author can discard was never declined or approved.
  // The first step of its reviewers' decisions and its emails goes with it; a report its author kept sending for
  // review can have more than one step's worth, and the rest follow in steps of their own.
  if (await sweepStep(ctx, report._id)) await ctx.scheduler.runAfter(0, internal.reports.flow.sweep, { reportId: report._id });
  await ctx.db.delete("reportDetails", (await detailsOf(ctx, report._id))._id);
  await ctx.db.delete("reports", report._id);
}



/** How many more reports the workspace may start at `now`, which the page gives so this query doesn't read the clock. */
export const startsAction = defineUserQuery({
  path: "reports/flow:starts",
  description:
    "How many more reports the workspace may start today on Openscholar: its plan's daily limit (`perDay`), how many are left (`left`), both null when its plan sets none, and whether the workspace is a person's own or an organization's. " +
    "`balance` is what the workspace's publication balance holds in US dollars, which pays for a report before a card does, or null for no limit, and `parts` is that balance by part: what refills (by the day, week, month...) with when it is next back to full, and what stays until it is used. `credit` is the credit on the workspace's Stripe customer in US dollars, which Stripe takes what a card would pay from first. What a report costs is in `reports/settings:forAuthors`. `now` is the current time in milliseconds since 1970. `untouched` is the key of a report the person signed for here and never uploaded a PDF to. A report is started, signed and published on the Publish page, never here.",
  args: { now: v.number() },
  returns: v.object({
    kind: v.union(v.literal("personal"), v.literal("organization")),
    perDay: v.union(v.number(), v.null()),
    left: v.union(v.number(), v.null()),
    /** A starting choice only. The person must agree again for each report. */
    lastLicence: v.optional(licenceValidator),
    /** A reservation the person can continue even when today's starts are used up. */
    untouched: v.optional(v.string()),
    /** What that report reserved, as the texts call it: a DOCiD where it gets no DOI. */
    untouchedId: v.optional(v.union(v.literal("doi"), v.literal("docid"))),
    /** What the workspace's publication balance holds, in US dollars, as last read from Autumn; null for no limit. */
    balance: v.union(v.number(), v.null()),
    /** That balance by part: what refills, by when, and what stays until used. */
    parts: balancePartsValidator,
    /** Credit on the workspace's Stripe customer, in US dollars, which Stripe takes a charge from before the card. */
    credit: v.number(),
    /** A card is saved, which Stripe charges after the credit; without one a charge is paid on Stripe's page, which doesn't use the credit. */
    cardSaved: v.boolean(),
    /** The currency of the workspace's Stripe customer when it isn't US dollars: nothing priced in dollars can be bought there. */
    currency: v.union(v.string(), v.null()),
  }),
  run: async (ctx, { userId, workspaceId }, { now }) => {
    const { untouched, lastLicence } = await recentOf(ctx, workspaceId, userId);
    return { ...(await startsLeft(ctx, workspaceId, now)), ...(lastLicence && { lastLicence }), ...(untouched && { untouched: untouched.key, untouchedId: identifierName(untouched.registration) }), ...fundsOf(await readAccount(ctx, workspaceId)) };
  },
});
export const starts = userQuery(startsAction);
export const startsForAssistant = assistantQuery(startsAction);

function canSignAgain(report: Doc<"reports">) {
  return report.activatedAt === undefined && report.status !== "live" && !report.publishing && !report.run &&
    !report.doiUnder && !!printedOf(report) && (!report.pdf?.stamped || !!report.pdf.original);
}

/**
 * Signs the agreement, which starts a report of the workspace's and reserves its DOI. Each signing starts one, and a
 * workspace may start only so many a day. `version` is the agreement the person read: one changed since is read
 * again before it's signed. Answers the new report's key.
 */
export const { browser: sign, delegated: signForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:sign",
    description:
      "Signs the publishing agreement, which starts a report in the workspace and reserves its DOI. Returns the report's key. It is the author's legal signature: sign only when they have read the agreement (reports/settings:forAuthors) and told you to. A workspace starts only so many reports a day. " +
      "`name` is the signer's own name. `onBehalfOfAll` says they sign for every author. `version` is the agreement they read; one changed since is refused, to be read again. " +
      "`licence` is one of the named Creative Commons licences, or the author's own as { name, url, open }, where `open` says whether it lets anyone read and share the report. It sets the price tier and who may get the PDF. " +
      "`fileAccess` is who may get the PDF: { mode: \"open\" } anyone, on Openscholar, Zenodo and every community; \"private\" only the people who may change the report; \"embargo\" nobody until `until` (YYYY-MM-DD, UTC), then anyone; \"readers\" Openscholar's readers only. A licence that lets anyone share the report takes open, private or embargo; one that doesn't takes readers or private. The report, its details and its DOI stay public whichever it is. " +
      "`services` are the optional identifier services the author picks, of those forAuthors offers; each adds its price. `archive` is whose Zenodo account keeps the copy: \"openscholar\", or \"own\" for the signer's connected account. `payWith` and `voucher` are how it will be paid, which reports/flow:choosePayment changes later. " +
      "A report the person signed for and gave no PDF yet is their untouched one, which reports/flow:starts gives as `untouched`. With one, signing returns that same report, and is refused if its licence differs; to start another beside it, give its key as `newAfter`. With none, leave `newAfter` out: a report that has its PDF is never the one to name. `revise` signs again for a report whose `canSignAgain` is true in reports/flow:get, by its key and `updatedAt`, and only with `onBehalfOfAll`.",
    outsideEffect: true,
  },
  args: { newAfter: v.optional(v.union(v.string(), v.null())), revise: v.optional(v.object({ key: v.string(), updatedAt: v.number() })), name: v.string(), onBehalfOfAll: v.boolean(), version: v.number(), /** The licence the report is published under. */ licence: licenceValidator, /** A promotion code applied to the licence's price, kept for the activation. */ voucher: v.optional(voucherValidator), /** What pays for it, as chosen with the licence. */ payWith: v.optional(payWithValidator), /** Who may get its PDF, as its licence allows (`fileAccessOf`). */ fileAccess: v.optional(fileAccessValidator), /** Where its copy is archived: Openscholar's Zenodo account, or the signer's own, connected. */ archive: v.optional(v.union(v.literal("openscholar"), v.literal("own"))), /** The services it gets of those the series lets authors pick (lib/reports/identifiers.ts). */ services: v.optional(v.array(serviceIdValidator)) },
  returns: v.string(),
  handler: async (ctx, actor, { newAfter, revise, name, onBehalfOfAll, version, licence: chosen, voucher: applied, payWith, fileAccess: asked, archive, services = [] }) => {
    const { userId, workspaceId } = actor;
    await refuseApps(ctx);
    await settingsRow(ctx);
    // The workspace's own settings where it has some, the series' for the rest.
    const settings = await reportSettings(ctx, workspaceId);
    if (!settings.enabled || !canRegister(settings.publication, settings.identifiers)) throw createError("FEATURE_DISABLED", "Publishing is off for now.");
    await refuseClosed(ctx, settings.intake, limitsOf(settings, workspaceId));
    if (version !== settings.agreement.version) throw createError("CONFLICT", "The agreement changed while you were reading it. Read the new one, then sign.");
    const signer = name.trim();
    if (!signer) throw createError("VALIDATION_ERROR", "Type your name to sign.");
    if (signer.length > SIGNER_NAME_MAX) throw createError("VALIDATION_ERROR", `Keep your name to ${SIGNER_NAME_MAX} characters.`);
    if (typeof chosen !== "string" && chosen.open === undefined) throw createError("VALIDATION_ERROR", "Say whether your licence lets anyone share the report.");
    const licence = typeof chosen === "string" ? chosen : ownLicence(chosen.name, chosen.url, chosen.open);
    if (!licence) throw createError("VALIDATION_ERROR", "Give your licence a name in Latin letters and the web address of its text.");
    const fileAccess = fileAccessOf(licence, keptFileAccess(asked));
    const ownArchive = archive === "own";
    const { voucher, voucherOff } = keptVoucher(applied);
    // An agreement that names its own licence binds the author to it: the choice is only the agreement's to offer.
    if (licence !== DEFAULT_LICENCE && !choosesLicence(settings.agreement.text)) throw createError("CONFLICT", `This agreement publishes under ${DEFAULT_LICENCE} only.`);
    const series = { seriesName: settings.series.name, publisher: settings.series.publisher, bylineOff: settings.series.bylineOff || undefined, ownSeries: settings.own.includes("series") || undefined };
    if (revise) {
      const report = await changing(ctx, actor, revise.key);
      if (report.ownerId !== userId) throw createError("FORBIDDEN", "Only the original signer can sign again.");
      if (report.updatedAt !== revise.updatedAt || !canSignAgain(report) || !onBehalfOfAll) throw createError("CONFLICT", MOVED_ON);
      if (await paymentOf(ctx, report._id)) throw createError("CONFLICT", PAYING);
      const details = await detailsOf(ctx, report._id);
      await ctx.db.patch("reportDetails", details._id, {
        ...(details.metadata && { metadata: { ...details.metadata, licence } }),
        results: undefined, running: undefined, reviewRequest: undefined,
      });
      await changeByline(ctx, report, {
        licence, ...keptAccess(fileAccess), agreementVersion: version, signedAt: changedAt(report), signedBy: { name: signer, onBehalfOfAll },
        byline: bylineOf(settings.series, printedOf(report)!.url, licence),
        ...series,
        feeOff: costOf({ licence, registration: report.registration }, settings) === 0 || undefined,
        step: report.pdf ? "upload" : "doi", status: "draft", checksVersion: undefined, approved: undefined,
        flagged: undefined, asked: undefined, run: undefined,
      });
      return report.key;
    }
    const { zenodo } = settings.publication;
    // The services the report gets: the series' own, and those the author picked, as its rule allows.
    const identifiers = withAccounts(settings.identifiers, settings.publication);
    const picked = problemOfPick(identifiers, services);
    // The identifier its byline prints: its Crossref DOI, or its DOCiD, which is then minted now (below).
    const cited = citedOf(identifiers, picked) === "docid" ? ("docid" as const) : ("crossref" as const);
    const route = { ...routeOf(identifiers, picked, ownArchive), cited };
    // An own Zenodo account keeps a copy under the report's Crossref DOI (#1237): without one there is nothing to keep it under.
    if (ownArchive && !route.crossref) throw createError("VALIDATION_ERROR", "Your own Zenodo account keeps a copy under the report's Crossref DOI. Pick Crossref, or keep the copy in Openscholar's archive.");
    // Their own Zenodo account must be connected, and still accepted, to archive in it: never Openscholar's instead.
    if (ownArchive) {
      const connection = await ctx.db.query("zenodoConnections").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
      if (!connection || connection.broken) throw createError("CONFLICT", "Connect your Zenodo account to archive the report there, or choose Openscholar's archive.");
    }
    // How it registers, fixed by this signing, for a new report and for a draft signed again alike. A copy in their
    // own Zenodo account is always made under the report's Crossref DOI.
    const registration = { ...route, policy: ownArchive ? ("reuse-crossref" as const) : zenodo.defaultIdentifierPolicy };
    const mintNow = route.docid && identifiers.docidAtSigning;
    // What its DOI is under. Where they're numbered, its number is reserved once Crossref has been read (./numbering.ts).
    const under = route.crossref ? doisUnder(settings.publication, settings.series)! : null;
    const numbered = under !== null && numberedUnder(settings.publication, settings.series) !== null;
    // The line its PDF carries: with its DOI, or with its DOCiD once DOCiD has given it (registration.ts `mintedAtSigning`).
    const bylineFor = (doi: string, handle?: string) => bylineOf(settings.series, cited === "crossref" ? (doi ? `https://doi.org/${doi}` : PENDING_DOI) : handle ? `https://hdl.handle.net/${handle}` : PENDING_DOCID, licence);
    // What it keeps of the settings it is signed under: its series and publisher, whether a byline is asked for, and
    // the registrar accounts it registers with.
    const signedUnder = { ...series, feeOff: costOf({ licence, registration: route }, settings) === 0 || undefined, accountsId: await accountsFor(ctx, workspaceId, settings) };
    // Only create alongside the reservation shown to the signer. A replay or a second tab
    // cannot overwrite an earlier agreement or silently consume another daily start.
    const { untouched } = await recentOf(ctx, workspaceId, userId);
    if (newAfter === undefined && untouched) {
      if (JSON.stringify(licenceOf(untouched)) !== JSON.stringify(licence)) throw createError("CONFLICT", MOVED_ON);
      return untouched.key;
    }
    if ((newAfter ?? null) !== (untouched?.key ?? null)) throw createError("CONFLICT", MOVED_ON);
    // The list and its counts read a workspace's reports up to MAX_WORKSPACE_REPORTS, so a workspace holds no more than that.
    if ((await newest(ctx, workspaceId)).length >= MAX_WORKSPACE_REPORTS) throw createError("VALIDATION_ERROR", `A workspace holds at most ${MAX_WORKSPACE_REPORTS.toLocaleString("en")} reports. Discard a draft, or write to us to raise it.`);
    // Counted where it can't be undone: a report discarded later still used one of the day's starts.
    await countStart(ctx, workspaceId);
    const counter = await ctx.db.query("reportKeys").first();
    const next = counter?.next ?? 1;
    if (counter) await ctx.db.patch("reportKeys", counter._id, { next: next + 1 });
    else await ctx.db.insert("reportKeys", { next: next + 1 });
    const key = keyOf(next);
    const now = Date.now();
    // Signing reserves its Crossref DOI when it gets one; a report that only gets a DOCiD has none.
    const doi = under && !numbered ? keyedDoi(under, key) : "";
    const reportId = await ctx.db.insert("reports", {
      key,
      workspaceId,
      ownerId: userId,
      // Signing reserves the DOI: it's the report's from now on, and goes live when the report is activated. How
      // the report registers is fixed with it, and so is the line its PDF carries.
      doi,
      ...(numbered && { doiUnder: under }),
      byline: bylineFor(doi),
      ...signedUnder,
      licence,
      ...keptAccess(fileAccess),
      ...(voucher && { voucher, voucherOff }),
      ...(payWith && { payWith }),
      registration,
      ...(ownArchive && { archiveOwnerId: userId }),
      step: "doi",
      status: "draft",
      signedBy: { name: signer, onBehalfOfAll },
      signedAt: now,
      agreementVersion: version,
      deposit: "none",
      archive: "none",
      updatedAt: now,
    });
    await ctx.db.insert("reportDetails", { reportId });
    await captureForLater(ctx, { userId, workspaceId, viaConnection: actor.delegated }, "report_started", { item_id: reportId, crossref: registration.crossref, zenodo: registration.zenodo, docid: registration.docid === true });
    if (numbered) await ctx.scheduler.runAfter(0, internal.reports.numbering.reserve, { reportId });
    if (mintNow) await ctx.scheduler.runAfter(0, internal.reports.registrar.mintAtSigning, { reportId });
    return key;
  },
});

/** The optional services an author picked, refused with what to change when the series' rule doesn't allow them. */
function problemOfPick(identifiers: Identifiers, services: ServiceId[]) {
  const picked = [...new Set(services)].filter((id) => identifiers.services[id].mode === "optional");
  const problem = pickProblem(identifiers, picked);
  if (problem === "tooFew") throw createError("VALIDATION_ERROR", identifiers.choose.max === 1 ? "Pick one of the identifiers." : `Pick at least ${identifiers.choose.min} of the identifiers.`);
  if (problem === "tooMany") throw createError("VALIDATION_ERROR", identifiers.choose.max === 1 ? "Pick only one of the identifiers." : `Pick at most ${identifiers.choose.max} of the identifiers.`);
  if (problem === "nothingPrinted") throw createError("VALIDATION_ERROR", "Pick an identifier that can be printed on the report.");
  return picked;
}

/** Asks again for the identifier a report was left without at signing: its numbered DOI, or the DOCiD its byline prints. */
export const { browser: mintAgain, delegated: mintAgainForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:mintAgain",
    description:
      "Asks again for an identifier a report was left without when it was signed: its numbered DOI, or the DOCiD its byline prints. For a report whose first try failed. Changes nothing for one that has both.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    const docid = report.registration.docid && !report.registrations?.docid?.handle;
    if (!report.doiUnder && !docid) return null;
    await ctx.db.patch("reports", report._id, { ...(docid && { registrationError: undefined }), doiError: undefined });
    if (report.doiUnder) await ctx.scheduler.runAfter(0, internal.reports.numbering.reserve, { reportId: report._id });
    if (docid) await ctx.scheduler.runAfter(0, internal.reports.registrar.mintAtSigning, { reportId: report._id });
    return null;
  },
});

/** A file access as it may be kept: an embargo to a day that exists, after today; null for one that can't be. */
function keptFileAccess(asked: FileAccess | undefined): FileAccess | null {
  if (!asked) return null;
  if (asked.mode !== "embargo") return asked;
  if (!isCalendarDay(asked.until) || asked.until <= utcDay()) throw createError("VALIDATION_ERROR", "Choose a day after today for the file to open.");
  return asked;
}

/**
 * Who may get a report's PDF, changed by anyone who may change the report, as its licence allows. A live report's
 * registrars take the change (Zenodo restricts or opens the file), and its page, search and saved copies follow.
 */
export const { browser: setFileAccess, delegated: setFileAccessForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:setFileAccess",
    description:
      "Changes who may get a report's PDF, for anyone who may change the report, as its licence allows. " +
      "`fileAccess` is who may get the PDF: { mode: \"open\" } anyone, on Openscholar, Zenodo and every community; \"private\" only the people who may change the report; \"embargo\" nobody until `until` (YYYY-MM-DD, UTC), then anyone; \"readers\" Openscholar's readers only. A licence that lets anyone share the report takes open, private or embargo; one that doesn't takes readers or private. The report, its details and its DOI stay public whichever it is. " +
      "On a live report the change goes out at once: Zenodo restricts or opens the file, and its page, search and saved copies follow.",
    outsideEffect: true,
  },
  args: { key: v.string(), fileAccess: fileAccessValidator },
  returns: v.null(),
  handler: async (ctx, actor, { key, fileAccess }) => {
    await refuseApps(ctx);
    await changeFileAccess(ctx, await changing(ctx, actor, key), fileAccess);
    return null;
  },
});

/** Keeps who may get a report's PDF, as its licence allows, and sends a live report to its registrars again. */
export async function changeFileAccess(ctx: MutationCtx, report: Doc<"reports">, asked: FileAccess) {
  const fileAccess = fileAccessOf(licenceOf(report), keptFileAccess(asked));
  const before = fileAccessOf(licenceOf(report), report.fileAccess);
  if (JSON.stringify(fileAccess) === JSON.stringify(before)) return;
  // Before it goes live nobody has had the file, so any choice stands; once it is live, the file only ever opens.
  if (report.activatedAt !== undefined && !opensFurther(before, fileAccess)) throw createError("CONFLICT", "Once readers can have a report's file it stays theirs: its access can only open further, never close.");
  await ctx.db.patch("reports", report._id, { ...keptAccess(fileAccess), updatedAt: changedAt(report) });
  // A file readers can no longer have is stored again, so the addresses it was read by stop working (./files.ts).
  if (fileHidden(fileAccess) && !fileHidden(fileAccessOf(licenceOf(report), report.fileAccess))) await ctx.scheduler.runAfter(0, internal.reports.files.rotate, { reportId: report._id });
  if (report.status === "live") await register(ctx, report);
}

/** The author's corrections, kept as they make them, so leaving the details step loses nothing. A title being
 * retyped is kept empty; the checks are what need one. */
export const { browser: saveDetails, delegated: saveDetailsForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:saveDetails",
    description:
      "Saves corrections to the details read from a report's PDF (title, authors, abstract, dates, references and the rest), while its details are open. `changes` holds only the fields to change; the rest stay as they are. `pdfAt` is `pdf.at` from reports/flow:get: details typed over another PDF's are dropped. " +
      "Answers whether it saved: false, with nothing changed, once the checks have started or the PDF was replaced, when the report is to be read again. One at its checks, or past them and not yet live, opens its details again with reports/flow:goTo. " +
      "A title may be saved empty; the checks are what need one. The PDF itself is never changed by this: what it prints stays as it was uploaded. " +
      LISTED_DETAILS,
  },
  args: {
    key: v.string(),
    /** The fields this form changed. The rest stay as they are, so a field another tab saved meanwhile isn't written over. */
    changes: metadataValidator.partial(),
    /** The PDF the details were read from, by when it was uploaded. */
    pdfAt: v.number(),
  },
  /** Whether it saved: a page's save that arrives too late is dropped without a word, and a connection is told. */
  returns: v.boolean(),
  handler: async (ctx, actor, { key, changes, pdfAt }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    // Until the checks start: a save that arrives after them changes nothing, while one that arrives just after its
    // author stepped back to the PDF or the DOI is still theirs to keep. Nor does one typed over another PDF's details
    // change anything, as a tab left open across a new upload would send.
    if (report.step === "done" || report.run || report.pdf?.at !== pdfAt) return false;
    const details = await detailsOf(ctx, report._id);
    if (!details.metadata) return false;
    const metadata = await takeSupplements(ctx, report, actor.userId, keptDetails(withFoundDois({ ...details.metadata, ...changes }, details.metadata), licenceOf(report)));
    await ctx.db.patch("reportDetails", details._id, { metadata });
    await dropUnlisted(ctx, report._id, metadata);
    // Changed, its checks run again before it goes on.
    await touch(ctx, report, { title: metadata.title.trim() || undefined, reopened: undefined });
    return true;
  },
});

/**
 * Where a report's DOI leads, picked on its DOI step: its details' own once they are read (./readingState.ts), and
 * until then the report's. Checked like the rest of its details when its checks run (`requireLanding`): an address is
 * kept as it is typed here.
 */
export const { browser: chooseLanding, delegated: chooseLandingForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:chooseLanding",
    description:
      "Sets where a report's DOI leads, of the places reports/settings:forAuthors allows in `landing`. `place` \"page\": its page on Openscholar. \"notice\": that page, with a banner that moves the reader on to the official page. \"official\": the official page itself. `url` is the official page's address, which \"notice\" and \"official\" need. " +
      "Open until its checks start; after that it changes with the rest of its details. A report already checked runs its checks again once this changes.",
  },
  args: { key: v.string(), landing: landingValidator },
  returns: v.null(),
  handler: async (ctx, actor, { key, landing }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    if (report.step === "done" || report.run) throw createError("CONFLICT", "This report's checks have started: change where its DOI leads in its details.");
    if (landing.url.length > DETAIL_TEXT.link) throw createError("VALIDATION_ERROR", `Keep the official page's address to ${DETAIL_TEXT.link} characters.`);
    const details = await detailsOf(ctx, report._id);
    if (details.metadata) await ctx.db.patch("reportDetails", details._id, { metadata: { ...details.metadata, landing } });
    // Changed, its checks run again before it goes on, as a change to any other detail: one reopened from its checks
    // can't go back to the results they gave before.
    await touch(ctx, report, { landing, ...(details.metadata && { reopened: undefined }) });
    return null;
  },
});

/** Gives up a report that never went live and no reviewer approved: it, its PDF and its reserved DOI are gone. The
 * day's start it used stays used. */
export const { browser: discard, delegated: discardForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:discard",
    description:
      "Gives up a report that isn't approved or live: the report, its PDF and supplements and its reserved DOI are gone for good, and the DOI is never used again. The start it took from the workspace's day stays taken. Refused for a report a reviewer approved or that is live. A draft someone still means to finish is theirs to keep: discard only the one you were asked to.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    if (!canDiscard(report)) throw createError("CONFLICT", "Only a report that isn't approved or live can be discarded.");
    await removeReport(ctx, report);
    await captureForLater(ctx, { ...actor, workspaceId: report.workspaceId, viaConnection: actor.delegated }, "report_discarded", { item_id: report._id, had_pdf: Boolean(report.pdf) });
    return null;
  },
});

/**
 * Back to a step already done, or on from the DOI to the upload. A report past its checks goes back too until it is
 * live, unless its payment is going through. One that failed them, or a reviewer declined, goes back to be fixed. One
 * ready to activate or waiting for a reviewer (or for one its author asked for) is `reopened`: with nothing changed it goes back to its checks as they
 * were (`backToChecks`), and anything changed runs them again.
 */
export const { browser: goTo, delegated: goToForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:goTo",
    description:
      "Takes a report back to a step already done (\"doi\", \"upload\" or \"details\"), or on from the DOI to the upload. One that failed its checks, or that a reviewer declined before it was ever live, goes back to be fixed. One ready to activate or waiting for a reviewer goes back too: with nothing changed, reports/flow:backToChecks returns it to its checks as they were; any change runs them again. " +
      "Refused for a live report, which changes through its corrections (reports/flow:typeChanges), and while a payment for it is under way: reports/activation:terms says whether one is and where the person pays it, and reports/activation:cancelPayment gives up one still unpaid, which opens the report again. \"details\" opens only once the PDF has been read.",
  },
  args: { key: v.string(), step: v.union(v.literal("doi"), v.literal("upload"), v.literal("details")) },
  returns: v.null(),
  handler: async (ctx, actor, { key, step }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    const checked = report.step === "done";
    // One taken down after going live stays down; one live changes through its corrections.
    const stage = checked ? stageOf(report, await humanReviewOf(ctx, report.workspaceId)) : null;
    if (checked && !(stage === "failed" || stage === "ready" || stage === "review" || (stage === "declined" && report.activatedAt === undefined))) throw createError("CONFLICT", MOVED_ON);
    // A payment under way is for the report as it stands.
    if (checked && (await paymentOf(ctx, report._id))) throw createError("CONFLICT", PAYING);
    const details = step === "details" ? await detailsOf(ctx, report._id) : null;
    // Its details wait for its PDF to be read: the checks read that PDF's text.
    if (step === "details" && (!details?.metadata || report.pdf?.pages === undefined)) throw createError("CONFLICT", "That step isn't open for this report yet.");
    // So is one that failed them with its author asking for a reviewer: its request stands until something changes.
    const waiting = stage !== null && waitsOnSomeone(stage, report.asked);
    await touch(ctx, report, { step, ...(checked && waiting && { reopened: true }) });
    return null;
  },
});

const PAYING = "Its payment is going through, so it can't change now. If the bank refuses it, the report opens again.";
/** How long a charge stays under way: its hold at Autumn lasts as long (activation.ts `HOLD_MS`). One older was left by an action that died. */
const CHARGING_MS = 5 * 60_000;
/**
 * Its payment going through: an activation of the report waits on the bank (`until` null), or is being charged now,
 * until `until` at the latest. A query's answer isn't drawn again as time passes, so the page itself waits for `until`.
 */
export const paymentOf = async (ctx: QueryCtx, reportId: Id<"reports">) => {
  const paying = await ctx.db
    .query("reportActivations")
    .withIndex("by_reportId", (q) => q.eq("reportId", reportId))
    .filter((q) => q.or(q.eq(q.field("state"), "pending"), q.and(q.eq(q.field("state"), "charging"), q.gt(q.field("at"), Date.now() - CHARGING_MS))))
    .first();
  return paying ? { until: paying.state === "charging" ? paying.at + CHARGING_MS : null } : null;
};

/**
 * How the report is paid for, until it is live: from the balance or by card, and with which promotion code. Chosen
 * with the licence when it is signed, and open to change wherever its bill shows. `voucher` null takes the code off;
 * its `off` is the share Autumn quoted for it (`activation.quoteCode`), kept to show the bill, never to charge by.
 * Not a change to the report itself: its place in the list and its forms are left as they are.
 */
export const { browser: choosePayment, delegated: choosePaymentForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:choosePayment",
    description:
      "Sets how a report is paid for, until it is live. `payWith` \"balance\": the workspace's publication balance pays what it can and a card buys the rest. \"card\": a card pays the whole price and the balance is left alone. `voucher` is a promotion code with the share it takes off, `off`, as reports/activation:quoteCode quoted it; null takes the code off. " +
      "Nothing is charged here: reports/activation:activate does that.",
  },
  args: { key: v.string(), payWith: v.optional(payWithValidator), voucher: v.optional(v.union(voucherValidator, v.null())) },
  returns: v.null(),
  handler: async (ctx, actor, { key, payWith, voucher }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    if (report.status === "live") throw createError("CONFLICT", MOVED_ON);
    await ctx.db.patch("reports", report._id, { ...(payWith && { payWith }), ...(voucher !== undefined && keptVoucher(voucher)) });
    return null;
  },
});

/** Back to the checks a report left with nothing changed (`reopened`): as they were, approval and all, without running them again. */
export const { browser: backToChecks, delegated: backToChecksForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:backToChecks",
    description:
      "Returns a report to its checks as they were, approval and all, without running them again, after reports/flow:goTo took it back and nothing was changed. Refused once anything changed: its checks then have to run again.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    if (!report.reopened || report.step === "done" || report.run) throw createError("CONFLICT", MOVED_ON);
    await touch(ctx, report, { step: "done", reopened: undefined });
    return null;
  },
});

/**
 * Reads the report's details again, from the PDF that replaced another: the ones it kept were read from the PDF
 * before, which may have been the wrong file. What was typed over them goes with them, as the author asked.
 */
export const { browser: readAgain, delegated: readAgainForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:readAgain",
    description:
      "Reads a report's details afresh from the PDF that replaced another. A replacement keeps the details read from the first PDF, which may have been the wrong file; this drops them, with what was typed over them and the supplements listed, and reads the new PDF's. Only while its details are open and its PDF is one that kept another's details (`pdf.kept`).",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    if (report.step !== "details" || report.run || !report.pdf?.kept) throw createError("CONFLICT", MOVED_ON);
    await ctx.db.patch("reportDetails", (await detailsOf(ctx, report._id))._id, { metadata: undefined });
    // Its supplements are details too, and go with them.
    await dropUnlisted(ctx, report._id);
    // Back to a PDF just attached, its reading to come: the reading stores its text afresh. It counts as attached now,
    // so a Details form left open in another tab on the kept details is refused when it saves or asks for the checks.
    const { by: _before, ...pdf } = report.pdf;
    await readPdfAgain(ctx, report, { ...pdf, ...sentBy(actor) }, { step: "upload" });
    return null;
  },
});

/**
 * The author has Openscholar add the byline to the PDF already uploaded, which lacks it: the PDF is read again, and
 * that reading adds the page (./reading.ts). The report's details stay as they are.
 */
export const { browser: addByline, delegated: addBylineForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:addByline",
    description:
      "Has Openscholar add the byline to a PDF already uploaded that lacks it (`pdf.lacksByline` in reports/flow:get): the PDF is read again and a last page with the byline is added. The report's details stay as they are. `pdf.bylineTrouble` then says if the page couldn't be added: \"protected\" or \"damaged\", for a PDF the author has to fix and upload again. " +
      "Only before the details step, and only where the series asks for a byline.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    // Asked from the upload, which an author who went back to the DOI's page reaches again without the report moving.
    if ((report.step !== "upload" && report.step !== "doi") || !report.pdf?.lacksByline || report.bylineOff) throw createError("CONFLICT", MOVED_ON);
    const { file, name, bytes } = report.pdf;
    await readPdfAgain(ctx, report, { file, name, bytes, ...sentBy(actor), bylineBy: "added" }, { step: "upload" });
    return null;
  },
});

/**
 * Whether the report takes a PDF now, asked before the browser sends one (lib/files/upload.ts), so a refusal comes
 * before the upload and not after it.
 */
export const { browser: startUpload, delegated: startUploadForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:startUpload",
    description:
      "Says whether a report takes a PDF now, before one is sent, so a refusal comes before the upload and not after: refused once its checks are done, and while its DOI is still being reserved. Returns null when it takes one. Changes nothing.",
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    if (report.step === "done") throw createError("CONFLICT", MOVED_ON);
    if (report.doiUnder) throw createError("CONFLICT", DOI_WAITS);
    return null;
  },
});

/**
 * The PDF the browser just uploaded becomes the report's, with the picture it drew of its first page, and its text
 * and details are read next (./reading.ts).
 * A PDF that replaces another keeps the report's details as its author left them: only its text and pages are read
 * anew, for the checks. A file that can't be this report's is deleted, and why is the answer: a throw would keep the file.
 */
export const { browser: attachPdf, delegated: attachPdfForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:attachPdf",
    description:
      "Gives a report its PDF, by the file ID an upload returned (files/uploads:start, purpose \"report-pdf\"), and has it read: its title, authors, abstract, references and the rest are taken from it and offered as the report's details, which reports/flow:get then shows. Reading takes a little while: read the report until `pdf.pages` is there, or `pdf.trouble` says why it couldn't be read (\"unopened\", \"textless\", \"unread\"). " +
      "A PDF that replaces another keeps the details as their author left them; only its text and pages are read again, for the checks. reports/flow:readAgain reads the details afresh. " +
      "`bylineBy` is who puts the byline on the PDF, the line reports/flow:get gives as `byline`. \"self\": the author printed it on the cover, word for word. \"added\": Openscholar adds a last page with it. Ask the author if you don't know. Left out, a PDF without the line is marked `pdf.lacksByline` and fails the byline check until reports/flow:addByline adds the page. " +
      "`name` is the file's name, ending in .pdf. The report's card shows a picture of the PDF's first page, which Openscholar draws itself while it reads the PDF: send none. `cover` and `coverShape` are for a browser that has drawn that picture already (an upload with purpose \"report-cover\", and its width over its height). " +
      "Returns null when it took the file. A file it can't take (not a PDF, empty, too large, or a report that has moved on) is deleted, and the answer is the reason, as text.",
  },
  args: { key: v.string(), file: v.id("storedFiles"), name: v.string(), cover: v.optional(v.id("storedFiles")), /** The cover's width over its height, as the browser drew it. */ coverShape: v.optional(v.number()), /** Who adds the byline, as the author chose at the upload. A page still open from before the choice sends none. */ bylineBy: v.optional(bylineByValidator) },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, actor, { key, file, name, cover, coverShape, bylineBy }) => {
    await refuseApps(ctx);
    const stored = await freshUpload(ctx, file, actor.userId, "report-pdf");
    const picture = cover ? await freshUpload(ctx, cover, actor.userId, "report-cover") : null;
    if (!stored) return "The upload didn't arrive. Upload the PDF again.";
    // From here both files are this upload's, so whatever isn't kept is deleted.
    const report = await byKey(ctx, key);
    const refused =
      !report || report.workspaceId !== actor.workspaceId ? "This report isn't one of this workspace's, or it was discarded."
      : !mayChange(actor, report) ? OWNERS_ONLY
      : report.step === "done" ? MOVED_ON
      : report.doiUnder ? DOI_WAITS
      : !/\.pdf$/i.test(name.trim()) ? "Choose a PDF."
      : stored.bytes === 0 ? "That file is empty. Choose the PDF again."
      : stored.bytes > REPORT_PDF_BYTES ? `A report's PDF is at most ${REPORT_PDF_MB} MB.`
      : null;
    if (refused || !report) {
      await forget(ctx, file, picture ? cover : undefined);
      return refused;
    }
    await forget(ctx, report.pdf?.file, report.pdf?.original, report.pdf?.text, report.cover?.file);
    // Later than the PDF it replaces, even within one millisecond: a reading of that one must never be taken for this one's.
    const at = Math.max(Date.now(), (report.pdf?.at ?? 0) + 1);
    // The picture of its first page, drawn by the browser that uploaded it. One that is too big or no picture is
    // dropped, and the report keeps its title page.
    const pictured = !!picture && picture.bytes <= COVER_MAX_BYTES && picture.contentType.startsWith("image/");
    if (picture && !pictured) await forget(ctx, cover);
    await holdFile(ctx, file, reportHolder(report._id));
    if (pictured) await holdFile(ctx, cover!, reportHolder(report._id));
    await ctx.db.patch("reportDetails", (await detailsOf(ctx, report._id))._id, { reviewRequest: undefined, running: undefined });
    await touch(ctx, report, { pdf: { file, name: name.trim().slice(-FILE_NAME_MAX), bytes: stored.bytes, at, ...sentBy(actor), ...(bylineBy && !report.bylineOff && { bylineBy }) }, cover: pictured ? { file: cover!, at, ...(coverShape !== undefined && isCoverShape(coverShape) && { shape: coverShape }) } : undefined, run: undefined, step: "upload", reopened: undefined, approved: undefined, asked: undefined });
    await captureForLater(ctx, { ...actor, workspaceId: report.workspaceId, viaConnection: actor.delegated }, "report_pdf_attached", { item_id: report._id, replaced: Boolean(report.pdf), with_cover: Boolean(pictured) });
    await ctx.scheduler.runAfter(0, internal.reports.reading.read, { reportId: report._id, at });
    return null;
  },
});

/**
 * The author of a report its checks failed asks a person to look, with what they think the checks got wrong. That
 * shows the words to a reviewer and nothing else: a reviewer can approve or decline any report, asked or not.
 */
export const { browser: requestReview, delegated: requestReviewForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:requestReview",
    description:
      "Asks a person to look at a report its checks failed, with the author's words on what the checks got wrong: a reviewer reads `comment` and may approve the report whatever its checks said. On a report already waiting for a reviewer it adds the note for them, once. " +
      "Refused for a report in any other state.",
    outsideEffect: true,
  },
  args: { key: v.string(), comment: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key, comment }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    // Asked of a report its checks failed and no one has approved since. One a check already sent to a reviewer takes a
    // note for them instead, once: what a check flagged often needs words the checks can't have, such as where it was
    // published before. Anything else has moved on.
    const stage = stageOf(report, await humanReviewOf(ctx, report.workspaceId));
    if (stage !== "failed" && stage !== "review") throw createError("CONFLICT", MOVED_ON);
    const details = await detailsOf(ctx, report._id);
    const request = { reviewRequest: { comment: comment.trim().slice(0, REVIEW_TEXT_MAX), at: Date.now() } };
    if (stage === "review") {
      if (!details.reviewRequest) await ctx.db.patch("reportDetails", details._id, request);
      return null;
    }
    if (report.asked) return null;
    await ctx.db.patch("reportDetails", details._id, request);
    await touch(ctx, report, { asked: true });
    await notify(ctx, report._id, "review-requested");
    await captureForLater(ctx, { ...actor, workspaceId: report.workspaceId, viaConnection: actor.delegated }, "report_review_requested", { item_id: report._id });
    return null;
  },
});

/** A live report of the workspace's with changes waiting, as the screen the change came from saw them: ones sent since, say from another tab, are never the ones discarded or asked about. */
async function waitingChanges(ctx: QueryCtx, actor: Actor, key: string, seenAt: number) {
  const report = await changing(ctx, actor, key);
  const details = await detailsOf(ctx, report._id);
  if (report.status !== "live" || !details.correction) throw createError("CONFLICT", "This report has no changes waiting any more.");
  if (details.correction.at !== seenAt) throw createError("CONFLICT", "You changed the details again since this page opened. It shows those changes now.");
  return { report, details, correction: details.correction };
}

/**
 * The author of changes a check refused asks a person to look, with what they think the check got wrong. The
 * changes then wait for a reviewer.
 */
export const { browser: requestChangesReview, delegated: requestChangesReviewForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:requestChangesReview",
    description:
      "Asks a person to look at corrections to a live report that a check refused, with the author's words on what it got wrong. The changes then wait for a reviewer. `seenAt` is the `at` of the waiting changes (`correction.at` in reports/flow:get), so a request made on changes replaced since is refused.",
    outsideEffect: true,
  },
  args: { key: v.string(), seenAt: v.number(), comment: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { key, seenAt, comment }) => {
    await refuseApps(ctx);
    const { report, details, correction } = await waitingChanges(ctx, actor, key, seenAt);
    if (report.changes === "declined") throw createError("CONFLICT", "A reviewer declined these changes. Their note is on the page now.");
    // Already with a reviewer: asking again tells no one anything new.
    if (report.changes === "review") return null;
    await ctx.db.patch("reportDetails", details._id, { correction: { ...correction, request: { comment: comment.trim().slice(0, REVIEW_TEXT_MAX), at: Date.now() } } });
    await touch(ctx, report, { changes: "review" });
    await notify(ctx, report._id, "changes-review-requested");
    return null;
  },
});

/**
 * Changes to a live report as their author types them, kept so that Back, a reload or another device loses none.
 * `since` is what the form was opened on: ones typed over a report that has changed since are not kept. Null
 * gives up what was typed, as Cancel does.
 */
export const { browser: typeChanges, delegated: typeChangesForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:typeChanges",
    description:
      "Keeps corrections to a live report as they are made, before they are checked: `changes` holds only the fields changed, over those already typed; null gives them all up. `since` is the version the corrections are begun on: `correction.at` from reports/flow:get where changes already wait, else `correctedAt`, else `activatedAt`. Ones typed over a report that changed since are not kept: read it again. " +
      "Nothing here reaches the public record. reports/checks:run checks the corrections, and they go live once they pass, or once a reviewer approves them.",
  },
  args: {
    key: v.string(),
    since: v.number(),
    /** The fields this form changed, kept over the changes already typed (another tab's too); null gives them all up. */
    changes: v.union(metadataValidator.partial(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, actor, { key, since, changes }) => {
    await refuseApps(ctx);
    const report = await changing(ctx, actor, key);
    const details = await detailsOf(ctx, report._id);
    // Nothing is kept for a report that isn't live, whose checks are reading other changes, or that changed since the form opened.
    if (report.status !== "live" || report.run || formVersion(report, details) !== since) return null;
    // What the form shows under its own changes (publish-flow.tsx): the changes typed so far, else those waiting, else the report.
    const typed = details.trying ?? details.correction?.metadata ?? details.metadata;
    if (changes && !typed) return null;
    const trying = changes && typed ? await takeSupplements(ctx, report, actor.userId, keptDetails({ ...typed, ...changes }, licenceOf(report))) : undefined;
    await ctx.db.patch("reportDetails", details._id, { trying });
    await dropUnlisted(ctx, report._id, details.metadata, details.correction?.metadata, trying);
    return null;
  },
});

/** The author gives up changes that haven't gone live. The report stays as it is. A run still reading them is given up with them. */
export const { browser: discardChanges, delegated: discardChangesForAccess } = sharedMutation({
  connection: {
    path: "reports/flow:discardChanges",
    description:
      "Gives up the changes waiting on a live report, which stays as it is: the corrections typed or sent for checking, a new PDF sent with them and supplements uploaded for them, and any check still reading them. `seenAt` is `correction.at` from reports/flow:get: changes made again since are refused, to be read first. Corrections not yet sent for checking are given up with reports/flow:typeChanges and null.",
  },
  args: { key: v.string(), seenAt: v.number() },
  returns: v.null(),
  handler: async (ctx, actor, { key, seenAt }) => {
    await refuseApps(ctx);
    const { report, details } = await waitingChanges(ctx, actor, key, seenAt);
    await ctx.db.patch("reportDetails", details._id, { correction: undefined, running: undefined, trying: undefined });
    // A new PDF sent with them goes too, and supplements uploaded for them.
    await dropUnlisted(ctx, report._id, details.metadata);
    await dropNextPdf(ctx, report);
    await touch(ctx, report, { changes: undefined, ...(report.run?.changes && { run: undefined }) });
    return null;
  },
});

const rowValidator = authorRowValidator;

async function row(ctx: QueryCtx, actor: Actor, report: Doc<"reports">, { humanReview, ...prices }: Pick<ReportSettings, "humanReview" | "prices" | "identifiers">, /** Reads the series a report was signed in (settings.ts `seriesReader`). */ signedIn: ReturnType<typeof seriesReader>): Promise<Infer<typeof rowValidator>> {
  const { key, step, status, approved, flagged, changes, note, registration, deposit, archive, registrations, updatedAt } = report;
  const stage = stageOf(report, humanReview);
  return {
    key, step, status, registration, deposit, archive, updatedAt,
    ...(registrations && { registrations }),
    stage,
    ...(stage === "failed" && report.asked && { asked: true }),
    ...(stage === "ready" && actor.role === "admin" && { activates: true }),
    ...(stage === "ready" && costOf(report, prices) === 0 && { free: true }),
    series: await signedIn(report),
    ...(approved && { approved }),
    ...(report.publishing && { publishing: true }),
    ...(flagged && { flagged }),
    ...(changes && { changes }),
    ...(note && { note }),
    ...((report.title ?? report.pdf?.name) && { title: report.title ?? report.pdf?.name }),
    withdrawn: report.withdrawnAt !== undefined,
    signer: report.signedBy.name,
    // A picture of the PDF's first page: for those who may have the PDF, as the PDF's address is.
    ...(await (async () => {
      const seen = report.cover && (mayChange(actor, report) || readersGetFile(report));
      return { coverUrl: seen ? (fileOut(report) ? await fileAddress(ctx, report.cover!.file, openFilePath(report.key, "cover", report.cover!.at)) : keptFileAddress(report.key, "cover", report.cover!.at)) : null, ...(seen && report.cover!.shape && { coverShape: report.cover!.shape }) };
    })()),
    mine: mayChange(actor, report),
  };
}

// ponytail: a workspace's list and its counts read all its reports, which is what lets the list page by number and
// keep its page in the address. `sign` holds a workspace to MAX_WORKSPACE_REPORTS of them; a workspace starts a report or a
// few a day. Past that, the list pages by cursor and keeps its counts (lib/listCounts).
const newest = (ctx: QueryCtx, workspaceId: Id<"workspaces">) => ctx.db.query("reports").withIndex("by_workspaceId_and_updatedAt", (q) => q.eq("workspaceId", workspaceId)).order("desc").take(MAX_WORKSPACE_REPORTS);

/** One page of the workspace's reports, the one changed last first. `show` keeps those at one stage. A page past the last answers the last. */
export const pageAction = defineUserQuery({
  path: "reports/flow:page",
  description:
    "A page of the reports the workspace has on Openscholar, the one changed last first: each with its key (R…), title, who signed it, and its stage (draft, failed, review, ready, live or declined). A ready one with nothing to pay for it says `free`. " +
    "`page` counts from 1; `show` keeps those at one stage. The answer says the page given, how many pages there are and the total. reports/flow:get reads one of them in full.",
  args: { page: v.number(), show: v.optional(stageValidator) },
  returns: v.object({ rows: reportRowsValidator, page: v.number(), pages: v.number(), total: v.number() }),
  run: async (ctx, actor, { page, show }) => {
    const settings = await reportSettings(ctx, actor.workspaceId);
    const signedIn = seriesReader(ctx, (await reportSettings(ctx)).series);
    const reports = await newest(ctx, actor.workspaceId);
    const listed = show ? reports.filter((report) => listedStage(stageOf(report, settings.humanReview), report.asked) === show) : reports;
    const pages = Math.max(1, Math.ceil(listed.length / REPORTS_PER_PAGE));
    const at = Math.min(Math.max(1, Math.floor(page) || 1), pages);
    return { rows: await Promise.all(listed.slice((at - 1) * REPORTS_PER_PAGE, at * REPORTS_PER_PAGE).map((report) => row(ctx, actor, report, settings, signedIn))), page: at, pages, total: listed.length };
  },
});
export const page = userQuery(pageAction);
export const pageForAssistant = assistantQuery(pageAction);

const countFields = Object.fromEntries(STAGES.map((stage) => [stage, v.number()])) as Record<Stage, ReturnType<typeof v.number>>;

/** How many of the workspace's reports are at each stage, and in all: with any, Publish opens the list, with none a new report. */
export const countsAction = defineUserQuery({
  path: "reports/flow:counts",
  description: "How many reports the workspace has on Openscholar at each stage (draft, failed, review, ready, live, declined), in all (`all`), and how many wait for the person asking to activate them (`toActivate`: the ready ones, for the workspace's admin).",
  args: {},
  returns: v.object({ ...countFields, all: v.number(), toActivate: v.number() }),
  run: async (ctx, { workspaceId, role }) => {
    const humanReview = await humanReviewOf(ctx, workspaceId);
    const reports = await newest(ctx, workspaceId);
    const tally = Object.fromEntries(STAGES.map((stage) => [stage, 0])) as Record<Stage, number>;
    for (const report of reports) tally[listedStage(stageOf(report, humanReview), report.asked)] += 1;
    // Only the workspace's admins activate: for them a ready report is one that waits on them.
    return { ...tally, all: reports.length, toActivate: role === "admin" ? tally.ready : 0 };
  },
});
export const counts = userQuery(countsAction);
export const countsForAssistant = assistantQuery(countsAction);

/** How many unfinished reports are read in each of the person's other workspaces that is asked about (validators.ts `ELSEWHERE_WORKSPACES`). */
const ELSEWHERE_REPORTS = 200;

/**
 * The reports that wait on the person in the workspaces they aren't looking at: their own, and each organization they
 * are in. Someone in their own workspace is told there that their lab's report is ready, or that their own report
 * there isn't finished, and the other way round, since each workspace's Publish page lists only its own: a person who
 * lands in the wrong workspace finds their report from here.
 */
export const waitingElsewhereAction = defineUserQuery({
  path: "reports/flow:waitingElsewhere",
  description:
    "The person's other workspaces that hold reports waiting on them on Openscholar: their own workspace and each organization they are in, " +
    "leaving out the workspace asked from. It says how many are ready for them to activate in all (`ready`, only in their own workspace and organizations they are an admin of) and names each workspace that holds some, or holds reports of theirs that aren't live yet (`workspaces`): its name, " +
    "its address (`slug`, none for their own), how many are ready there and how many of their own aren't finished (`unfinished`: being worked on, checked, reviewed or declined). `workspaces` is empty when nothing waits.",
  args: {},
  returns: v.object({ ready: v.number(), /** Every one of them, so what the page names adds up to `ready`: the person's own first. */ workspaces: waitingWorkspacesValidator }),
  run: async (ctx, { userId, workspaceId }) => {
    const user = await ctx.db.get("users", userId);
    if (!user) return { ready: 0, workspaces: [] };
    const reviewed = await reviewedIn(ctx);
    // Only reports that never went live can be ready, and a workspace holds few of those: its newest are looked at,
    // since a ready report was worked on lately and old drafts weren't.
    // The person's own reports that never went live, wherever they are, read once: a workspace's newest reports by others never hide them.
    const mineUnlive = await ctx.db.query("reports").withIndex("by_ownerId_and_activatedAt", (q) => q.eq("ownerId", userId).eq("activatedAt", undefined)).order("desc").take(ELSEWHERE_REPORTS);
    // Ready ones are the person's to activate only where they can: their own workspace, or an organization they run.
    const waitingIn = async (id: Id<"workspaces">, activates: boolean) => {
      const ready = (report: Doc<"reports">) => activates && stageOf(report, reviewed(id)) === "ready";
      const others = activates ? await ctx.db.query("reports").withIndex("by_workspaceId_and_activatedAt", (q) => q.eq("workspaceId", id).eq("activatedAt", undefined)).order("desc").take(ELSEWHERE_REPORTS) : [];
      const unfinished = mineUnlive.filter((report) => report.workspaceId === id && !ready(report));
      // The one report, by its key, so the way there opens it rather than the list it would be alone in.
      return { ready: others.filter(ready).length, unfinished: unfinished.length, ...(unfinished.length === 1 && { only: unfinished[0]!.key }) };
    };
    const own = await ctx.db.query("workspaces").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
    // ponytail: the first organizations a person is in are asked about, those they run first, whose ready reports the
    // sidebar counts; someone in more than these opens the rest to see.
    const memberships = (await ctx.db.query("organizationMemberships").withIndex("by_clerkUserId_and_state", (q) => q.eq("clerkUserId", user.clerkId).eq("state", "active")).take(MAX_ORGANIZATIONS_PER_PERSON))
      .sort((a, b) => Number(b.role === "org:admin") - Number(a.role === "org:admin"))
      .slice(0, ELSEWHERE_WORKSPACES);
    const organizations = await Promise.all(
      memberships.map(async (membership) => {
        const organization = await ctx.db.get("organizations", membership.organizationId);
        const workspace = organization?.state === "active" ? await ctx.db.query("workspaces").withIndex("by_organizationId", (q) => q.eq("organizationId", organization._id)).unique() : null;
        return organization && workspace && workspace._id !== workspaceId ? [{ name: organization.name, slug: organization.slug as string | null, ...(await waitingIn(workspace._id, membership.role === "org:admin")) }] : [];
      }),
    );
    const mine = own && own._id !== workspaceId ? [{ name: "", slug: null, ...(await waitingIn(own._id, true)) }] : [];
    const waiting = [...mine, ...organizations.flat()].filter((workspace) => workspace.ready > 0 || workspace.unfinished > 0);
    return { ready: waiting.reduce((sum, workspace) => sum + workspace.ready, 0), workspaces: waiting };
  },
});
export const waitingElsewhere = userQuery(waitingElsewhereAction, { signedOut: { ready: 0, workspaces: [] } });
export const waitingElsewhereForAssistant = assistantQuery(waitingElsewhereAction);

const reportValidator = v.object({
  canSignAgain: v.boolean(),
  /** Why DOCiD couldn't mint the DOCiD its byline prints, while it has none (plans/identifier-services). */
  mintRefused: v.optional(v.string()),
  /** Its DOI is the next number under its namespace and is still being reserved (./numbering.ts), and why it couldn't be when it couldn't. */
  doiWaits: v.optional(v.object({ refused: v.optional(v.string()) })),
  /** No byline was asked for when it was signed: its PDF goes up as it is. */
  bylineOff: v.boolean(),
  ...rowValidator.fields,
  doi: v.string(),
  /** The DOI it was reserved, where its author chose another (./ownDoi.ts). */
  reservedDoi: v.optional(v.string()),
  /** Where its DOI leads, picked on its DOI step: its details' once they are read. */
  landing: v.optional(landingValidator),
  /** What its author may change of its DOI now (`doiEditOf`). */
  doiEdit: doiEditValidator,
  /** Its author can go back to the DOI it was reserved (`doiBackOf`). */
  doiBack: v.boolean(),
  /** doi.org has its DOI registered elsewhere (./ownDoi.ts `noteTaken`): it can't go live with it. */
  doiTaken: v.boolean(),
  /** The line its PDF must carry, with its DOI and the series' ISSN as they are now. */
  byline: v.string(),
  asked: v.boolean(),
  /** It left its checks with nothing changed since, and can go back to them without running them again (`backToChecks`). */
  reopened: v.boolean(),
  signedAt: v.number(),
  onBehalfOfAll: v.boolean(),
  agreementVersion: v.number(),
  /** The promotion code applied when it was signed, which the activation offers. */
  /** The licence it is published under, chosen when it was signed. */
  licence: licenceValidator,
  /** Who may get its PDF under that licence, and whether the person reading may change it. */
  fileAccess: fileAccessValidator,
  /** Where its copy is archived: Openscholar's Zenodo account, the reader's own, or its signer's, someone else. */
  archiveIn: v.union(v.literal("openscholar"), v.literal("mine"), v.literal("signer")),
  mayChange: v.boolean(),
  /** The promotion code kept with it, with the share of what a card pays that it took off when last quoted. */
  voucher: v.optional(voucherValidator),
  /** What pays for it, as last chosen; none is the balance while it holds something. */
  payWith: v.optional(payWithValidator),
  checksVersion: v.optional(v.number()),
  /** The checks under way since then, with the answers that have arrived. */
  run: v.optional(v.object({ at: v.number(), results: plainResults, /** The checks this run was given when it started, by name, so the page lists them and no others. */ checks: checkNamesValidator })),
  /** The checks a run of it would run now, by name: its workspace's, or for changes to a live report those it was published under. */
  checks: checkNamesValidator,
  pdf: v.optional(v.object({ name: v.string(), bytes: v.number(), at: v.number(), pages: v.optional(v.number()), trouble: v.optional(pdfTroubleValidator), lacksByline: v.optional(v.boolean()), mismatch: v.optional(mismatchValidator), /** Why the page asked for couldn't be added. */ bylineTrouble: v.optional(bylineTroubleValidator), bylineBy: v.optional(bylineByValidator), kept: v.optional(v.boolean()), url: v.union(v.string(), v.null()) })),
  /** A live report's new PDF, uploaded with its corrections (./nextPdf.ts): being read, read, or one that couldn't be opened. */
  nextPdf: v.optional(nextPdfOutValidator),
  /** The details read from that PDF, offered in place of the form's. */
  nextRead: v.optional(metadataValidator),
  /** Until when its PDF can be replaced: 30 days after Zenodo published its record. */
  pdfUntil: v.optional(v.number()),
  metadata: v.optional(metadataValidator),
  results: optionalPlainResults,
  reviewRequest: v.optional(v.object({ comment: v.string(), at: v.number() })),
  /** How far the lookup of its references' DOIs has got. */
  lookup: v.optional(referenceLookupValidator),
  trying: v.optional(metadataValidator),
  correction: v.optional(v.object({ metadata: metadataValidator, results: plainResults, at: v.number(), request: v.optional(v.object({ comment: v.string(), at: v.number() })), declined: v.optional(v.object({ at: v.number(), note: v.optional(v.string()) })) })),
  activatedAt: v.optional(v.number()),
  correctedAt: v.optional(v.number()),
  /** A payment for it is under way (`paymentOf`), and it can't change until that is answered. */
  paying: v.optional(v.object({ until: v.union(v.number(), v.null()) })),
});

const plain = (results: Doc<"reportDetails">["results"]) => results?.map(({ model: _model, ...result }) => result);

/**
 * One of the workspace's reports as its pages show it. What an author's page never gets is left out: the model
 * behind each check's answer, and who reviewed it. A report of another workspace the person is in is named by
 * `elsewhere`, so a link from an email opens it where it lives; anything else is null.
 */
export const getAction = defineUserQuery({
  path: "reports/flow:get",
  description:
    "One of the workspace's reports on Openscholar, by its key (R…): where it stands (its stage as the Publish page shows it, one of draft, failed, review, ready, live or declined, where a report that passed its checks but was flagged is at review; whether a reviewer approved it; whether changes to a live report are waiting), its DOI (`doiWaits` while one numbered on from Crossref is still being reserved; `reservedDoi` where its author chose another, and `doiEdit` for what of it they may change), its details as they are now, " +
    "what each check said, and a reviewer's note. `step` is the step it is at: doi, upload, details, or done once its checks have run. One taken back from its checks keeps its stage until something in it changes (`reopened`). `paying` is there while a payment for it is under way, and it can't change until that is answered: `until` null waits on the person to pay, and a time is when the bank's answer is due at the latest. " +
    "`registration` says which registrars take it (Crossref, Zenodo), `deposit` how far its record at Crossref has got and `archive` its copy at Zenodo, each none until it is live; `archiveIn` is whose Zenodo account holds that copy. `lookup` is how far the search for its references' DOIs has got, `doiBack` whether it can go back to the DOI it was reserved, and `canSignAgain` whether its agreement can be signed again with other choices. A report of another workspace the person is in answers `elsewhere` with that workspace's name; anything else is null. Its page, once live, is /papers/<key>.",
  args: { key: v.string() },
  returns: v.union(v.object({ report: reportValidator }), v.object({ elsewhere: v.object({ name: v.string(), slug: v.union(v.string(), v.null()) }) }), v.null()),
  run: async (ctx, actor, { key }) => {
    const report = await byKey(ctx, key);
    if (!report) return null;
    if (report.workspaceId !== actor.workspaceId) {
      const its = (await workspacesOf(ctx, actor.userId)).find((workspace) => workspace._id === report.workspaceId);
      if (!its) return null;
      const organization = its.kind === "organization" ? await ctx.db.get("organizations", its.organizationId) : null;
      // An organisation's pages are under its slug; the person's own have none.
      return { elsewhere: { name: organization?.name ?? "your own workspace", slug: organization?.slug ?? null } };
    }
    const details = await detailsOf(ctx, report._id);
    const { correction } = details;
    const settings = await reportSettings(ctx, report.workspaceId);
    // Only one not yet live is paid for.
    const paying = report.activatedAt === undefined ? await paymentOf(ctx, report._id) : null;
    return {
      report: {
        ...(await row(ctx, actor, report, settings, seriesReader(ctx, (await reportSettings(ctx)).series))),
        doi: report.doi,
        ...(report.reservedDoi && { reservedDoi: report.reservedDoi }),
        ...(report.landing && { landing: report.landing }),
        canSignAgain: report.ownerId === actor.userId && canSignAgain(report),
        ...(paying && { paying }),
        doiEdit: mayChange(actor, report) ? doiEditOf(report, settings.series.doiEdit) : "none",
        doiBack: mayChange(actor, report) && doiBackOf(report),
        doiTaken: !!report.doiTaken && report.doiTaken === report.doi,
        ...(report.doiUnder && { doiWaits: { ...(report.doiError && { refused: report.doiError }) } }),
        byline: report.byline,
        bylineOff: report.bylineOff === true,
        asked: report.asked === true,
        reopened: report.reopened === true,
        signedAt: report.signedAt,
        onBehalfOfAll: report.signedBy.onBehalfOfAll,
        agreementVersion: report.agreementVersion,
        licence: licenceOf(report),
        fileAccess: fileAccessOf(licenceOf(report), report.fileAccess),
        archiveIn: report.archiveOwnerId === undefined ? ("openscholar" as const) : report.archiveOwnerId === actor.userId ? ("mine" as const) : ("signer" as const),
        mayChange: mayChange(actor, report),
        ...(report.voucher && { voucher: { code: report.voucher, off: report.voucherOff ?? 0 } }),
        ...(report.payWith && { payWith: report.payWith }),
        ...(report.checksVersion !== undefined && { checksVersion: report.checksVersion }),
        ...(report.run && { run: { at: report.run.at, results: plain(details.running) ?? [], checks: report.run.checks ?? [] } }),
        // What a run of it would run now, by the rule the run goes by (`checksOf`): the page lists these from the
        // moment Submit is pressed until the run names its own.
        checks: checkNames((await checksOf(ctx, report, report.status === "live", settings))?.checks ?? []),
        // A file its readers can't have is the address only of those who may change the report, not every member's.
        ...(report.pdf && { pdf: { name: report.pdf.name, bytes: report.pdf.bytes, at: report.pdf.at, ...(report.pdf.pages !== undefined && { pages: report.pdf.pages }), ...(report.pdf.trouble && { trouble: report.pdf.trouble }), ...(report.pdf.lacksByline && { lacksByline: true }), ...(report.pdf.mismatch && { mismatch: report.pdf.mismatch }), ...(report.pdf.bylineTrouble && { bylineTrouble: report.pdf.bylineTrouble }), ...(report.pdf.bylineBy && { bylineBy: report.pdf.bylineBy }), ...(report.pdf.kept && { kept: true }), url: fileOut(report) ? await fileAddress(ctx, report.pdf.file, openFilePath(report.key, "pdf", report.pdf.at)) : readersGetFile(report) || mayChange(actor, report) ? keptFileAddress(report.key, "pdf", report.pdf.at) : null } }),
        ...(report.nextPdf && mayChange(actor, report) && { nextPdf: nextPdfOut(report.key, report.nextPdf) }),
        ...(report.nextPdf && details.nextRead && mayChange(actor, report) && { nextRead: details.nextRead }),
        ...(pdfChangeableUntil(report) !== null && { pdfUntil: pdfChangeableUntil(report)! }),
        ...(details.metadata && { metadata: details.metadata }),
        ...(details.lookup && { lookup: details.lookup }),
        ...(details.results && { results: plain(details.results) }),
        ...(details.reviewRequest && { reviewRequest: details.reviewRequest }),
        ...(correction && { correction: { metadata: correction.metadata, results: plain(correction.results)!, at: correction.at, ...(correction.request && { request: correction.request }), ...(correction.declined && { declined: correction.declined }) } }),
        // Changes a run was given and never finished checking, for the one who sent them to carry on from.
        ...(details.trying && mayChange(actor, report) && { trying: details.trying }),
        ...(report.activatedAt !== undefined && { activatedAt: report.activatedAt }),
        ...(report.correctedAt !== undefined && { correctedAt: report.correctedAt }),
        ...(report.registration.docid && !report.registrations?.docid?.handle && report.activatedAt === undefined && report.registrationError && { mintRefused: report.registrationError }),
      },
    };
  },
});
export const get = userQuery(getAction);
export const getForAssistant = assistantQuery(getAction);

/** The agreement a report's author signed, in the wording of the version they signed, with who signed and when and what the report has become since. */
export async function signedAgreement(ctx: QueryCtx, report: Doc<"reports">) {
  const version = report.agreementVersion;
  const kept = await ctx.db.query("reportAgreementVersions").withIndex("by_version", (q) => q.eq("version", version)).unique();
  const { metadata } = await detailsOf(ctx, report._id);
  const series = await seriesFor(ctx, report);
  return {
    // Every version's wording is kept from the first change on; before one, it is the series' own.
    text: kept?.text ?? (await reportSettings(ctx)).agreement.text,
    version,
    signer: report.signedBy.name,
    onBehalfOfAll: report.signedBy.onBehalfOfAll,
    signedAt: report.signedAt,
    byline: report.byline,
    bylineOff: report.bylineOff === true,
    feeOff: report.feeOff === true,
    series: series.name,
    publisher: series.publisher,
    licence: licenceOf(report),
    services: chosenOf(report.registration),
    ownArchive: !!report.archiveOwnerId,
    doi: report.doi,
    ...(metadata?.title && { title: metadata.title }),
    authors: (metadata?.authors ?? []).filter(isAuthor).map((author) => author.name).filter(Boolean),
    ...(report.pdf?.pages !== undefined && { pages: report.pdf.pages }),
  };
}

/** A report's signed agreement, for its workspace to read, save or print from its own page. */
export const { browser: agreement, delegated: agreementForAccess } = sharedQuery({
  connection: {
    path: "reports/flow:agreement",
    description:
      "Reads the agreement a report was signed under, by the report's key, for its workspace to keep: the text as signed, its version, the signer's name, whether they signed for every author, when, and the byline it asked for. Null for a report that isn't this workspace's.",
  },
  args: { key: v.string() },
  returns: v.union(v.null(), signedAgreementValidator),
  handler: async (ctx, actor, { key }) => {
    const report = await byKey(ctx, key);
    return report && report.workspaceId === actor.workspaceId ? await signedAgreement(ctx, report) : null;
  },
});
