// A report in Openscholar Reports (plans/publish-reports): the steps it goes through, where it stands, and the rules
// its pages and its Convex functions share. Nothing here reads a database or the clock.

import type { FunderType } from "@opendeved/doi-sync-core/docid";
import { WORK_TYPES } from "../openalex/vocabulary";
import { seedOf } from "../papers/cover";
import { SERVICE_IDS, addOnsOf, withAccounts, type Identifiers } from "./identifiers";

export type Answer = "yes" | "no" | "unclear";

/** What a report can be: OpenAlex's types of work, and a presentation (a slide deck), which Zenodo files as one and
 * OpenAlex and Crossref know only as a report's kind of work. */
export const REPORT_TYPES = WORK_TYPES.flatMap((type) => (type.id === "report" ? [type, { id: "presentation", name: "Presentation" }] : [type]));

/** A check's answer. `confidence` is how sure the model is of yes; Already published has none, only what it found. */
export type CheckResult = {
  checkId: string;
  name: string;
  pass: boolean;
  blocking: boolean;
  answer?: Answer;
  confidence?: number;
  threshold?: number;
  /** An LLM's reason for its answer, or the judge's for a match. */
  reasoning?: string;
  mismatch?: { expected: string; found: string };
  /** What a search found or didn't. */
  detail?: string;
  evidence?: { title: string; url: string; where?: string };
  /** What the author can do about a check that failed, as its admin wrote it. */
  fix?: string;
  /** The check couldn't answer at all, so the report was held for a person. */
  errored?: boolean;
};

/** An institution an author was at for this work: OpenAlex's where it has it (I…), with its country. */
/** An institution an author was at for this work: OpenAlex's where it has it (I…), with its country, and its ROR ID (https://ror.org/…) where OpenAlex or ROR know it. */
export type Affiliation = { id: string | null; name: string; country: string; ror?: string };
/** CRediT's 14 contributor roles (credit.niso.org). */
/** The earliest year a report can carry: Crossref registers no year before 1400. */
export const EARLIEST_YEAR = 1400;

/**
 * A report's date as its PDF states it, as precisely as it states it: a year (2026), a month (2026-10) or a day
 * (2026-10-11). Crossref takes each as it is; only what goes to Zenodo is made a whole date (`wholeDate`).
 */
export function dateParts(date: string): { year: number; month?: number; day?: number } | null {
  const found = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(date);
  if (!found) return null;
  const year = Number(found[1]);
  const month = found[2] ? Number(found[2]) : undefined;
  const day = found[3] ? Number(found[3]) : undefined;
  if (month !== undefined && (month < 1 || month > 12)) return null;
  if (day !== undefined && (day < 1 || day > daysIn(year, month!))) return null;
  return { year, ...(month && { month }), ...(day && { day }) };
}

/** How many days a month of a year has. */
export const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** A date as a whole date, for what takes nothing less: the first of the month, or of the year, the report doesn't name. */
export const wholeDate = (date: string) => (date.length === 4 ? `${date}-01-01` : date.length === 7 ? `${date}-01` : date);

/** How to write a date as precisely as it is known (Intl), for a page that shows it: never a month or a day it doesn't have. */
export const dateStyleOf = (parts: { month?: number; day?: number }, month: "long" | "short" = "long"): { year: "numeric"; month?: "long" | "short"; day?: "numeric"; timeZone: "UTC" } => ({ year: "numeric", ...(parts.month && { month }), ...(parts.day && { day: "numeric" }), timeZone: "UTC" });

/** A date as a moment to hand to Intl, at the start of the period it names in UTC; null for one that isn't a date. */
export const dateMoment = (date: string) => {
  const parts = dateParts(date);
  return parts ? { at: new Date(Date.UTC(parts.year, (parts.month ?? 1) - 1, parts.day ?? 1)), parts } : null;
};

/** The fixed things a check says (`detail`, `reasoning`), which a page shows in its own language (`publishReports.flow.check.said`). */
export const CHECK_SAID = {
  // Every series' reports are searched, a workspace's own included, so it names none.
  notPublished: "Not in Openscholar's reports, OpenAlex, Openscholar's index or our communities.",
  unfinished: "This check couldn't finish.",
  bylineFound: "The PDF's text has the line word for word.",
  // Said by checks before 2026-12 that matched a title and year without a model; kept so their saved results still read.
  sameTitle: "The same title, from the same year.",
} as const;
/** What a check said before in other words, by what it says now: results saved then still read in the page's language. */
export const CHECK_SAID_BEFORE: Record<string, keyof typeof CHECK_SAID> = { "Not in Openscholar Reports, OpenAlex, Openscholar's index or our communities.": "notPublished" };
/** Where a check found the report already published, when it is no community's or series' name (`check.foundAt`). */
export const CHECK_WHERE = { ourIndex: "Openscholar's index" } as const;
/** What a decision model, which gives no reason, is said to have found: the same study, this sure (`check.said.sameStudy`). */
export const sameStudySaid = (percent: number) => `The same study as this record, by its title and abstract (${percent}% sure).`;
/** How sure a decision model was of the match `sameStudySaid` says; undefined for anything else. */
export const sameStudySure = (words: string | undefined) => [...Array(101).keys()].find((percent) => sameStudySaid(percent) === words);

export const CREDIT_ROLES = [
  "Conceptualization", "Data curation", "Formal analysis", "Funding acquisition", "Investigation", "Methodology", "Project administration",
  "Resources", "Software", "Supervision", "Validation", "Visualization", "Writing, original draft", "Writing, review and editing",
] as const;
export type Author = {
  name: string;
  orcid: string;
  /** The institution ORCID's search matched the author by when the iD wasn't in the PDF; gone once the author changes the iD. */
  orcidFound?: string;
  openalexId: string | null;
  affiliations: Affiliation[];
  corresponding: boolean;
  roles: string[];
  /** What the person is to the report, in Crossref's roles; none is an author. */
  kind?: PersonKind;
  /** An organisation, not a person: its name stays whole, with no given and family name and no ORCID iD. */
  organisation?: boolean;
  /**
   * A person's name as a catalogue cites them, which registrars and citations take: their given names, and their family
   * name, which follows the customs of their language ("Medina Vera", "van der Laan", "Barros"), not the last word.
   */
  given?: string;
  family?: string;
};
/** An OpenAlex topic from our catalog (T…, or a subfield or field), with how sure the reader was. */
export type Topic = { id: string; name: string; score: number };
/**
 * A funder: OpenAlex's where it has it (F…), with its ROR ID (https://ror.org/…) where OpenAlex or ROR know it, or the name
 * as typed, and what kind of funder it is, for DOCiD: a grantor where it isn't said.
 */
export type Funding = { funder: { id: string | null; name: string; ror?: string }; awards: string[]; type?: FunderType };
export const RELATION_KINDS = [
  { id: "data", name: "Data" },
  { id: "code", name: "Code" },
  { id: "version", name: "Other version" },
  // Widened, until migrations/supplementLinks has made each of these a supplement (#1697): no form offers it any more.
  { id: "supplement", name: "Supplement" },
] as const;
/** The kinds of link a form offers: a supplement is added as one, with what it is. */
export const OFFERED_RELATION_KINDS = RELATION_KINDS.filter((kind) => kind.id !== "supplement");
export type RelationKind = (typeof RELATION_KINDS)[number]["id"];
export type Relation = { kind: RelationKind; target: string };

/** A work a report cites, as its reference list writes it, with its DOI when it has one. A DOI alone has no words. */
export type Reference = { text: string; doi?: string };

/**
 * What a person can be to a report: Crossref's roles for a person, but its corresponding author, which is a switch, and a
 * thesis's supervisor, which Crossref has no role for and only Zenodo is sent.
 */
export const PERSON_KINDS = ["author", "editor", "chair", "translator", "supervisor", "reviewer", "review-assistant", "reviewer-external", "stats-reviewer", "reader", "other"] as const;
export type PersonKind = (typeof PERSON_KINDS)[number];
/** Whether a person is one of the report's authors, as its citation names them. */
export const isAuthor = (person: { kind?: PersonKind }) => !person.kind || person.kind === "author";
/** Its one title, as our index keeps one: the subtitle goes after it, as Crossref joins them for display. */
export const fullTitle = (m: { title: string; subtitle: string }) => (m.subtitle.trim() ? `${m.title}: ${m.subtitle.trim()}` : m.title);

export type Metadata = {
  title: string;
  subtitle: string;
  /** An OpenAlex work type, report unless the author says otherwise. */
  type: string;
  /** A thesis's degree, as it prints it ("Licence en Psychologie"): what Crossref's thesis record and Zenodo's take. */
  degree?: string;
  /** ISO 639-1, as OpenAlex keeps it. */
  language: string;
  date: string;
  /** The licence chosen when the agreement was signed: the report's own, which its details never change. */
  licence: Licence;
  authors: Author[];
  abstract: string;
  topics: Topic[];
  keywords: string[];
  /** Goal numbers, "1" to "17". */
  sdgs: string[];
  studyDesigns: string[];
  /** Where the work is about, ISO 3166 codes: not where its authors are. */
  countries: string[];
  funding: Funding[];
  /** DOIs the work cites. */
  references: string[];
  /** The works cited as their list writes them, where the author gave them so; `references` holds their DOIs. */
  citations?: Reference[];
  relations: Relation[];
  /** Files that go with the report, uploaded or linked to (#1697). A report from before these has none. */
  supplements?: Supplement[];
  /**
   * Where its Crossref DOI leads, and the official page it leads on to. None, or its page: to its page here, which is
   * then its official page. A form keeps its page as a choice, with an address typed for another place, so picking its
   * page undoes an earlier pick; its checked details keep none.
   */
  landing?: Landing;
};

/** Where a report's Crossref DOI may lead: its page here; its page with a banner that moves the reader on to the official page; or the official page. */
export const LANDING_PLACES = ["page", "notice", "official"] as const;
export type LandingPlace = (typeof LANDING_PLACES)[number];
export type Landing = { place: LandingPlace; url: string };
/** Where a report's DOI leads. */
export const landingPlaceOf = (m: Pick<Metadata, "landing">): LandingPlace => m.landing?.place ?? "page";
/** How long the banner on a report's page waits before moving a reader from its DOI on to the official page, in seconds. */
export const NOTICE_SECONDS = 5;
/** What marks a visit to a report's page that came through its DOI (`?via=doi`): only that visit counts down to the official page. */
export const VIA_DOI = "doi";
/**
 * What is wrong with an official page's address, or null. `home` is Openscholar's own host: a DOI that leads back to
 * Openscholar, or to doi.org, goes round in a circle.
 */
export function landingProblem(url: string, home: string): "missing" | "long" | "invalid" | "ours" | null {
  const text = url.trim();
  if (!text) return "missing";
  if (text.length > DETAIL_TEXT.link) return "long";
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return "invalid";
  }
  // A host with a closing dot is the same host: `doi.org.` is doi.org.
  const host = parsed.hostname.replace(/\.$/, "");
  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || !host.includes(".")) return "invalid";
  if (/(^|\.)doi\.org$/i.test(host) || /(^|\.)openscholar\.ai$/i.test(host) || host === home) return "ours";
  return null;
}
/**
 * The address Crossref is sent for a report's DOI: its page, its page marked as a visit from the DOI, or its official
 * page. `page` is the report's page here.
 */
export const crossrefLanding = (page: string, m: Pick<Metadata, "landing">) => (landingPlaceOf(m) === "page" ? page : m.landing!.place === "notice" ? `${page}?via=${VIA_DOI}` : m.landing!.url);

/**
 * A file that goes with a report: uploaded to Openscholar, or a link to one elsewhere, with what it is. Its `id` is its
 * own for the life of the report: its address and what each registrar holds of it are kept by it. One taken off a live
 * report stays in the list, removed, so its readers see it was there; its file is no longer given out.
 */
export type Supplement = {
  id: string;
  title: string;
  description: string;
  file?: SupplementFile;
  url?: string;
  removedAt?: number;
};
/** An uploaded supplement's file (convex/files/uploads.ts `storedFiles`), as it was uploaded. */
export type SupplementFile = { id: string; name: string; bytes: number; type: string };
/** The most supplements a report carries at once, as Zenodo keeps them for it. Removed ones don't count. */
export const SUPPLEMENTS_MAX = 10;
/** With the removed ones, which stay listed. */
export const SUPPLEMENTS_KEPT_MAX = 50;
/** A report's supplements that are still its own. */
export const liveSupplements = (m: Pick<Metadata, "supplements">) => (m.supplements ?? []).filter((supplement) => supplement.removedAt === undefined);

/**
 * The supplements a live report's changes go live with: one it had that they leave out stays listed, removed `now`,
 * and one removed before stays removed as it was.
 */
export function supplementsOver(had: Supplement[] = [], sent: Supplement[] = [], now: number): Supplement[] {
  const before = new Map(had.map((supplement) => [supplement.id, supplement]));
  const kept = sent.map((supplement) => {
    const was = before.get(supplement.id);
    return was?.removedAt !== undefined ? was : supplement;
  });
  const left = had.filter((supplement) => !sent.some((other) => other.id === supplement.id)).map((supplement) => ({ ...supplement, removedAt: supplement.removedAt ?? now }));
  return [...kept, ...left];
}

/** The most of each list a report's details hold, and the longest they are altogether, as their JSON. */
export const DETAIL_CAPS = { authors: 200, affiliations: 10, roles: CREDIT_ROLES.length, topics: 20, keywords: 50, sdgs: 17, studyDesigns: 20, countries: 300, funding: 50, awards: 20, references: 1000, relations: 50 } as const;
export const DETAILS_MAX_BYTES = 300_000;
/** The longest each of a report's texts is, which its box shows as it's typed. */
export const DETAIL_TEXT = { title: 500, subtitle: 500, degree: 200, abstract: 10_000, name: 200, keyword: 100, link: 500, citation: 2000, supplement: 2000 } as const;

/**
 * The Creative Commons licences an author picks from when signing (Björn, 11 Nov 2026): CC BY and CC BY-SA at the
 * standard price, and the ones that hold back commercial use or changed versions at the other, as does a licence of
 * the author's own. Each with its ID in Zenodo's vocabulary, which also gives Crossref its address.
 */
export const LICENCES = {
  "CC BY 4.0": { title: "Creative Commons Attribution 4.0 International", zenodo: "cc-by-4.0", url: "https://creativecommons.org/licenses/by/4.0/", tier: "standard" },
  "CC BY-SA 4.0": { title: "Creative Commons Attribution-ShareAlike 4.0 International", zenodo: "cc-by-sa-4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/", tier: "standard" },
  "CC BY-NC 4.0": { title: "Creative Commons Attribution-NonCommercial 4.0 International", zenodo: "cc-by-nc-4.0", url: "https://creativecommons.org/licenses/by-nc/4.0/", tier: "other" },
  "CC BY-ND 4.0": { title: "Creative Commons Attribution-NoDerivatives 4.0 International", zenodo: "cc-by-nd-4.0", url: "https://creativecommons.org/licenses/by-nd/4.0/", tier: "other" },
  "CC BY-NC-SA 4.0": { title: "Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International", zenodo: "cc-by-nc-sa-4.0", url: "https://creativecommons.org/licenses/by-nc-sa/4.0/", tier: "other" },
  "CC BY-NC-ND 4.0": { title: "Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International", zenodo: "cc-by-nc-nd-4.0", url: "https://creativecommons.org/licenses/by-nc-nd/4.0/", tier: "other" },
} as const;
export type LicenceName = keyof typeof LICENCES;
export const LICENCE_NAMES = Object.keys(LICENCES) as LicenceName[];
/**
 * A licence of the author's own: its name, the address of its text, and whether it lets anyone read and share the
 * report. One signed before authors said is open.
 */
export type OwnLicence = { name: string; url: string; open?: boolean };
/**
 * Whether publishing offers the choices held back for now (2026-11-30): All rights reserved and an author's own licence,
 * a file kept private, and keeping the copy in the author's own Zenodo account. Off, only Creative Commons licences,
 * an open or embargoed file and Openscholar's Zenodo account are offered. Reports already made with one keep it and
 * show it. True offers them all again.
 */
export const MORE_REPORT_CHOICES = false;
/**
 * "All rights reserved", offered beside the licences. It has no text of its own, so it links to the In Copyright
 * statement archives and registries use for it, and it holds sharing back.
 */
export const ALL_RIGHTS_RESERVED = { name: "All rights reserved", url: "https://rightsstatements.org/vocab/InC/1.0/", open: false } as const satisfies OwnLicence;
/** The preset itself, closed as it is: the same name and address typed under My own license, before it says whether it is open, is an own licence still. */
export const isAllRightsReserved = (licence: { name: string; url: string; open?: boolean }) => licence.name === ALL_RIGHTS_RESERVED.name && licence.url === ALL_RIGHTS_RESERVED.url && licence.open === false;
export type Licence = LicenceName | OwnLicence;
/** What a report signed before authors chose is published under. */
export const DEFAULT_LICENCE: LicenceName = "CC BY 4.0";
/** The longest name an author's own licence takes. */
export const LICENCE_NAME_MAX = 200;

/** The longest promotion code taken: Stripe's are at most 500 characters, people's a few words. */
export const CODE_MAX = 100;

/** The licence a report is published under, a report signed before authors chose included. */
export const licenceOf = (report: { licence?: Licence | undefined }): Licence => report.licence ?? DEFAULT_LICENCE;
export const licenceName = (licence: Licence) => (typeof licence === "string" ? licence : licence.name);
export const licenceUrl = (licence: Licence) => (typeof licence === "string" ? LICENCES[licence].url : licence.url);
/** Whether a licence lets anyone read and share the report: every Creative Commons one does, an author's own may not. */
export const licenceOpen = (licence: Licence) => typeof licence === "string" || licence.open !== false;
/**
 * Which price a licence is published at: an author's own costs what the dearer Creative Commons ones do while it is
 * open, and its own price when it isn't (closed).
 */
export type LicenceTier = "standard" | "other" | "closed";
export const tierOf = (licence: Licence): LicenceTier => (typeof licence === "string" ? LICENCES[licence].tier : licenceOpen(licence) ? "other" : "closed");
/** What publishing a report costs, in whole US dollars, by its licence's tier: set on Admin > Publications. */
export type Prices = Record<LicenceTier, number>;
export const DEFAULT_PRICES: Prices = { standard: 10, other: 30, closed: 100 };
/** The most a price can be set to: a whole number of dollars. The least is nothing, for a licence published at no cost. */
export const PRICE_MAX = 10_000;
export const isPrice = (dollars: number) => Number.isInteger(dollars) && dollars >= 0 && dollars <= PRICE_MAX;
export const priceOf = (licence: Licence, prices: Prices) => prices[tierOf(licence)];
/**
 * Whether a report goes live with nothing to pay as soon as a reviewer approves it: it costs nothing, or a code kept
 * with it takes all of it off what a card pays. One paid from its balance doesn't: its author decides when that is spent.
 */
export const nothingToPay = (report: { payWith?: PayWith | undefined; voucher?: string | undefined; voucherOff?: number | undefined }, price: number) => price === 0 || (report.payWith === "card" && report.voucher !== undefined && (report.voucherOff ?? 0) >= 1);
/** The prices authors are offered now: an own licence that isn't open has one only while it can be picked (`MORE_REPORT_CHOICES`). */
export const OFFERED_TIERS: LicenceTier[] = MORE_REPORT_CHOICES ? ["standard", "other", "closed"] : ["standard", "other"];
/**
 * What a workspace's authors are offered and at what price: its prices, and its identifier services less any whose
 * account is off under Registration. Whoever asks whether a workspace publishes for nothing reads this (the Publish
 * page, the admins' list of workspaces and a workspace's own page), so "free" means one thing in all of them.
 */
export const offeredOf = ({ prices, identifiers, publication }: { prices: Prices; identifiers: Identifiers; publication: Parameters<typeof withAccounts>[1] }) => ({ prices, identifiers: withAccounts(identifiers, publication) });
/** Nothing published under these settings costs anything, whichever licence and identifiers are picked: no screen for them speaks of cost. */
export const nothingCosts = ({ prices, identifiers }: { prices: Prices; identifiers: Identifiers }) => OFFERED_TIERS.every((tier) => prices[tier] === 0) && SERVICE_IDS.every((id) => identifiers.services[id].mode === "off" || identifiers.services[id].price === 0);
/**
 * What putting a report live costs, in US dollars, as the settings price it now, by part: its licence's price, and
 * what each identifier service it is signed for adds. One signed for nothing (`feeOff`) stays so whatever the settings
 * ask later: its agreement has no fee section to charge it under. A bill before it is paid, the confirmation and the
 * bill kept after all list these parts, so none puts an identifier's price under the licence's name.
 */
export const costLines = (report: { licence?: Licence | undefined; registration: Parameters<typeof addOnsOf>[1]; feeOff?: boolean | undefined }, settings: { prices: Prices; identifiers: Identifiers }): { licence: number; addOns: ReturnType<typeof addOnsOf> } =>
  report.feeOff ? { licence: 0, addOns: [] } : { licence: priceOf(licenceOf(report), settings.prices), addOns: addOnsOf(settings.identifiers, report.registration) };
/** That cost in all. A report that costs nothing is shown no price, no way of paying and no bill. */
export const costOf = (...priced: Parameters<typeof costLines>) => {
  const { licence, addOns } = costLines(...priced);
  return licence + addOns.reduce((sum, line) => sum + line.price, 0);
};
/**
 * A licence as far as the author has picked it: what the agreement step prices, offers file access for and fills the
 * agreement with, so they never disagree. An own licence not yet named or given its address reads "…" there.
 */
export const pickedLicence = (pick: Licence): Licence =>
  typeof pick === "string" ? pick : { name: pick.name.trim() || "…", url: pick.url.trim() || "…", ...(pick.open !== undefined && { open: pick.open }) };

/**
 * Who may get a report's PDF. `open`: anyone, on Openscholar, Zenodo and every community. `private`: only the people
 * who may change the report. `embargo`: nobody until `until` (YYYY-MM-DD, UTC), then anyone. `readers`: Openscholar's
 * readers, under a licence that doesn't let anyone share it; never Zenodo's, and a community only when someone who may
 * change the report agrees. The report, its details and its DOI stay public in every case.
 */
export type FileAccess = { mode: "open" } | { mode: "private" } | { mode: "readers" } | { mode: "embargo"; until: string };
export type FileAccessMode = FileAccess["mode"];
/** What a licence lets its file be: an open one anything but readers-only, one that isn't readers-only or private. */
export const fileAccessModes = (licence: Licence): readonly FileAccessMode[] => (licenceOpen(licence) ? ["open", "private", "embargo"] : ["readers", "private"]);
/** The access a report's file has: the one chosen, when its licence allows it, else the licence's own (open or private). */
export function fileAccessOf(licence: Licence, chosen: FileAccess | null | undefined): FileAccess {
  if (chosen && fileAccessModes(licence).includes(chosen.mode)) return chosen;
  return licenceOpen(licence) ? { mode: "open" } : { mode: "private" };
}
/**
 * Whether a live report's file may go from `from` to `to`: only ever more open. Once readers could have it (anyone,
 * Openscholar's readers, or an embargo that ended), it stays theirs: its licence lets them keep and share it, so no
 * later choice could take it back. A private file may open to anyone, to Openscholar's readers or from a date; an
 * embargo may open now or on an earlier day.
 */
export function opensFurther(from: FileAccess, to: FileAccess) {
  if (from.mode === "private") return to.mode !== "private";
  if (from.mode === "embargo") return to.mode === "open" || (to.mode === "embargo" && to.until < from.until);
  return false;
}
/** Today in UTC, YYYY-MM-DD: the day an embargo is counted in. */
export const utcDay = (at = new Date()) => at.toISOString().slice(0, 10);
/** A day that exists, written YYYY-MM-DD: 2027-02-30 isn't one. */
export function isCalendarDay(day: string) {
  const at = new Date(`${day}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day;
}
/**
 * Whether Openscholar's readers can't get the file: kept private, or under an embargo. An embargo is over the hour after
 * its day begins, when the report is opened for good (convex/reports/fileAccess.ts), so this asks no clock.
 */
export const fileHidden = (access: FileAccess) => access.mode === "private" || access.mode === "embargo";
/** A file access as a report keeps it, with the day an embargo ends beside it, so the reports to open can be found. */
export const keptAccess = (fileAccess: FileAccess) => ({ fileAccess, fileOpensOn: fileAccess.mode === "embargo" ? fileAccess.until : undefined });
/** Whether Openscholar's readers get a report's file on `today`: it has one, and its access doesn't keep it from them. */
export const readersGetFile = (report: { pdf?: unknown; licence?: Licence | undefined; fileAccess?: FileAccess | undefined }) =>
  report.pdf !== undefined && !fileHidden(fileAccessOf(licenceOf(report), report.fileAccess));
/** Whether a report's file is out for everyone: live, and its readers get it. Only then is the file store's own address handed out. */
export const fileOut = (report: Parameters<typeof readersGetFile>[0] & { status: Status }) => report.status === "live" && readersGetFile(report);
/**
 * Where a report's file opens for those who see it before its readers may (its workspace, Openscholar's reviewers): an
 * address that asks who they are each time (app/api/reports/files). The file store's own address works for anyone it is
 * passed to, for good, so a private or embargoed PDF copied from its owner's page would be anyone's.
 */
/** How long after Zenodo published a record its files can still change (help.zenodo.org/docs/deposit/manage-files). */
export const ZENODO_FILE_DAYS = 30;
/**
 * Until when a live report's PDF can be replaced: 30 days after Zenodo published its record, which keeps the file
 * under the report's DOI and lets it change only that long. A record from before its publication was kept counts from
 * the report's going live, the earlier of the two. Null for a report that isn't live.
 */
export const pdfChangeableUntil = (report: { status: string; activatedAt?: number; zenodoPublishedAt?: number }) => {
  const from = report.zenodoPublishedAt ?? report.activatedAt;
  return report.status === "live" && from !== undefined ? from + ZENODO_FILE_DAYS * 24 * 60 * 60 * 1000 : null;
};
/**
 * Which PDF a live report serves, from the file it is kept in: another once the PDF is replaced (a correction, a
 * reviewer's new PDF, the page Openscholar added written again under the same `at`), and the same while it isn't.
 */
export const pdfVersion = (file: string) => seedOf(file).toString(36);
/**
 * A live report's PDF for those that keep a copy of what an address served (a community, the search index, Openscholar's
 * paper store): its lasting address (app/papers/[id]/report.pdf, which ignores `v`) marked with `pdfVersion`, so each of
 * them fetches the file again exactly when it is replaced. A page and a registrar keep the lasting address.
 */
export const reportPdfAddress = (site: string, key: string, version: string) => `${site.replace(/\/+$/, "")}/papers/${key}/report.pdf?v=${version}`;
/** Where a file out for everyone is read when it is kept in R2: a Convex site route that sends readers on to it (convex/reports/files.ts `open`). */
/** `at` is the file's version, which the route ignores: a file replaced since has another address, so a page that showed it loads the new one. */
export const openFilePath = (key: string, part: "pdf" | "cover", at: number) => `/reports/open?key=${encodeURIComponent(key)}&part=${part}&at=${at}`;
/** `next` is a live report's new PDF, before its changes go live (convex/reports/nextPdf.ts). */
/** A live report's supplement at the address that stays the same (app/papers/[id]/supplements). */
export const supplementAddress = (key: string, id: string) => `/papers/${key}/supplements/${encodeURIComponent(id)}`;
/**
 * A report's supplements as a community is given them (convex/evidenceLibraries/paperLinks.ts): each at a web address,
 * an uploaded one at its lasting address here and a linked one where it is, a bare DOI as its doi.org address.
 */
export function communitySupplements<S extends { id: string; url?: string; file?: unknown }>(site: string, key: string, supplements: readonly S[]) {
  return supplements.flatMap(({ url, ...supplement }) => {
    const address = supplement.file ? `${site}${supplementAddress(key, supplement.id)}` : linkHref(url ?? "");
    return address ? [{ ...supplement, url: address }] : [];
  });
}
/** A supplement for those who see the report before its readers do, as `keptFileAddress` gives its PDF. */
export const keptSupplementAddress = (key: string, id: string) => `/api/reports/files/${key}?part=supplement&id=${encodeURIComponent(id)}`;
export const keptFileAddress = (key: string, part: "pdf" | "cover" | "next", at: number) => `/api/reports/files/${key}?${part === "pdf" ? "" : `part=${part}&`}at=${at}`;
/** What a deposit says of the file: nothing when anyone may have it, else restricted, until a day under an embargo. */
export function depositFileAccess(access: FileAccess): { restricted: true; until?: string } | undefined {
  if (access.mode === "open") return undefined;
  return access.mode === "embargo" ? { restricted: true, until: access.until } : { restricted: true };
}
/** Whether a community gets the file: when anyone may, or when someone who may change the report agreed. */
export const communityGetsFile = (access: FileAccess, agreed: boolean) => (access.mode === "readers" ? agreed : !fileHidden(access));

/** What pays for a report: the workspace's publication balance, with a card for what it can't cover, or a card alone. */
export const PAY_WITH = ["balance", "card"] as const;
export type PayWith = (typeof PAY_WITH)[number];
/** The least a card buys of the balance, in US dollars: Stripe takes no payment under about 50 cents, and a code can halve what is bought. */
export const BOUGHT_MIN = 1;
/** The least Stripe charges a card, in US dollars: under it, Stripe charges nothing and leaves the amount owed on the customer's balance. */
export const STRIPE_MIN = 0.5;
/** Dollars to the cent, half a cent going up, whatever binary arithmetic made of it (2.835 can come out a hair under). */
export const cents = (dollars: number) => Math.round(dollars * 100 + 1e-7) / 100;
/**
 * What a price comes to, in US dollars: what the balance pays, what is bought by card, what a code takes off that,
 * and what is due. With the balance, it pays what it holds, to the cent, and a card buys the rest; by card, the
 * balance is left as it is. A card buys at least `BOUGHT_MIN`: with less than that missing, the balance pays that
 * much less and keeps the difference (`spare`). A code's share comes off what is bought as Autumn quotes and bills
 * it: what is due is rounded to the cent, half a cent going up, and the code's part is the rest. Credit on the
 * workspace's Stripe customer pays what is left before a saved card does (`fromCredit`). A card that pays something
 * pays at least `STRIPE_MIN`: it buys that much more (`raised`), which stays in the balance with any other `spare`. With no card saved, what is left
 * is paid on Stripe's page, which doesn't use the credit: it counts only when it covers all of it, as an invoice Stripe
 * pays from it, and otherwise sits unused (`idle`). `due` is what a card pays. `balance` null is one with no limit.
 * ponytail: on half a cent (half off $5.67), Stripe's own page, which a customer with no saved card pays on, rounds
 * the other way and takes a cent less than is shown here. Reckoning each way of paying by its own rounding would
 * tie this to two services' habits for a cent in the person's favour.
 */
export function payment({ price, balance, payWith, off, credit = 0, cardSaved = true }: { price: number; balance: number | null; payWith: PayWith; /** The share of what is bought that a code takes off, 0 to 1. */ off: number; /** Credit on the workspace's Stripe customer, in dollars, which Stripe takes what is bought from before the card. */ credit?: number; /** A card is saved, which Stripe charges after the credit. */ cardSaved?: boolean }) {
  // What the balance surely holds, in whole cents: a fraction of a cent is never counted on, or the price would be
  // that fraction short once the rest is bought. The 1e-9 forgives only what binary arithmetic makes of 4.33 * 100.
  const held = balance === null ? price : Math.min(Math.max(Math.floor(balance * 100 + 1e-9) / 100, 0), price);
  const short = cents(price - held);
  let bought = payWith === "card" ? price : short === 0 ? 0 : Math.min(price, Math.max(short, BOUGHT_MIN));
  let owed = cents(bought * (1 - off));
  const stripeCredit = Math.max(Math.round(credit * 100) / 100, 0);
  const usable = cardSaved || stripeCredit >= owed;
  const fromCredit = usable ? Math.min(stripeCredit, owed) : 0;
  // Stripe charges a card nothing under its minimum: it leaves the amount on the customer's balance, owed on its next
  // invoice. A card that pays something pays at least that, and what it buys past the price stays in the balance.
  const raised = owed - fromCredit > 0.005 && owed - fromCredit < STRIPE_MIN - 0.005 && off < 1;
  if (raised) {
    bought = Math.ceil(((fromCredit + STRIPE_MIN) / (1 - off)) * 100 - 1e-7) / 100;
    owed = cents(bought * (1 - off));
  }
  return {
    fromBalance: payWith === "card" ? 0 : cents(Math.max(0, price - bought)),
    bought,
    spare: cents(bought - (payWith === "card" ? price : short)),
    raised,
    discount: cents(bought - owed),
    fromCredit,
    idle: owed > 0 && !usable ? stripeCredit : 0,
    due: cents(owed - fromCredit),
  };
}

/**
 * The letters the page Openscholar adds to a PDF can print (lib/reports/byline-page.ts, Helvetica in WinAnsi): Latin
 * ones with their accents, digits and the usual punctuation. A licence's name is printed there, in the byline.
 */
const PRINTABLE = /^[\x20-\x7E\u00A0-\u00FF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u2013\u2014\u2018-\u201A\u201C-\u201E\u2026\u20AC\u2122]+$/;

/**
 * An author's own licence as it may be kept: a name the byline can print, and a web address for its text. Null when
 * it can't be.
 */
export function ownLicence(name: string, url: string, open = true): OwnLicence | null {
  const wrong = ownLicenceProblems(name, url);
  return wrong.name || wrong.url ? null : { name: name.trim(), url: url.trim(), open };
}

/** What keeps an own licence from being one, field by field: what the agreement step says under each. */
export type OwnLicenceProblems = { name?: "missing" | "long" | "latin" | "known"; url?: "missing" | "invalid" };
export function ownLicenceProblems(name: string, url: string): OwnLicenceProblems {
  const named = name.trim();
  const address = url.trim();
  const nameWrong = !named ? "missing" : named.length > LICENCE_NAME_MAX ? "long" : !PRINTABLE.test(named) ? "latin" : LICENCE_NAMES.some((known) => known.toLowerCase() === named.toLowerCase()) ? "known" : null;
  const urlWrong = !address ? "missing" : /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(address) && address.length <= DETAIL_TEXT.link ? null : "invalid";
  return { ...(nameWrong && { name: nameWrong }), ...(urlWrong && { url: urlWrong }) };
}

/** An ORCID iD with its check digit right (ISO 7064 11-2), as 0000-0002-1825-0097. */
export function isOrcid(id: string) {
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(id)) return false;
  const digits = id.replace(/-/g, "");
  const total = [...digits.slice(0, 15)].reduce((sum, digit) => (sum + Number(digit)) * 2, 0);
  const check = (12 - (total % 11)) % 11;
  return (check === 10 ? "X" : String(check)) === digits[15];
}
/** A DOI as a reference keeps it, lower case and without its address; null for text that isn't one. */
export const doiIn = (text: string) => text.trim().toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "").replace(/^doi:\s*/, "").match(/^10\.\d{4,9}\/\S+$/)?.[0] ?? null;
/** The first DOI written in a reference, without the punctuation that ends a sentence after it. */
export const doiWithin = (text: string) => text.match(/10\.\d{4,9}\/[^\s"<>]+/)?.[0].replace(/[.,;)\]]+$/, "").toLowerCase();
/** A reference list's own numbering at the start of a reference: "[12]", "(12)", "12." or "12)", then a space. */
export const LIST_NUMBER = /^\s*(?:\[\d+\]|\(\d+\)|\d+[.)])\s+/;
/**
 * Details sent from a form whose references were listed before some of their DOIs were found (the lookup after a
 * reading, convex/reports/referenceLookup.ts): a reference without a DOI takes the one the saved reference of the same
 * words has, so a save from that form never takes a found DOI away.
 */
export function withFoundDois(sent: Metadata, saved: Metadata | undefined): Metadata {
  const found = new Map((saved?.citations ?? []).flatMap((c) => (c.doi && c.text ? [[c.text, c.doi] as const] : [])));
  if (!sent.citations || !found.size) return sent;
  const citations = sent.citations.map((c) => (c.doi || !found.has(c.text) ? c : { ...c, doi: found.get(c.text)! }));
  return { ...sent, citations, references: [...new Set(citations.flatMap((c) => c.doi ?? []))] };
}

/** One reference as written on a line: its DOI found in it, or a line that is only a DOI kept as the DOI alone. */
export function referenceFrom(written: string): Reference | null {
  const line = written.replace(/\s+/g, " ").trim();
  if (!line) return null;
  const doi = doiWithin(line);
  const bare = doi && doiIn(line.replace(/[.,;]+$/, "")) === doi;
  return bare ? { text: "", doi } : { text: line, ...(doi && { doi }) };
}
/** DOIs one request from a community asks about (`reports/records`). */
export const REPORTS_ASKED_MAX = 100;
/**
 * Reports one query reads for it. A report's details, with changes that wait and ones being typed, are up to three
 * times `DETAILS_MAX_BYTES`, and a query reads at most 16 MiB.
 */
export const REPORTS_PER_READ = 10;
/** The longest comment an author sends with a review request, and the longest note a reviewer sends back: the contact form's limit. */
export const REVIEW_TEXT_MAX = 3000;
export const SIGNER_NAME_MAX = 200;
export const FILE_NAME_MAX = 200;

/**
 * Whether `text` carries `line` whole, however the PDF wrapped it (spaces and line breaks anywhere in it, any case),
 * and not run on into more letters or digits, as a DOI one digit longer would.
 */
export const carries = (text: string, line: string) => {
  const chars = [...line.replace(/\s+/g, "")].map((char) => char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return chars.length > 0 && new RegExp(`${chars.join("\\s*")}(?![\\p{L}\\p{N}])`, "iu").test(text);
};


/** Only diagnose another licence when the rest of the required byline matches too.
 * An unrelated licence in the references is not evidence about this report. */
export function bylineMismatch(text: string, line: string) {
  if (carries(text, line)) return;
  const expected = LICENCE_NAMES.find((name) => line.includes(name));
  if (expected) {
    const found = LICENCE_NAMES.find((name) => name !== expected && carries(text, line.replace(expected, name)));
    if (found) return { expected, found };
  }
}

export const STEPS = ["doi", "upload", "details", "done"] as const;
/** Where a report is in being made: its DOI just reserved, its PDF going up or being read, its details open, or checked. */
export type Step = (typeof STEPS)[number];
export const STATUSES = ["draft", "failed", "passed", "live", "declined"] as const;
/** What is saved: a report that passed its checks stays passed until its author activates it. `declined` is also a
 * live report a reviewer withdrew: `withdrawnAt` tells that one from a report never published. */
export type Status = (typeof STATUSES)[number];
export const STAGES = ["draft", "review", "ready", "live", "failed", "declined"] as const;
/** Where a report stands now. A passed report waits for a reviewer while review is on or a check flagged it, and
 * until someone approves it; then it's ready for its author to activate. Worked out from the settings as they are,
 * so switching review off releases the reports waiting only for it. */
export type Stage = (typeof STAGES)[number];
/** What a report's standing is told from: `flagged` is that one of its checks didn't pass. */
export type Standing = { step: Step; status: Status; approved?: boolean; flagged?: boolean; reopened?: boolean };
/**
 * Its author is working on it again: not yet checked, or sent back for a new PDF or changed since, so nothing about
 * its last checks waits on anyone. One its author only went back to look at, with nothing changed (`reopened`), still
 * stands where its checks left it: in review, ready, or failed with a reviewer asked. Its stage and the reviewers'
 * list both go by this, so looking at a report never takes it from a reviewer's list.
 */
export const beingWorkedOn = (report: Pick<Standing, "step" | "reopened">) => report.step !== "done" && !report.reopened;
export function stageOf(report: Standing, humanReview: boolean): Stage {
  if (beingWorkedOn(report)) return "draft";
  // A reviewer may approve a report whatever its checks said: it is then its author's to activate.
  if (report.status === "failed") return report.approved ? "ready" : "failed";
  if (report.status !== "passed") return report.status;
  return report.approved || !(humanReview || report.flagged) ? "ready" : "review";
}

/**
 * The stage a workspace's list files a report under: its own, except that one which failed a check and whose author
 * asked for a review waits for that reviewer, as its Checks step and the reviewers' list say. The row, the filter and
 * the counts all go by this.
 */
export const listedStage = (stage: Stage, asked: boolean | undefined): Stage => (stage === "failed" && asked ? "review" : stage);

/** A checked report that waits on someone other than its author's next change: ready to activate, with a reviewer, or failed with a review asked. Stepped back from with nothing changed, it goes back to its checks as they were. */
export const waitsOnSomeone = (stage: Stage, asked: boolean | undefined) => stage === "ready" || listedStage(stage, asked) === "review";

/** Where a live report's waiting changes stand: a check they newly fail holds them for the author to fix or ask
 * about, anything else waits for a reviewer. */
export const CHANGE_STAGES = ["failed", "review", "declined"] as const;
export type ChangeStage = (typeof CHANGE_STAGES)[number];
export function changeStageOf(results: CheckResult[] | undefined, changes: { results: CheckResult[]; requested?: boolean; declined?: boolean }): ChangeStage {
  if (changes.declined) return "declined";
  // A check the report itself failed was a reviewer's to overrule, and is again.
  const overruled = new Set((results ?? []).filter((r) => !r.pass).map((r) => r.checkId));
  return !changes.requested && changes.results.some((r) => !r.pass && r.blocking && !overruled.has(r.checkId)) ? "failed" : "review";
}

/** A report its author may give up: one never checked, or one its checks failed that no reviewer approved. Its DOI was never live. */
export const canDiscard = (report: Pick<Standing, "status" | "approved">) => report.status === "draft" || (report.status === "failed" && !report.approved);
/** Whether a report wants a reviewer now: waiting for review, failed with its author asking, or live with changes waiting. */
export const wantsReviewer = (report: Standing & { asked?: boolean; changes?: ChangeStage }, humanReview: boolean) => {
  const stage = stageOf(report, humanReview);
  return stage === "review" || (stage === "failed" && !!report.asked) || (stage === "live" && report.changes === "review");
};

export type Deposit = "none" | "queued" | "deposited" | "failed";
/** The report's file on Zenodo: a draft from the moment its DOI is reserved, archived once the report is live. */
export type Archive = "none" | "draft" | "queued" | "archived" | "failed";
/** How a report registers, fixed when its DOI is reserved, as a community's record is once it's sent to Zenodo:
 * with Crossref alone, with Zenodo alone under the DOI Zenodo reserves, or with both, the file archived on Zenodo
 * under the Crossref DOI or under one of Zenodo's. */
export type Registration = { crossref: boolean; zenodo: boolean; policy: "mint-zenodo" | "reuse-crossref"; docid?: boolean | undefined; cited?: "crossref" | "docid" | undefined };
export type Provider = "zenodo" | "crossref" | "docid";
/** Where a report's DOCiD stands (convex/reports/validators.ts `docidRegistrationValidator`). */
export type DocidState = "none" | "queued" | "registered" | "failed";
export type Registrations = { docid?: { state: DocidState; handle?: string | undefined; publicationId?: number | undefined; retired?: boolean | undefined } | undefined };
export type RegistrationStep = { provider: Provider; state: "waiting" | "working" | "done" | "failed" };
/** The identifier a report prints in its byline and shows as its own: its DOCiD where that is the one it cites, else its DOI. Null while a DOCiD it cites isn't minted yet. */
export type Printed = { kind: "DOI" | "DOCiD"; value: string; url: string; short: string };
/** A DOCiD's address: a Handle, opened on hdl.handle.net. */
export const handleUrl = (handle: string) => `https://hdl.handle.net/${handle}`;
export function printedOf(r: { doi: string; registration: Registration; registrations?: Registrations | undefined }): Printed | null {
  const handle = r.registrations?.docid?.handle;
  if (r.registration.cited === "docid" || !r.doi) return handle ? { kind: "DOCiD", value: handle, url: `https://hdl.handle.net/${handle}`, short: `hdl.handle.net/${handle}` } : null;
  return { kind: "DOI", value: r.doi, url: `https://doi.org/${r.doi}`, short: `doi.org/${r.doi}` };
}

/** The order a live report registers in. Reusing the Crossref DOI, Zenodo archives once Crossref has it, as in a
 * community; with a DOI of its own, Zenodo goes first and Crossref's record links to the archive. */
export function providersOf(r: Registration): Provider[] {
  const base: Provider[] = r.crossref && r.zenodo ? (r.policy === "reuse-crossref" ? ["crossref", "zenodo"] : ["zenodo", "crossref"]) : r.crossref ? ["crossref"] : r.zenodo ? ["zenodo"] : [];
  // DOCiD goes last, so its deposit carries the DOI Crossref or Zenodo registered.
  return r.docid ? [...base, "docid"] : base;
}
/** Each registration of a live report and where it stands; one waits while the one before it isn't done. */
export function stepsOf(report: { registration: Registration; deposit: Deposit; archive: Archive; registrations?: Registrations | undefined }): RegistrationStep[] {
  let before = true;
  return providersOf(report.registration).map((provider) => {
    const at = provider === "crossref" ? report.deposit : provider === "zenodo" ? report.archive : (report.registrations?.docid?.state ?? "none");
    const done = at === "deposited" || at === "archived" || at === "registered";
    const state = done ? "done" : at === "failed" ? "failed" : before ? "working" : "waiting";
    before &&= done;
    return { provider, state };
  });
}

const FIELD_TEXT: Array<[label: string, text: (m: Metadata) => string]> = [
  ["Title", (m) => m.title],
  ["Subtitle", (m) => m.subtitle],
  ["Type", (m) => m.type],
  ["Degree", (m) => m.degree ?? ""],
  ["Language", (m) => m.language],
  ["Date", (m) => m.date],
  ["Authors", (m) => m.authors.map((a) => [a.name, a.organisation ? "organisation" : a.family ? `cited as ${a.family}` : "", a.kind && a.kind !== "author" ? a.kind : "", a.orcid, a.affiliations.map((x) => x.name).join("; "), a.roles.join(", "), a.corresponding ? "corresponding" : ""].filter(Boolean).join(", ")).join("\n")],
  ["Abstract", (m) => m.abstract],
  ["Topics", (m) => m.topics.map((t) => t.name).join(", ")],
  ["Keywords", (m) => m.keywords.join(", ")],
  ["Goals", (m) => m.sdgs.join(", ")],
  ["Study designs", (m) => m.studyDesigns.join(", ")],
  ["Places", (m) => m.countries.join(", ")],
  ["Funding", (m) => m.funding.map((f) => [f.funder.name, f.type && f.type !== "grantor" ? f.type : "", ...f.awards].filter(Boolean).join(", ")).join("\n")],
  ["References", (m) => (m.citations ?? m.references.map((doi) => ({ text: "", doi }))).map((c) => [c.text, c.doi].filter(Boolean).join(", ")).join("\n")],
  ["Links", (m) => m.relations.map((r) => `${r.kind}: ${r.target}`).join("\n")],
  // Each by what it is, its file or address, and what it holds; a removed one says so.
  ["Supplements", (m) => (m.supplements ?? []).map((s) => [s.title, s.file?.name ?? s.url, s.description, s.removedAt !== undefined ? "removed" : ""].filter(Boolean).join(", ")).join("\n")],
  ["Where the DOI leads", (m) => (landingPlaceOf(m) === "page" ? "Openscholar page" : m.landing!.place === "notice" ? `Openscholar page, then ${m.landing!.url}` : m.landing!.url)],
];
/** What a correction changes, field by field, as text: what it was and what it would be. */
export function changesOf(before: Metadata, after: Metadata) {
  return FIELD_TEXT.flatMap(([label, text]) => (text(before) === text(after) ? [] : [{ label, from: text(before), to: text(after) }]));
}

/** How long a run of the checks may go on before it is given up on, so the checks can be run again. */
export const RUN_STUCK_MS = 5 * 60 * 1000;

/** How many reports a page of a workspace's list holds. */
export const REPORTS_PER_PAGE = 10;

/** A report's key: R and six digits. */
export const keyOf = (n: number) => `R${String(100_000 + n).padStart(6, "0")}`;
export const isReportKey = (id: string) => /^R\d{6,}$/.test(id);
/** The details a PDF's reading couldn't give: its file's name as the title, for its author to fill in. */
export const blankDetails = (fileName: string, today: string): Metadata => ({
  title: fileName.replace(/\.pdf$/i, "").replace(/[-_]+/g, " "), subtitle: "", type: "report", language: "en", date: today, licence: DEFAULT_LICENCE,
  authors: [], abstract: "", topics: [], keywords: [], sdgs: [], studyDesigns: [], countries: [], funding: [], references: [], relations: [],
});

/**
 * The details read from a new PDF over the ones the form has: each the PDF gave, and the form's own where it gave none.
 * The licence stays the report's. Its supplements stay the form's, with each one the PDF links to that the form
 * hasn't, while there is room.
 */
export function readOver(form: Metadata, read: Metadata): Metadata {
  const given = (value: unknown) => (Array.isArray(value) ? value.length > 0 : typeof value === "string" ? value.trim() !== "" : value !== undefined && value !== null);
  const merged: Record<string, unknown> = { ...form };
  for (const [key, value] of Object.entries(read)) if (key !== "licence" && key !== "supplements" && given(value)) merged[key] = value;
  const had = form.supplements ?? [];
  const more = (read.supplements ?? []).filter((supplement) => supplement.url && !had.some((one) => one.url === supplement.url)).slice(0, Math.max(0, SUPPLEMENTS_MAX - liveSupplements(form).length));
  if (more.length) merged.supplements = [...had, ...more];
  return merged as Metadata;
}

/** A link's address: a bare DOI goes to doi.org; anything that isn't a web address or a DOI has none. */
export function linkHref(target: string) {
  const text = target.trim();
  // `https://?` starts like a web address and is none: one has a host. (`new URL`, since not every runtime this
  // runs in has `URL.canParse`.)
  const web = () => {
    try {
      return new URL(text).host !== "";
    } catch {
      return false;
    }
  };
  if (/^https?:\/\/\S+$/i.test(text) && web()) return text;
  const doi = doiIn(text);
  return doi ? `https://doi.org/${doi}` : null;
}

/**
 * A report author's name as the registrars, and its citations, take it: the given and family names the author is cited
 * by. Null for an organisation, whose name stays whole. A person known by one name has it as their family name, as
 * Crossref needs one.
 */
export function personName(author: Pick<Author, "name" | "organisation" | "given" | "family">): { given: string; family: string } | null {
  if (author.organisation) return null;
  const family = author.family?.trim();
  return family ? { given: author.given?.trim() ?? "", family } : { given: "", family: author.name.trim() };
}

/** A person's given names: their name as printed without their family name, wherever it stands in it ("Medina Vera"). */
export function givenOf(name: string, family: string) {
  const printed = name.trim().replace(/\s*,\s*/g, " ");
  const f = family.trim();
  if (!f) return printed;
  const at = printed.toLowerCase().lastIndexOf(f.toLowerCase());
  const rest = at >= 0 ? `${printed.slice(0, at)} ${printed.slice(at + f.length)}` : printed.split(/\s+/).slice(0, -1).join(" ");
  return rest.replace(/\s+/g, " ").trim();
}

/**
 * A person's name as the report prints it, from the given and family names the details form takes: given names first,
 * unless it printed the family name first ("Zhang Wei", "张伟"), which a change keeps, with or without a space.
 */
export function printedName(before: Pick<Author, "name" | "given" | "family">, given: string, family: string) {
  const [g, f] = [given.trim(), family.trim()];
  const bare = (text = "") => text.replace(/\s+/g, "");
  const [name, bg, bf] = [bare(before.name), bare(before.given), bare(before.family)];
  const familyFirst = !!bg && !!bf && name === bf + bg && name !== bg + bf;
  return (familyFirst ? [f, g] : [g, f]).filter(Boolean).join(familyFirst && !/\s/.test(before.name.trim()) ? "" : " ");
}

/**
 * A person with no cited names yet (picked from ORCID, the signer of a PDF that couldn't be read, or an organisation
 * made a person) is cited by the last word of their name, as the details form then shows them. Names typed in the form
 * stay as they are, an empty one too.
 */
export function withNames(author: Author): Author {
  if (author.organisation || author.family !== undefined || !author.name.trim()) return author;
  const family = author.name.trim().split(/\s+/).at(-1)!;
  return { ...author, family, given: givenOf(author.name, family) };
}

/**
 * The languages a report can be in: every ISO 639-1 code, as Crossref takes, where OpenAlex's search lists only those
 * its works are in (WORK_LANGUAGES has no Swahili, Yoruba or Hausa). "sh" is kept for reports OpenAlex read as it.
 */
export const REPORT_LANGUAGES = (
  "aa ab ae af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv " +
  "ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my " +
  "na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg sh si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn " +
  "to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu"
).split(" ");

