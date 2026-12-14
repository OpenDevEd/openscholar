// Openscholar Reports' settings as Convex keeps them and its pages read them (plans/publish-reports): what the
// series starts with, and the words each rule is told to a person in.
import type { PublicationSettings } from "../../convex/evidenceLibraries/publicationValidators";
import type { Effort } from "../ai/core/call-options";
import { JEV_MODEL } from "../ai/decisions";
import { DEFAULT_AGREEMENT } from "./agreement-text";
import { DEFAULT_PRICES, LANDING_PLACES, isReportKey, type LandingPlace, type Licence } from "./report";
import { DEFAULT_IDENTIFIERS, citedOf, settingsProblem, withAccounts, type Identifiers, type ServiceId } from "./identifiers";
import { INTAKE_OFF } from "./intake";

/** A licence as the byline names it: a Creative Commons one by its short name, an author's own with its address too, since its name alone says nothing of what it allows. */
export const licenceInByline = (licence: Licence) => (typeof licence === "string" ? licence : `${licence.name} (${licence.url})`);

/** GPT-6 Luna at medium read 30 of our communities' reports as well as Opus 5.5 and GPT-6.1 Sol, at a fiftieth of Opus's cost (2026-11-09). */
export const DEFAULT_TEXT_MODEL = "openai/gpt-6-luna";
export const DEFAULT_TEXT_EFFORT: Effort = "medium";

/**
 * A check is a yes-or-no question about the report, answered by a model: a decision model like Jev, or an LLM, which
 * also says why. Yes passes, when the model is at least `threshold` sure of it. The one built-in check, Already
 * published, searches instead of asking, and uses its model to compare what it finds with the report.
 */
export type Check = {
  id: string;
  name: string;
  /** Asked about the report's details and its PDF's text. `{byline}`, `{doi}` and `{licence}` are this report's. */
  question: string;
  /** What the author is told to do when the check fails, with `{byline}`, `{doi}` and `{licence}` filled in as in the question. */
  fix?: string;
  /** The model's slug in the catalog, and the effort it runs at. */
  modelId: string;
  effort?: Effort;
  /** How sure of yes the model must be, 0 to 1. */
  threshold: number;
  /** A failed blocking check stops the report; another only sends it to review. */
  blocking: boolean;
  enabled: boolean;
  builtIn?: "already-published";
};

/** How the DOIs under a namespace end: with the report's key (`.r100015`), or the namespace's next number (`.0148`). */
export type Numbering = "key" | "numbered";
/**
 * What an author may change of the DOI their report is given, to use one already printed on their PDF: nothing, its
 * number (all after the namespace), or its whole suffix (all after the prefix).
 */
export type DoiEdit = "none" | "number" | "suffix";
/**
 * A series: its name, none for reports that carry only their publisher; its ISSN; the line each PDF carries, and
 * whether one is asked for; who publishes it; the namespace its DOIs are under, with how they're numbered there; and
 * what an author may change of theirs.
 */
export type Series = { name: string; issn: string; byline: string; publisher: string; bylineOff: boolean; namespace: string; numbering: Numbering; doiEdit: DoiEdit };

/** The Publishing page's sections, each of which a workspace follows the series in or sets for itself. */
export const SECTIONS = ["publishing", "intake", "prices", "series", "registration", "identifiers", "landing", "metadata", "checks", "agreement"] as const;
export type Section = (typeof SECTIONS)[number];
/** The most workspaces that hold publishing settings of their own: the reviewers' list reads them all. */
export const MAX_OWN_WORKSPACES = 500;

/** Who publishes the series' reports until an admin names someone else. */
export const PUBLISHER = "Openscholar";
/** The check that looks for the byline in a report's PDF, which never runs where no byline is asked for. */
export const BYLINE_CHECK = "byline";
/** The check that looks for the byline never runs where none is asked for: a run leaves it out, and the settings say it is skipped. */
export const checkSkipped = (check: { id?: string | undefined }, bylineOff: boolean) => bylineOff && check.id === BYLINE_CHECK;
/** The namespace reports' DOIs are under until an admin names another: 10.xxxx/openscholar-reports.r100045. */
export const DEFAULT_NAMESPACE = "openscholar-reports";
export const NAMESPACE_MAX = 64;
/** What a DOI namespace may be: lower case, starting and ending with a letter or digit. */
export const isNamespace = (text: string) => text.length <= NAMESPACE_MAX && /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/.test(text);

/** The most checks the series holds, the longest of each of their texts, and the longest agreement. */
export const MAX_CHECKS = 20;
export const CHECK_NAME_MAX = 80;
export const CHECK_TEXT_MAX = 1000;
export const SERIES_TEXT_MAX = 200;
export const AGREEMENT_MAX = 100_000;
/** The most new reports a day that are counted against a workspace's plan. */
export const MAX_DAILY_LIMIT = 1000;

export const DEFAULT_CHECKS: Check[] = [
  {
    id: "byline",
    name: "Byline and DOI in the PDF",
    question: 'Does the text include this line, allowing for line breaks and spacing: "{byline}"?',
    fix: "Put this line on the cover or the inside cover, as text and not as a picture, then upload the PDF again: {byline}",
    modelId: JEV_MODEL,
    threshold: 0.8,
    blocking: true,
    enabled: true,
  },
  {
    id: "published",
    // Named for what passing means: "Already published: Passed" read as if it had been.
    name: "Not published before",
    question: "Is this report the same work as the record found?",
    fix: "If this is your own earlier publication, tell the reviewer where it appeared.",
    modelId: DEFAULT_TEXT_MODEL,
    effort: DEFAULT_TEXT_EFFORT,
    threshold: 0.5,
    // A match goes to a reviewer: the author may be the one who published it.
    blocking: false,
    enabled: true,
    builtIn: "already-published",
  },
  {
    id: "harm",
    name: "No hate speech or harassment",
    question: "Is the text free of hate speech, harassment and threats against people? Research that studies these as its subject is fine.",
    fix: "Take out the passages that attack people, then upload the PDF again.",
    modelId: JEV_MODEL,
    threshold: 0.7,
    blocking: true,
    enabled: true,
  },
  {
    id: "rights",
    // A PDF that says "All rights reserved" published under CC BY tells its readers two things: they can't know which holds.
    name: "Rights match the licence",
    // A copyright notice is not a licence: "© 2026 Turkana Water Trust" stands beside CC BY, and a walker's report was held for one.
    // A PDF with no rights statement at all, as one uploaded where no byline is asked for, says nothing against its licence:
    // a walker's was held for review and told to change a statement it didn't have.
    question: 'Does every statement of rights or licence in the text agree with "{licence}"? A copyright notice ("© 2026 A Name", "Copyright A Name") names who holds the rights and agrees with any licence. "All rights reserved", a ban on copying or sharing, or another licence\'s name disagrees with an open licence. The line naming {licence} that Openscholar adds agrees. A text with no statement of rights and no licence named agrees too.',
    fix: "Take out or change the rights statement in the PDF so it says {licence}, then upload the PDF again.",
    modelId: JEV_MODEL,
    threshold: 0.7,
    // A reviewer decides: an older edition's notice may be fine.
    blocking: false,
    enabled: true,
  },
  {
    id: "research",
    name: "Research, not advertising",
    question: "Is the primary purpose to present research or a substantive technical contribution? Judge the title, abstract and text together. Answer yes for reports presenting methods, analysis, findings or technical contributions, even if they mention product features, pricing or access. Answer unclear for informational, institutional or project overviews without a clear contribution so a reviewer can decide. Answer no for advertising, sales pitches, spam or pages mostly linking to unrelated sites.",
    // Names no series: a workspace with a series of its own runs this check too.
    fix: "Only research is published here. If yours is, ask for a review and say what the check missed.",
    modelId: DEFAULT_TEXT_MODEL,
    effort: DEFAULT_TEXT_EFFORT,
    threshold: 0.7,
    blocking: false,
    enabled: true,
  },
];

// Use the current wording for new submissions and the editor. Keep custom questions and frozen check versions intact.
export function currentCheck(check: Check): Check {
  if (check.id !== "research" || check.question !== "Is this a research output, rather than an advertisement, a sales brochure or a page that mostly links to unrelated sites? Judge its title and abstract as well as its text: a title or abstract that advertises or sells something is not a research output's.") return check;
  return { ...check, question: DEFAULT_CHECKS.find((item) => item.id === "research")!.question };
}

const adviceOf = (id: string) => DEFAULT_CHECKS.find((check) => check.id === id)!.fix!;
/** A question a shipped check asked before, by what it asks now: settings saved then still ask the old one until migrations/seriesWords rewords them. */
export const OLD_QUESTIONS: Record<string, string> = {
  // Said nothing of a PDF with no rights statement, which the check then called unclear.
  ['Does every statement of rights or licence in the text agree with "{licence}"? A copyright notice ("© 2026 A Name", "Copyright A Name") names who holds the rights and agrees with any licence. "All rights reserved", a ban on copying or sharing, or another licence\'s name disagrees with an open licence. The line naming {licence} that Openscholar adds agrees.']: DEFAULT_CHECKS.find((check) => check.id === "rights")!.question,
};
/** Advice a shipped check gave before, by what it gives now. Results saved then still carry the old words. */
export const OLD_FIXES: Record<string, string> = {
  // "ask for a review" read wrong once the report was in review.
  "If this is your own earlier publication, say so when you ask for a review.": adviceOf("published"),
  // Named the one series there was then.
  "Openscholar Reports publishes research. If yours is, ask for a review and say what the check missed.": adviceOf("research"),
};

/** Which places a report's Crossref DOI may lead to (lib/reports/report.ts `LANDING_PLACES`). At least one is on. */
export type Landings = Record<LandingPlace, boolean>;
/** Every report's DOI leads to its page until an admin allows another place. */
export const DEFAULT_LANDINGS: Landings = { page: true, notice: false, official: false };
/** The places allowed, in the order they're offered. */
export const allowedPlaces = (landings: Landings) => LANDING_PLACES.filter((place) => landings[place]);

/** Registration off on both sides, which keeps Publish closed until an admin connects one. */
export const NO_PUBLICATION: PublicationSettings = {
  zenodo: { mode: "off", license: "cc-by-4.0", defaultIdentifierPolicy: "reuse-crossref" },
  crossref: { mode: "off", prefix: "", suffixNamespace: "", depositorName: "", email: "", registrant: "" },
};

/** What the series is before an admin changes anything: switched off, with a person reviewing every report. */
export const REPORT_DEFAULTS = {
  enabled: false,
  humanReview: true,
  series: { name: "Openscholar Reports", issn: "", byline: "Published in {series} (ISSN {issn}), {doi}, under {licence}", publisher: PUBLISHER, bylineOff: false, namespace: DEFAULT_NAMESPACE, numbering: "key", doiEdit: "none" } satisfies Series as Series,
  publication: NO_PUBLICATION,
  prices: DEFAULT_PRICES,
  identifiers: DEFAULT_IDENTIFIERS,
  landing: DEFAULT_LANDINGS,
  intake: INTAKE_OFF,
  metadataModelId: DEFAULT_TEXT_MODEL,
  metadataEffort: DEFAULT_TEXT_EFFORT as Effort | undefined,
  checks: DEFAULT_CHECKS,
  checksVersion: 1,
  agreement: { version: 1, text: DEFAULT_AGREEMENT },
};

export type WorkspaceKind = "personal" | "organization";
/** How long a start counts against its workspace's day. */
export const DAY_MS = 24 * 60 * 60 * 1000;
/** What a workspace whose plan's new reports for the day are used up, or that has none, is told. */
export const startWords = (perDay: number, kind: WorkspaceKind) => {
  const plan = kind === "personal" ? "Your plan" : "This workspace's plan";
  return perDay === 0 ? `${plan} doesn't include publishing. Move to a plan that does.` : `${plan} starts ${perDay} ${perDay === 1 ? "report" : "reports"} a day. Come back tomorrow, or move to a plan with more.`;
};

/**
 * Whether reports can be published: the identifier services whose accounts are connected leave every report an
 * identifier to print in its byline (lib/reports/identifiers.ts). A Crossref DOI, or a DOCiD minted at signing.
 */
export const canRegister = (publication: PublicationSettings, identifiers: Identifiers = DEFAULT_IDENTIFIERS) => settingsProblem(withAccounts(identifiers, publication)) === null;
/**
 * The series a report is published in: the name and publisher it was signed under, which its byline prints, and the
 * ISSN it went live with, which a later ISSN never replaces. One not yet live reads the ISSN the series has now, and
 * one signed before publishers were kept is Openscholar's.
 */
export const seriesOf = (report: { seriesName?: string; publisher?: string; issn?: string }, series: Pick<Series, "name" | "issn">) => {
  const name = report.seriesName ?? series.name;
  return { name, issn: issnOf({ name, issn: report.issn ?? series.issn }), publisher: report.publisher ?? PUBLISHER };
};
/**
 * A series' ISSN as anything shows or sends it: an ISSN is a series', so with no series name there is none, whatever
 * its box holds. The cover, the page, the registrars, the index and the admin's preview all read it here.
 */
export const issnOf = ({ name, issn }: Pick<Series, "name" | "issn">) => (name ? issn : "");
/** What names a report's series to a reader: its name, or its publisher where the series has none. */
export const namedOf = ({ name, publisher }: Pick<Series, "name" | "publisher">) => name || publisher;
/**
 * The byline as the series words it, less its ISSN, for a series that has none: "ISSN {issn}" goes with the brackets
 * it filled and one of the separators around it, so no "()", "ISSN:" or ",," is left. The rest of the line stays.
 */
const GAP = "\u0000";
const withoutIssn = (byline: string) =>
  byline
    .replace(/(?:\bISSN\b\s*:?\s*)?\{issn\}/gi, GAP)
    .replace(/\s*[([]\s*\u0000\s*[)\]]/g, GAP)
    .replace(/\s*[,;]\s*\u0000(?=\s*[,;:)\]]|\s*$)/g, "")
    .replace(/(^|[([])\s*\u0000\s*[,;:]\s*/g, "$1")
    .replace(/\s*\u0000/g, "");
/**
 * The byline a report's PDF must carry, its parts filled in: `printed` is the address of the identifier the report
 * prints, its DOI's or its DOCiD's. Every use of a blank is filled: a line that names its series or its DOI twice
 * left the second as it was typed, braces and all, for authors to copy into their PDF.
 */
export const bylineOf = (series: Pick<Series, "name" | "issn" | "byline">, printed: string, licence: Licence) =>
  (issnOf(series) ? series.byline.replaceAll("{issn}", issnOf(series)) : withoutIssn(series.byline)).replaceAll("{doi}", printed).replaceAll("{series}", series.name).replaceAll("{licence}", licenceInByline(licence));
/** What a registry is told of a report that is withdrawn. */
export const withdrawalNote = (series: Pick<Series, "name" | "publisher">) => `Withdrawn from ${namedOf(series)}.`;
/** What DOCiD holds of a report minted at signing until its details are read: its series, or its publisher where the series has no name, and its key. */
export const docidPlaceholder = (series: Pick<Series, "name" | "publisher">, key: string) => ({
  title: `${namedOf(series)} ${key}`,
  description: series.name ? `A report in ${series.name}, ${key}.` : `A report published by ${series.publisher}, ${key}.`,
});
/** What a series' DOIs are under, the Crossref prefix and its namespace; with Crossref off, nothing (canRegister). */
export const doisUnder = ({ crossref }: PublicationSettings, { namespace }: Pick<Series, "namespace">) => (crossref.mode === "off" ? null : `${crossref.prefix}/${namespace}`);
/** What the DOIs a scope numbers itself are under; null where they end with each report's key, or where it registers none. Signing, the count of its DOIs and the page's sample all ask here. */
export const numberedUnder = (publication: PublicationSettings, series: Pick<Series, "namespace" | "numbering">) => (series.numbering === "numbered" ? doisUnder(publication, series) : null);
/** A DOI under `under` that ends with its report's key. */
export const keyedDoi = (under: string, key: string) => `${under}.${key.toLowerCase()}`;
/** A DOI under `under` that ends with a number, written as wide as the widest already there: `0148` after `0147`. */
export const numberedDoi = (under: string, n: number, width: number) => `${under}.${String(n).padStart(width, "0")}`;
/**
 * The part of a report's DOI its author can't change: the prefix, and the namespace too where only the number may
 * change. The number is all after the reserved DOI's last dot, as a namespace may hold dots and a number never does.
 */
export const fixedOfDoi = (reserved: string, edit: Exclude<DoiEdit, "none">) => (edit === "suffix" ? reserved.slice(0, reserved.indexOf("/") + 1) : reserved.slice(0, reserved.lastIndexOf(".") + 1));
/** What may follow a prefix, as Crossref advises; a number is letters and digits. */
const SUFFIX = /^[a-z0-9\-._;()/:]+$/;
const NUMBER = /^[a-z0-9]+$/;
/** The longest DOI an author can type: Crossref takes up to 2048 characters, and nobody prints one this long. */
export const DOI_MAX = 200;
export type DoiProblem = "empty" | "number" | "suffix" | "long" | "key";
/** A DOI an author typed after the fixed part of their reserved one, in lower case as DOIs are kept, or what is wrong with it. */
export function typedDoi(reserved: string, edit: Exclude<DoiEdit, "none">, rest: string): { doi: string } | { problem: DoiProblem } {
  const typed = rest.trim().toLowerCase();
  if (!typed) return { problem: "empty" };
  const doi = fixedOfDoi(reserved, edit) + typed;
  if (doi.length > DOI_MAX) return { problem: "long" };
  if (!(edit === "number" ? NUMBER : SUFFIX).test(typed)) return { problem: edit };
  // A report signed later would be given it with its key: no author takes one that isn't their own report's.
  return doi !== reserved && isReportKey(doi.slice(doi.lastIndexOf(".") + 1).toUpperCase()) ? { problem: "key" } : { doi };
}
/** The DOI in a byline whose report is still waiting for its number. */
export const PENDING_DOI = "https://doi.org/…";
/** The DOCiD in a byline whose report is still waiting for DOCiD to mint it. */
export const PENDING_DOCID = "https://hdl.handle.net/…";
/** The address a byline waits for with these services picked: its DOCiD where that is what it prints, as signing decides (flow.ts `cited`), else its DOI. */
export const pendingAddress = (ids: Identifiers, picked: ServiceId[]) => (citedOf(ids, picked) === "docid" ? PENDING_DOCID : PENDING_DOI);
/**
 * A signed byline with the address it waited for in every place it kept for one: its numbered DOI once reserved, or
 * its DOCiD once minted. The line stays as it was signed, whatever the series' wording has become since.
 */
export const bylineWith = (byline: string, pending: typeof PENDING_DOI | typeof PENDING_DOCID, address: string) => byline.replaceAll(pending, address);

/** Whether text is an ISSN: eight digits as 1234-5678, the last of them the check digit (X for ten), as ISO 3297 has it. */
export function isIssn(text: string) {
  if (!/^\d{4}-\d{3}[\dX]$/.test(text)) return false;
  const digits = text.replace("-", "");
  const sum = [...digits.slice(0, 7)].reduce((total, digit, i) => total + Number(digit) * (8 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return (check === 10 ? "X" : String(check)) === digits[7];
}

/** What a change to a series can have wrong with it. */
export type SeriesProblem = "namespaceNeeded" | "namespaceInvalid" | "publisherNeeded" | "bylineNamesSeries" | "bylineNeeded" | "bylineNeedsDoi" | "bylineNeedsLicence" | "notIssn";
/**
 * What is wrong with a change to a series, or null. The page says it at the box, in its own language, before
 * anything is sent, and the server refuses the same thing, both from this one list. `part` is what is being saved
 * and `now` the series it changes. How long each text may be is the box's own limit (`SERIES_TEXT_MAX`,
 * `NAMESPACE_MAX`), which the server holds too.
 */
export function seriesProblem(part: Partial<Pick<Series, "name" | "issn" | "byline" | "publisher" | "namespace" | "bylineOff">>, now: Pick<Series, "name" | "byline" | "bylineOff">): SeriesProblem | null {
  const { issn, byline, publisher } = part;
  // Tidied here as the server keeps it, so a box and the server judge the same text: "ACME" is the namespace "acme".
  const namespace = part.namespace?.trim().toLowerCase();
  if (namespace !== undefined && !namespace) return "namespaceNeeded";
  if (namespace !== undefined && !isNamespace(namespace)) return "namespaceInvalid";
  if (publisher !== undefined && !publisher.trim()) return "publisherNeeded";
  // A byline that names its series needs one to name: with none, its wording is written without {series}.
  if (!(part.bylineOff ?? now.bylineOff) && !(part.name ?? now.name).trim() && (byline ?? now.byline).includes("{series}")) return "bylineNamesSeries";
  if (byline !== undefined && !byline.trim()) return "bylineNeeded";
  // The line each PDF carries is how its reader finds the report and the licence it is under, and what the byline check looks for.
  if (byline !== undefined && !byline.includes("{doi}")) return "bylineNeedsDoi";
  if (byline !== undefined && !byline.includes("{licence}")) return "bylineNeedsLicence";
  // Anything else would be printed on every report's byline.
  if (issn?.trim() && !isIssn(issn.trim().toUpperCase())) return "notIssn";
  return null;
}
