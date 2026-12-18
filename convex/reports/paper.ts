// A published report as the rest of Openscholar reads it (plans/publish-reports): its paper page at /papers/R…, and
// the DOI a community is given for a link to that page. Only a live report, or one withdrawn after going live, is
// ever read here: a report that never went live has no page and nothing finds it.
import { reportPdfName } from "../../lib/reports/download-name";
import { fileAddress } from "../files/read";
import { v } from "convex/values";
import { fileRefValidator } from "../files/validators";
import type { Doc } from "../_generated/dataModel";
import { internalQuery, query, type QueryCtx } from "../_generated/server";
import { getCurrentUser, getIdentity } from "../lib/auth";
import { appClientId } from "../lib/appCalls";
import { actingArg, signedInAs } from "../lib/userActions";
import { isAdmin } from "../admins/access";
import { actorIn } from "../workspaces/actor";
import { detailsOf, mayChange } from "./flow";
import { reportSettings, seriesFor, seriesReader, settingsChangedAt } from "./settings";
import { namedOf } from "../../lib/reports/settings";
import { AUTHORS_LISTED, INSTITUTIONS_LISTED, paperRecordValidator } from "../research/searchValidators";
import { liveReportValidator, metadataValidator, withdrawnReportValidator } from "./validators";
import { liveSupplements, type Metadata, type Supplement, REPORTS_PER_READ, communityGetsFile, fileAccessOf, fileHidden, fullTitle, isAuthor, licenceName, licenceOf, licenceOpen, openFilePath, fileOut, readersGetFile, pdfVersion } from "../../lib/reports/report";

const byKey = (ctx: QueryCtx, key: string) => ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique();

/** A report's DOCiD, once DOCiD gave it one. */
const docidOf = (report: Doc<"reports">) => (report.registrations?.docid?.handle ? { docid: report.registrations.docid.handle } : {});

/**
 * What a report's address shows, to anyone: a live report's details, its PDF and its cover, or that it was withdrawn,
 * with how it was cited. Null for any other key, a report still on its way included.
 */
export const get = query({
  args: { key: v.string() },
  returns: v.union(v.null(), liveReportValidator, withdrawnReportValidator),
  handler: async (ctx, { key }) => {
    const report = await byKey(ctx, key);
    if (!report || (report.status !== "live" && report.withdrawnAt === undefined)) return null;
    const { metadata } = await detailsOf(ctx, report._id);
    if (!metadata) return null;
    const series = await seriesFor(ctx, report);
    if (report.status !== "live") {
      return { state: "withdrawn" as const, key, doi: report.doi, ...docidOf(report), title: metadata.title, authors: metadata.authors.filter(isAuthor).map((author) => author.name).filter(Boolean), year: Number(metadata.date.slice(0, 4)) || null, series: namedOf(series), withdrawnAt: report.withdrawnAt! };
    }
    return {
      state: "live" as const,
      key,
      doi: report.doi,
      ...docidOf(report),
      metadata,
      series,
      // A file its readers can't have yet has no address here, so its page offers none and report.pdf answers not found.
      pdfUrl: report.pdf && readersGetFile(report) ? await fileAddress(ctx, report.pdf.file, openFilePath(key, "pdf", report.pdf.at)) : null,
      fileAccess: fileAccessOf(licenceOf(report), report.fileAccess),
      // Its copy on Zenodo, once archived, where it was archived.
      ...(report.zenodoRecordId && report.zenodoHost && { zenodoUrl: `https://${report.zenodoHost}/records/${report.zenodoRecordId}` }),
      // The cover is a picture of the PDF's first page: shown only to those who may have the PDF.
      coverUrl: report.cover && readersGetFile(report) ? await fileAddress(ctx, report.cover.file, openFilePath(key, "cover", report.cover.at)) : null, ...(report.cover?.shape && readersGetFile(report) && { coverShape: report.cover.shape }),
      updatedAt: report.updatedAt,
    };
  },
});

const namedFile = v.union(v.null(), v.object({ file: fileRefValidator, name: v.string() }));
async function downloadName(ctx: QueryCtx, report: Doc<"reports">, part: "pdf" | "cover" | "next") {
  if (part === "cover") return `${report.key}-page-1.jpg`;
  const details = await detailsOf(ctx, report._id);
  return reportPdfName(report.key, part === "next" ? details.correction?.metadata ?? details.metadata : details.metadata);
}

/**
 * A report's PDF or first-page picture, for whoever its workspace's page shows the file to (those who may change the
 * report, and anyone there once its readers get it) and Openscholar's reviewers; null for anyone else. Read by
 * convex/reports/files.ts `kept` as the person asking, which sends the bytes, so the file store's own address, which
 * works for anyone it is passed to, never leaves the server. Never to an app signed in as someone: an admin's token
 * held by an app would otherwise open every report's.
 */
export const keptFile = internalQuery({
  args: { key: v.string(), part: v.union(v.literal("pdf"), v.literal("cover"), v.literal("next")), ...actingArg },
  returns: namedFile,
  handler: async (caller, { key, part, actingAs }) => {
    // A reviewer's connection asks as the admin it acts for (./review.ts `fileForAccess`).
    const ctx = await signedInAs(caller, actingAs);
    const user = appClientId(await getIdentity(ctx)) ? null : await getCurrentUser(ctx);
    const report = user ? await byKey(ctx, key) : null;
    const file = part === "pdf" ? report?.pdf?.file : part === "next" ? report?.nextPdf?.file : report?.cover?.file;
    if (!user || !report || !file) return null;
    const actor = await actorIn(ctx, user, report.workspaceId);
    // A live report's new PDF is only its own people's and the reviewers' until its changes go live.
    const sees = (actor && (mayChange(actor, report) || (part !== "next" && readersGetFile(report)))) || (await isAdmin(ctx, user._id));
    return sees ? { file, name: await downloadName(ctx, report, part) } : null;
  },
});

/** A report's PDF or first-page picture while it is out for everyone (live, and its readers get it); null otherwise. */
export const outFile = internalQuery({
  args: { key: v.string(), part: v.union(v.literal("pdf"), v.literal("cover")) },
  returns: namedFile,
  handler: async (ctx, { key, part }) => {
    const report = await byKey(ctx, key);
    if (!report || !fileOut(report)) return null;
    const file = part === "pdf" ? report.pdf?.file : report.cover?.file;
    return file ? { file, name: await downloadName(ctx, report, part) } : null;
  },
});

/**
 * A report's supplement's file, by its id (#1697), with the name and type it was uploaded with. `out`: anyone's, while
 * the report's readers get its file and the supplement is one of its own. Otherwise as `keptFile` gives the PDF, and to
 * those who may change the report or review it also one in changes not yet live. Null for anyone else.
 */
export const supplementFile = internalQuery({
  args: { key: v.string(), id: v.string(), out: v.boolean() },
  returns: v.union(v.null(), v.object({ file: v.id("storedFiles"), name: v.string(), type: v.string() })),
  handler: async (ctx, { key, id, out }) => {
    const report = await byKey(ctx, key);
    if (!report) return null;
    const details = await detailsOf(ctx, report._id);
    const own = (m: Metadata | undefined | null) => (m ? liveSupplements(m).find((supplement) => supplement.id === id && supplement.file) : undefined);
    const found = (supplement: Supplement | undefined) => {
      const file = supplement?.file && ctx.db.normalizeId("storedFiles", supplement.file.id);
      return file ? { file, name: supplement!.file!.name, type: supplement!.file!.type } : null;
    };
    if (out) return fileOut(report) ? found(own(details.metadata)) : null;
    const user = appClientId(await getIdentity(ctx)) ? null : await getCurrentUser(ctx);
    if (!user) return null;
    const actor = await actorIn(ctx, user, report.workspaceId);
    if ((actor && mayChange(actor, report)) || (await isAdmin(ctx, user._id))) return found(own(details.metadata) ?? own(details.trying) ?? own(details.correction?.metadata));
    return actor && readersGetFile(report) ? found(own(details.metadata)) : null;
  },
});

/**
 * The key of the report a DOI names, for a link that knows a paper only by its DOI (app/papers/doi): a live report, or
 * one withdrawn after going live, which still has its page. Null for any other DOI.
 */
export const keyByDoi = query({
  args: { doi: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { doi }) => {
    // A DOI is stored as it was reserved, in lower case.
    const report = await ctx.db.query("reports").withIndex("by_doi", (q) => q.eq("doi", doi.trim().toLowerCase())).first();
    return report && (report.status === "live" || report.withdrawnAt !== undefined) ? report.key : null;
  },
});

/**
 * Whether the person reading a live report's page may correct it (its owner, and its workspace's admins), and whether
 * changes of theirs are already waiting. Null for anyone else, signed out included.
 */
export const mine = query({
  args: { key: v.string() },
  returns: v.union(v.null(), v.object({ waiting: v.boolean(), /** Its workspace's address: an organisation's slug, or null for its owner's own. The page is read from any workspace, and the correction opens in the report's. */ slug: v.union(v.string(), v.null()) })),
  handler: async (ctx, { key }) => {
    const user = await getCurrentUser(ctx);
    const report = user && (await byKey(ctx, key));
    if (!user || !report || report.status !== "live") return null;
    const actor = await actorIn(ctx, user, report.workspaceId);
    if (!actor || !mayChange(actor, report)) return null;
    const workspace = await ctx.db.get("workspaces", report.workspaceId);
    const organization = workspace?.kind === "organization" ? await ctx.db.get("organizations", workspace.organizationId) : null;
    return { waiting: report.changes !== undefined, slug: organization?.slug ?? null };
  },
});

/**
 * A live report as the assistant reads a paper (research/papers:get): what its page says of it, by its key. Null for
 * any other key, a report that isn't live included.
 */
export const record = internalQuery({
  args: { key: v.string() },
  returns: v.union(paperRecordValidator, v.null()),
  handler: async (ctx, { key }) => {
    const report = await byKey(ctx, key);
    if (report?.status !== "live") return null;
    const { metadata } = await detailsOf(ctx, report._id);
    if (!metadata) return null;
    const authors = metadata.authors.filter((author) => isAuthor(author) && author.name.trim());
    return {
      id: `https://openscholar.ai/${key}`,
      title: fullTitle(metadata),
      authors: authors.slice(0, AUTHORS_LISTED).map((author) => ({
        name: author.name.slice(0, 120),
        ...(author.affiliations.length && { institutions: author.affiliations.slice(0, INSTITUTIONS_LISTED).map((place) => `${place.name.slice(0, 120)}${place.country ? ` (${place.country})` : ""}`) }),
      })),
      ...(authors.length > AUTHORS_LISTED && { moreAuthors: authors.length - AUTHORS_LISTED }),
      ...(Number(metadata.date.slice(0, 4)) && { year: Number(metadata.date.slice(0, 4)) }),
      published: metadata.date,
      venue: namedOf(await seriesFor(ctx, report)),
      type: metadata.type,
      language: metadata.language,
      doi: report.doi,
      openAccess: licenceOpen(licenceOf(report)) && !fileHidden(fileAccessOf(licenceOf(report), report.fileAccess)),
      ...(metadata.abstract.trim() && { abstract: metadata.abstract.length > 6_000 ? `${metadata.abstract.slice(0, 6_000)}…` : metadata.abstract }),
    };
  },
});

/**
 * Which PDF a live report's page offers (app/papers/[id]/report.pdf, lib/reports/report.ts `pdfVersion`), asked as that
 * address asks it every time; null when one whose file only the people who can change it get, or that is held until a
 * date, offers none.
 */
export const offeredPdf = internalQuery({
  args: { key: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { key }) => {
    const report = await byKey(ctx, key);
    return report?.status === "live" && report.pdf && readersGetFile(report) ? pdfVersion(report.pdf.file) : null;
  },
});

const communityReportValidator = v.union(
  v.null(),
  // Withdrawn after going live: a community that holds it withdraws it too, and is told nothing more of it.
  v.object({ state: v.literal("withdrawn"), key: v.string(), doi: v.string(), docid: v.optional(v.string()), version: v.string() }),
  v.object({
    state: v.literal("live"),
    key: v.string(),
    doi: v.string(),
    /** Its DOCiD's Handle, which the community shows and keeps as it came (EL-41). */
    docid: v.optional(v.string()),
    /** When anything this answer says of the report last changed, as an ISO time: a community that holds an earlier one takes this one. */
    version: v.string(),
    title: v.string(),
    subtitle: v.string(),
    type: v.string(),
    language: v.string(),
    date: v.string(),
    licence: v.string(),
    abstract: v.string(),
    authors: v.array(v.object({ name: v.string(), orcid: v.union(v.string(), v.null()), openalexId: v.union(v.string(), v.null()), organisation: v.boolean(), affiliations: metadataValidator.fields.authors.element.fields.affiliations })),
    keywords: v.array(v.string()),
    // The rest of the details a community's record can take, or its deposits: everything but the references, whose
    // thousand DOIs would make a request of 25 reports too large to answer.
    topics: metadataValidator.fields.topics,
    sdgs: metadataValidator.fields.sdgs,
    studyDesigns: metadataValidator.fields.studyDesigns,
    countries: metadataValidator.fields.countries,
    funding: metadataValidator.fields.funding,
    relations: metadataValidator.fields.relations,
    /** Its supplements still its own: a link, or a file the community gets as it gets the PDF (#949). */
    supplements: v.array(v.object({ id: v.string(), title: v.string(), description: v.string(), url: v.optional(v.string()), file: v.optional(v.object({ name: v.string(), type: v.string(), bytes: v.number() })) })),
    series: v.string(),
    pdfFilename: v.string(),
    /** Which PDF it gets (lib/reports/report.ts `pdfVersion`), or null for none: convex/evidenceLibraries/paperLinks.ts gives its address. */
    pdfVersion: v.union(v.string(), v.null()),
  }),
);

/**
 * The reports these DOIs name, for a community that adds papers by DOI (OpenDevEd/new-el#814): each live report's
 * details as its page shows them, a withdrawn one as withdrawn, and null for a DOI that is no report of ours or one
 * that never went live. In the order asked.
 */
export const forCommunity = internalQuery({
  args: { dois: v.array(v.string()), /** The community asking, which gets a file readers alone may have only when it was agreed. */ libraryId: v.string() },
  returns: v.array(communityReportValidator),
  handler: async (ctx, { dois, libraryId }) => {
    const seriesOf = seriesReader(ctx, (await reportSettings(ctx)).series);
    // Its series' name is part of the answer, and it is the settings' to change.
    const changedAt = await settingsChangedAt(ctx);
    const version = (at: number) => new Date(Math.max(at, changedAt)).toISOString();
    return await Promise.all(
      // A report's details can be large, and a query reads at most 16 MiB: the caller asks a few at a time.
      dois.slice(0, REPORTS_PER_READ).map(async (doi) => {
        // A DOI is stored as it was reserved, in lower case.
        // A report with only a DOCiD has no DOI, and is never found by one.
        const report = doi.trim() ? await ctx.db.query("reports").withIndex("by_doi", (q) => q.eq("doi", doi.trim().toLowerCase())).first() : null;
        if (!report) return null;
        if (report.status !== "live") return report.withdrawnAt === undefined ? null : { state: "withdrawn" as const, key: report.key, doi: report.doi, ...docidOf(report), version: version(report.updatedAt) };
        const { metadata, authorIdsAt } = await detailsOf(ctx, report._id);
        if (!metadata) return null;
        // Whether this community gets the report's files: its PDF, and its uploaded supplements with it.
        const getsFile = communityGetsFile(fileAccessOf(licenceOf(report), report.fileAccess), report.pdfCommunities?.some((id) => id === libraryId) ?? false);
        return {
          state: "live" as const,
          key: report.key,
          doi: report.doi,
          ...docidOf(report),
          // Every change to a report moves its `updatedAt`: an edit made while it was withdrawn, and its reinstatement, too.
          version: version(Math.max(report.updatedAt, authorIdsAt ?? 0)),
          title: metadata.title,
          subtitle: metadata.subtitle,
          type: metadata.type,
          language: metadata.language,
          date: metadata.date,
          licence: licenceName(metadata.licence),
          abstract: metadata.abstract,
          authors: metadata.authors.filter((author) => isAuthor(author) && author.name.trim()).map((author) => ({ name: author.name, orcid: author.orcid || null, openalexId: author.openalexId, organisation: !!author.organisation, affiliations: author.affiliations })),
          keywords: metadata.keywords,
          topics: metadata.topics,
          sdgs: metadata.sdgs,
          studyDesigns: metadata.studyDesigns,
          countries: metadata.countries,
          funding: metadata.funding,
          relations: metadata.relations,
          // Its supplements still its own (#949): a linked one where it is; an uploaded one only where the community gets
          // the report's files, which ./paperLinks.ts gives the address of.
          supplements: liveSupplements(metadata).flatMap((supplement) => (supplement.file && !getsFile ? [] : [{ id: supplement.id, title: supplement.title, description: supplement.description, ...(supplement.url && { url: supplement.url }), ...(supplement.file && { file: { name: supplement.file.name, type: supplement.file.type, bytes: supplement.file.bytes } }) }])),
          series: namedOf(await seriesOf(report)),
          pdfFilename: reportPdfName(report.key, metadata),
          pdfVersion: report.pdf && getsFile ? pdfVersion(report.pdf.file) : null,
        };
      }),
    );
  },
});

/** A live report's DOI by its key, for a community that was given a link to its page; null for any other key. */
export const doiOf = internalQuery({
  args: { key: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { key }) => {
    const report = await byKey(ctx, key);
    return report?.status === "live" ? report.doi : null;
  },
});
