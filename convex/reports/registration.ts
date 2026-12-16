// A live report's registrations with Crossref and Zenodo (plans/publish-reports): what the registering action
// (./registrar.ts) is given and how what it did is kept. A report is registered again whenever what its registrars
// hold has to change (./registering.ts): its details were corrected, or it was withdrawn or reinstated.
import { v } from "convex/values";
import { fileRefValidator } from "../files/validators";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "../lib/functions";
import { sessionMutation } from "../lib/userActions";
import { requireAdmin } from "../admins/access";
import { refuseApps } from "../lib/auth";
import { createError } from "../lib/errors";
import { publicationSettingsValidator } from "../evidenceLibraries/publicationValidators";
import { providersOf } from "../../lib/reports/report";
import { detailsOf, touch } from "./flow";
import { notify } from "./mail";
import { register } from "./registering";
import { reportSettings, seriesFor } from "./settings";
import { PENDING_DOCID, bylineWith, docidPlaceholder } from "../../lib/reports/settings";
import { communityDeliveryValidator, docidRegistrationValidator, fileAccessValidator, metadataValidator, registrationValidator, zenodoHostValidator, zenodoVerificationValidator, filePendingValidator, supplementArchiveValidator, docidSupplementsValidator } from "./validators";

const providerValidator = v.union(v.literal("crossref"), v.literal("zenodo"), v.literal("docid"));

/**
 * The registrar accounts a report registers with: the ones it was signed under, for good. One signed before they were
 * kept registers with the series' as they are now.
 */
export async function accountsOf(ctx: QueryCtx, report: Doc<"reports">) {
  const signedUnder = report.accountsId ? await ctx.db.get("reportAccounts", report.accountsId) : null;
  const { publication, encryptedCredentials } = signedUnder ?? (await reportSettings(ctx)).registration;
  return { publication, encryptedCredentials: encryptedCredentials ?? null };
}
/** Where one registration of a report stands, in its own words: "queued" while it is to be done. */
export const stateOf = (report: Pick<Doc<"reports">, "deposit" | "archive" | "registrations">, provider: "crossref" | "zenodo" | "docid") =>
  provider === "crossref" ? report.deposit : provider === "zenodo" ? report.archive : (report.registrations?.docid?.state ?? "none");

/** Times a registration is tried again by itself when its registrar couldn't be reached, a few minutes apart. */
export const REGISTRATION_TRIES = 5;
const RETRY_AFTER_MS = 3 * 60 * 1000;
/** How long one registering action may hold a report: longer than an action can run (15 minutes), so one that died lets go and none overlaps another. */
const LEASE_MS = 16 * 60 * 1000;
/** How soon an action that found the report held looks again. */
const HELD_RETRY_MS = 30 * 1000;
const ERROR_MAX = 500;

/**
 * Hands the registering action a report to register, as it stands: its details, where each registration is, and the
 * registrars' accounts. One action holds a report at a time, so two never make two Zenodo records of it: another
 * that arrives meanwhile looks again shortly. Null when there is nothing for this asking to do.
 */
export const begin = internalMutation({
  args: { reportId: v.id("reports"), rev: v.number() },
  returns: v.union(
    v.null(),
    v.object({
      key: v.string(),
      doi: v.string(),
      withdrawnAt: v.optional(v.number()),
      metadata: metadataValidator,
      series: v.object({ name: v.string(), issn: v.string(), publisher: v.string() }),
      registration: registrationValidator,
      waiting: v.array(providerValidator),
      zenodoVerification: v.optional(zenodoVerificationValidator),
      zenodoRecordId: v.optional(v.string()),
      /** The DOI Zenodo gave it, when it minted its own. */
      zenodoDoi: v.optional(v.string()),
      /** A draft Zenodo already made for this report and never published: it is carried on from, not made again. */
      zenodoDraftId: v.optional(v.string()),
      zenodoDraftRev: v.optional(v.number()),
      /** Crossref took this record's deposit, and hasn't shown the record yet. */
      depositSent: v.boolean(),
      /** Whose own Zenodo account it is archived in, when not Openscholar's (#1237). */
      archiveOwnerId: v.optional(v.id("users")),
      /** Who may get its file, which Zenodo keeps private, or private until a day, when not anyone. */
      fileAccess: v.optional(fileAccessValidator),
      pdf: v.union(v.null(), v.object({ file: fileRefValidator, name: v.string(), pages: v.optional(v.number()) })),
      /** A PDF that replaced the report's, which these registrars are still to be sent. */
      filePending: v.optional(filePendingValidator),
      /** Its cover, which DOCiD shows as the record's poster. */
      cover: v.optional(fileRefValidator),
      /** Where its DOCiD stands: its Handle and DOCiD's record of it, once each exists. */
      docid: v.optional(docidRegistrationValidator),
      supplementArchive: v.optional(supplementArchiveValidator),
      supplementsCited: v.optional(v.string()),
      docidSupplements: v.optional(docidSupplementsValidator),
      publication: publicationSettingsValidator,
      encryptedCredentials: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx, { reportId, rev }) => {
    const report = await ctx.db.get("reports", reportId);
    // Only a report that has gone live has anything registered: live, or withdrawn since. And only its latest asking is done.
    if (!report || report.activatedAt === undefined || report.registrationRev !== rev) return null;
    const now = Date.now();
    if (report.registrationLease !== undefined && report.registrationLease > now) {
      await ctx.scheduler.runAfter(HELD_RETRY_MS, internal.reports.registrar.register, { reportId, rev });
      return null;
    }
    const { metadata } = await detailsOf(ctx, reportId);
    // In the order they happen, and only those still to do.
    const waiting = providersOf(report.registration).filter((provider) => stateOf(report, provider) === "queued");
    if (!metadata || !waiting.length) return null;
    await ctx.db.patch("reports", reportId, { registrationLease: now + LEASE_MS });
    // An action that dies holding the report leaves nothing behind to try again: one more is asked for when its hold
    // runs out, which finds nothing to do if this one finished.
    await ctx.scheduler.runAfter(LEASE_MS + HELD_RETRY_MS, internal.reports.registrar.register, { reportId, rev });
    return {
      key: report.key,
      doi: report.doi,
      ...(report.withdrawnAt !== undefined && { withdrawnAt: report.withdrawnAt }),
      metadata,
      series: await seriesFor(ctx, report),
      registration: report.registration,
      waiting,
      ...(report.zenodoVerification && { zenodoVerification: report.zenodoVerification }),
      ...(report.zenodoRecordId && { zenodoRecordId: report.zenodoRecordId }),
      ...(report.zenodoDoi && { zenodoDoi: report.zenodoDoi }),
      ...(report.zenodoDraftId && { zenodoDraftId: report.zenodoDraftId, zenodoDraftRev: report.zenodoDraftRev }),
      depositSent: report.depositSent === true,
      ...(report.fileAccess && { fileAccess: report.fileAccess }),
      ...(report.archiveOwnerId && { archiveOwnerId: report.archiveOwnerId }),
      pdf: report.pdf ? { file: report.pdf.file, name: report.pdf.name, ...(report.pdf.pages !== undefined && { pages: report.pdf.pages }) } : null,
      ...(report.cover && { cover: report.cover.file }),
      ...(report.filePending && { filePending: report.filePending }),
      ...(report.registrations?.docid && { docid: report.registrations.docid }),
      ...(report.supplementArchive && { supplementArchive: report.supplementArchive }),
      ...(report.supplementsCited && { supplementsCited: report.supplementsCited }),
      ...(report.docidSupplements && { docidSupplements: report.docidSupplements }),
      ...(await accountsOf(ctx, report)),
    };
  },
});

/** The action is done with the report, whatever happened: the next one may take it. */
export const end = internalMutation({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    if (await ctx.db.get("reports", reportId)) await ctx.db.patch("reports", reportId, { registrationLease: undefined });
    return null;
  },
});

/**
 * What the registrars now hold of a report's uploaded supplements (#1697, #1698): the Zenodo record that holds them, or
 * each file DOCiD's record holds. Kept whichever asking it came from, as the record is the report's.
 */
export const supplementsNoted = internalMutation({
  args: { reportId: v.id("reports"), supplementArchive: v.optional(supplementArchiveValidator), docidSupplements: v.optional(docidSupplementsValidator), /** The supplements' DOI Crossref's record of the report now cites. */ crossrefCites: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { reportId, supplementArchive, docidSupplements, crossrefCites }) => {
    if (!(await ctx.db.get("reports", reportId))) return null;
    await ctx.db.patch("reports", reportId, { ...(supplementArchive && { supplementArchive }), ...(docidSupplements && { docidSupplements }), ...(crossrefCites && { supplementsCited: crossrefCites }) });
    return null;
  },
});

/**
 * Sends a report to its registrars once more: the Zenodo record of its supplements was made after Crossref took this
 * asking, and Crossref's record is to point at it.
 */
export const again = internalMutation({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    const report = await ctx.db.get("reports", reportId);
    if (report && report.activatedAt !== undefined) await register(ctx, report);
    return null;
  },
});

/**
 * What a registrar did part-way, kept the moment it happens so a later failure never makes it happen twice:
 * Crossref took the deposit (it is then looked for, not sent again), or Zenodo made a draft (it is carried on from).
 */
export const noted = internalMutation({
  args: { reportId: v.id("reports"), rev: v.number(), depositSent: v.optional(v.boolean()), zenodoDraftId: v.optional(v.string()), docidHandle: v.optional(v.string()), docidSandbox: v.optional(v.boolean()), docidPublicationId: v.optional(v.number()), docidRetired: v.optional(v.boolean()), docidDepositTried: v.optional(v.boolean()), docidFileHandle: v.optional(v.string()), /** The PDF that replaced the report's (its `at`) reached this registrar. */ fileSent: v.optional(v.object({ to: v.union(v.literal("zenodo"), v.literal("docid")), at: v.number() })) },
  returns: v.null(),
  handler: async (ctx, { reportId, rev, depositSent, zenodoDraftId, docidHandle, docidSandbox, docidPublicationId, docidRetired, docidDepositTried, docidFileHandle, fileSent }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report) return null;
    // A registrar has the PDF that replaced the report's: it isn't sent again. One sent before another replaced it
    // leaves the newer one still to send.
    if (fileSent && report.filePending?.at === fileSent.at && report.filePending[fileSent.to]) {
      const { [fileSent.to]: _, at, ...left } = report.filePending;
      await ctx.db.patch("reports", reportId, { filePending: Object.keys(left).length ? { at, ...left } : undefined });
    }
    // A draft is the report's whichever asking made it; a deposit is of the record as that asking had it.
    await ctx.db.patch("reports", reportId, { ...(zenodoDraftId && { zenodoDraftId, zenodoDraftRev: rev }), ...(depositSent && report.registrationRev === rev && { depositSent: true }) });
    // A DOCiD and its record are the report's whichever asking made them: kept at once, never made twice. A Handle
    // is part of what the report's page and the search index show, so it counts as a change.
    if (docidHandle !== undefined || docidPublicationId !== undefined || docidRetired !== undefined || docidDepositTried !== undefined || docidFileHandle !== undefined) {
      const docid = report.registrations?.docid ?? { state: "queued" as const };
      const kept = { registrations: { ...report.registrations, docid: { ...docid, ...(docidHandle && { handle: docidHandle, sandbox: docidSandbox }), ...(docidPublicationId !== undefined && { publicationId: docidPublicationId }), ...(docidRetired !== undefined && { retired: docidRetired }), ...(docidDepositTried !== undefined && { depositTried: docidDepositTried }), ...(docidFileHandle && { fileHandle: docidFileHandle }) } } };
      if (docidHandle && docidHandle !== docid.handle) await touch(ctx, report, kept);
      else await ctx.db.patch("reports", reportId, kept);
    }
    return null;
  },
});

/**
 * Keeps what one registrar answered. `done` moves on to the next; `refused` stops there and tells the team's inbox;
 * `unreached` tries again in a few minutes, a few times, then counts as refused. Answers whether the action goes on
 * to the next registrar: not after anything but `done`, and not for an asking that a newer one replaced. A `done` may
 * carry a note, kept as the registration's error: a part the registrar couldn't take, which doesn't stop the rest.
 */
export const settle = internalMutation({
  args: { reportId: v.id("reports"), rev: v.number(), provider: providerValidator, verification: v.optional(zenodoVerificationValidator), outcome: v.union(v.literal("done"), v.literal("refused"), v.literal("unreached")), error: v.optional(v.string()), zenodoRecordId: v.optional(v.string()), zenodoHost: v.optional(zenodoHostValidator), zenodoDoi: v.optional(v.string()), /** When Zenodo published its record, which its files can change for 30 days after. */ zenodoPublishedAt: v.optional(v.number()) },
  returns: v.boolean(),
  handler: async (ctx, { reportId, rev, provider, verification, outcome, error, zenodoRecordId, zenodoHost, zenodoDoi, zenodoPublishedAt }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report) return false;
    // Its first publication, which a later edit's answer repeats: kept once.
    if (zenodoPublishedAt !== undefined && report.zenodoPublishedAt === undefined) await ctx.db.patch("reports", reportId, { zenodoPublishedAt });
    // Zenodo's record is the report's whichever asking made it: kept even when a newer asking has replaced this one.
    if (zenodoRecordId && (report.zenodoRecordId !== zenodoRecordId || report.zenodoHost !== zenodoHost || (zenodoDoi && report.zenodoDoi !== zenodoDoi))) {
      const kept = { zenodoRecordId, zenodoHost, zenodoDraftId: undefined, zenodoDraftRev: undefined, ...(zenodoDoi && { zenodoDoi }) };
      // A DOI Zenodo minted is part of what the search index holds of the report (./searchIndex.ts): it counts as a change.
      if (zenodoDoi && zenodoDoi !== report.zenodoDoi) await touch(ctx, report, kept);
      else await ctx.db.patch("reports", reportId, kept);
    }
    // Asked to register again since this attempt began: this answer is about an older record.
    if (report.registrationRev !== rev || stateOf(report, provider) !== "queued") return false;
    if (provider === "zenodo") await ctx.db.patch("reports", reportId, { zenodoVerification: verification });
    const mark = (state: "done" | "failed") => (provider === "docid" ? { registrations: { ...report.registrations, docid: { ...report.registrations?.docid, state: state === "done" ? ("registered" as const) : ("failed" as const) } } } : { [provider === "crossref" ? "deposit" : "archive"]: state === "failed" ? "failed" : provider === "crossref" ? "deposited" : "archived" });
    if (outcome === "done") {
      await ctx.db.patch("reports", reportId, { ...mark("done"), registrationError: error?.slice(0, ERROR_MAX), registrationTries: undefined, ...(provider === "crossref" && { depositSent: undefined }) });
      if (provider === "crossref" && process.env.REPORTS_COMMUNITY_ID) {
        await ctx.scheduler.runAfter(0, internal.evidenceLibraries.sourceActions.publishReport, { reportId });
      }
      return true;
    }
    const tries = (report.registrationTries ?? 0) + 1;
    if (outcome === "unreached" && tries < REGISTRATION_TRIES) {
      await ctx.db.patch("reports", reportId, { registrationTries: tries, ...(error && { registrationError: error.slice(0, ERROR_MAX) }) });
      await ctx.scheduler.runAfter(verification ? 30_000 * 2 ** (tries - 1) : RETRY_AFTER_MS, internal.reports.registrar.register, { reportId, rev });
      return false;
    }
    await ctx.db.patch("reports", reportId, { ...mark("failed"), registrationTries: undefined, registrationError: (error ?? "The registrar refused it.").slice(0, ERROR_MAX) });
    await notify(ctx, reportId, verification ? "zenodo-unverified" : "registration-refused");
    return false;
  },
});

/** Recover a known successful publish from before readback was tracked. Only queue a check of that exact revision. */
export const verifyPublished = internalMutation({
  args: { key: v.string(), rev: v.number(), recordId: v.string(), host: zenodoHostValidator },
  returns: v.null(),
  handler: async (ctx, { key, rev, recordId, host }) => {
    const report = await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique();
    if (!report?.activatedAt || report.registrationRev !== rev || report.archive !== "failed" || report.zenodoVerification ||
        report.zenodoRecordId !== recordId || report.zenodoHost !== host || report.filePending?.zenodo ||
        providersOf(report.registration).some((p) => p !== "zenodo" && ["queued", "failed"].includes(stateOf(report, p)))) {
      throw createError("CONFLICT", "This report isn't waiting for verification of that Zenodo record.");
    }
    await ctx.db.patch("reports", report._id, { zenodoVerification: { part: "report", recordId, host }, archive: "queued", registrationTries: undefined, registrationError: undefined });
    await ctx.scheduler.runAfter(0, internal.reports.registrar.register, { reportId: report._id, rev });
    return null;
  },
});

/** A reviewer sends a report whose registration was refused to its registrars again. */
export const { browser: retry, delegated: retryForAccess } = sessionMutation({
  connection: {
    path: "reports/registration:retry",
    description:
      "Sends a live report again to the registrars that refused it (Crossref, Zenodo, DOCiD), as a reviewer, with whatever waited behind them: what was already registered stays as it is. reports/review:get shows a refusal as `deposit` or `archive` failed, with `registrationError` saying what the registrar answered. Refused when nothing was refused, and for a report that never went live.",
    outsideEffect: true,
  },
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, { key }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const report = await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique();
    if (!report || report.activatedAt === undefined) throw createError("NOT_FOUND", "This report isn't live, so it has nothing registered.");
    if (report.deposit !== "failed" && report.archive !== "failed" && report.registrations?.docid?.state !== "failed") throw createError("CONFLICT", "Nothing was refused: its registrations are done or under way.");
    await registerAgain(ctx, report);
    return null;
  },
});

/**
 * Sends a report again to what refused it, and what waited behind it: what was already registered stays as it is. A
 * new asking, so nothing still running for the old one is taken for it.
 */
export async function registerAgain(ctx: MutationCtx, report: Doc<"reports">) {
  const registers = providersOf(report.registration);
  const again = (at: string, done: string) => (at === done ? done : "queued");
  const rev = (report.registrationRev ?? 0) + 1;
  await touch(ctx, report, {
    ...(registers.includes("crossref") && { deposit: again(report.deposit, "deposited") as Doc<"reports">["deposit"] }),
    ...(registers.includes("zenodo") && { archive: again(report.archive, "archived") as Doc<"reports">["archive"] }),
    ...(registers.includes("docid") && { registrations: { ...report.registrations, docid: { ...report.registrations?.docid, state: again(report.registrations?.docid?.state ?? "none", "registered") as "registered" | "queued" } } }),
    registrationRev: rev,
    registrationError: undefined,
    registrationTries: undefined,
    // Sent again whole: a deposit Crossref took and never showed is not waited on any longer.
    depositSent: undefined,
  });
  await ctx.scheduler.runAfter(0, internal.reports.registrar.register, { reportId: report._id, rev });
}

/**
 * What minting at signing needs (plans/identifier-services): the report's key, its DOCiD so far and the DOCiD
 * account. Null for a report that no longer gets one, or already has its Handle.
 */
export const toMint = internalQuery({
  args: { reportId: v.id("reports") },
  returns: v.union(v.null(), v.object({ key: v.string(), /** What DOCiD holds of it until its details are read: its series, or its publisher where the series has no name. */ title: v.string(), description: v.string(), publication: publicationSettingsValidator, encryptedCredentials: v.union(v.string(), v.null()) })),
  handler: async (ctx, { reportId }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report?.registration.docid || report.registrations?.docid?.handle) return null;
    const series = await seriesFor(ctx, report);
    return { key: report.key, ...docidPlaceholder(series, report.key), ...(await accountsOf(ctx, report)) };
  },
});

/** Keeps the Handle DOCiD minted at signing and, when the report cites it, puts it in the line its PDF carries. */
export const mintedAtSigning = internalMutation({
  args: { reportId: v.id("reports"), handle: v.string(), sandbox: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { reportId, handle, sandbox }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report || report.registrations?.docid?.handle) return null;
    // The line stays as it was signed: only the place kept for the DOCiD is filled, as a numbered DOI fills its own
    // (./numbering.ts), whatever the series' wording has become since.
    await touch(ctx, report, {
      registrations: { ...report.registrations, docid: { state: report.registrations?.docid?.state ?? "none", handle, sandbox } },
      registrationError: undefined,
      byline: bylineWith(report.byline, PENDING_DOCID, `https://hdl.handle.net/${handle}`),
    });
    return null;
  },
});

/** DOCiD refused minting at signing: the author is told why on the report, and can ask again. */
export const mintRefused = internalMutation({
  args: { reportId: v.id("reports"), error: v.string() },
  returns: v.null(),
  handler: async (ctx, { reportId, error }) => {
    const report = await ctx.db.get("reports", reportId);
    if (report && !report.registrations?.docid?.handle) await ctx.db.patch("reports", reportId, { registrationError: error.slice(0, ERROR_MAX) });
    return null;
  },
});

// Delivery is independent of the registrars. The community reads the live report back over its own
// authenticated connection, including only the files this community may receive.
async function needsDelivery(ctx: QueryCtx, report: Doc<"reports">, destination: string) {
  if (report.status !== "live" || report.ownSeries || !report.registration.crossref || report.deposit !== "deposited" || !report.doi) return false;
  if (report.communityDelivery?.libraryId === destination && report.communityDelivery.doi === report.doi) return false;
  if (report.registrations?.docid?.sandbox || report.zenodoHost === "sandbox.zenodo.org") return false;
  // A legacy report without signed accounts needs a production archive. Never substitute
  // current credentials for a missing signed account when deciding whether to deliver it.
  if (!report.accountsId && report.zenodoHost !== "zenodo.org") return false;
  const accounts = report.accountsId ? await ctx.db.get("reportAccounts", report.accountsId) : (await reportSettings(ctx)).registration;
  return accounts?.publication.crossref.mode === "custom";
}

export const communityReport = internalQuery({
  args: { reportId: v.id("reports") },
  returns: v.union(v.null(), v.object({ libraryId: v.id("evidenceLibraries"), reportKey: v.string(), doi: v.string() })),
  handler: async (ctx, { reportId }) => {
    const destination = process.env.REPORTS_COMMUNITY_ID;
    const report = await ctx.db.get("reports", reportId);
    if (!destination || !report || !(await needsDelivery(ctx, report, destination))) return null;
    const libraryId = ctx.db.normalizeId("evidenceLibraries", destination);
    if (!libraryId || (await ctx.db.get("evidenceLibraries", libraryId))?.slug !== "openscholar-reports") {
      throw new Error("REPORTS_COMMUNITY_ID must identify the Openscholar Reports community");
    }
    return { libraryId, reportKey: report.key, doi: report.doi };
  },
});

export const communityReceived = internalMutation({
  args: { reportId: v.id("reports"), delivery: communityDeliveryValidator },
  returns: v.null(),
  handler: async (ctx, { reportId, delivery }) => {
    const report = await ctx.db.get("reports", reportId);
    if (report?.doi === delivery.doi && delivery.libraryId === process.env.REPORTS_COMMUNITY_ID) {
      await ctx.db.patch("reports", reportId, { communityDelivery: delivery });
    }
    return null;
  },
});

/** Also covers already published reports and interrupted deliveries. Acknowledged records follow normal source sync. */
export const reconcileCommunity = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const destination = process.env.REPORTS_COMMUNITY_ID;
    if (!destination) return null;
    const batch = await ctx.db.query("reports").withIndex("by_status_and_updatedAt", (q) => q.eq("status", "live")).paginate({ cursor: cursor ?? null, numItems: 50 });
    let delay = 0;
    for (const report of batch.page) {
      if (!(await needsDelivery(ctx, report, destination))) continue;
      await ctx.scheduler.runAfter(delay, internal.evidenceLibraries.sourceActions.publishReport, { reportId: report._id });
      delay += 2000;
    }
    if (!batch.isDone) await ctx.scheduler.runAfter(delay, internal.reports.registration.reconcileCommunity, { cursor: batch.continueCursor });
    return null;
  },
});
