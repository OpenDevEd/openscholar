// What /publithons/ shows: who registers DOIs with us, what each registered and when, and the publithons we've run.
// doi-activity.json is a snapshot of Crossref taken on its asOf date, not a live feed: doi-activity.snapshot.mjs
// writes it, decides which organisation a DOI belongs to, and says what it leaves out.
import SNAPSHOT from "./doi-activity.json";
import { AFEW } from "./afew.mjs";

const DAY = 864e5;
export const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const say = (date, options) => new Date(utc(date)).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
export const num = (n) => n.toLocaleString("en-GB");
// "14 December 2026", "8 to 12 December 2026", "30 November to 4 December 2026". `year: false` leaves the year off.
export const span = (from, to, { year = true } = {}) => {
  const end = say(to, { day: "numeric", month: "long", ...(year && { year: "numeric" }) });
  return from === to ? end : `${say(from, from.slice(0, 7) === to.slice(0, 7) ? { day: "numeric" } : { day: "numeric", month: "long" })} to ${end}`;
};
export const names = ({ by, more }) => by.join(", ") + (more ? ` and ${more} more` : "");

export const AS_OF = SNAPSHOT.asOf, SINCE = SNAPSHOT.since, PREFIX = "10.53832";
// Counted by month until then, and by week, Monday to Sunday, from then on.
export const WEEKS_FROM = "2026-11-30";

// Who registers under our prefix, in the order their parts of a bar stand, which never changes. The colours are the
// site's, in an order that keeps neighbours apart for people who see colour differently, and every bar names its
// parts beside it. `host` is where the organisation's registered works open.
export const ORGS = [
  { id: "eth", name: "EdTech Hub", host: "docs.edtechhub.org", color: "#34d399" },
  { id: "fund", name: "Evidence Fund", host: "evidencefund.com", color: "#38bdf8" },
  { id: "ud", name: "Unlocking Data", host: "docs.unlockingdata.africa", color: "#a3e635" },
  { id: "ek", name: "eKitabu", host: "evidence.ekitabu.com", color: "#fb7185" },
  { id: "ode", name: "Open Development & Education", host: "docs.opendeved.net", color: "#3b82f6" },
  { id: "os", name: "Openscholar Reports", host: "discover.openscholar.ai", color: "#ff9d36" },
  { id: "be2", name: "Building Evidence in Education", host: "building-evidence-in-education.org", color: "#2dd4bf" },
];
// It registers under a prefix of its own, thousands at a time, so it is never drawn on the others' scale.
export const BURUNDI = { id: "ub", name: "University of Burundi", host: "repository.ub.edu.bi", color: "#fde047", ...SNAPSHOT.burundi };
// Submitted to Openscholar Reports and not registered yet, so Crossref doesn't know them: counted from the
// submissions themselves, by hand, on the snapshot's date.
export const WAITING = [{ id: "ebase", name: "eBASE Africa", host: "ebaseafrica.org", count: 11, from: "2026-12-16", to: "2026-12-17" }];

// Newest first. A publithon's reports are the ones registered in Openscholar Reports on its days. `held` is how many
// publithons an entry stands for: Africa Evidence Week had one a day. `short` names it where there is little room.
// `bg` is the flat colour of the entry's picture, measured from it, so the panel meets the picture without an edge.
const reports = (from, to) => SNAPSHOT.works.filter((work) => work.org === "os" && work.date >= from && work.date <= to);
export const EVENTS = [
  { id: "hublac", kind: "Publithon", held: 1, short: "HubLAC", from: "2026-12-14", to: "2026-12-14", title: "Publithon with HubLAC", facts: "Online, one session of 75 minutes",
    text: "With the Latin American and the Caribbean Evidence Hub. Researchers brought work that had no DOI yet and published it during the session, with guides in English, Spanish and Portuguese.",
    link: { href: "https://hublac.org/en", label: "hublac.org" }, art: "pubs-lac", bg: "#012d38", reports: reports("2026-12-14", "2026-12-14") },
  { id: "burundi", kind: "DOI registration", short: "University of Burundi", from: "2026-12-08", to: "2026-12-12", title: "The University of Burundi registers its theses", facts: "Five days",
    text: "The university registered DOIs for 4,300 theses and dissertations from its repository. Each one now has a permanent link that can be cited and found.",
    link: { href: "https://repository.ub.edu.bi", label: "repository.ub.edu.bi" }, art: "pubs-archive", bg: "#00261c", days: BURUNDI.days, latest: BURUNDI.latest },
  { id: "afew", kind: "Publithon", held: 5, short: "Africa Evidence Week", from: "2026-11-30", to: "2026-12-04", title: "Publithons at Africa Evidence Week 2026", facts: "Online, five sessions of one hour",
    text: "The Openscholar Learning Lab: one drop-in session a day for the five days of the week. People came with a finished report or paper and left with it published under their name.",
    link: { href: AFEW.site, label: "africaevidenceweek.org" }, art: "pubs-africa", bg: "#280a00", reports: reports("2026-11-30", "2026-12-04") },
];

// The line of time, oldest first: a month to a period until WEEKS_FROM, then a week to a period up to the one the
// snapshot was taken in, which is still `open`. Each holds the works registered in it under our prefix and their
// count per organisation, the University of Burundi's count, what is waiting, the events that began in it, and the
// organisations whose first DOI ever it saw.
const periods = [];
for (let at = utc(SINCE); at < utc(WEEKS_FROM);) { const next = Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth() + 1, 1); periods.push({ kind: "month", from: iso(at), to: iso(Math.min(next, utc(WEEKS_FROM)) - DAY) }); at = next; }
for (let at = utc(WEEKS_FROM); at <= utc(AS_OF); at += 7 * DAY) periods.push({ kind: "week", from: iso(at), to: iso(at + 6 * DAY) });
const inside = (date, p) => date >= p.from && date <= p.to;
export const PERIODS = periods.map((p) => {
  const works = SNAPSHOT.works.filter((work) => inside(work.date, p));
  const counts = Object.fromEntries(ORGS.map((org) => [org.id, works.filter((work) => work.org === org.id).length]));
  const burundi = Object.entries(BURUNDI.days).reduce((a, [date, n]) => a + (inside(date, p) ? n : 0), 0);
  return { ...p, open: p.to > AS_OF, works, counts, ours: works.length, burundi, total: works.length + burundi,
    waiting: WAITING.filter((w) => inside(w.from, p)), events: EVENTS.filter((e) => inside(e.from, p)),
    firsts: ORGS.filter((org) => SNAPSHOT.firsts[org.id] >= SINCE && inside(SNAPSHOT.firsts[org.id], p)) };
});
export const PUBLITHONS = EVENTS.reduce((a, e) => a + (e.held ?? 0), 0);
// The scale every bar under our prefix is drawn to: the fullest period.
export const FULLEST = Math.max(...PERIODS.map((p) => p.ours));
export const TOTAL = SNAPSHOT.works.length + BURUNDI.total;

// Dates as a row or a label says them: the day and a month of three letters, never the year ("14 Dec", "8 to 12 Dec",
// "30 Nov to 6 Dec"). The months are spelled here because en-GB's own short September is "Sept".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const mon = (date) => MONTHS[+date.slice(5, 7) - 1];
export const day = (date) => `${+date.slice(8, 10)} ${mon(date)}`;
export const brief = (from, to) => from === to ? day(to) : `${from.slice(0, 7) === to.slice(0, 7) ? +from.slice(8, 10) : day(from)} to ${day(to)}`;
// What a period is called: a whole month by its name ("Aug"), anything else by the days it really covers, so the
// week the snapshot was taken in ends on the snapshot's day ("14 to 17 Dec") and a month cut short says so ("1 to 29 Nov").
export const when = (p) => p.kind === "month" && p.from.endsWith("-01") && p.to === iso(Date.UTC(+p.from.slice(0, 4), +p.from.slice(5, 7), 0)) ? mon(p.from) : brief(p.from, p.to < AS_OF ? p.to : AS_OF);
// Every organisation a DOI on the page can belong to, by id.
export const WHO = Object.fromEntries([...ORGS, BURUNDI].map((org) => [org.id, org]));
// What an event's panel says (DoiEvent.astro): its title and, at most, one sentence.
export const PANELS = {
  hublac: { title: "Publithon with HubLAC", line: "With the Latin American and the Caribbean Evidence Hub, in English, Spanish and Portuguese." },
  burundi: { title: "University of Burundi theses" },
  afew: { title: "5 publithons at Africa Evidence Week", line: "The Openscholar Learning Lab, one drop-in session a day." },
};
