import { signedInAs as accessContext, forConnections, sessionMutation, sessionQuery } from "../lib/userActions";
import { internalQuery as accessQuery } from "../lib/functions";
// Openscholar Reports' settings (plans/publish-reports): whether publishing is on, whether a person reviews every
// report, the series, the model that reads a PDF's details, the checks and the agreement. Admins change them at
// Settings > Admin > Publishing. Registrar accounts are saved by ./publicationActions.ts.
//
// The series has one row. A workspace can be given settings of its own, a section of that page at a time (Settings >
// Admin > Workspace publishing): its reports then take those sections from its own row, and the rest from the series'.
import { SERVICES, SERVICE_IDS, SETTINGS_PROBLEM, connectedOf, settingsProblem, type Identifiers } from "../../lib/reports/identifiers";
import { agreementProblem } from "../../lib/reports/agreement";
import type { PublicationSettings } from "../evidenceLibraries/publicationValidators";
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, query, type MutationCtx, type QueryCtx } from "../lib/functions";
import { requireAdmin } from "../admins/access";
import { getCurrentUser, refuseApps } from "../lib/auth";
import { createError } from "../lib/errors";
import { personName } from "../lib/people";
import { actorIn } from "../workspaces/actor";
import { taskModels } from "../ai/serverModel";
import { requireAvailableModel, requireEffort, requireTaskModel } from "../models/catalog";
import { effortValidator, modelSummaryValidator } from "../aiModelConfig/validators";
import { keptCustomOf, keptCustomValidator, publicationSettingsValidator } from "../evidenceLibraries/publicationValidators";
import type { Effort } from "../../lib/ai/core/call-options";
import { AGREEMENT_MAX, CHECK_NAME_MAX, CHECK_TEXT_MAX, MAX_CHECKS, MAX_OWN_WORKSPACES, REPORT_DEFAULTS, SECTIONS, allowedPlaces, type Landings, SERIES_TEXT_MAX, canRegister, currentCheck, checkSkipped, numberedDoi, numberedUnder, seriesOf, seriesProblem, type Check, type Section, type Series, type SeriesProblem } from "../../lib/reports/settings";
import { PRICE_MAX, isPrice, nothingCosts, offeredOf, type Prices } from "../../lib/reports/report";
import { checkSummariesValidator, identifiersValidator, intakeValidator, landingsValidator, nthsValidator, numbersValidator, pricesValidator, scopeValidator, sectionsValidator, seriesValidator, takingValidator } from "./validators";
import { latestActivations } from "./intake";
import { nthsOf, takingOf, type Intake } from "../../lib/reports/intake";

/** What a check runs as: a decision model answers it, or an LLM that returns a structured answer. */
const CHECK_TASK = "screening";
/** What reading a PDF's details runs as. */
const READING_TASK = "extraction";

type SiteRow = Doc<"reportSettings">;
type OwnRow = Doc<"workspaceReportSettings">;

/** The settings by section of the Publishing page (lib/reports/settings.ts `SECTIONS`). */
export type Sections = {
  publishing: { enabled: boolean; humanReview: boolean };
  intake: Intake;
  prices: Prices;
  series: Series;
  registration: NonNullable<OwnRow["registration"]>;
  identifiers: Identifiers;
  landing: Landings;
  metadata: { modelId: string; effort?: Effort };
  checks: { checks: Check[]; version: number };
  agreement: { version: number; text: string; updatedAt?: number };
};

/** The series' settings by section: its row, over what the series starts with. */
function sectionsOf(row: SiteRow | null): Sections {
  const kept = { ...REPORT_DEFAULTS, ...row };
  const effort = kept.metadataEffort as Effort | undefined;
  return {
    publishing: { enabled: kept.enabled, humanReview: kept.humanReview },
    intake: kept.intake,
    prices: { ...REPORT_DEFAULTS.prices, ...row?.prices },
    // A row saved before the namespace was the series' own keeps it with its Crossref account.
    series: { ...REPORT_DEFAULTS.series, ...(row?.publication.crossref.suffixNamespace && { namespace: row.publication.crossref.suffixNamespace }), ...row?.series },
    registration: {
      publication: kept.publication,
      ...(row?.encryptedCredentials && { encryptedCredentials: row.encryptedCredentials }),
      ...(row?.customAccounts && { customAccounts: row.customAccounts }),
      ...(row?.encryptedCustomCredentials && { encryptedCustomCredentials: row.encryptedCustomCredentials }),
      ...(row?.publicationSavedAt !== undefined && { savedAt: row.publicationSavedAt }),
      ...(row?.accountsId && { accountsId: row.accountsId }),
      ...(row?.zenodoOwner && { zenodoOwner: row.zenodoOwner }),
    },
    identifiers: kept.identifiers,
    landing: kept.landing,
    metadata: { modelId: kept.metadataModelId, ...(effort && { effort }) },
    checks: { checks: kept.checks, version: kept.checksVersion },
    agreement: kept.agreement,
  };
}

/** A section as the series' row keeps it, in fields of the row's own. */
const ROW: { [S in Section]: (value: Sections[S]) => Partial<Omit<SiteRow, "_id" | "_creationTime">> } = {
  publishing: (publishing) => publishing,
  intake: (intake) => ({ intake }),
  prices: (prices) => ({ prices }),
  series: (series) => ({ series }),
  registration: ({ publication, encryptedCredentials, customAccounts, encryptedCustomCredentials, savedAt, accountsId, zenodoOwner }) => ({ publication, encryptedCredentials, customAccounts, encryptedCustomCredentials, publicationSavedAt: savedAt, accountsId, zenodoOwner }),
  identifiers: (identifiers) => ({ identifiers }),
  landing: (landing) => ({ landing }),
  metadata: ({ modelId, effort }) => ({ metadataModelId: modelId, metadataEffort: effort }),
  checks: ({ checks, version }) => ({ checks, checksVersion: version }),
  agreement: (agreement) => ({ agreement }),
};

export const ownRow = (ctx: QueryCtx, workspaceId: Id<"workspaces">) => ctx.db.query("workspaceReportSettings").withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId)).unique();

/** The sections of its own a workspace uses: those it has and doesn't follow the series in. */
export const inUse = (kept: Pick<OwnRow, Section | "following"> | null): Section[] => (kept ? SECTIONS.filter((section) => kept[section] !== undefined && !kept.following.includes(section)) : []);

/** A section of its own that a workspace uses, as its row keeps it; undefined where it follows the series in it. */
const ownSection = <S extends Section>(kept: OwnRow | null, section: S) => (kept && inUse(kept).includes(section) ? kept[section] : undefined);

/** Whether publishing is open under these settings: switched on, with a way to register a report. */
const openOf = (settings: Pick<ReportSettings, "enabled" | "publication" | "identifiers">) => settings.enabled && canRegister(settings.publication, settings.identifiers);

/**
 * A workspace's own sections as its reports read them. Its checks and its agreement are kept by version alone, so its
 * row stays small enough for a list to read every workspace's: their words are the version's (`reportCheckVersions`,
 * `reportAgreementVersions`).
 */
async function ownSections(ctx: QueryCtx, kept: OwnRow | null, sections: Section[]): Promise<Partial<Sections>> {
  if (!kept) return {};
  const own: Partial<Sections> = Object.fromEntries(sections.filter((section) => section !== "checks" && section !== "agreement").map((section) => [section, kept[section]]));
  // A series made its own before authors could change their DOI lets them change nothing.
  if (own.series) own.series = { ...own.series, doiEdit: own.series.doiEdit ?? REPORT_DEFAULTS.series.doiEdit };
  if (sections.includes("checks") && kept.checks) {
    const { version } = kept.checks;
    const row = await ctx.db.query("reportCheckVersions").withIndex("by_version", (q) => q.eq("version", version)).unique();
    if (!row) throw createError("NOT_FOUND", `This workspace's checks (version ${version}) are missing.`);
    own.checks = { checks: row.checks, version };
  }
  if (sections.includes("agreement") && kept.agreement) {
    const { version } = kept.agreement;
    const row = await ctx.db.query("reportAgreementVersions").withIndex("by_version", (q) => q.eq("version", version)).unique();
    if (!row) throw createError("NOT_FOUND", `This workspace's agreement (version ${version}) is missing.`);
    own.agreement = { ...kept.agreement, text: row.text };
  }
  return own;
}

const flat = ({ publishing, intake, prices, series, registration, identifiers, landing, metadata, checks, agreement }: Sections) => ({
  ...publishing,
  intake,
  prices,
  series,
  registration,
  publication: registration.publication,
  identifiers,
  landing,
  metadataModelId: metadata.modelId,
  metadataEffort: metadata.effort,
  checks: checks.checks,
  checksVersion: checks.version,
  agreement,
});

/**
 * The settings a workspace's reports get: its own sections over the series'. With no workspace, the series' own.
 * `own` names the sections that are the workspace's.
 */
export async function reportSettings(ctx: QueryCtx, workspaceId?: Id<"workspaces"> | null) {
  const row = await ctx.db.query("reportSettings").first();
  const kept = workspaceId ? await ownRow(ctx, workspaceId) : null;
  const own = inUse(kept);
  return { ...flat({ ...sectionsOf(row), ...(await ownSections(ctx, kept, own)) }), own, updatedAt: Math.max(row?.updatedAt ?? 0, kept?.updatedAt ?? 0) };
}
export type ReportSettings = Awaited<ReturnType<typeof reportSettings>>;

/**
 * Whether a person reviews every report, for each workspace a list's reports are from: the series' switch, or the
 * workspace's own where its Publishing section is. Every workspace's own settings are read once.
 */
export async function reviewedIn(ctx: QueryCtx) {
  const site = (await reportSettings(ctx)).humanReview;
  const own = new Map((await ctx.db.query("workspaceReportSettings").take(MAX_OWN_WORKSPACES)).flatMap((kept) => (ownSection(kept, "publishing") ? [[kept.workspaceId, ownSection(kept, "publishing")!.humanReview] as const] : [])));
  return (workspaceId: Id<"workspaces">) => own.get(workspaceId) ?? site;
}

/** Whether a person reviews every report of one workspace's (`reviewedIn`), read without the rest of its settings. */
export async function humanReviewOf(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const kept = await ownRow(ctx, workspaceId);
  return ownSection(kept, "publishing")?.humanReview ?? (await ctx.db.query("reportSettings").first())?.humanReview ?? REPORT_DEFAULTS.humanReview;
}

/**
 * Reads the series each of a list's reports was signed in: the name and publisher it was signed under, and the ISSN
 * it went live with. One not yet live reads the ISSN that series has now, its workspace's own or the series'. A
 * workspace's settings are read once.
 */
export function seriesReader(ctx: QueryCtx, site: Pick<Series, "name" | "issn">) {
  const read = new Map<Id<"workspaces">, Promise<Pick<Series, "name" | "issn"> | undefined>>();
  return async (report: Pick<Doc<"reports">, "workspaceId" | "seriesName" | "publisher" | "ownSeries" | "issn">) => {
    if (!report.ownSeries || report.issn !== undefined) return seriesOf(report, site);
    if (!read.has(report.workspaceId)) read.set(report.workspaceId, ownRow(ctx, report.workspaceId).then((kept) => kept?.series));
    return seriesOf(report, (await read.get(report.workspaceId)) ?? site);
  };
}
/** The series one report was signed in (`seriesReader`). */
export const seriesFor = async (ctx: QueryCtx, report: Parameters<ReturnType<typeof seriesReader>>[0]) => seriesReader(ctx, (await reportSettings(ctx)).series)(report);

/** When any series' settings last changed, the series' own or a workspace's: a new name changes the record of every report signed before reports kept theirs. */
export async function settingsChangedAt(ctx: QueryCtx) {
  const row = await ctx.db.query("reportSettings").first();
  const latest = await ctx.db.query("workspaceReportSettings").withIndex("by_updatedAt").order("desc").first();
  return Math.max(row?.updatedAt ?? 0, latest?.updatedAt ?? 0);
}

/**
 * The settings row, made from the defaults the first time anything is saved, with the versions of the checks and
 * the agreement that a report started from then on records.
 */
export async function settingsRow(ctx: MutationCtx) {
  const row = await ctx.db.query("reportSettings").first();
  if (row) return row;
  const { checks, checksVersion, agreement } = REPORT_DEFAULTS;
  await ctx.db.insert("reportCheckVersions", { version: checksVersion, checks });
  await ctx.db.insert("reportAgreementVersions", { version: agreement.version, text: agreement.text });
  const id = await ctx.db.insert("reportSettings", { ...REPORT_DEFAULTS, updatedAt: Date.now() });
  return (await ctx.db.get("reportSettings", id))!;
}

/**
 * The registrar accounts a report signed now keeps (`reportAccounts`): the row of the accounts in use, made for the
 * first report signed under them.
 */
export async function accountsFor(ctx: MutationCtx, workspaceId: Id<"workspaces">, settings: ReportSettings) {
  const { accountsId, publication, encryptedCredentials, zenodoOwner } = settings.registration;
  if (accountsId) return accountsId;
  const made = await ctx.db.insert("reportAccounts", { publication, ...(encryptedCredentials && { encryptedCredentials }), ...(zenodoOwner && { zenodoOwner }) });
  const kept = await editing(ctx, settings.own.includes("registration") ? workspaceId : undefined, "registration");
  await kept.save({ ...kept.now, accountsId: made });
  return made;
}

const FOLLOWS = "This workspace follows the series here. Switch the section to its own to change it.";

/**
 * A section as a change to it reads and saves it: the series', on its row, or a workspace's own. A workspace's is
 * changed only while it is in use: one that follows the series there has nothing of its own to change.
 */
export async function editing<S extends Section>(ctx: MutationCtx, workspaceId: Id<"workspaces"> | undefined, section: S): Promise<{ now: Sections[S]; save: (next: Sections[S]) => Promise<void> }> {
  const site = await settingsRow(ctx);
  if (!workspaceId) return { now: sectionsOf(site)[section], save: (next) => ctx.db.patch("reportSettings", site._id, { ...ROW[section](next), updatedAt: Date.now() }) };
  const kept = await ownRow(ctx, workspaceId);
  if (!kept || !inUse(kept).includes(section)) throw createError("CONFLICT", FOLLOWS);
  const now = (await ownSections(ctx, kept, [section]))[section] as Sections[S];
  return { now, save: (next) => ctx.db.patch("workspaceReportSettings", kept._id, { [section]: keptOf(section, next), updatedAt: Date.now() }) };
}

/** A section as a workspace's row keeps it: its checks and its agreement by version (`ownSections`). */
function keptOf<S extends Section>(section: S, value: Sections[S]) {
  if (section === "checks") return { version: (value as Sections["checks"]).version };
  if (section === "agreement") return (({ text: _text, ...kept }) => kept)(value as Sections["agreement"]);
  return value;
}

/**
 * The number a new version of the checks or of the agreement takes: one more than any there is, whoever's it is. A
 * report records the version it was checked and signed under, so a number names one wording wherever it was signed.
 */
async function nextVersion(ctx: QueryCtx, table: "reportCheckVersions" | "reportAgreementVersions", now: number) {
  const latest = await ctx.db.query(table).withIndex("by_version").order("desc").first();
  return Math.max(latest?.version ?? 0, now) + 1;
}

/** What follows a change to a scope's settings, told from what applied before it and what applies now. */
export async function settled(ctx: MutationCtx, workspaceId: Id<"workspaces"> | undefined, before: ReportSettings) {
  const after = await reportSettings(ctx, workspaceId);
  // Review switched off releases what waited only for it (./review.ts `release`).
  if (before.humanReview && !after.humanReview) {
    await ctx.scheduler.runAfter(0, internal.reports.review.release, { ...(workspaceId && { workspace: workspaceId }) });
    await ctx.scheduler.runAfter(0, internal.reports.review.tellReleased, { ...(workspaceId && { workspace: workspaceId }) });
  }
  // Numbered DOIs go on from Crossref's highest, read now so the page says where the next one starts (./numbering.ts).
  // A read Crossref never answered left nothing: any later save of these settings asks again.
  const under = numberedUnder(after.publication, after.series);
  if (under && (under !== numberedUnder(before.publication, before.series) || !(await ctx.db.query("reportNumbers").withIndex("by_under", (q) => q.eq("under", under)).first()))) await ctx.scheduler.runAfter(0, internal.reports.numbering.read, { under });
}

/**
 * Identifier settings as they may be kept: a service is used only with its account set under Registration, Zenodo
 * goes with every Crossref DOI, an add-on is whole dollars, and every pick an author can make leaves the byline
 * something to print. Anything else is refused with what to change.
 */
function keptIdentifiers(asked: Identifiers, publication: PublicationSettings): Identifiers {
  const connected = connectedOf(publication);
  const ids = structuredClone(asked);
  for (const id of SERVICE_IDS) {
    const service = ids.services[id];
    if (service.mode !== "off" && !connected[id]) throw createError("VALIDATION_ERROR", `Set ${SERVICES[id].name}'s account under Registration before reports use it.`);
    if (!Number.isInteger(service.price) || service.price < 0 || service.price > PRICE_MAX) throw createError("VALIDATION_ERROR", `What ${SERVICES[id].name} adds is a whole number of dollars, from 0 to ${PRICE_MAX}.`);
  }
  // The copy a Crossref DOI leads to (#1465).
  if (ids.services.crossref.mode !== "off" && connected.zenodo) ids.services.zenodo.mode = "required";
  const printables = SERVICE_IDS.filter((id) => SERVICES[id].printable !== false);
  if (ids.citeFirst.length !== printables.length || printables.some((id) => !ids.citeFirst.includes(id))) throw createError("VALIDATION_ERROR", "List each service that can be printed in the byline once.");
  const problem = settingsProblem(ids);
  if (problem) throw createError("VALIDATION_ERROR", SETTINGS_PROBLEM[problem]);
  return ids;
}

/** Text an admin typed, trimmed, refused when it is empty or longer than its box allows. */
function text(value: string, what: string, max: number, { empty = false } = {}) {
  const trimmed = value.trim();
  if (!trimmed && !empty) throw createError("VALIDATION_ERROR", `Enter ${what}.`);
  if (trimmed.length > max) throw createError("VALIDATION_ERROR", `Keep ${what} to ${max.toLocaleString("en")} characters.`);
  return trimmed;
}

/** What the server says of an agreement whose fee or byline can't be left out of it. */
const AGREEMENT_PROBLEM = {
  fee: "Keep [fee] in a numbered section of its own, such as \"## 7. Fee\": the section is left out of the agreement for a report that costs nothing.",
  byline: "Keep [byline] in a numbered clause, such as \"2.2. The Work will carry the byline [byline]\": the clause is left out of the agreement where no byline is asked for.",
};

/**
 * What the server says of each thing wrong with a series (lib/reports/settings.ts `seriesProblem`), in the page's own
 * English words (`publishReports.settings` in messages/en-GB.json): the page says them in its language before it asks.
 */
const SERIES_PROBLEM: Record<SeriesProblem, string> = {
  namespaceNeeded: "Enter the namespace its DOIs go under.",
  namespaceInvalid: "Use lowercase letters, digits, dots, dashes and underscores, starting and ending with a letter or digit.",
  publisherNeeded: "Enter who publishes the series.",
  bylineNamesSeries: "The byline names the series with {series}, and the series has no name. Name the series, or take {series} out of the byline.",
  bylineNeeded: "Enter the byline.",
  bylineNeedsDoi: "The byline needs {doi} in it, which becomes each report's DOI.",
  bylineNeedsLicence: "The byline needs {licence} in it, which becomes each report's licence.",
  notIssn: "That isn't an ISSN. One looks like 2049-3630, and its last digit is a check on the rest.",
};

/** A workspace as the admins' pages name it: an organization, or the person whose own it is. */
const workspaceCardValidator = v.object({ kind: v.union(v.literal("person"), v.literal("organization")), name: v.string(), detail: v.optional(v.string()), imageUrl: v.optional(v.string()), colour: v.optional(v.string()) });
export async function workspaceCard(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const workspace = await ctx.db.get("workspaces", workspaceId);
  if (workspace?.kind === "organization") {
    const organization = await ctx.db.get("organizations", workspace.organizationId);
    return organization ? { kind: "organization" as const, name: organization.name, ...(organization.imageUrl && { imageUrl: organization.imageUrl }), ...(organization.colour && { colour: organization.colour }) } : null;
  }
  const person = workspace ? await ctx.db.get("users", workspace.userId) : null;
  if (!person) return null;
  const name = personName(person);
  return { kind: "person" as const, name: name || person.email, ...(name && { detail: person.email }), ...(person.avatarUrl && { imageUrl: person.avatarUrl }) };
}

/** A workspace by its ID, for the admins' pages that are about one; null for an ID that is no workspace's. */
export const { browser: workspace, delegated: workspaceForAccess } = sessionQuery({
  connection: {
    path: "reports/settings:workspace",
    description:
      "Names a workspace by its ID, for an admin: an organization's `name` and logo, or a person's name with their email as `detail`. Null for an ID that is no workspace's. organizations/libraryAccess:list and listPeople find a workspace's ID, with what publishing settings of its own it has.",
  },
  args: { id: v.string() },
  returns: v.union(v.null(), v.object({ ...workspaceCardValidator.fields, _id: v.id("workspaces") })),
  handler: async (ctx, args) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const id = ctx.db.normalizeId("workspaces", args.id);
    const card = id && (await workspaceCard(ctx, id));
    return card ? { ...card, _id: id! } : null;
  },
});

/**
 * What the admins' list of workspaces says of each one's own publishing settings: how many sections are its own; and
 * from its own Series section, its DOI namespace when that isn't the series', how many DOIs Crossref holds under it
 * where it numbers them, and whether it publishes without the byline. And whether nothing it offers its authors
 * costs anything (lib/reports/report.ts `nothingCosts` of `offeredOf`).
 */
export const publishingSummaryValidator = v.object({ own: v.number(), namespace: v.optional(v.string()), dois: v.optional(v.number()), bylineOff: v.optional(v.boolean()), free: v.optional(v.boolean()) });
export async function publishingSummaries(ctx: QueryCtx) {
  const site = sectionsOf(await ctx.db.query("reportSettings").first());
  return async (workspaceId: Id<"workspaces">) => {
    const kept = await ownRow(ctx, workspaceId);
    const own = inUse(kept);
    const series = ownSection(kept, "series") ?? null;
    const prices = ownSection(kept, "prices");
    const identifiers = ownSection(kept, "identifiers");
    const registration = ownSection(kept, "registration");
    const publication = (registration ?? site.registration).publication;
    const under = series ? numberedUnder(publication, series) : null;
    const held = under ? await ctx.db.query("reportNumbers").withIndex("by_under", (q) => q.eq("under", under)).unique() : null;
    return {
      own: own.length,
      ...(series && series.namespace !== site.series.namespace && { namespace: series.namespace }),
      ...(held?.inCrossref && { dois: held.inCrossref }),
      ...(series?.bylineOff && { bylineOff: true }),
      // By what it offers its authors, its own accounts counted: a service the series charges for that this
      // workspace's Registration leaves off is never offered here. Its own page says the same of it.
      ...(nothingCosts(offeredOf({ prices: { ...site.prices, ...prices }, identifiers: identifiers ?? site.identifiers, publication })) && { free: true }),
    };
  };
}

/** Everything the admin's Settings shows, the series' or a workspace's. A check's or the reader's `model` is null when its model has left the catalog. */
export const { browser: admin, delegated: adminForAccess } = sessionQuery({
  connection: {
    path: "reports/settings:admin",
    description:
      "Reads the publishing settings as Openscholar's admins set them: the series' own, which every workspace follows, or with `workspace`, a workspace's ID, that workspace's, where `own` names the sections that are its own and the rest read as the series'. " +
      "`enabled` is whether publishing is open at all, and `humanReview` whether a reviewer reads every report or only the ones a check flagged. `series` is its name, its ISSN, the `byline` each PDF carries (`bylineOff` when none is asked for), its publisher, the `namespace` its DOIs are under, how they end (`numbering`: key, with each report's key, or numbered, with the namespace's next number, where `numbers` says what comes next) and what an author may change of their DOI (`doiEdit`: none, number or suffix). " +
      "`prices` is what publishing costs in whole US dollars, by licence: standard (CC BY and CC BY-SA), other (any other open licence) and closed (an author's own licence that isn't open). `identifiers` says which registration services (crossref, zenodo, docid) are required, optional or off, what each adds to the price, and how many optional ones an author picks (`choose`). `landing` says where a report's Crossref DOI may lead: its `page` here, its page with a `notice` that sends the reader on, or an `official` page elsewhere. " +
      "`publication` is the registrar accounts in use, without their secrets. `metadataModel` is the model that reads a PDF's details. `checks` are the questions asked of every report, each with its model, how sure it must be (`threshold`, 0 to 1), whether failing it stops the report (`blocking`) and whether it is on. `agreement` is the text authors sign, with its version. New reports' opening times and limits are read with reports/intake:admin.",
  },
  args: { workspace: scopeValidator },
  returns: v.object({
    enabled: v.boolean(),
    humanReview: v.boolean(),
    series: seriesValidator,
    /** What publishing a report costs, in whole US dollars, by its licence's tier. */
    prices: pricesValidator,
    identifiers: identifiersValidator,
    /** Which places a report's Crossref DOI may lead to. */
    landing: landingsValidator,
    publication: publicationSettingsValidator,
    publicationSavedAt: v.union(v.number(), v.null()),
    publicationCustom: keptCustomValidator,
    metadataModel: v.union(modelSummaryValidator, v.null()),
    metadataEffort: v.optional(effortValidator),
    checks: checkSummariesValidator,
    checksVersion: v.number(),
    /** `next` is the version a change to it would be saved as (`nextVersion`). */
    agreement: v.object({ version: v.number(), text: v.string(), updatedAt: v.union(v.number(), v.null()), next: v.number() }),
    /** Where its numbered DOIs go on from, once Crossref has been read; null where they end with each report's key. */
    numbers: v.union(numbersValidator, v.null()),
    /** On a workspace's page: the sections that are its own. The rest show the series'. */
    own: sectionsValidator,
  }),
  handler: async (ctx, { workspace: workspaceId }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const settings = await reportSettings(ctx, workspaceId);
    const models = taskModels(ctx);
    const reader = await models.slug(settings.metadataModelId, settings.metadataEffort, READING_TASK);
    const under = numberedUnder(settings.publication, settings.series);
    const held = under ? await ctx.db.query("reportNumbers").withIndex("by_under", (q) => q.eq("under", under)).unique() : null;
    return {
      enabled: settings.enabled,
      humanReview: settings.humanReview,
      series: settings.series,
      prices: settings.prices,
      identifiers: settings.identifiers,
      landing: settings.landing,
      publication: settings.publication,
      publicationSavedAt: settings.registration.savedAt ?? null,
      publicationCustom: keptCustomOf(settings.publication, settings.registration.customAccounts),
      metadataModel: await models.summary(reader?.modelId ?? null),
      ...(reader?.effort && { metadataEffort: reader.effort }),
      checks: await Promise.all(
        settings.checks.map(async (check) => {
          const pick = await models.slug(check.modelId, check.effort, CHECK_TASK);
          // The effort the model still takes, which may no longer be the one saved.
          const { effort: _saved, ...kept } = check;
          return { ...kept, ...(pick?.effort && { effort: pick.effort }), model: await models.summary(pick?.modelId ?? null) };
        }),
      ),
      checksVersion: settings.checksVersion,
      agreement: { version: settings.agreement.version, text: settings.agreement.text, updatedAt: settings.agreement.updatedAt ?? null, next: await nextVersion(ctx, "reportAgreementVersions", settings.agreement.version) },
      numbers: held && under ? { count: held.inCrossref ?? 0, next: numberedDoi(under, held.next, held.width).slice(under.length + 1) } : null,
      own: settings.own,
    };
  },
});

/**
 * The settings of the workspace a page is opened in: the one it names, while the person is in it, or their own when
 * it names none. The series' for someone signed out, outside it, or whose own workspace isn't made yet: the sidebar
 * asks on every page, and must always get an answer.
 */
async function settingsHere(ctx: QueryCtx, workspaceId: Id<"workspaces"> | undefined) {
  const user = await getCurrentUser(ctx);
  const here = !user ? null : workspaceId ? ((await actorIn(ctx, user, workspaceId)) ? workspaceId : null) : ((await ctx.db.query("workspaces").withIndex("by_userId", (q) => q.eq("userId", user._id)).unique())?._id ?? null);
  return { settings: await reportSettings(ctx, here), limits: here ?? undefined };
}

/** Whether publishing is open in the workspace a page is opened in: the sidebar's Publish item, on every page. */
export const open = query({
  args: { workspaceId: v.optional(v.id("workspaces")) },
  returns: v.boolean(),
  handler: async (ctx, { workspaceId }) => {
    const { settings } = await settingsHere(ctx, workspaceId);
    return openOf(settings);
  },
});

/**
 * What the Publish page reads, signed in or not: whether publishing is open in the workspace it is opened in, the
 * series, the agreement to sign, and the checks a report runs, by name. Nothing here is an admin's alone: no account,
 * no model, no question, no limit of anyone's.
 */
const forAuthorsArgs = v.object({ workspaceId: v.optional(v.id("workspaces")) });
const forAuthorsDefinition = {
  args: forAuthorsArgs.fields,
  returns: v.object({
    open: v.boolean(),
    humanReview: v.boolean(),
    series: seriesValidator,
    /** What publishing a report costs, in whole US dollars, by its licence's tier. */
    prices: pricesValidator,
    /** Which identifier services a report gets, and what each adds to its price (lib/reports/identifiers.ts). */
    identifiers: identifiersValidator,
    /** Which places a report's Crossref DOI may lead to: its details step offers them. */
    landing: landingsValidator,
    agreement: v.object({ version: v.number(), text: v.string() }),
    /** Whether new reports are open, and for each limit when the activation that fills it was made (lib/reports/intake.ts `nthsOf`): the page works out from these and its clock whether a new report or a draft waits. */
    intake: intakeValidator,
    nths: nthsValidator,
  }),
  handler: async (ctx: QueryCtx, { workspaceId }: typeof forAuthorsArgs.type) => {
    const { settings, limits } = await settingsHere(ctx, workspaceId);
    return {
      open: openOf(settings),
      humanReview: settings.humanReview,
      series: settings.series,
      ...offeredOf(settings),
      landing: settings.landing,
      agreement: { version: settings.agreement.version, text: settings.agreement.text },
      intake: settings.intake,
      nths: nthsOf(settings.intake.limits, await latestActivations(ctx, settings.intake, limitsOf(settings, limits))),
    };
  },
};
export const forAuthors = query({ args: forAuthorsArgs.fields, returns: forAuthorsDefinition.returns, handler: forAuthorsDefinition.handler });
const forAuthorsAsArgs = { ...forAuthorsArgs.fields, userId: v.id("users"), workspaceId: v.id("workspaces") };
const forAuthorsOut = v.object({ ...forAuthorsDefinition.returns.fields, taking: takingValidator });
/** That, as the person a connection acts for. */
export const forAuthorsAs = accessQuery({
  args: forAuthorsAsArgs,
  returns: forAuthorsDefinition.returns,
  handler: async (ctx, { userId, ...args }) => forAuthorsDefinition.handler(await accessContext(ctx, userId), args),
});
export const forAuthorsForAccess = forConnections(
  {
    path: "reports/settings:forAuthors",
    description:
      "Reads what publishing a report in this workspace takes, before one is started: whether publishing is `open` there, the `series`, `prices` in whole US dollars by the licence's tier, `identifiers` (the identifier services a report gets, which of them an author may pick, and what each adds to the price), `landing` (the places a report's DOI may lead), `humanReview` (whether a reviewer approves each report before it goes live) and `intake` with `nths` (the rule for when new reports are taken, as the Publish page reads it with its clock). " +
      "`taking` is that rule read now: whether a new report can be started, and a draft carried on. It is `open`, with `until` when that next ends (the day's hours or the closing date, null with no end), or not, with `why`: off, notYet (it opens `at`), ended (`at`), between (outside the day's hours, which next start `at`) or full (a place opens again at `reopensAt`, null for never). Its times are milliseconds since 1970. " +
      "`agreement` is what the author signs: its `text`, which they read first, and its `version`, which reports/flow:sign takes.",
  },
  internalAction({
  args: forAuthorsAsArgs,
  returns: forAuthorsOut,
  handler: async (ctx, args): Promise<Infer<typeof forAuthorsOut>> => {
    const settings: Infer<typeof forAuthorsDefinition.returns> = await ctx.runQuery(internal.reports.settings.forAuthorsAs, args);
    // The page reads the rule with its own clock. A connection's call is answered once, so the clock is read here, in
    // an action: a query's answer is kept until its records change, and would go on saying what was true then.
    return { ...settings, taking: takingOf(settings.intake, settings.nths, Date.now()) };
  },
}));

/** Checks as an author's page names them (`checkNamesValidator`): nothing of what each asks, how sure it must be or what runs it. */
export const checkNames = (checks: Check[]) => checks.map(({ id, name, blocking, builtIn }) => ({ id, name, blocking, ...(builtIn && { builtIn }) }));

/** The checks a report runs: those switched on, less the one that looks for the byline where none is asked for. */
export const checksRun = (checks: Check[], bylineOff: boolean) => checks.filter((check) => check.enabled && !checkSkipped(check, bylineOff));
/**
 * The checks a run of a report's runs, and their version. A new report is checked by the checks its workspace has
 * now. Changes to a live report are checked as it was published: by the checks of that version, so new checks never
 * fail a report published before them, and without Already published, since a live report is published already and a
 * correction checked against other places would only hold again what its reviewer let through. Nothing looks for the
 * byline in a report signed where none was asked for. Null when the report was never checked, or its version is gone.
 */
export async function checksOf(ctx: QueryCtx, report: Pick<Doc<"reports">, "workspaceId" | "checksVersion" | "bylineOff" | "nextPdf">, changes: boolean, settings?: Pick<ReportSettings, "checks" | "checksVersion">) {
  const now = settings ?? (changes ? null : await reportSettings(ctx, report.workspaceId));
  const version = changes ? report.checksVersion : now!.checksVersion;
  if (version === undefined) return null;
  const checks = changes ? (await ctx.db.query("reportCheckVersions").withIndex("by_version", (q) => q.eq("version", version)).unique())?.checks : now!.checks;
  return { version, checks: checks ? checksRun(checks, report.bylineOff === true).filter((check) => !(changes && !report.nextPdf && check.builtIn === "already-published")) : null };
}
/** Whose limits on new reports a workspace's activations count against: its own where New reports is its own, else the series'. */
export const limitsOf = (settings: Pick<ReportSettings, "own">, workspaceId: Id<"workspaces"> | undefined) => (settings.own.includes("intake") ? workspaceId : undefined);

/** The switches and the series, of the series or of a workspace's own sections. Only what is given changes. */
export const { browser: update, delegated: updateForAccess } = sessionMutation({
  connection: {
    path: "reports/settings:update",
    description:
      "Changes publishing settings, the series' or with `workspace` a workspace's own: only what is given changes, and a workspace's section is changed only once it is its own (reports/settings:follow). " +
      "`enabled` opens or closes publishing for everyone it covers. `humanReview` off lets a report that passes its checks go straight to its author to pay for and put live, and switching it off releases the reports and changes that waited only for a reviewer, whose authors are emailed. " +
      "`series` takes any of its parts, as reports/settings:admin describes them: a new `namespace` is where every DOI reserved from then on goes, and a new name is carried to the saved copies of reports signed before. `prices` takes standard, other or closed, each a whole number of US dollars from 0 to 10,000, and is what every report not yet paid for costs from then on. " +
      "`identifiers` is given whole, since its parts depend on each other: a service is used only while its account is set, Zenodo goes with every Crossref DOI, and every pick an author can make must leave the byline an identifier to print. `landing` switches places a DOI may lead to on or off, and at least one stays on. Refused with what to change when a value can't be kept.",
    outsideEffect: true,
  },
  args: {
    workspace: scopeValidator,
    enabled: v.optional(v.boolean()),
    humanReview: v.optional(v.boolean()),
    // Each part on its own, so two boxes saved one after the other never undo each other.
    series: v.optional(seriesValidator.partial()),
    prices: v.optional(pricesValidator.partial()),
    /** The whole of it at once: its parts depend on each other (lib/reports/identifiers.ts `settingsProblem`). */
    identifiers: v.optional(identifiersValidator),
    /** Places switched on or off; at least one stays on, since a DOI leads somewhere. */
    landing: v.optional(landingsValidator.partial()),
  },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, enabled, humanReview, series, prices, identifiers, landing }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    await settingsRow(ctx);
    const before = await reportSettings(ctx, workspaceId);
    if (enabled !== undefined || humanReview !== undefined) {
      const publishing = await editing(ctx, workspaceId, "publishing");
      await publishing.save({ ...publishing.now, ...(enabled !== undefined && { enabled }), ...(humanReview !== undefined && { humanReview }) });
    }
    if (prices) {
      // A price is whole dollars, as the balance that pays it is bought a dollar at a time.
      for (const dollars of Object.values(prices)) if (!isPrice(dollars)) throw createError("VALIDATION_ERROR", `A price is a whole number of dollars, from 0 to ${PRICE_MAX}.`);
      const kept = await editing(ctx, workspaceId, "prices");
      await kept.save({ ...kept.now, ...prices });
    }
    if (series) {
      const kept = await editing(ctx, workspaceId, "series");
      // As typed, tidied: an ISSN in upper case, a namespace in lower, every text trimmed and held to its box's
      // length. Which of them may be empty is `seriesProblem`'s to say.
      const kind = { empty: true };
      const typed = {
        // None for reports that carry only their publisher.
        ...(series.name !== undefined && { name: text(series.name, "the series' name", SERIES_TEXT_MAX, kind) }),
        // None until the ISSN centre assigns one: the byline then reads "pending".
        ...(series.issn !== undefined && { issn: series.issn.trim().toUpperCase() }),
        ...(series.byline !== undefined && { byline: text(series.byline, "the byline", SERIES_TEXT_MAX, kind) }),
        ...(series.publisher !== undefined && { publisher: text(series.publisher, "the publisher", SERIES_TEXT_MAX, kind) }),
        ...(series.bylineOff !== undefined && { bylineOff: series.bylineOff }),
        // Every DOI reserved from then on is under it.
        ...(series.namespace !== undefined && { namespace: series.namespace.trim().toLowerCase() }),
        ...(series.numbering !== undefined && { numbering: series.numbering }),
        ...(series.doiEdit !== undefined && { doiEdit: series.doiEdit }),
      };
      const problem = seriesProblem(typed, kept.now);
      if (problem) throw createError("VALIDATION_ERROR", SERIES_PROBLEM[problem]);
      const named: Series = { ...kept.now, ...typed };
      await kept.save(named);
      // A report's saved copies name its series (./saved.ts), and one signed before reports kept their series' name
      // takes the new one. A new ISSN changes none: a live report keeps the one it went live with.
      if (named.name !== kept.now.name) await ctx.scheduler.runAfter(0, internal.reports.saved.followAll, {});
    }
    if (identifiers) {
      const kept = await editing(ctx, workspaceId, "identifiers");
      await kept.save(keptIdentifiers(identifiers, before.publication));
    }
    if (landing) {
      const kept = await editing(ctx, workspaceId, "landing");
      const next = { ...kept.now, ...landing };
      if (!allowedPlaces(next).length) throw createError("VALIDATION_ERROR", "A DOI has to lead somewhere. Switch another place on first.");
      await kept.save(next);
    }
    await settled(ctx, workspaceId, before);
    return null;
  },
});

/** What a workspace's section starts as when it is first made its own: the series' as it is now. */
async function startOf(ctx: MutationCtx, section: Section, site: Sections, now: number): Promise<Partial<Omit<OwnRow, "_id" | "_creationTime">>> {
  if (section === "checks") {
    // The version the series is on is the workspace's too until it changes a check: kept, should it never have been.
    const { version, checks } = site.checks;
    if (!(await ctx.db.query("reportCheckVersions").withIndex("by_version", (q) => q.eq("version", version)).unique())) await ctx.db.insert("reportCheckVersions", { version, checks });
    return { checks: { version } };
  }
  if (section === "agreement") {
    const { text, ...agreement } = site.agreement;
    if (!(await ctx.db.query("reportAgreementVersions").withIndex("by_version", (q) => q.eq("version", agreement.version)).unique())) await ctx.db.insert("reportAgreementVersions", { version: agreement.version, text });
    return { agreement };
  }
  // Its limits count its own activations, from now.
  if (section === "intake") return { intake: { ...site.intake, limits: site.intake.limits.map((limit) => ({ ...limit, since: now })), openedAt: site.intake.mode === "off" ? null : now } };
  // The accounts are the same ones, kept for its own reports apart: changing them later leaves the series' reports alone.
  if (section === "registration") return { registration: (({ accountsId: _shared, ...registration }) => registration)(site.registration) };
  return { [section]: site[section] };
}

/**
 * Switches sections of a workspace's between the series' settings and its own. The first switch to its own starts
 * the section as a copy of the series'; following the series again keeps the workspace's own, and the next switch
 * brings them back as they were.
 */
export const { browser: follow, delegated: followForAccess } = sessionMutation({
  connection: {
    path: "reports/settings:follow",
    description:
      `Switches sections of one workspace's publishing settings between the series' and its own: \`sections\` are any of ${SECTIONS.join(", ")}, and \`follows\` false makes them the workspace's own, true has it follow the series again. The first switch to its own starts the section as a copy of the series' as it is now. Following the series again keeps the workspace's own aside, and the next switch brings it back as it was. ` +
      "Its reports read its own sections from then on: its own prices, checks, agreement, review rule, limits on new reports or registrar accounts. A workspace that follows the series in a section is refused a change to it until this makes it its own.",
    outsideEffect: true,
  },
  args: { workspace: v.id("workspaces"), sections: sectionsValidator, follows: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, sections, follows }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const workspace = await ctx.db.get("workspaces", workspaceId);
    if (!workspace) throw createError("NOT_FOUND", "This workspace is gone.");
    const site = sectionsOf(await settingsRow(ctx));
    const before = await reportSettings(ctx, workspaceId);
    const now = Date.now();
    let kept = await ownRow(ctx, workspaceId);
    if (!kept) {
      if (follows) return null;
      if ((await ctx.db.query("workspaceReportSettings").take(MAX_OWN_WORKSPACES)).length >= MAX_OWN_WORKSPACES) throw createError("VALIDATION_ERROR", `At most ${MAX_OWN_WORKSPACES} workspaces have publishing settings of their own.`);
      kept = (await ctx.db.get("workspaceReportSettings", await ctx.db.insert("workspaceReportSettings", { workspaceId, kind: workspace.kind, owns: false, following: [], updatedAt: now })))!;
    }
    const following = new Set(kept.following);
    let started: Partial<Omit<OwnRow, "_id" | "_creationTime">> = {};
    for (const section of sections) {
      if (follows) {
        if (kept[section] !== undefined) following.add(section);
        continue;
      }
      following.delete(section);
      if (kept[section] === undefined) started = { ...started, ...(await startOf(ctx, section, site, now)) };
    }
    const next = { ...started, following: SECTIONS.filter((section) => following.has(section)) };
    await ctx.db.patch("workspaceReportSettings", kept._id, { ...next, owns: inUse({ ...kept, ...next }).length > 0, updatedAt: now });
    await settled(ctx, workspaceId, before);
    return null;
  },
});

/** The model that reads a PDF's details, and the effort it reads at. */
export const { browser: setMetadataModel, delegated: setMetadataModelForAccess } = sessionMutation({
  connection: {
    path: "reports/settings:setMetadataModel",
    description:
      "Sets the model that reads a report's details from its PDF, and the effort it reads at, for the series or with `workspace` a workspace's own Metadata section: `modelId` is a model's `_id` as models/admin:listModels gives it. Refused for a model that isn't offered, can't do this kind of reading, or doesn't take that effort. Reports uploaded from then on are read with it.",
  },
  args: { workspace: scopeValidator, modelId: v.id("models"), effort: v.optional(effortValidator) },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, modelId, effort }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const model = await requireAvailableModel(ctx, modelId);
    requireEffort(model, effort);
    requireTaskModel(model, READING_TASK);
    await (await editing(ctx, workspaceId, "metadata")).save({ modelId: model.modelId, ...(effort && { effort }) });
    return null;
  },
});

/** A changed set of checks is a new version: a report keeps the version it ran. */
async function saveChecks(ctx: MutationCtx, kept: Awaited<ReturnType<typeof editing<"checks">>>, checks: Check[], version: number) {
  await ctx.db.insert("reportCheckVersions", { version, checks });
  await kept.save({ checks, version });
}

/** Upgrade only the shipped research question. Existing reports continue to use their frozen checks.
 * Run reports/settings:upgradeResearch with dryRun first, once per scope with its own checks. */
export const upgradeResearch = internalMutation({
  args: { workspace: v.optional(v.id("workspaces")), dryRun: v.boolean() },
  returns: v.object({ from: v.number(), to: v.number() }),
  handler: async (ctx, { workspace, dryRun }) => {
    const settings = await reportSettings(ctx, workspace);
    const from = settings.checksVersion;
    const checks = settings.checks.map(currentCheck);
    if ((workspace && !settings.own.includes("checks")) || checks.every((check, i) => check === settings.checks[i])) return { from, to: from };
    const to = await nextVersion(ctx, "reportCheckVersions", from);
    if (!dryRun) await saveChecks(ctx, await editing(ctx, workspace, "checks"), checks, to);
    return { from, to };
  },
});

/** Adds a check, or changes the one with `id`. A new one goes last. */
export const { browser: saveCheck, delegated: saveCheckForAccess } = sessionMutation({
  connection: {
    path: "reports/settings:saveCheck",
    description:
      `Adds a check to the ones every report is put through, or with \`id\` changes that one, for the series or with \`workspace\` a workspace's own checks. A check is a \`question\` a model answers yes or no about the report, under a \`name\` authors see: \`threshold\` is how sure the model must be for a pass, from 0 to 1, \`blocking\` whether failing it stops the report until a reviewer approves it or only flags it for review, \`enabled\` whether it runs, and \`fix\` the advice an author is shown when it fails. \`modelId\` is a model's \`_id\` as models/admin:listModels gives it. ` +
      `A change makes a new version of the checks: reports already checked keep the version they ran, and reports checked from then on run the new one. At most ${MAX_CHECKS} checks. What a built-in check looks for stays what it was: only its words, model and switches change.`,
    outsideEffect: true,
  },
  args: {
    workspace: scopeValidator,
    id: v.optional(v.string()),
    name: v.string(),
    question: v.string(),
    fix: v.optional(v.string()),
    modelId: v.id("models"),
    effort: v.optional(effortValidator),
    threshold: v.number(),
    blocking: v.boolean(),
    enabled: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, id, modelId, effort, threshold, blocking, enabled, ...words }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const model = await requireAvailableModel(ctx, modelId);
    requireEffort(model, effort);
    requireTaskModel(model, CHECK_TASK);
    if (!(threshold >= 0 && threshold <= 1)) throw createError("VALIDATION_ERROR", "A check's threshold is from 0 to 100%.");
    const kept = await editing(ctx, workspaceId, "checks");
    const { checks } = kept.now;
    const at = id === undefined ? -1 : checks.findIndex((check) => check.id === id);
    if (id !== undefined && at < 0) throw createError("NOT_FOUND", "That check is no longer there.");
    if (at < 0 && checks.length >= MAX_CHECKS) throw createError("VALIDATION_ERROR", `The series holds at most ${MAX_CHECKS} checks.`);
    const fix = words.fix === undefined ? "" : text(words.fix, "the advice", CHECK_TEXT_MAX, { empty: true });
    const version = await nextVersion(ctx, "reportCheckVersions", kept.now.version);
    const check: Check = {
      // A version only ever adds one check, so its number names it.
      id: id ?? `check-${version}`,
      name: text(words.name, "the check's name", CHECK_NAME_MAX),
      question: text(words.question, "the question", CHECK_TEXT_MAX),
      ...(fix && { fix }),
      modelId: model.modelId,
      ...(effort && { effort }),
      threshold,
      blocking,
      enabled,
      // What a check searches for stays what it was: only its words, model and switches are an admin's to change.
      ...(at >= 0 && checks[at]!.builtIn && { builtIn: checks[at]!.builtIn }),
    };
    await saveChecks(ctx, kept, at < 0 ? [...checks, check] : checks.map((was, i) => (i === at ? check : was)), version);
    return null;
  },
});

/** Switches a check on or off, which is a new version like any other change to the checks. */
export const { browser: switchCheck, delegated: switchCheckForAccess } = sessionMutation({
  connection: {
    path: "reports/settings:switchCheck",
    description: "Switches one check on or off by its `id`, for the series or with `workspace` a workspace's own checks. It is a new version of the checks, as any change to them is: reports checked from then on run without it, or with it.",
    outsideEffect: true,
  },
  args: { workspace: scopeValidator, id: v.string(), enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, id, enabled }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const kept = await editing(ctx, workspaceId, "checks");
    const check = kept.now.checks.find((was) => was.id === id);
    if (!check) throw createError("NOT_FOUND", "That check is no longer there.");
    if (check.enabled !== enabled) await saveChecks(ctx, kept, kept.now.checks.map((was) => (was.id === id ? { ...was, enabled } : was)), await nextVersion(ctx, "reportCheckVersions", kept.now.version));
    return null;
  },
});

/** Takes a check out. The built-in one can only be switched off. */
export const { browser: removeCheck, delegated: removeCheckForAccess } = sessionMutation({
  connection: {
    path: "reports/settings:removeCheck",
    description: "Takes a check out by its `id`, for the series or with `workspace` a workspace's own checks, as a new version of the checks. A built-in check is refused: it can only be switched off, with reports/settings:switchCheck. Reports already checked keep the answers they have.",
    outsideEffect: true,
  },
  args: { workspace: scopeValidator, id: v.string() },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, id }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const kept = await editing(ctx, workspaceId, "checks");
    const check = kept.now.checks.find((was) => was.id === id);
    if (!check) return null;
    if (check.builtIn) throw createError("VALIDATION_ERROR", `${check.name} is built in. Switch it off instead.`);
    await saveChecks(ctx, kept, kept.now.checks.filter((was) => was.id !== id), await nextVersion(ctx, "reportCheckVersions", kept.now.version));
    return null;
  },
});

/** The agreement authors sign from now on. The text people already signed stays with its version. */
export const { browser: setAgreement, delegated: setAgreementForAccess } = sessionMutation({
  connection: {
    path: "reports/settings:setAgreement",
    description:
      "Replaces the agreement authors sign from now on, for the series or with `workspace` a workspace's own: `text` is the whole of it. It is saved as a new version, and what people already signed stays with the version they signed. Read the one in force first (reports/settings:admin gives `agreement.text`) and change only what is asked: it is a legal text. " +
      "It carries placeholders in square brackets, such as [fee], [byline], [licence], [series] and [publisher], which are filled in for each report: keep them. [fee] has to sit in a numbered section of its own (under a heading like `## 7. Fee`) and [byline] in a numbered clause (like `2.2. …`), because a report that costs nothing or carries no byline is signed without that part. A text that puts either elsewhere is refused.",
    outsideEffect: true,
  },
  args: { workspace: scopeValidator, text: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const agreed = text(args.text, "the agreement", AGREEMENT_MAX);
    // Where it speaks of the fee or the byline, it does so where a report without one leaves it out (`agreementProblem`).
    const problem = agreementProblem(agreed);
    if (problem) throw createError("VALIDATION_ERROR", AGREEMENT_PROBLEM[problem]);
    const kept = await editing(ctx, args.workspace, "agreement");
    if (agreed === kept.now.text) return null;
    const version = await nextVersion(ctx, "reportAgreementVersions", kept.now.version);
    await ctx.db.insert("reportAgreementVersions", { version, text: agreed });
    await kept.save({ version, text: agreed, updatedAt: Date.now() });
    return null;
  },
});
