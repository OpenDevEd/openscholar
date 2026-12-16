// Reviewing Openscholar Reports (plans/publish-reports). Reviewers are Openscholar's admins. From Settings > Admin >
// Publishing they read every report, approve, decline, withdraw and reinstate it whatever its checks said, approve
// or decline changes to a live one, and edit a report's details themselves.
import { fileAddress } from "../files/read";
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalAction, internalMutation, type MutationCtx, type QueryCtx } from "../lib/functions";
import { requireAdmin, requireAdminAs } from "../admins/access";
import { actingArg, forConnections, sessionMutation, sessionQuery } from "../lib/userActions";
import { readAddress } from "../files/r2";
import { refuseApps } from "../lib/auth";
import { createError } from "../lib/errors";
import { personName } from "../lib/people";
import { workspaceFrom } from "../workspaces/personal";
import { REVIEW_TEXT_MAX, STAGES, beingWorkedOn, changesOf, costOf, nothingToPay, payment, doiIn, fileAccessOf, fileOut, keptFileAddress, openFilePath, pdfChangeableUntil, supplementsOver, isReportKey, isAuthor, licenceOf, listedStage, stageOf, wantsReviewer, type Stage } from "../../lib/reports/report";
import { applyChanges } from "./corrections";
import { dropUnlisted, takeSupplements } from "./supplements";
import { nextPdfOut } from "./nextPdf";
import { MAX_WORKSPACE_REPORTS, activatingOwner, changeFileAccess, checkedDetails, detailsOf, forget, requireLanding, signedAgreement, touch } from "./flow";
import { swapPage } from "./readingState";
import { fileRefValidator } from "../files/validators";
import { becameReady, notify } from "./mail";
import { PUBLISHING_MS, billFor } from "./activation";
import { fundsOf, readAccount } from "../billing/accounts";
import { register } from "./registering";
import { humanReviewOf, inUse, reportSettings, reviewedIn, seriesFor, type ReportSettings } from "./settings";
import { MAX_OWN_WORKSPACES } from "../../lib/reports/settings";
import { adminReportValidator, adminRowsValidator, fileAccessValidator, metadataValidator, reviewDecisionValidator, signedAgreementValidator, type adminRowValidator } from "./validators";

/** Reports one page of the reviewers' list holds, and the newest of each status the list reads. */
export const REVIEW_PER_PAGE = 8;
const STATUS_READ = 500;
const SHOWS = ["all", "review", ...STAGES.filter((stage) => stage !== "draft" && stage !== "review")] as const;
type Show = (typeof SHOWS)[number];
const showValidator = v.union(...SHOWS.map((show) => v.literal(show)));
const countFields = Object.fromEntries(SHOWS.map((show) => [show, v.number()])) as Record<Show, ReturnType<typeof v.number>>;
const sortValidator = v.union(v.literal("newest"), v.literal("oldest"), v.literal("title"));

const byKey = (ctx: QueryCtx, key: string) => ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique();
const said = (note: string | undefined) => note?.trim().slice(0, REVIEW_TEXT_MAX) || undefined;

/**
 * What is left to pay when a report not yet live or declined is activated, as its bill says it (`payment`): after its
 * workspace's balance, its voucher and its Stripe credit. None when nothing is.
 */
async function dueOf(ctx: QueryCtx, report: Doc<"reports">, settings: Pick<ReportSettings, "prices" | "identifiers">) {
  if (report.status === "live" || report.status === "declined") return {};
  const funds = fundsOf(await readAccount(ctx, report.workspaceId));
  const { due } = payment({ price: costOf(report, settings), balance: funds.balance, payWith: funds.balance === 0 ? "card" : (report.payWith ?? "balance"), off: report.voucher ? (report.voucherOff ?? 0) : 0, credit: funds.credit, cardSaved: funds.cardSaved });
  return due > 0 ? { due } : {};
}

async function row(ctx: QueryCtx, report: Doc<"reports">, humanReview: boolean, settings: Pick<ReportSettings, "prices" | "identifiers">): Promise<Infer<typeof adminRowValidator>> {
  const { key, doi, step, status, approved, flagged, asked, changes, note, registration, deposit, archive, registrations, updatedAt } = report;
  // Its first author, with where they work, as the list names a report's people.
  const first = (await detailsOf(ctx, report._id)).metadata?.authors.find(isAuthor);
  const workspace = await workspaceFrom(ctx, report.workspaceId);
  return {
    key, doi, step, status, registration, deposit, archive, updatedAt,
    workspace: workspace.organization ? workspace.name : null,
    stage: stageOf(report, humanReview),
    ...(report.status !== "live" && nothingToPay(report, costOf(report, settings)) && (await activatingOwner(ctx, report)) && { free: true }),
    ...(report.voucher && { code: report.voucher }),
    ...(await dueOf(ctx, report, settings)),
    ...(registrations && { registrations }),
    ...(approved && { approved }),
    ...(report.publishing && { publishing: true }),
    ...(flagged && { flagged }),
    ...(asked && { asked }),
    ...(changes && { changes }),
    ...(note && { note }),
    ...((report.title ?? report.pdf?.name) && { title: report.title ?? report.pdf?.name }),
    withdrawn: report.withdrawnAt !== undefined,
    signer: report.signedBy.name,
    coverUrl: report.cover ? (fileOut(report) ? await fileAddress(ctx, report.cover.file, openFilePath(report.key, "cover", report.cover.at)) : keptFileAddress(report.key, "cover", report.cover.at)) : null, ...(report.cover?.shape && { coverShape: report.cover.shape }),
    ...(report.pdf && { pdfAt: report.pdf.at }),
    ...(first?.name && { first: { name: first.name, ...(first.affiliations[0]?.country && { country: first.affiliations[0].country }) } }),
  };
}

// ponytail: the reviewers' list reads the newest STATUS_READ reports of each status past draft, then filters,
// searches and sorts them in memory, which is what lets it page by number and keep its place in the address. Past
// that many of one status, older ones need a search index and cursor pages.
async function checked(ctx: QueryCtx, workspaceId: Id<"workspaces"> | undefined) {
  // One workspace's are read whole: `sign` holds a workspace to MAX_WORKSPACE_REPORTS of them.
  const read = workspaceId
    ? (await ctx.db.query("reports").withIndex("by_workspaceId_and_updatedAt", (q) => q.eq("workspaceId", workspaceId)).order("desc").take(MAX_WORKSPACE_REPORTS)).filter((report) => report.status !== "draft")
    : (await Promise.all((["failed", "passed", "live", "declined"] as const).map((status) => ctx.db.query("reports").withIndex("by_status_and_updatedAt", (q) => q.eq("status", status)).order("desc").take(STATUS_READ)))).flat();
  // A report sent back for a new PDF is its author's again until its checks have run. One only looked at again stays.
  return read.filter((report) => !beingWorkedOn(report));
}

/**
 * One page of the reports reviewers work on: every report whose checks have run, or one workspace's. `show` keeps one
 * stage, or those that want a reviewer now (waiting for review, failed with its author asking, live with changes
 * waiting); `q` keeps those whose title, key, DOI or signer holds its words. With how many each filter holds.
 */
export const { browser: page, delegated: pageForAccess } = sessionQuery({
  connection: {
    path: "reports/review:page",
    description:
      "Lists the reports Openscholar's reviewers work on, eight to a page: every report whose checks have run, in every workspace, or one workspace's with `workspace`, its ID. " +
      "`show` keeps one stage (review, ready, live, failed or declined), and review is the ones that want a reviewer now: waiting for review, failed with their author asking for one (`asked`), and live with changes waiting (`changes` review). `q` keeps those whose title, key, DOI or signer holds its words, and a report's key finds it however old it is. `sort` is newest, oldest or title, by when each last changed. " +
      "`page` counts from 1. The answer says how many `pages` and reports (`total`) the list holds, and `counts`, how many each `show` would keep. Each row has the report's `key`, which the other reviewing actions take, its `stage`, who signed it (`signer`) and the organization whose workspace it is in (`workspace`, null for its owner's own), `free` when approving it puts it live at once because nothing is left to pay, and `due`, what is left to pay in US dollars. reports/review:get reads one whole.",
  },
  args: { page: v.number(), show: v.optional(showValidator), sort: v.optional(sortValidator), q: v.optional(v.string()), /** The workspace whose reports it lists; without, every one's. An ID that is no workspace's lists none. */ workspace: v.optional(v.string()) },
  returns: v.object({ rows: adminRowsValidator, page: v.number(), pages: v.number(), total: v.number(), counts: v.object(countFields) }),
  handler: async (ctx, { page, show = "all", sort = "newest", q, workspace }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const workspaceId = workspace === undefined ? undefined : ctx.db.normalizeId("workspaces", workspace);
    // Each report waits for a reviewer by its own workspace's rule.
    const reviewed = await reviewedIn(ctx);
    const read = workspaceId === null ? [] : await checked(ctx, workspaceId);
    // A report asked for by its key is found however far back it is, past what the list reads of its status.
    const named = q && isReportKey(q.trim().toUpperCase()) ? await byKey(ctx, q.trim().toUpperCase()) : null;
    const reports = named && !beingWorkedOn(named) && (workspace === undefined || named.workspaceId === workspaceId) && !read.some((report) => report._id === named._id) ? [...read, named] : read;
    // Each report is filed as its author's list files it (`listedStage`): one that failed with a review asked waits
    // for a reviewer, and is no longer among the failed. A live report whose changes wait is both live and a
    // reviewer's to look at, so it is under both.
    const shows = (report: Doc<"reports">, kept: Show) => kept === "all" || (kept === "review" ? wantsReviewer(report, reviewed(report.workspaceId)) : listedStage(stageOf(report, reviewed(report.workspaceId)), report.asked) === (kept as Stage));
    // A DOI pasted as its address (https://doi.org/…) is looked for as the DOI it is.
    const words = (doiIn(q ?? "") ?? q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const text = (report: Doc<"reports">) => `${report.title ?? ""} ${report.key} ${report.doi} ${report.signedBy.name}`.toLowerCase();
    // What the search keeps, which each filter then counts: the numbers on the filters are of what is searched for.
    const found = reports.filter((report) => words.every((word) => text(report).includes(word)));
    const listed = found
      .filter((report) => shows(report, show))
      .sort((a, b) => (sort === "title" ? (a.title ?? "").localeCompare(b.title ?? "") : sort === "oldest" ? a.updatedAt - b.updatedAt : b.updatedAt - a.updatedAt));
    const pages = Math.max(1, Math.ceil(listed.length / REVIEW_PER_PAGE));
    const at = Math.min(Math.max(1, Math.floor(page) || 1), pages);
    // Each workspace's prices, read once: what a report costs says whether approving it makes it live at once.
    const priced = new Map<Id<"workspaces">, ReturnType<typeof reportSettings>>();
    const settingsOf = (id: Id<"workspaces">) => priced.get(id) ?? priced.set(id, reportSettings(ctx, id)).get(id)!;
    return {
      rows: await Promise.all(listed.slice((at - 1) * REVIEW_PER_PAGE, at * REVIEW_PER_PAGE).map(async (report) => row(ctx, report, reviewed(report.workspaceId), await settingsOf(report.workspaceId)))),
      page: at,
      pages,
      total: listed.length,
      counts: Object.fromEntries(SHOWS.map((kept) => [kept, found.filter((report) => shows(report, kept)).length])) as Record<Show, number>,
    };
  },
});

/** Most decisions a report's record shows: the latest. */
const REVIEWS_SHOWN = 50;

/** One report as a reviewer reads it: everything its author sees, and the model behind each answer, who it belongs to, and every reviewer's word on it. A draft too, which an email about a PDF that couldn't be read links to. */
export const { browser: get, delegated: getForAccess } = sessionQuery({
  connection: {
    path: "reports/review:get",
    description:
      "Reads one report as a reviewer does, by its key: its details as read from its PDF and corrected (`metadata`), each check's answer with how sure the model was and why (`results`), what its author wrote when asking for a review (`reviewRequest`), changes to a live report that wait to be decided (`correction`, with their own `metadata`, `results` and `at`), who it belongs to (`owner`, and `workspace` when an organization's), its licence and who may get its PDF (`fileAccess`), its `bill`, every reviewer's word on it so far (`reviews`) and the emails written about it (`emails`, with `failed` on one that couldn't be sent, which nobody received). " +
      "`stage` says where it stands: review waits for a reviewer; failed was stopped by a check, with `asked` when its author asked for a review anyway; ready is its author's to pay for and put live; live; declined, with `withdrawn` when it was live first; draft while its author is still working on it. `humanReview` says whether its workspace sends every report to a reviewer, or only the ones a check flagged. " +
      "`pdf.url` and `coverUrl` open on Openscholar's own pages for a signed-in reviewer: reports/review:file gives an address a connection can fetch the PDF from. `pdfAt` and `updatedAt` are what reports/review:decide takes as `seenPdfAt` and `seenAt`. Null for a key no report has.",
  },
  args: { key: v.string() },
  returns: v.union(adminReportValidator, v.null()),
  handler: async (ctx, { key }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const report = await byKey(ctx, key);
    if (!report) return null;
    const [details, humanReview, owner, reviews, emails] = await Promise.all([
      detailsOf(ctx, report._id),
      humanReviewOf(ctx, report.workspaceId),
      ctx.db.get("users", report.ownerId),
      ctx.db.query("reportReviews").withIndex("by_reportId", (q) => q.eq("reportId", report._id)).order("desc").take(REVIEWS_SHOWN),
      ctx.db.query("reportEmails").withIndex("by_reportId", (q) => q.eq("reportId", report._id)).order("desc").take(REVIEWS_SHOWN),
    ]);
    const reviewers = new Map<Id<"users">, string>();
    for (const review of reviews) if (!reviewers.has(review.by)) reviewers.set(review.by, await ctx.db.get("users", review.by).then((user) => (user && personName(user)) || "A reviewer"));
    const settings = await reportSettings(ctx, report.workspaceId);
    return {
      ...(await row(ctx, report, humanReview, settings)),
      landings: settings.landing,
      bill: await billFor(ctx, report),
      byline: report.byline,
      owner: { name: (owner && personName(owner)) || "", email: owner?.email ?? "" },
      series: await seriesFor(ctx, report).then(({ name, publisher }) => ({ name, publisher })),
      signedAt: report.signedAt,
      licence: licenceOf(report),
      fileAccess: fileAccessOf(licenceOf(report), report.fileAccess),
      onBehalfOfAll: report.signedBy.onBehalfOfAll,
      agreementVersion: report.agreementVersion,
      ...(report.checksVersion !== undefined && { checksVersion: report.checksVersion }),
      ...(report.run && { run: { at: report.run.at, changes: report.run.changes === true } }),
      ...(report.pdf && { pdf: { name: report.pdf.name, bytes: report.pdf.bytes, at: report.pdf.at, ...(report.pdf.pages !== undefined && { pages: report.pdf.pages }), ...(report.pdf.trouble && { trouble: report.pdf.trouble }), ...(report.pdf.lacksByline && { lacksByline: true }), ...(report.pdf.kept && { kept: true }), url: fileOut(report) ? await fileAddress(ctx, report.pdf.file, openFilePath(report.key, "pdf", report.pdf.at)) : keptFileAddress(report.key, "pdf", report.pdf.at) } }),
      ...(details.metadata && { metadata: details.metadata }),
      ...(details.results && { results: details.results }),
      ...(details.reviewRequest && { reviewRequest: details.reviewRequest }),
      ...(details.correction && { correction: details.correction }),
      // A new PDF a reviewer uploaded with their own edit (./nextPdf.ts), what was read from it, and until when one can be.
      ...(report.bylineOff && { bylineOff: true }),
      ...(report.nextPdf && { nextPdf: nextPdfOut(report.key, report.nextPdf) }),
      ...(report.nextPdf && details.nextRead && { nextRead: details.nextRead }),
      ...(pdfChangeableUntil(report) !== null && { pdfUntil: pdfChangeableUntil(report)! }),
      ...(report.activatedAt !== undefined && { activatedAt: report.activatedAt }),
      ...(report.correctedAt !== undefined && { correctedAt: report.correctedAt }),
      reviews: reviews.reverse().map(({ decision, by, at, note }) => ({ decision, by: reviewers.get(by)!, at, ...(note && { note }) })),
      ...(report.registrationError && { registrationError: report.registrationError }),
      ...(report.registrations?.docid?.handle && { docid: report.registrations.docid.handle }),
      emails: emails.reverse().map(({ event, audience, at, error }) => ({ event, audience, at, ...(error && { failed: true }) })),
      humanReview,
    };
  },
});

/** Who may get a report's PDF, changed by a reviewer, as its licence allows: as its author changes it (`changeFileAccess`). */
export const { browser: setFileAccess, delegated: setFileAccessForAccess } = sessionMutation({
  connection: {
    path: "reports/review:setFileAccess",
    description:
      "Changes who may get a report's PDF, as a reviewer, within what its licence allows: `mode` open (anyone), readers (people signed in to Openscholar), private (nobody but its own workspace and the reviewers), or embargo with `until`, the day it opens, as YYYY-MM-DD. A live report's record is sent to its registrars again, and a file made private stops being served at once. Refused with why when the licence doesn't allow the choice.",
    outsideEffect: true,
  },
  args: { key: v.string(), fileAccess: fileAccessValidator },
  returns: v.null(),
  handler: async (ctx, { key, fileAccess }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const report = await byKey(ctx, key);
    if (!report) throw createError("NOT_FOUND", "This report was discarded.");
    await changeFileAccess(ctx, report, fileAccess);
    return null;
  },
});

const record = (ctx: MutationCtx, reportId: Id<"reports">, by: Id<"users">, decision: Infer<typeof reviewDecisionValidator>, note?: string) =>
  ctx.db.insert("reportReviews", { reportId, decision, by, at: Date.now(), ...(note && { note }) });

/**
 * A reviewer's word on any report, whatever its checks said and whether or not its author asked: approve one that
 * isn't live yet, so its author can activate it, or decline it; withdraw a live one, whose page then says so, since
 * its DOI can't be removed; reinstate a withdrawn one. `seenPdfAt` is the PDF the reviewer had open: a word is never
 * taken for one uploaded since.
 */
export const { browser: decide, delegated: decideForAccess } = sessionMutation({
  connection: {
    path: "reports/review:decide",
    description:
      "Gives a reviewer's word on a report, whatever its checks said and whether or not its author asked. approve is for one in review or failed: its author may then pay for it and put it live, and one with nothing to pay (`free`) goes live at once. decline is for one not yet live. withdraw is for a live one: its DOI can't be removed, so its page and its registrars say it was withdrawn, and its PDF stops being served. reinstate puts a withdrawn one live again. " +
      "`note` is what the author is told with a decline or a withdrawal. `seenPdfAt` is the `pdfAt` of the report as it was read, and is required once it has a PDF: a word is never taken for a PDF uploaded since. `seenAt` is its `updatedAt` as read, and the call is refused when another reviewer or the author changed the report meanwhile, so read it again first. " +
      "The author is emailed each decision: an approval says the report is theirs to pay for and put live, and one that went live at once says it is live. The answer holds nothing: reports/review:get shows the report's new `stage`, the decision among its `reviews` and the email among its `emails`. A decision is recorded with the reviewer's name and can't be taken back, only followed by another.",
    outsideEffect: true,
  },
  args: { key: v.string(), decision: v.union(v.literal("approve"), v.literal("decline"), v.literal("withdraw"), v.literal("reinstate")), seenPdfAt: v.optional(v.number()), /** The report as the reviewer had it open, by when it last changed. */ seenAt: v.optional(v.number()), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { key, decision, seenPdfAt, seenAt, note }) => {
    await refuseApps(ctx);
    const reviewer = await requireAdmin(ctx);
    const report = await byKey(ctx, key);
    // A word is given on the report as the reviewer saw it. Another reviewer's decision, or its author's change,
    // since then is shown to them first: two reviewers never overrule each other without knowing.
    if (report && seenAt !== undefined && report.updatedAt !== seenAt) throw createError("CONFLICT", "This report changed since you opened it: another reviewer decided on it, or its author changed it. It shows that now.");
    // One its author went back to look at, with nothing changed, still waits for this word, which puts it back on its checks.
    if (!report || beingWorkedOn(report)) throw createError("CONFLICT", "This report isn't waiting on a reviewer any more: its author is working on it again.");
    const back = report.reopened ? { step: "done" as const, reopened: undefined } : {};
    if (report.pdf?.at !== seenPdfAt) throw createError("CONFLICT", "The author uploaded a new PDF since you opened this. It is the one shown now.");
    const stage = stageOf(report, await humanReviewOf(ctx, report.workspaceId));
    const words = said(note);
    if (decision === "reinstate") {
      if (stage !== "declined" || !report.withdrawnAt) throw createError("CONFLICT", "Only a withdrawn report can be reinstated.");
      await touch(ctx, report, { status: "live", withdrawnAt: undefined, note: undefined });
      // Its registrars get the record as it was before it was withdrawn.
      await register(ctx, report);
      await record(ctx, report._id, reviewer._id, "reinstate");
      await notify(ctx, report._id, "reinstated");
      return null;
    }
    if (stage === "declined") throw createError("CONFLICT", report.withdrawnAt ? "This report was already withdrawn." : "This report was already declined.");
    // Withdrawing is a live report's and declining is one not yet live: a word given for the one never becomes the
    // other because the report went live, or was withdrawn, since the reviewer opened it.
    if (decision === "withdraw") {
      if (stage !== "live") throw createError("CONFLICT", "This report isn't live, so there is nothing to withdraw.");
      // A run reading changes to it ends with it: its answer would be about a report that is no longer live.
      if (report.run) await ctx.db.patch("reportDetails", (await detailsOf(ctx, report._id))._id, { running: undefined });
      await touch(ctx, report, { status: "declined", withdrawnAt: Date.now(), note: words, run: undefined });
      // A registered DOI can't be removed: its registrars get the record again, marked withdrawn.
      await register(ctx, report);
      // Its PDF and cover were public: they move to new addresses, so the ones already out stop working.
      await ctx.scheduler.runAfter(0, internal.reports.files.rotate, { reportId: report._id });
      await record(ctx, report._id, reviewer._id, "withdraw", words);
      await notify(ctx, report._id, "withdrawn");
      return null;
    }
    if (stage === "live") throw createError("CONFLICT", "This report went live since you opened it. Withdraw it if it shouldn't be.");
    if (decision === "approve") {
      if (stage !== "failed" && stage !== "review") throw createError("CONFLICT", "This report no longer needs approval.");
      // Approving lets the author activate it; the author decides when it goes live. One with nothing to pay goes live
      // now, as if they pressed Activate, and they hear it is live (activation.ts `activateApproved`). Meanwhile it
      // reads as being published, not as ready to activate, until that answers or never does.
      const publishes = nothingToPay(report, costOf(report, await reportSettings(ctx, report.workspaceId))) && (await activatingOwner(ctx, report)) !== null;
      await touch(ctx, report, { approved: true, ...(publishes && { publishing: true }), ...back });
      await record(ctx, report._id, reviewer._id, "approve");
      await ctx.scheduler.runAfter(0, internal.reports.activation.activateApproved, { reportId: report._id });
      if (publishes) await ctx.scheduler.runAfter(PUBLISHING_MS, internal.reports.activation.stopPublishing, { reportId: report._id });
      return null;
    }
    // Declined, it is no longer approved, whoever approved it before.
    await touch(ctx, report, { status: "declined", note: words, approved: undefined, ...back });
    await record(ctx, report._id, reviewer._id, "decline", words);
    await notify(ctx, report._id, "declined");
    return null;
  },
});

/**
 * A reviewer's word on changes to a live report: approving puts them live and registers the report again, declining
 * keeps them for the author to change or discard. The report itself stays live either way. `seenAt` names the
 * changes the reviewer read, so changes the author has since replaced are never the ones decided.
 */
export const { browser: decideChanges, delegated: decideChangesForAccess } = sessionMutation({
  connection: {
    path: "reports/review:decideChanges",
    description:
      "Gives a reviewer's word on the changes waiting on a live report (`correction` in reports/review:get): approve puts them live and sends the report to its registrars again, decline keeps them for the author to change or discard, with `note` saying why. The report itself stays live either way. `seenAt` is `correction.at` as read, so changes the author has replaced since are never the ones decided. The author is emailed either way.",
    outsideEffect: true,
  },
  args: { key: v.string(), decision: v.union(v.literal("approve"), v.literal("decline")), seenAt: v.number(), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { key, decision, seenAt, note }) => {
    await refuseApps(ctx);
    const reviewer = await requireAdmin(ctx);
    const report = await byKey(ctx, key);
    const details = report ? await detailsOf(ctx, report._id) : null;
    const waiting = report?.status === "live" ? details?.correction : undefined;
    if (!report || !details || !waiting || waiting.declined) throw createError("CONFLICT", "These changes aren't waiting any more.");
    if (waiting.at !== seenAt) throw createError("CONFLICT", "The author changed the details again since you opened this. Those are the ones shown now.");
    if (decision === "approve") {
      const changed = await applyChanges(ctx, report, details, waiting);
      await record(ctx, report._id, reviewer._id, "approve-changes");
      await notify(ctx, report._id, "changes-live", { edited: changed });
      return null;
    }
    const words = said(note);
    await ctx.db.patch("reportDetails", details._id, { correction: { ...waiting, declined: { at: Date.now(), ...(words && { note: words }) } } });
    await touch(ctx, report, { changes: "declined" });
    await record(ctx, report._id, reviewer._id, "decline-changes", words);
    await notify(ctx, report._id, "changes-declined");
    return null;
  },
});

/**
 * A reviewer edits a checked report's details themselves, to fix what isn't worth sending back to its author. The
 * edit is the report's at once: a live report registers again, so Crossref and Zenodo hold it too, and the page
 * Openscholar added to its PDF says it (./checks.ts `editDetails`). Who edited, and when, stays with the report. Not
 * while the author's own changes are waiting: those are approved or declined first, so neither set overwrites the
 * other. Answers what changed, field by field.
 */
export const saveEdit = internalMutation({
  args: { key: v.string(), seenAt: v.number(), metadata: metadataValidator, /** The PDF with its added page written with this edit, for the PDF read at `at`. */ page: v.optional(v.object({ at: v.number(), file: fileRefValidator, bytes: v.number() })), ...actingArg },
  returns: v.string(),
  handler: async (ctx, { key, seenAt, metadata, page, actingAs }) => {
    await refuseApps(ctx);
    const reviewer = await requireAdminAs(ctx, actingAs);
    const report = await byKey(ctx, key);
    const details = report ? await detailsOf(ctx, report._id) : null;
    if (!report || !details?.metadata || report.step !== "done") throw createError("CONFLICT", "This report's details aren't a reviewer's to edit yet: its author is still working on it.");
    if (!metadata.title.trim()) throw createError("VALIDATION_ERROR", "The report needs a title.");
    if (details.correction) throw createError("CONFLICT", "The author's changes to this report are waiting. Approve or decline them first.");
    // The edit was made from the report as it stood when the form opened: one changed since, or being checked now,
    // is never overwritten by it.
    if (report.run) throw createError("CONFLICT", "This report's checks are running on a change right now. Try again in a moment.");
    if (report.updatedAt !== seenAt) throw createError("CONFLICT", "This report changed since you opened it. Open it again to edit it as it stands.");
    requireLanding(metadata, report, (await reportSettings(ctx, report.workspaceId)).landing, report.activatedAt !== undefined ? details.metadata : undefined);
    const kept = await takeSupplements(ctx, report, reviewer._id, checkedDetails(metadata, licenceOf(report)));
    // A new PDF the reviewer uploaded is a change of its own, once it has been read.
    if (report.nextPdf && (report.nextPdf.pages === undefined || report.nextPdf.trouble === "unopened")) throw createError("CONFLICT", report.nextPdf.trouble === "unopened" ? "The new PDF couldn't be opened. Upload another, or remove it." : "The new PDF is still being read. Save once it is.");
    if (!report.nextPdf && JSON.stringify(details.metadata) === JSON.stringify(kept)) throw createError("VALIDATION_ERROR", "Nothing was changed.");
    const changed = [...changesOf(details.metadata, kept).map((change) => change.label), ...(report.nextPdf ? ["PDF"] : [])].join(", ");
    // The page written with the edit takes the last one's place, unless the PDF was replaced meanwhile.
    if (page && report.pdf?.stamped && report.pdf.at === page.at) await swapPage(ctx, report, page.file, page.bytes);
    else if (page) await forget(ctx, page.file);
    if (report.status === "live") await applyChanges(ctx, report, details, { metadata: kept, results: details.results ?? [], checksVersion: report.checksVersion ?? (await reportSettings(ctx, report.workspaceId)).checksVersion }, { pageWritten: true });
    else {
      // A withdrawn report was published: a supplement taken off it stays listed, removed, as on a live one.
      const metadata = report.activatedAt !== undefined && (details.metadata?.supplements || kept.supplements) ? { ...kept, supplements: supplementsOver(details.metadata?.supplements, kept.supplements, Date.now()) } : kept;
      await ctx.db.patch("reportDetails", details._id, { metadata });
      await dropUnlisted(ctx, report._id, metadata);
      await touch(ctx, report, { title: kept.title.trim() });
      // A withdrawn report's saved copies still carry its details (./saved.ts).
      await ctx.scheduler.runAfter(0, internal.reports.saved.follow, { reportId: report._id });
    }
    await record(ctx, report._id, reviewer._id, "edit", changed.slice(0, REVIEW_TEXT_MAX));
    await notify(ctx, report._id, "details-edited", { edited: changed.slice(0, REVIEW_TEXT_MAX) });
    return changed;
  },
});

/** Reports one step of a release takes. */
const RELEASED_PER_STEP = 50;

/**
 * Review switched off releases the changes that waited only for it: ones their author already sent and every check
 * passed go live. (A report waiting for review needs nothing done: `stageOf` makes it its author's to activate.)
 * A step at a time, until none is left. `workspace` is the workspace it was switched off for; without, the series,
 * which every workspace follows unless its Publishing section is its own.
 */
export const release = internalMutation({
  args: { workspace: v.optional(v.id("workspaces")), cursor: v.optional(v.union(v.string(), v.null())) },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, cursor = null }) => {
    if ((await reportSettings(ctx, workspaceId)).humanReview) return null;
    const reviewed = await reviewedIn(ctx);
    // Paged from where the last step stopped, so the changes that stay waiting for a person never hide the ones behind them.
    const waiting = await ctx.db.query("reports").withIndex("by_changes", (q) => q.eq("changes", "review")).paginate({ cursor, numItems: RELEASED_PER_STEP });
    for (const report of waiting.page) {
      const details = await detailsOf(ctx, report._id);
      const changes = details.correction;
      // Another workspace's, or one whose own switch is still on.
      if ((workspaceId && report.workspaceId !== workspaceId) || reviewed(report.workspaceId)) continue;
      // Changes a check failed wait on a person whatever the setting says.
      if (report.status !== "live" || !changes || changes.declined || changes.results.some((result) => !result.pass)) continue;
      await notify(ctx, report._id, "changes-live", { edited: await applyChanges(ctx, report, details, changes) });
    }
    if (!waiting.isDone) await ctx.scheduler.runAfter(0, internal.reports.review.release, { ...(workspaceId && { workspace: workspaceId }), cursor: waiting.continueCursor });
    return null;
  },
});

/**
 * Tells the authors whose reports waited only for a reviewer that they can activate them now, once review is
 * switched off. A page at a time, until every passed report has been looked at.
 */
export const tellReleased = internalMutation({
  args: { workspace: v.optional(v.id("workspaces")), cursor: v.optional(v.union(v.string(), v.null())) },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, cursor = null }) => {
    if ((await reportSettings(ctx, workspaceId)).humanReview) return null;
    // The series' switch releases the workspaces that follow it: one with its own had nothing waiting on the series'.
    const own = new Set((await ctx.db.query("workspaceReportSettings").take(MAX_OWN_WORKSPACES)).flatMap((kept) => (inUse(kept).includes("publishing") ? [kept.workspaceId] : [])));
    const passed = await ctx.db.query("reports").withIndex("by_status_and_updatedAt", (q) => q.eq("status", "passed")).paginate({ cursor, numItems: RELEASED_PER_STEP });
    // One a reviewer approved was already its author's to activate. The rest are told only where they are ready now
    // (`stageOf`): one a check flagged still waits for a person, and one its author is changing isn't checked yet.
    for (const report of passed.page) {
      if (report.approved || stageOf(report, false) !== "ready") continue;
      if (workspaceId ? report.workspaceId !== workspaceId : own.has(report.workspaceId)) continue;
      await notify(ctx, report._id, "released");
      await becameReady(ctx, report._id);
    }
    if (!passed.isDone) await ctx.scheduler.runAfter(0, internal.reports.review.tellReleased, { ...(workspaceId && { workspace: workspaceId }), cursor: passed.continueCursor });
    return null;
  },
});

/** The agreement a report's author signed, for a reviewer: what its workspace reads at the same address (./flow.ts `agreement`). */
export const { browser: agreement, delegated: agreementForAccess } = sessionQuery({
  connection: {
    path: "reports/review:agreement",
    description:
      "Gives the agreement a report's author signed, for a reviewer, by the report's key: its `text` as it was when signed, who signed and when, whether on behalf of every author, the licence, the series and publisher, and the identifier services it was signed for. Null for a key no report has.",
  },
  args: { key: v.string() },
  returns: v.union(v.null(), signedAgreementValidator),
  handler: async (ctx, { key }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const report = await byKey(ctx, key);
    return report ? await signedAgreement(ctx, report) : null;
  },
});

/** Minutes the address `file` gives works for (../files/r2.ts `readAddress`). */
const FILE_MINUTES = 15;

/**
 * A reviewer's connection has no page to open a report's file on (lib/reports/report.ts `keptFileAddress` asks who is
 * signed in): it is given an address signed for minutes, as that page's own route is sent to (./files.ts `kept`).
 */
export const fileForAccess = forConnections(
  {
    path: "reports/review:file",
    description:
      `Gives a reviewer an address to download a report's file from, for ${FILE_MINUTES} minutes, by the report's key: \`part\` is pdf (the report's PDF), next (the new PDF waiting on a live report) or cover (the picture of its first page). \`url\` is fetched with a plain GET and no key, so keep it out of anything shared: the report may be private or not yet published. Null when the report has no such file.`,
  },
  internalAction({
    args: { userId: v.id("users"), workspaceId: v.id("workspaces"), key: v.string(), part: v.union(v.literal("pdf"), v.literal("cover"), v.literal("next")) },
    returns: v.union(v.null(), v.object({ url: v.string(), name: v.string(), minutes: v.number() })),
    handler: async (ctx, { userId, key, part }): Promise<{ url: string; name: string; minutes: number } | null> => {
      await ctx.runQuery(internal.reports.activation.reviewer, { actingAs: userId });
      const found: { file: string; name: string } | null = await ctx.runQuery(internal.reports.paper.keptFile, { key, part, actingAs: userId });
      if (!found) return null;
      const kept: { key: string } | null = await ctx.runQuery(internal.files.uploads.keyOf, { id: found.file });
      // One stored before files had signed addresses has a single address that works for anyone, for good: it stays on the page.
      if (!kept) throw createError("CONFLICT", "This report's file was stored before files could be handed out for a few minutes at a time. It opens only on its page, for a signed-in reviewer.");
      return { url: await readAddress(kept.key, { filename: found.name, inline: true, contentType: part === "cover" ? "image/jpeg" : "application/pdf" }), name: found.name, minutes: FILE_MINUTES };
    },
  }),
);
