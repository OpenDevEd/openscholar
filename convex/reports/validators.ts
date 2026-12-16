import { v, type Infer } from "convex/values";
import { fileRefValidator } from "../files/validators";
import { effortValidator, modelSummaryValidator } from "../aiModelConfig/validators";
import { keptCustomValidator, publicationSettingsValidator } from "../evidenceLibraries/publicationValidators";
import { FUNDER_TYPES } from "@opendeved/doi-sync-core/docid";
import { capped } from "../lib/listCaps";
import { balancePartsValidator } from "../billing/validators";
import { affiliationValidator } from "../lib/validators";
import { MAX_CHECKS, SECTIONS } from "../../lib/reports/settings";
import { INTAKE_MODES, LIMITS_MAX, PERIODS, RESETS } from "../../lib/reports/intake";
import { CHANGE_STAGES, DETAIL_CAPS, LICENCE_NAMES, PERSON_KINDS, RELATION_KINDS, REPORTS_PER_PAGE, STAGES, STATUSES, STEPS, PAY_WITH, SUPPLEMENTS_KEPT_MAX } from "../../lib/reports/report";

/** A check as kept: `lib/reports/settings.ts` says what each part means. */
export const checkValidator = v.object({
  id: v.string(),
  name: v.string(),
  question: v.string(),
  fix: v.optional(v.string()),
  modelId: v.string(),
  effort: v.optional(effortValidator),
  threshold: v.number(),
  blocking: v.boolean(),
  enabled: v.boolean(),
  builtIn: v.optional(v.literal("already-published")),
});

export const checksValidator = capped(v.array(checkValidator), MAX_CHECKS);

/** The checks as the admin page shows them, each with its model as the catalog has it, or null when it has left. */
export const checkSummariesValidator = capped(v.array(v.object({ ...checkValidator.fields, model: v.union(modelSummaryValidator, v.null()) })), MAX_CHECKS);

/** The checks as an author's page names them: nothing of what each asks, how sure it must be or what runs it. */
const checkName = v.object({ id: v.string(), name: v.string(), blocking: v.boolean(), builtIn: v.optional(v.literal("already-published")) });
export const checkNamesValidator = capped(v.array(checkName), MAX_CHECKS);
/** The same where a record may hold none: the cap goes on the outermost validator, since `v.optional` copies the one it is given. */
const optionalCheckNames = capped(v.optional(v.array(checkName)), MAX_CHECKS);

export const numberingValidator = v.union(v.literal("key"), v.literal("numbered"));
/** What an author may change of their report's DOI (lib/reports/settings.ts `DoiEdit`). */
export const doiEditValidator = v.union(v.literal("none"), v.literal("number"), v.literal("suffix"));
const seriesFirstFields = { name: v.string(), issn: v.string(), byline: v.string() };
/** A series as its pages read it (lib/reports/settings.ts `Series`). */
export const seriesValidator = v.object({ ...seriesFirstFields, publisher: v.string(), bylineOff: v.boolean(), namespace: v.string(), numbering: numberingValidator, doiEdit: doiEditValidator });
/**
 * The series as its own row keeps it. One saved before a series had a publisher, a byline switch or a namespace of
 * its own has none: it is Openscholar's, asks for the byline, and its DOIs are under the namespace its Crossref
 * account was saved with, ending with each report's key (reports/settings.ts `sectionsOf`).
 */
const keptSeriesValidator = v.object({ ...seriesFirstFields, ...seriesValidator.pick("publisher", "bylineOff", "namespace", "numbering", "doiEdit").partial().fields });
/** A workspace's own series as its row keeps it: one made before authors could change their DOI lets them change nothing (reports/settings.ts `ownSections`). */
const ownSeriesValidator = v.object({ ...seriesValidator.omit("doiEdit").fields, doiEdit: v.optional(doiEditValidator) });
/** The next number under a namespace that numbers its reports itself, and what Crossref held there when last read. */
export const numbersValidator = v.object({ count: v.number(), next: v.string() });

/** What publishing a report costs, in whole US dollars: under CC BY or CC BY-SA, and under any other licence. */
/** A closed own licence's price, missing from settings saved before it existed, is its default until set. */
/** Identifier services (plans/identifier-services, lib/reports/identifiers.ts). */
export const serviceIdValidator = v.union(v.literal("crossref"), v.literal("zenodo"), v.literal("docid"));
/** What each identifier service added to a report's price when it was activated, kept with the activation: one that was paid before these were kept has none. */
export const activationAddOnsValidator = capped(v.optional(v.array(v.object({ id: serviceIdValidator, price: v.number() }))), 3);
/** Those as a bill's lines, each under its service's name. */
export const billLinesValidator = capped(v.array(v.object({ label: v.string(), price: v.number() })), 3);
/** What a live report was paid with (activation.ts `paidWith`), in US dollars: what the balance, Stripe credit and a card paid, what was bought past the price, and the code that lowered what was bought. */
export const paidValidator = v.object({ price: v.number(), addOns: billLinesValidator, fromBalance: v.number(), kept: v.number(), byCredit: v.number(), byCard: v.number(), code: v.union(v.string(), v.null()), receipt: v.boolean() });
const serviceValidator = v.object({ mode: v.union(v.literal("required"), v.literal("optional"), v.literal("off")), price: v.number() });
export const identifiersValidator = v.object({
  services: v.object({ crossref: serviceValidator, zenodo: serviceValidator, docid: serviceValidator }),
  choose: v.object({ min: v.number(), max: v.number() }),
  citeFirst: capped(v.array(serviceIdValidator), 3),
  docidAtSigning: v.boolean(),
});

/** Which places a report's Crossref DOI may lead to (lib/reports/settings.ts `Landings`). */
export const landingsValidator = v.object({ page: v.boolean(), notice: v.boolean(), official: v.boolean() });
/** Where a report's Crossref DOI leads past its page, and the official page (lib/reports/report.ts `Landing`). */
export const landingValidator = v.object({ place: v.union(v.literal("page"), v.literal("notice"), v.literal("official")), url: v.string() });
export const pricesValidator = v.object({ standard: v.number(), other: v.number(), closed: v.optional(v.number()) });
/** Whether new reports are open, as an admin saves it (lib/reports/intake.ts says what each part means). */
export const intakeFields = {
  mode: v.union(...INTAKE_MODES.map((mode) => v.literal(mode))),
  opensAt: v.union(v.number(), v.null()),
  closesAt: v.union(v.number(), v.null()),
  timezone: v.string(),
  /** `since` is set when the limit is first saved (reports/intake.ts `save`), whatever a request sends for it. */
  limits: capped(v.array(v.object({ id: v.string(), count: v.number(), period: v.union(...PERIODS.map((period) => v.literal(period))), reset: v.union(...RESETS.map((reset) => v.literal(reset))), since: v.optional(v.number()) })), LIMITS_MAX),
  /** With dates: the hours they open each day, none being all day. Saved before it existed, a row has none. */
  hours: v.optional(v.union(v.object({ from: v.number(), to: v.number(), days: capped(v.array(v.number()), 7) }), v.null())),
  /** The live session authors see on the Publish page. */
  meeting: v.optional(v.union(v.object({ url: v.string(), name: v.string(), kind: v.union(v.literal("join"), v.literal("register")) }), v.null())),
};
export const intakeValidator = v.object({ ...intakeFields, openedAt: v.union(v.number(), v.null()) });
/** Whether new reports are taken now (lib/reports/intake.ts `takingOf`), as a caller without the Publish page's clock reads it. */
export const takingValidator = v.object({
  open: v.boolean(),
  why: v.optional(v.union(v.literal("off"), v.literal("notYet"), v.literal("ended"), v.literal("between"), v.literal("full"))),
  until: v.optional(v.union(v.number(), v.null())),
  at: v.optional(v.number()),
  reopensAt: v.optional(v.union(v.number(), v.null())),
});
/** Each limit's `nth` by its id (lib/reports/intake.ts `nthsOf`): what the Publish page works out whether a limit is full from. */
export const nthsValidator = capped(v.record(v.string(), v.union(v.number(), v.null())), LIMITS_MAX);
/** Each limit as the admin's meter shows it: the activations counted in its period now, and its `nth`. */
export const limitUsesValidator = capped(v.array(v.object({ id: v.string(), used: v.number(), nth: v.union(v.number(), v.null()) })), LIMITS_MAX);

const agreementValidator = v.object({ version: v.number(), text: v.string(), updatedAt: v.optional(v.number()) });
/** The one settings row, once an admin changes something. Until then the series runs on `REPORT_DEFAULTS`. */
export const reportSettingsFields = {
  enabled: v.boolean(),
  humanReview: v.boolean(),
  series: keptSeriesValidator,
  /** The Zenodo and Crossref accounts reports register with: the settings a community has, kept the same way. */
  publication: publicationSettingsValidator,
  /** Their credentials, encrypted (convex/lib/crypto.ts). Never sent to a page. */
  encryptedCredentials: v.optional(v.string()),
  /** The own accounts, kept while a registrar runs on the sandbox: Crossref's details, and their secrets encrypted. */
  customAccounts: v.optional(keptCustomValidator),
  encryptedCustomCredentials: v.optional(v.string()),
  publicationSavedAt: v.optional(v.number()),
  /** These accounts as the reports signed under them keep them (`reportAccounts`), made when the first one is signed. */
  accountsId: v.optional(v.id("reportAccounts")),
  /** The Zenodo account the token is of, as Zenodo named it when the token was verified. */
  zenodoOwner: v.optional(v.string()),
  /** What publishing a report costs, in whole US dollars, by its licence's tier. None saved yet is the defaults (`DEFAULT_PRICES`). */
  prices: v.optional(pricesValidator),
  /** Which identifier services each report gets; none saved is DEFAULT_IDENTIFIERS (lib/reports/identifiers.ts). */
  identifiers: v.optional(identifiersValidator),
  /** Whether new reports are open; none saved is off (`REPORT_DEFAULTS`). */
  intake: v.optional(intakeValidator),
  /** Which places a report's Crossref DOI may lead to; none saved is its page alone (`DEFAULT_LANDINGS`). */
  landing: v.optional(landingsValidator),
  // Free activations a day, from before a workspace had a balance in Autumn: cleared by migrations/publicationBalance, then dropped.
  perDay: v.optional(v.number()),
  orgPerDay: v.optional(v.number()),
  metadataModelId: v.string(),
  metadataEffort: v.optional(effortValidator),
  checks: checksValidator,
  checksVersion: v.number(),
  agreement: agreementValidator,
  updatedAt: v.number(),
};

/**
 * Whose settings an admin reads or changes: a workspace's own, or without one the series'. Not named `workspaceId`,
 * which everywhere else is the workspace the caller acts in.
 */
export const scopeValidator = v.optional(v.id("workspaces"));
export const sectionValidator = v.union(...SECTIONS.map((section) => v.literal(section)));
export const sectionsValidator = capped(v.array(sectionValidator), SECTIONS.length);
/** The registrar accounts as a workspace keeps its own: what the series' row keeps in fields of its own. */
const registrationSectionValidator = v.object({
  publication: publicationSettingsValidator,
  encryptedCredentials: v.optional(v.string()),
  customAccounts: v.optional(keptCustomValidator),
  encryptedCustomCredentials: v.optional(v.string()),
  savedAt: v.optional(v.number()),
  accountsId: v.optional(v.id("reportAccounts")),
  /** The Zenodo account its token is of, as Zenodo named it when the token was verified: what tells a token made again from another account's. */
  zenodoOwner: v.optional(v.string()),
});
/**
 * A workspace's own publishing settings, by section of the Publishing page (lib/reports/settings.ts `SECTIONS`). A
 * section it has takes the place of the series' for its reports, unless it is listed in `following`: then the
 * workspace follows the series there, and its own is kept for when it switches back.
 */
export const workspaceSettingsFields = {
  workspaceId: v.id("workspaces"),
  /** Whose workspace it is, which the admins' list of workspaces with settings of their own reads by. */
  kind: v.union(v.literal("personal"), v.literal("organization")),
  /** A section of its own is in use: kept beside them so that list finds those workspaces. */
  owns: v.boolean(),
  following: sectionsValidator,
  publishing: v.optional(v.object({ enabled: v.boolean(), humanReview: v.boolean() })),
  intake: v.optional(intakeValidator),
  prices: v.optional(pricesValidator),
  series: v.optional(ownSeriesValidator),
  registration: v.optional(registrationSectionValidator),
  identifiers: v.optional(identifiersValidator),
  landing: v.optional(landingsValidator),
  metadata: v.optional(v.object({ modelId: v.string(), effort: v.optional(effortValidator) })),
  /** Its checks and its agreement by version alone: their words are the version's (`reportCheckVersions`, `reportAgreementVersions`), which keeps this row small enough for a list to read every workspace's. */
  checks: v.optional(v.object({ version: v.number() })),
  agreement: v.optional(agreementValidator.omit("text")),
  updatedAt: v.number(),
};
/**
 * Registrar accounts as the reports signed under them keep them: a report registers with the accounts it was signed
 * under for good, since its DOI's prefix is that account's. Saving other accounts makes a new row; saving only new
 * secrets for the same accounts changes the row, so reports already signed get them.
 */
export const reportAccountsFields = { publication: publicationSettingsValidator, encryptedCredentials: v.optional(v.string()), /** The Zenodo account the token is of, where it was known when they were saved. */ zenodoOwner: v.optional(v.string()) };
/** The next number under one prefix and namespace (`under`: 10.53832/evidence-fund), and what Crossref held there when last read. */
export const reportNumbersFields = { under: v.string(), next: v.number(), width: v.number(), /** DOIs Crossref held under it, and when it was read. */ inCrossref: v.optional(v.number()), readAt: v.optional(v.number()) };

// A report (lib/reports/report.ts says what each part means). What a list reads is on the report's own row; its
// details, its checks' answers and its reviewers' decisions are on a row of their own, read when it is opened.

const literals = <T extends string>(values: readonly T[]) => v.union(...values.map((value) => v.literal(value)));

/** What pays for a report: the workspace's publication balance, with a card for the rest, or a card alone. */
export const payWithValidator = literals(PAY_WITH);
/** A promotion code applied on a page, with the share of what a card pays that Autumn quoted it takes off, 0 to 1. */
export const voucherValidator = v.object({ code: v.string(), off: v.number() });
/** What a workspace has to pay for a report with (billing/accounts.ts `fundsOf`): its publication balance in US dollars, null for no limit, and its parts, its credit at Stripe, whether a card is saved, and its Stripe currency where that isn't dollars. */
const fundsValidator = { balance: v.union(v.number(), v.null()), parts: balancePartsValidator, credit: v.number(), cardSaved: v.boolean(), currency: v.union(v.string(), v.null()) };
/** A report's bill as a reviewer reads it (activation.ts `billFor`): what it costs, what pays and with which code, the workspace's funds, and once live what it was paid with. */
export const reportBillValidator = v.object({ price: v.number(), addOns: billLinesValidator, payWith: v.union(payWithValidator, v.null()), voucher: v.union(voucherValidator, v.null()), ...fundsValidator, paid: v.union(paidValidator, v.null()) });
const reportCodeValidator = v.object({
  code: v.string(),
  /** The coupon's name in Autumn. */
  name: v.string(),
  /** What it takes off: a share of the price, 0 to 1, or so many US dollars. */
  off: v.union(v.object({ share: v.number() }), v.object({ dollars: v.number() })),
  /** An event's code, which each person uses once. */
  once: v.boolean(),
});
/** How many promotion codes a reviewer picks a report's voucher from: far more than Autumn holds. */
export const REPORT_CODES_MAX = 50;
export const reportCodesValidator = capped(v.array(reportCodeValidator), REPORT_CODES_MAX);
/** A report's licence: one of the Creative Commons ones by name, or the author's own (`ownLicence`). */
export const licenceValidator = v.union(literals(LICENCE_NAMES), v.object({ name: v.string(), url: v.string(), open: v.optional(v.boolean()) }));
/** The most communities a report's PDF is agreed for: more is written to us about. */
export const PDF_COMMUNITIES_MAX = 200;
/** What a community is asked about a report's PDF: its licence, and the communities that were already given it. */
export const communityPdfQuestionValidator = v.union(v.null(), v.object({ key: v.string(), licence: v.string(), licenceUrl: v.string(), agreed: capped(v.array(v.id("evidenceLibraries")), PDF_COMMUNITIES_MAX) }));
export const mismatchValidator = v.object({ expected: v.string(), found: v.string() });
/** Who may get a report's PDF (`FileAccess`). */
export const fileAccessValidator = v.union(
  v.object({ mode: v.literal("open") }),
  v.object({ mode: v.literal("private") }),
  v.object({ mode: v.literal("readers") }),
  v.object({ mode: v.literal("embargo"), until: v.string() }),
);

export const checkResultValidator = v.object({
  checkId: v.string(),
  name: v.string(),
  /** The model that answered, by name: an admin's to read, never an author's. */
  model: v.string(),
  pass: v.boolean(),
  blocking: v.boolean(),
  answer: v.optional(v.union(v.literal("yes"), v.literal("no"), v.literal("unclear"))),
  confidence: v.optional(v.number()),
  threshold: v.optional(v.number()),
  reasoning: v.optional(v.string()),
  mismatch: v.optional(mismatchValidator),
  detail: v.optional(v.string()),
  evidence: v.optional(v.object({ title: v.string(), url: v.string(), where: v.optional(v.string()) })),
  fix: v.optional(v.string()),
  errored: v.optional(v.boolean()),
});
export const checkResultsValidator = capped(v.array(checkResultValidator), MAX_CHECKS);
/** The same list where a row may not have one yet: the cap is the list's, so it wraps the optional. */
const optionalResults = capped(v.optional(v.array(checkResultValidator)), MAX_CHECKS);
/** The answers as an author's page gets them: without the model behind each. */
export const plainResults = capped(v.array(v.object(checkResultValidator.omit("model").fields)), MAX_CHECKS);
/** The same list where a report may have none yet: the cap is told through the optional, as `optionalResults` is. */
export const optionalPlainResults = capped(v.optional(v.array(v.object(checkResultValidator.omit("model").fields))), MAX_CHECKS);

/** A file that goes with a report (lib/reports/report.ts `Supplement`). Its file's id is a `storedFiles` row's, checked where it is saved (./supplements.ts). */
export const supplementValidator = v.object({
  id: v.string(),
  title: v.string(),
  description: v.string(),
  file: v.optional(v.object({ id: v.string(), name: v.string(), bytes: v.number(), type: v.string() })),
  url: v.optional(v.string()),
  removedAt: v.optional(v.number()),
});

export const metadataValidator = v.object({
  title: v.string(),
  subtitle: v.string(),
  type: v.string(),
  degree: v.optional(v.string()),
  language: v.string(),
  date: v.string(),
  licence: licenceValidator,
  authors: capped(v.array(v.object({ name: v.string(), orcid: v.string(), orcidFound: v.optional(v.string()), openalexId: v.union(v.string(), v.null()), affiliations: capped(v.array(affiliationValidator), DETAIL_CAPS.affiliations), corresponding: v.boolean(), roles: capped(v.array(v.string()), DETAIL_CAPS.roles), kind: v.optional(literals(PERSON_KINDS)), organisation: v.optional(v.boolean()), given: v.optional(v.string()), family: v.optional(v.string()) })), DETAIL_CAPS.authors),
  abstract: v.string(),
  topics: capped(v.array(v.object({ id: v.string(), name: v.string(), score: v.number() })), DETAIL_CAPS.topics),
  keywords: capped(v.array(v.string()), DETAIL_CAPS.keywords),
  sdgs: capped(v.array(v.string()), DETAIL_CAPS.sdgs),
  studyDesigns: capped(v.array(v.string()), DETAIL_CAPS.studyDesigns),
  countries: capped(v.array(v.string()), DETAIL_CAPS.countries),
  funding: capped(v.array(v.object({ funder: v.object({ id: v.union(v.string(), v.null()), name: v.string(), ror: v.optional(v.string()) }), awards: capped(v.array(v.string()), DETAIL_CAPS.awards), type: v.optional(literals(FUNDER_TYPES)) })), DETAIL_CAPS.funding),
  references: capped(v.array(v.string()), DETAIL_CAPS.references),
  citations: capped(v.optional(v.array(v.object({ text: v.string(), doi: v.optional(v.string()) }))), DETAIL_CAPS.references),
  relations: capped(v.array(v.object({ kind: literals(RELATION_KINDS.map((kind) => kind.id)), target: v.string() })), DETAIL_CAPS.relations),
  supplements: capped(v.optional(v.array(supplementValidator)), SUPPLEMENTS_KEPT_MAX),
  landing: v.optional(landingValidator),
});

export const stepValidator = literals(STEPS);
export const statusValidator = literals(STATUSES);
export const changeStageValidator = literals(CHANGE_STAGES);
export const stageValidator = literals(STAGES);
export const registrationValidator = v.object({ crossref: v.boolean(), zenodo: v.boolean(), policy: v.union(v.literal("mint-zenodo"), v.literal("reuse-crossref")), /** It gets a DOCiD (plans/identifier-services). */ docid: v.optional(v.boolean()), /** The identifier its byline prints; none kept is its Crossref DOI. */ cited: v.optional(v.union(v.literal("crossref"), v.literal("docid"))) });
/**
 * Where a report's DOCiD stands: the Handle once minted and DOCiD's record of it once deposited, each kept the moment
 * DOCiD gives it, so a later try never mints or deposits twice; `retired` while its record shows a retired page.
 */
export const docidRegistrationValidator = v.object({
  state: v.union(v.literal("none"), v.literal("queued"), v.literal("registered"), v.literal("failed")),
  handle: v.optional(v.string()),
  /** Its Handle was minted on DOCiD's demo, the sandbox: what follows goes there too. Unknown on Handles minted before it was kept. */
  sandbox: v.optional(v.boolean()),
  publicationId: v.optional(v.number()),
  retired: v.optional(v.boolean()),
  /** A deposit was sent: until DOCiD's record of it is kept, the next try looks for it before sending another. */
  depositTried: v.optional(v.boolean()),
  /** DOCiD holds the report's PDF, under this Handle: the record's own when the deposit carried it, its own when added after. Never sent again. */
  fileHandle: v.optional(v.string()),
});
/** Each service's registration beyond Crossref's and Zenodo's, which keep their own fields until they move here. */
export const registrationsValidator = v.object({ docid: v.optional(docidRegistrationValidator) });
export const depositValidator = v.union(v.literal("none"), v.literal("queued"), v.literal("deposited"), v.literal("failed"));
export const archiveValidator = v.union(v.literal("none"), v.literal("draft"), v.literal("queued"), v.literal("archived"), v.literal("failed"));
export const pdfTroubleValidator = v.union(v.literal("unopened"), v.literal("textless"), v.literal("unread"));
/** Who puts the byline on a report's PDF: its author, on the cover, or Openscholar, on a last page it adds. */
export const bylineByValidator = v.union(v.literal("self"), v.literal("added"));
/** Why the page Openscholar adds couldn't be added (lib/reports/byline-page.ts `BylineTrouble`): its author is told what to do about it. */
export const bylineTroubleValidator = v.union(v.literal("protected"), v.literal("damaged"));
/** A PDF that replaced the report's (its `at`) and the registrars still to be sent it: Zenodo, under the same DOI, and DOCiD's record. */
/** A live report's new PDF as those who may change the report see it, with the address it opens at for them. */
export const nextPdfOutValidator = v.object({ name: v.string(), bytes: v.number(), at: v.number(), pages: v.optional(v.number()), trouble: v.optional(pdfTroubleValidator), lacksByline: v.optional(v.boolean()), mismatch: v.optional(mismatchValidator), bylineBy: v.optional(bylineByValidator), bylineTrouble: v.optional(bylineTroubleValidator), url: v.string() });
export const filePendingValidator = v.object({ at: v.number(), zenodo: v.optional(v.literal(true)), docid: v.optional(v.literal(true)) });
export const pdfValidator = v.object({
  file: fileRefValidator,
  name: v.string(),
  bytes: v.number(),
  /** When it was uploaded, which tells one upload's reading from the next one's. */
  at: v.number(),
  /** Who uploaded it, or asked for it to be read again: told by email that its details are ready when they left before its reading finished. */
  by: v.optional(v.id("users")),
  /** That person's page was open once its reading had finished, so they saw its details and aren't emailed. */
  seen: v.optional(v.literal(true)),
  /** Known once it has been opened. */
  pages: v.optional(v.number()),
  /** Its text, which the checks read, kept as a file beside it. */
  text: v.optional(fileRefValidator),
  /** It couldn't be opened as a PDF, it holds no text (a scan), or its details couldn't be read from it: the author is told which. */
  trouble: v.optional(pdfTroubleValidator),
  /** Its text doesn't carry the report's byline word for word, which the byline check looks for: said at the upload, before the checks. */
  lacksByline: v.optional(v.boolean()), mismatch: v.optional(mismatchValidator),
  /** Who its author said adds the byline, chosen at the upload. "added" with `lacksByline` is a page that couldn't be added. A PDF from before the choice has none. */
  bylineBy: v.optional(bylineByValidator),
  /** Its last page is the one Openscholar added, which says the report's details: written again when the checks read them. */
  stamped: v.optional(v.boolean()),
  /** The PDF as its author uploaded it, kept beside the one with the page added: each page is made from it, never from a PDF made before. A report stamped before it was kept has none. */
  original: v.optional(fileRefValidator),
  /** With `lacksByline` and the page asked for: why it couldn't be added. A PDF from before the reason was kept has none. */
  bylineTrouble: v.optional(bylineTroubleValidator),
  /** Its details are the ones the report had before this PDF replaced another: the author may have them read from this one instead. */
  kept: v.optional(v.boolean()),
});

export const zenodoHostValidator = v.union(v.literal("zenodo.org"), v.literal("sandbox.zenodo.org"));
/**
 * The Zenodo record that holds a report's uploaded supplements: its latest version, where it is, its DOIs, when that
 * version was published (its files can change for 30 days after), and what it was last sent, by the files it holds
 * and by everything. A draft made by a try whose answer never came is carried on from.
 */
export const supplementArchiveValidator = v.object({ recordId: v.optional(v.string()), host: zenodoHostValidator, doi: v.optional(v.string()), conceptDoi: v.optional(v.string()), publishedAt: v.optional(v.number()), files: v.optional(v.string()), sent: v.optional(v.string()), draftId: v.optional(v.string()) });
/** Each supplement DOCiD holds as a file of its record: which of the report's files it is, and DOCiD's file and Handle. */
export const docidSupplementsValidator = v.array(v.object({ id: v.string(), file: v.string(), fileId: v.number(), handle: v.string(), /** Its title and what it holds as DOCiD's file says them. */ said: v.optional(v.string()) }));
/** A successful publish awaiting readback. Its record must not be published again. */
export const zenodoVerificationValidator = v.object({ recordId: v.string(), host: zenodoHostValidator, part: v.union(v.literal("report"), v.literal("supplements")) });
export type ZenodoVerification = Infer<typeof zenodoVerificationValidator>;
export type ZenodoHost = Infer<typeof zenodoHostValidator>;

/** Only added and existing are receipts. Queued and returned leave the next decision to an editor. */
export const communityDeliveryValidator = v.object({
  libraryId: v.id("evidenceLibraries"), doi: v.string(), itemKey: v.string(),
  outcome: v.union(v.literal("added"), v.literal("existing"), v.literal("queued"), v.literal("returned")),
});

export const reportFields = {
  communityDelivery: v.optional(communityDeliveryValidator),
  /** The report's key, R and six digits, which its page is named by. */
  key: v.string(),
  workspaceId: v.id("workspaces"),
  /** Who started it. */
  ownerId: v.id("users"),
  doi: v.string(),
  /**
   * The line its PDF must carry, as it was when the agreement was signed: its checks look for this line for good, so
   * a later ISSN or a new wording never fails a report published before it.
   */
  byline: v.string(),
  /** The series' name its byline prints, kept from the same moment: its page, citations and registrations keep it,
   * so renaming the series names only reports signed after. A report signed before this was kept has none (seriesOf). */
  seriesName: v.optional(v.string()),
  /** Who publishes it, kept from the same moment; a report signed before this was kept has none, and is Openscholar's. */
  publisher: v.optional(v.string()),
  /** It was signed under its workspace's own Series section, whose ISSN it takes; without, the series' own. */
  ownSeries: v.optional(v.literal(true)),
  /**
   * The ISSN its series had the moment it went live, empty for none. It keeps that one: an ISSN the series gets later
   * never reaches the page, the feed or the registrations of a report already published. Until it goes live it has
   * none here, and reads the series' as it is (`seriesOf`).
   */
  issn: v.optional(v.string()),
  /** No byline was asked for when it was signed: its PDF goes as it is, and nothing looks for the line in it. */
  bylineOff: v.optional(v.literal(true)),
  /** What it was signed for cost nothing then: its agreement leaves out the fee section, and it stays free whatever the settings charge later (lib/reports/report.ts `costOf`). */
  feeOff: v.optional(v.literal(true)),
  /** The registrar accounts it was signed under, which it registers with for good. A report signed before they were kept registers with the series' as they are. */
  accountsId: v.optional(v.id("reportAccounts")),
  /** Its DOI is the next number under this prefix and namespace, and is still being reserved: Crossref is read first (reports/numbering.ts). */
  doiUnder: v.optional(v.string()),
  /** The DOI it was reserved, once its author chose another for it (reports/ownDoi.ts): theirs to go back to. */
  reservedDoi: v.optional(v.string()),
  /** Where its DOI leads, picked on its DOI step before its details are read: its details take it when they are made. */
  landing: v.optional(landingValidator),
  /** Its DOI, which doi.org said was registered elsewhere when asked before it went live (reports/ownDoi.ts): it can't go live with it. */
  doiTaken: v.optional(v.string()),
  /** Why that reservation couldn't be made, until it is asked again: kept apart from `registrationError`, which DOCiD's minting clears. */
  doiError: v.optional(v.string()),
  /** The licence its author chose when signing, which the agreement and byline name: it never changes after. A report
   * signed before authors chose has none, and is CC BY 4.0 (`licenceOf`). */
  licence: v.optional(licenceValidator),
  /** Who may get its PDF, chosen with the licence and open to change by anyone who may change the report. None is the
   * licence's own (`fileAccessOf`): anyone, for every report signed before this was asked. */
  fileAccess: v.optional(fileAccessValidator),
  /** The day its embargo ends, kept apart so the reports to open are found by it (reports/fileAccess.ts). */
  fileOpensOn: v.optional(v.string()),
  /** Whose own Zenodo account its copy is archived in (#1237), chosen when it was signed; none is Openscholar's. */
  archiveOwnerId: v.optional(v.id("users")),
  /** The communities whose editors were told the licence and agreed to have the PDF of a report readers alone may get. */
  pdfCommunities: capped(v.optional(v.array(v.id("evidenceLibraries"))), PDF_COMMUNITIES_MAX),
  /** The promotion code applied to what a card pays for it: chosen with the licence, and open to change until it is activated. */
  voucher: v.optional(v.string()),
  /** The share of what a card pays that the code took off when it was last quoted, 0 to 1: for showing the bill. The charge is always Autumn's own sum. */
  voucherOff: v.optional(v.number()),
  /** What pays for it, chosen with the licence and open to change until it is activated. None is the balance while it holds something. */
  payWith: v.optional(payWithValidator),
  step: stepValidator,
  status: statusValidator,
  /** A reviewer approved it, so its author can activate it whatever the settings say. */
  approved: v.optional(v.boolean()),
  /** Approved with nothing to pay, so it is being put live at once (activation.ts `activateApproved`), until that answers. */
  publishing: v.optional(v.boolean()),
  /** One of its checks didn't pass, so it waits for a reviewer whatever the settings say. */
  flagged: v.optional(v.boolean()),
  /** Its author asked a person to look at a report its checks failed. */
  asked: v.optional(v.boolean()),
  /**
   * Taken back from its checks (ready to activate, or waiting for a reviewer) with nothing changed since: it can go
   * back to them as they were, approval and all, without running them again. A new PDF or a change to its details ends it.
   */
  reopened: v.optional(v.boolean()),
  /** Where its waiting changes stand, when it is live with some. */
  changes: v.optional(changeStageValidator),
  /** Its title as its details have it, for lists. */
  title: v.optional(v.string()),
  signedBy: v.object({ name: v.string(), onBehalfOfAll: v.boolean() }),
  signedAt: v.number(),
  agreementVersion: v.number(),
  checksVersion: v.optional(v.number()),
  /** The run of the checks under way and when it began, so only that run's answers are saved: a new PDF clears it. */
  run: v.optional(v.object({ id: v.string(), at: v.number(), /** It reads changes to a live report, which stays as it is meanwhile. */ changes: v.optional(v.boolean()), /** The checks it was given when it started, by name: what the page lists until it ends. A run started before these were kept has none. */ checks: optionalCheckNames })),
  pdf: v.optional(pdfValidator),
  /**
   * A new PDF for a live report, uploaded with its corrections while Zenodo still lets its file change (#1696): read
   * as an upload is, checked with the changes, and the report's PDF once they go live. Its first page's picture beside it.
   */
  nextPdf: v.optional(pdfValidator),
  nextCover: v.optional(v.object({ file: fileRefValidator, at: v.number(), shape: v.optional(v.number()) })),
  /** A PDF that replaced another and the registrars that are still to be sent it: Zenodo, under the same DOI, and DOCiD's record. */
  filePending: v.optional(filePendingValidator),
  /** When Zenodo published its record, which its files can change for 30 days after. A record from before this was kept has none: its report's going live stands in. */
  zenodoPublishedAt: v.optional(v.number()),
  /** The Zenodo record that holds its uploaded supplements (#1697), and what it was last sent. */
  supplementArchive: v.optional(supplementArchiveValidator),
  /** That record's DOI as Crossref's record of the report last cited it: one it doesn't cite yet sends the report to Crossref again. */
  supplementsCited: v.optional(v.string()),
  /** Each uploaded supplement DOCiD's record holds as a file of its own, where the report has DOCiD and no Zenodo (#1698). */
  docidSupplements: capped(v.optional(docidSupplementsValidator), SUPPLEMENTS_KEPT_MAX),
  /** A picture of the PDF's first page, and when it was made. */
  cover: v.optional(v.object({ file: fileRefValidator, at: v.number(), /** Its width over its height, which its frame takes before it loads. A cover from before this has none (migrations/coverShapes). */ shape: v.optional(v.number()) })),
  registration: registrationValidator,
  deposit: depositValidator,
  archive: archiveValidator,
  registrations: v.optional(registrationsValidator),
  /** Its record on Zenodo once there is one, which a correction edits, and the DOI Zenodo gave it when it mints its own. */
  zenodoRecordId: v.optional(v.string()),
  /** Where that record is: zenodo.org, or Zenodo's sandbox while the publishing settings archived there. */
  zenodoHost: v.optional(zenodoHostValidator),
  zenodoDoi: v.optional(v.string()),
  /** Why its last registration was refused or couldn't be made, for a reviewer, and how often it has been tried again. */
  registrationError: v.optional(v.string()),
  registrationTries: v.optional(v.number()),
  /** Crossref took the deposit of the record as it stands, and hasn't shown it yet: it is looked for, not sent again. */
  depositSent: v.optional(v.boolean()),
  /** Which asking to register this is: one more each time what the registrars hold has to change. */
  registrationRev: v.optional(v.number()),
  /** Until when a registering action holds the report, so two never register it at once. */
  registrationLease: v.optional(v.number()),
  /** A draft Zenodo made for it that isn't published yet: the next try carries on from it. */
  zenodoDraftId: v.optional(v.string()),
  zenodoDraftRev: v.optional(v.number()),
  zenodoVerification: v.optional(zenodoVerificationValidator),
  activatedAt: v.optional(v.number()),
  correctedAt: v.optional(v.number()),
  /** When a reviewer withdrew it after it had gone live. Its address then shows a page saying so. */
  withdrawnAt: v.optional(v.number()),
  /** A reviewer's note with their last decision. */
  note: v.optional(v.string()),
  updatedAt: v.number(),
};

export const changesValidator = v.object({
  metadata: metadataValidator,
  results: checkResultsValidator,
  checksVersion: v.number(),
  /** When they were checked, which tells one set of changes from the next. */
  at: v.number(),
  /** The author asked a person to look at changes a check refused. */
  request: v.optional(v.object({ comment: v.string(), at: v.number() })),
  /** A reviewer said no. The changes are kept for the author to change again or discard. */
  declined: v.optional(v.object({ at: v.number(), note: v.optional(v.string()) })),
});

/** References a lookup takes together (./references.ts). */
export const LOOKUP_CHUNK = 9;
/** A lookup of a reference list's DOIs: when it started and must end (sooner once it's done), how many references it has gone through of how many, how many DOIs it found, and the references it is looking up now: one chunk searched on Crossref while the one before is picked from. */
export const referenceLookupValidator = v.object({ at: v.number(), until: v.number(), total: v.number(), checked: v.number(), found: v.number(), checking: capped(v.array(v.string()), 2 * LOOKUP_CHUNK), /** A registration is waiting for it to end. */ held: v.optional(v.literal(true)) });

export const authorIdValidator = v.object({ orcid: v.string(), openalexId: v.union(v.string(), v.null()) });

export const reportDetailFields = {
  reportId: v.id("reports"),
  metadata: v.optional(metadataValidator),
  /** The last finished run's answers. */
  results: optionalResults,
  /** Changes to a live report as a run was given them, kept until the run ends so one that breaks loses none. */
  trying: v.optional(metadataValidator),
  /** The answers of the run under way, as each arrives. */
  running: optionalResults,
  /** What the author thinks the checks got wrong, sent with a request for a person. */
  reviewRequest: v.optional(v.object({ comment: v.string(), at: v.number() })),
  /** Changes its author made to a live report's details that haven't gone live. */
  correction: v.optional(changesValidator),
  /** The details read from a live report's new PDF (`nextPdf`), offered to its author in place of the ones in the form. */
  nextRead: v.optional(metadataValidator),
  /** The DOIs of the references read from its PDF, looked up after the reading (./referenceLookup.ts). */
  lookup: v.optional(referenceLookupValidator),
  /** Each author's OpenAlex ID by their ORCID iD, as OpenAlex answered (./authorIds.ts): null where it has none. */
  authorIdsAt: v.optional(v.number()),
  authorIds: capped(v.optional(v.array(authorIdValidator)), DETAIL_CAPS.authors),
};

/** A chunk of a lookup's references still to be searched on Crossref, the `n`th of the lookup that started `at` (./referenceLookup.ts). */
export const reportLookupChunkFields = { reportId: v.id("reports"), at: v.number(), n: v.number(), texts: capped(v.array(v.string()), LOOKUP_CHUNK), /** The title of the work each cites, "" when the reading gave none, until OpenAlex is asked by them. */ titles: capped(v.optional(v.array(v.string())), LOOKUP_CHUNK) };
/** The titles a reading gave the works its references without a DOI cite, by each reference's text. */
/** The references a lookup's OpenAlex pass didn't place, for Crossref. */
export const lookupLeftValidator = capped(v.array(v.string()), DETAIL_CAPS.references);
export const lookupTitlesValidator = capped(v.array(v.object({ text: v.string(), title: v.string() })), DETAIL_CAPS.references);

/** A report as a list shows it. */
export const reportRowValidator = v.object({
  key: v.string(),
  /** Its title, or its PDF's name until it has one. */
  title: v.optional(v.string()),
  step: stepValidator,
  status: statusValidator,
  approved: v.optional(v.boolean()),
  /** Being put live at once after an approval (activation.ts `activateApproved`). */
  publishing: v.optional(v.boolean()),
  flagged: v.optional(v.boolean()),
  changes: v.optional(changeStageValidator),
  withdrawn: v.boolean(),
  note: v.optional(v.string()),
  registration: registrationValidator,
  deposit: depositValidator,
  archive: archiveValidator,
  registrations: v.optional(registrationsValidator),
  updatedAt: v.number(),
  /** Who signed it. */
  signer: v.string(),
  coverUrl: v.union(v.string(), v.null()),
  /** The cover's width over its height, when known. */
  coverShape: v.optional(v.number()),
  /** Whether the person may change it, or only see it. */
  mine: v.boolean(),
});
/** A report in its workspace's list, at the stage the Publish page shows: one that passed its checks but a check flagged waits for review. */
export const authorRowValidator = v.object({
  ...reportRowValidator.fields,
  stage: stageValidator,
  /** It failed a check and its author asked for a review, which it waits for: the list says so, where it says "Failed checks" of another. */
  asked: v.optional(v.boolean()),
  /** Ready, and the person asking may activate it: an organisation's admin, or the person in their own workspace. A member's way in only opens it. */
  activates: v.optional(v.boolean()),
  /** Ready, with nothing to pay for it: its way in activates it, where another's pays. */
  free: v.optional(v.boolean()),
  /** The series it was signed in, which its cover, its page and its saved copy name: not the one its workspace has now. */
  series: v.object({ name: v.string(), issn: v.string(), publisher: v.string() }),
});
export const reportRowsValidator = capped(v.array(authorRowValidator), REPORTS_PER_PAGE);
/** How many of the organizations a person is an admin of are asked about for reports that wait on them. */
export const ELSEWHERE_WORKSPACES = 20;
/** The person's other workspaces that hold reports ready for them to activate: their own, and those organizations. */
export const waitingWorkspacesValidator = capped(v.array(v.object({ name: v.string(), slug: v.union(v.string(), v.null()), ready: v.number(), /** The person's own reports there that aren't live yet and aren't theirs to activate now: being worked on, checked, reviewed or declined. */ unfinished: v.number(), /** The key of the one such report, where there is only one. */ only: v.optional(v.string()) })), ELSEWHERE_WORKSPACES + 1);
/** A report's authors by name, as its signed agreement lists them. */
export const signerNamesValidator = capped(v.array(v.string()), DETAIL_CAPS.authors);

export const reviewDecisionValidator = v.union(v.literal("approve"), v.literal("decline"), v.literal("withdraw"), v.literal("reinstate"), v.literal("approve-changes"), v.literal("decline-changes"), v.literal("edit"));
/** A reviewer's word on a report, or on changes to a live one: who gave it and when. One row each, oldest first by creation. */
export const reportReviewFields = { reportId: v.id("reports"), decision: reviewDecisionValidator, by: v.id("users"), at: v.number(), note: v.optional(v.string()) };
/** Which report a stored file is: its PDF, the picture of its first page, or its text. A file with a row here is never another report's. */
export const reportFileFields = { file: fileRefValidator, reportId: v.id("reports") };

/** What a run's details were made from: a PDF's reading, or a live report's details as they stood. */
export const runFromValidator = v.union(v.object({ pdfAt: v.number() }), v.object({ changesSince: v.number() }));

/** A report as the reviewers' list shows it: a list row without whether it is the reader's, with its DOI and whether its author asked for a person. */
export const adminRowValidator = v.object({ ...reportRowValidator.omit("mine").fields, /** Approving it makes it live at once: there is nothing to pay for it (lib/reports/report.ts `nothingToPay`). */ free: v.optional(v.boolean()), /** The promotion code it is paid with. */ code: v.optional(v.string()), /** What is left to pay when it is activated, in US dollars, after the balance, its voucher and Stripe credit; none when nothing is. */ due: v.optional(v.number()), /** Where it stands, by its own workspace's rule on review. */ stage: stageValidator, doi: v.string(), asked: v.optional(v.boolean()), /** Its first author as typed on the report, with the country they work in. */ first: v.optional(v.object({ name: v.string(), country: v.optional(v.string()) })), /** Its PDF, by when it was uploaded: what a reviewer's word is given on. */ pdfAt: v.optional(v.number()) });
/** The reviewers' list holds 8 to a page (convex/reports/review.ts `REVIEW_PER_PAGE`). */
export const adminRowsValidator = capped(v.array(adminRowValidator), 8);
/** One report as a reviewer reads it. */
export const adminReportValidator = v.object({
  ...adminRowValidator.fields,
  /** What it costs and what pays it, with the code, and once live what it was paid with. */
  bill: reportBillValidator,
  byline: v.string(),
  bylineOff: v.optional(v.boolean()),
  /** Which places its workspace lets a report's Crossref DOI lead to, for a reviewer's edit of its details. */
  landings: landingsValidator,
  /** A new PDF a reviewer uploaded with their own edit (./nextPdf.ts), and the details read from it. */
  nextPdf: v.optional(nextPdfOutValidator),
  nextRead: v.optional(metadataValidator),
  /** Until when its PDF can be replaced: 30 days after Zenodo published its record. */
  pdfUntil: v.optional(v.number()),
  /** Who started it, with the address only a reviewer sees. */
  owner: v.object({ name: v.string(), email: v.string() }),
  /** The organisation whose workspace it is; null for its owner's own. */
  workspace: v.union(v.string(), v.null()),
  /** The series it was signed in, empty where it has none, and who publishes it: what it goes out under, whatever its workspace has now. */
  series: v.object({ name: v.string(), publisher: v.string() }),
  signedAt: v.number(),
  /** The licence it was signed under, and who may get its PDF under it, which a reviewer may change. */
  licence: licenceValidator,
  fileAccess: fileAccessValidator,
  onBehalfOfAll: v.boolean(),
  agreementVersion: v.number(),
  checksVersion: v.optional(v.number()),
  run: v.optional(v.object({ at: v.number(), changes: v.boolean() })),
  pdf: v.optional(v.object({ name: v.string(), bytes: v.number(), at: v.number(), pages: v.optional(v.number()), trouble: v.optional(pdfTroubleValidator), lacksByline: v.optional(v.boolean()), kept: v.optional(v.boolean()), url: v.union(v.string(), v.null()) })),
  metadata: v.optional(metadataValidator),
  results: capped(v.optional(v.array(checkResultValidator)), MAX_CHECKS),
  reviewRequest: v.optional(v.object({ comment: v.string(), at: v.number() })),
  correction: v.optional(changesValidator),
  activatedAt: v.optional(v.number()),
  correctedAt: v.optional(v.number()),
  /** Reviewers' words on it, oldest first, each by name. */
  reviews: capped(v.array(v.object({ decision: reviewDecisionValidator, by: v.string(), at: v.number(), note: v.optional(v.string()) })), 50),
  /** What a registrar said when it refused the report, or couldn't be reached. */
  registrationError: v.optional(v.string()),
  /** Its DOCiD's Handle, once DOCiD gave one. */ docid: v.optional(v.string()),
  /** The emails about it, oldest first: what each was and who it went to. `failed` when it couldn't be sent. */
  emails: capped(v.array(v.object({ event: v.string(), audience: v.union(v.literal("team"), v.literal("author"), v.literal("admins")), at: v.number(), failed: v.optional(v.boolean()) })), 50),
  humanReview: v.boolean(),
});
export const signedAgreementValidator = v.object({ text: v.string(), version: v.number(), signer: v.string(), onBehalfOfAll: v.boolean(), signedAt: v.number(), byline: v.string(), /** No byline was asked for: the agreement leaves its clause out. */ bylineOff: v.boolean(), /** It cost nothing when it was signed: the agreement leaves its fee section out. */ feeOff: v.boolean(), /** The series it was signed in, none for a report that carries only its publisher, and who publishes it. */ series: v.string(), publisher: v.string(), licence: licenceValidator, services: capped(v.array(serviceIdValidator), 3), ownArchive: v.boolean(), doi: v.string(), title: v.optional(v.string()), authors: signerNamesValidator, pages: v.optional(v.number()) });

/** A live report as its paper page reads it, and one withdrawn after going live as its address says so. */
export const liveReportValidator = v.object({ state: v.literal("live"), key: v.string(), doi: v.string(), /** Its DOCiD's Handle, once DOCiD gave one (plans/identifier-services). */ docid: v.optional(v.string()), metadata: metadataValidator, series: v.object({ name: v.string(), issn: v.string(), publisher: v.string() }), pdfUrl: v.union(v.string(), v.null()), /** Who may get its file: its page says why it offers none. */ fileAccess: fileAccessValidator, /** Its record on Zenodo, once archived. */ zenodoUrl: v.optional(v.string()), coverUrl: v.union(v.string(), v.null()), coverShape: v.optional(v.number()), updatedAt: v.number() });
export const withdrawnReportValidator = v.object({ state: v.literal("withdrawn"), key: v.string(), doi: v.string(), docid: v.optional(v.string()), title: v.string(), authors: capped(v.array(v.string()), DETAIL_CAPS.authors), year: v.union(v.number(), v.null()), /** What names its series: its name, or its publisher where it has none. */ series: v.string(), withdrawnAt: v.number() });

/** An email about a report, kept on its record: who it went to, what it said, and why it didn't go if it didn't. */
export const mailAudienceValidator = v.union(v.literal("team"), v.literal("author"), v.literal("admins"));
export const reportEmailFields = { reportId: v.id("reports"), event: v.string(), audience: mailAudienceValidator, subject: v.string(), text: v.string(), at: v.number(), error: v.optional(v.string()) };

/** What a report holds its files in R2 under, so nothing else takes them and they are kept (convex/files/uploads.ts). */
export const reportHolder = (reportId: string) => `report:${reportId}`;
