// What /publithons/ shows: the DOIs registered under the two prefixes it follows, and the publithons we've run.
// doi-activity.json is a snapshot of Crossref taken on its asOf date, not a live feed. Per prefix it holds the DOIs
// first registered in each month from January 2025 (api.crossref.org/prefixes/<prefix>/works, filtered by
// from-created-date and until-created-date, which is the date a DOI was first deposited and never moves), the
// newest few, and for 10.71105 the days of its first deposit. Its events are the reports registered in Openscholar
// Reports' series (10.53832/openscholar-reports.*) on each publithon's days.
import SNAPSHOT from "./doi-activity.json";
import { AFEW } from "./afew.mjs";

export const AS_OF = SNAPSHOT.asOf;
// Counted by month from January 2025 to December 2026, and by week from 1 January 2027. The first week is the three
// days to Sunday 3 January; every one after it runs Monday to Sunday.
export const FIRST_YEAR = 2025, WEEKS_FROM = "2027-01-01";
// A prefix's `weeks` are its counts for those weeks in order, once there are any.
export const PREFIXES = [
  { id: "ode", prefix: "10.53832", name: "Open Development and Education", weeks: [], ...SNAPSHOT.prefixes["10.53832"] },
  { id: "ub", prefix: "10.71105", name: "University of Burundi", weeks: [], ...SNAPSHOT.prefixes["10.71105"] },
];
// Newest first. A publithon's reports are the ones registered on its days; a registration has its days' counts.
// `bg` is the flat colour of the entry's picture, measured from it, so the panel meets the picture without an edge.
export const EVENTS = [
  { id: "hublac", kind: "Publithon", from: "2026-12-14", to: "2026-12-14", mark: "Publithon with HubLAC",
    title: "Publithon with HubLAC", facts: "Online, one session of 75 minutes",
    text: "With the Latin American and the Caribbean Evidence Hub. Researchers brought work that had no DOI yet and published it during the session, with guides in English, Spanish and Portuguese.",
    link: { href: "https://hublac.org/en", label: "hublac.org" }, art: "pubs-lac", bg: "#012d38", reports: SNAPSHOT.events.hublac },
  { id: "burundi", kind: "DOI registration", from: "2026-12-08", to: "2026-12-12",
    title: "The University of Burundi registers its theses", facts: "4,300 DOIs in five days",
    text: "The university registered DOIs for 4,300 theses and dissertations from its repository. Each one now has a permanent link that can be cited and found.",
    link: { href: "https://repository.ub.edu.bi", label: "repository.ub.edu.bi" }, art: "pubs-archive", bg: "#00261c", days: SNAPSHOT.prefixes["10.71105"].days, latest: SNAPSHOT.prefixes["10.71105"].latest },
  { id: "afew", kind: "Publithon", from: "2026-11-30", to: "2026-12-04", mark: "Africa Evidence Week",
    title: "Publithon at Africa Evidence Week 2026", facts: "Online, five sessions of one hour",
    text: "The Openscholar Learning Lab: one drop-in session a day for the five days of the week. People came with a finished report or paper and left with it published under their name.",
    link: { href: AFEW.site, label: "africaevidenceweek.org" }, art: "pubs-africa", bg: "#280a00", reports: SNAPSHOT.events.afew },
];
