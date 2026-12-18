// What /publithons/ shows: who registers DOIs with us, what each registered and when, and the publithons we've run.
// doi-activity.json is a snapshot of Crossref taken on its asOf date, not a live feed: doi-activity.snapshot.mjs
// writes it and decides which organisation a DOI belongs to. It leaves out only trials of the registration itself.
import SNAPSHOT from "./doi-activity.json";
import { AFEW } from "./afew.mjs";
import { ORGS, PREFIX, UB } from "./doi-orgs.mjs";
import { APP } from "./site.mjs";
export { ORGS, PREFIX };

const DAY = 864e5;
export const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const num = (n) => n.toLocaleString("en-GB");
export const names = ({ by, more }) => by.join(", ") + (more ? ` and ${more} more` : "");

export const AS_OF = SNAPSHOT.asOf, SINCE = SNAPSHOT.since;
// Counted by week, Monday to Sunday, through the snapshot's month and the one before it, and by month until then:
// the weeks start on the Monday on or before that earlier month's first day, so the page keeps its shape as the
// snapshot moves on, and a week grows old into its month.
const earlier = Date.UTC(+AS_OF.slice(0, 4), +AS_OF.slice(5, 7) - 2, 1), WEEKS_FROM = iso(earlier - (new Date(earlier).getUTCDay() + 6) % 7 * DAY);

// Who registers under our prefix is doi-orgs.mjs's to say. The University of Burundi registers under its own.
export const BURUNDI = { ...UB, ...SNAPSHOT.burundi };
// An organisation's works in Openscholar's search: the search's own filter for how a DOI starts, set to how its own
// do (10.53832/ekitabu.), and under our prefix, where a series is older than this page, only those OpenAlex indexed
// since the page's first day. Never a list of DOIs: the filter is what a person would set themselves, and can be
// read and changed in the search. It follows a series, not our count, so it can be one off the page's: one Evidence
// Fund report was registered in Open Development & Education's series (doi-orgs.mjs), and OpenAlex lists a work
// days after Crossref does.
export const searchOf = (org) => `${APP}/results?doi=${org.prefix ? `${org.prefix}/` : `${PREFIX}/${org.series[0]}&xf=${SINCE}`}`;
// Works as a list in Openscholar's search: exactly the ones whose DOIs are given, asked for in OpenAlex Query
// Language, which the search page takes as a query (`field=oql`), and with `prefix` every work under that prefix
// too. A prefix alone is the search's own filter for one. Nothing for an empty list.
// The list is read from OpenAlex, which holds every one of these; our own index held fewer (25 of August 2025's 65
// on 18 December 2026). What sends a search there is a DOI's start: the list names our prefix as the search's own
// filter, which takes nothing from it, or the other prefix inside the query.
export const listOf = (dois, prefix) => {
  if (!dois.length) return prefix ? `${APP}/results?doi=${prefix}/` : undefined;
  const asked = (oql) => `${APP}/results?field=oql&q=${encodeURIComponent(oql)}`, list = `doi is (${dois.join(" or ")})`;
  return prefix ? asked(`${list} or doi_starts_with is (${prefix}/)`) : `${asked(list)}&doi=${PREFIX}/`;
};
// Newest first. A publithon's reports are every one registered in Openscholar Reports on its days, whoever uploaded
// it: the snapshot has already left out the trials of the registration itself. `held` is how many
// publithons an entry stands for: Africa Evidence Week had one a day. `short` names it where there is little room.
// `bg` is the flat colour of the entry's picture, measured from it, so the panel meets the picture without an edge.
const reports = (from, to) => SNAPSHOT.works.filter((work) => work.org === "os" && work.date >= from && work.date <= to);
export const EVENTS = [
  { id: "hublac", kind: "Publithon", held: 1, short: "HubLAC", from: "2026-12-14", to: "2026-12-14", title: "Publithon with HubLAC", facts: "Online, one session of 75 minutes",
    text: "With the Latin American and the Caribbean Evidence Hub. Researchers brought work that had no DOI yet and published it during the session, with guides in English, Spanish and Portuguese.",
    link: { href: "https://hublac.org/en", label: "hublac.org" }, art: "pubs-lac", bg: "#012d38", org: "os", reports: reports("2026-12-14", "2026-12-14") },
  { id: "burundi", kind: "DOI registration", short: "University of Burundi", from: "2026-12-08", to: "2026-12-12", title: "The University of Burundi registers its theses", facts: "Five days",
    text: "The university registered DOIs for 4,300 theses and dissertations from its repository. Each one now has a permanent link that can be cited and found.",
    link: { href: "https://repository.ub.edu.bi", label: "repository.ub.edu.bi" }, art: "pubs-archive", bg: "#00261c", org: BURUNDI.id, days: BURUNDI.days },
  { id: "afew", kind: "Publithon", held: 5, short: "Africa Evidence Week", from: "2026-11-30", to: "2026-12-04", title: "Publithons at Africa Evidence Week 2026", facts: "Online, five sessions of one hour",
    text: "The Openscholar Learning Lab: one drop-in session a day for the five days of the week. People came with a finished report or paper and left with it published under their name.",
    link: { href: AFEW.site, label: "africaevidenceweek.org" }, art: "pubs-africa", bg: "#280a00", org: "os", reports: reports("2026-11-30", "2026-12-04") },
];

// Handed in to Openscholar Reports and not live yet, so Crossref doesn't know them: Openscholar counts them by day
// for the organisations it names (the app's convex/reports/awaiting.ts), and the snapshot keeps what it said.
const WAITING = SNAPSHOT.waiting.organizations;

// The line of time, oldest first: a month to a period until WEEKS_FROM, then a week to a period up to the one the
// snapshot was taken in, which is still `open`. A week the year turns in is two periods, one in each year, so a
// year's rows hold that year's DOIs and no others. A period nothing was registered in, nothing waits in and no event was held in is
// no row at all. Each holds the works registered in it under our prefix and their
// count per organisation, the University of Burundi's count, what is waiting, the events held in it, which stand
// over its row, and the organisations whose first DOI ever it saw.
const periods = [];
for (let at = utc(SINCE); at < utc(WEEKS_FROM);) { const next = Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth() + 1, 1); periods.push({ from: iso(at), to: iso(Math.min(next, utc(WEEKS_FROM)) - DAY) }); at = next; }
for (let at = utc(WEEKS_FROM); at <= utc(AS_OF); at += 7 * DAY) {
  const end = at + 6 * DAY, turn = Date.UTC(new Date(end).getUTCFullYear(), 0, 1);
  if (turn > at) periods.push({ from: iso(at), to: iso(turn - DAY) }); if (turn <= utc(AS_OF)) periods.push({ from: iso(Math.max(at, turn)), to: iso(end) });
}
const inside = (date, p) => date >= p.from && date <= p.to;
export const PERIODS = periods.map((p) => {
  const works = SNAPSHOT.works.filter((work) => inside(work.date, p));
  const counts = Object.fromEntries(ORGS.map((org) => [org.id, works.filter((work) => work.org === org.id).length]));
  const burundi = Object.entries(BURUNDI.days).reduce((a, [date, n]) => a + (inside(date, p) ? n : 0), 0);
  return { ...p, open: p.to > AS_OF, works, counts, ours: works.length, burundi, total: works.length + burundi,
    waiting: WAITING.map((w) => ({ id: w.slug, name: w.name, count: w.days.reduce((a, d) => a + (inside(d.day, p) ? d.count : 0), 0) })).filter((w) => w.count > 0),
    events: EVENTS.filter((e) => inside(e.from, p)),
    firsts: ORGS.filter((org) => SNAPSHOT.firsts[org.id] >= SINCE && inside(SNAPSHOT.firsts[org.id], p)) };
}).filter((p) => p.total > 0 || p.waiting.length > 0 || p.events.length > 0);
export const PUBLITHONS = EVENTS.reduce((a, e) => a + (e.held ?? 0), 0);
export const TOTAL = SNAPSHOT.works.length + BURUNDI.total;

// Dates as a row or a label says them: the day and a month of three letters, never the year ("14 Dec", "8 to 12 Dec",
// "30 Nov to 6 Dec"). The months are spelled here because en-GB's own short September is "Sept".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const mon = (date) => MONTHS[+date.slice(5, 7) - 1];
export const day = (date) => `${+date.slice(8, 10)} ${mon(date)}`;
export const brief = (from, to) => from === to ? day(to) : `${from.slice(0, 7) === to.slice(0, 7) ? +from.slice(8, 10) : day(from)} to ${day(to)}`;
// The same with the year, where a line runs over more than one: "1 Jan 2025", "Jun 2026", "30 Nov to 6 Dec 2026".
export const dated = (date) => `${day(date)} ${date.slice(0, 4)}`;
export const month = (date) => `${mon(date)} ${date.slice(0, 4)}`;
// What a period is called: a whole month by its name ("Aug"), anything else by the days it really covers, so the
// week the snapshot was taken in ends on the snapshot's day ("14 to 18 Dec") and a month cut short says so ("1 to 29 Nov").
export const when = (p) => p.from.endsWith("-01") && p.to === iso(Date.UTC(+p.from.slice(0, 4), +p.from.slice(5, 7), 0)) ? mon(p.from) : brief(p.from, p.to < AS_OF ? p.to : AS_OF);
// The same with its year, where a period stands alone: a card's heading, the figure's line.
export const span = (p) => `${when(p)} ${p.from.slice(0, 4)}`;
// Every organisation a DOI on the page can belong to, by id.
export const WHO = Object.fromEntries([...ORGS, BURUNDI].map((org) => [org.id, org]));
// What an event's panel is called (DoiEvent.astro), what came of it in one line (`fact`), and what its main action
// opens in Openscholar: a publithon's reports, or everything the university registered.
const reported = (id) => EVENTS.find((e) => e.id === id).reports;
export const PANELS = {
  hublac: { title: "Publithon with HubLAC", fact: `${reported("hublac").length} reports published in one 75-minute session online`, opens: `View the ${reported("hublac").length} reports in Openscholar`, href: listOf(reported("hublac").map((work) => work.doi)) },
  burundi: { title: "University of Burundi theses", fact: `${num(BURUNDI.total)} theses and dissertations given a DOI in ${Object.keys(BURUNDI.days).length} days`, opens: "View the theses in Openscholar", href: listOf([], BURUNDI.prefix) },
  afew: { title: "5 publithons at Africa Evidence Week", fact: `${reported("afew").length} reports published in five one-hour sessions online`, opens: `View the ${reported("afew").length} reports in Openscholar`, href: listOf(reported("afew").map((work) => work.doi)) },
};
// The page's three figures under its own (DoiHero.astro), each with the list it opens: what the organisations under
// our prefix registered, what the university did, and what was published at our publithons.
const atPublithons = EVENTS.flatMap((e) => e.reports ?? []);
export const FIGURES = [
  { value: num(SNAPSHOT.works.length), label: `from ${ORGS.length} organisations`, href: `${APP}/results?doi=${PREFIX}/&xf=${SINCE}` },
  { value: num(BURUNDI.total), label: "University of Burundi theses", href: listOf([], BURUNDI.prefix) },
  { value: num(atPublithons.length), label: `reports at ${PUBLITHONS} publithons`, href: listOf(atPublithons.map((work) => work.doi)) },
];
