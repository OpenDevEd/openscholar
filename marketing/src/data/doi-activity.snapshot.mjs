// Writes doi-activity.json, the snapshot /publithons/ shows, from Crossref and, for what isn't registered yet, from
// Openscholar: `node src/data/doi-activity.snapshot.mjs`.
// The site's image runs it before every build (Dockerfile), so a deploy shows that day's count; when it cannot
// finish it changes nothing and the build goes on with the snapshot in the repository.
// Every date is Crossref's `created`, the day a DOI was first deposited, which never moves afterwards.
// Whose a DOI is, and under which prefix, is doi-orgs.mjs's to say. A DOI in a series nobody there owns is left out
// and named (`left.unknown`, and a warning): a new organisation is added by hand, never shown unasked.
import { readFileSync, writeFileSync } from "node:fs";
import { PREFIX as OURS, UB, orgOf } from "./doi-orgs.mjs";
import { APP } from "./site.mjs";

const SINCE = "2025-01-01", BURUNDI = UB.prefix;
// Not research anybody published: trials of the registration itself, and a placeholder record.
const TRIALS = [/^opendevedtest\./, /^caitlin-release-verification/, /^be2\.0001$/];

// CROSSREF_API names another place to ask, for trying this against a Crossref that is down or says something else.
const API = process.env.CROSSREF_API ?? "https://api.crossref.org", FILE = new URL("./doi-activity.json", import.meta.url);
const get = async (rest) => {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(`${API}${rest}`, { headers: { "User-Agent": "openscholar-doi-activity/1" }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (r?.ok) return (await r.json()).message;
    await new Promise((done) => setTimeout(done, 1500 * (i + 1)));
  }
  throw new Error(`Crossref did not answer: ${rest}`);
};
const all = async (prefix) => { const items = []; for (let cursor = "*"; ;) { const m = await get(`/prefixes/${prefix}/works?rows=500&cursor=${encodeURIComponent(cursor)}&select=DOI,title,created,author`); items.push(...m.items); if (items.length >= m["total-results"]) return items; if (!m.items.length) throw new Error(`${prefix}: Crossref gave ${items.length} of ${m["total-results"]}.`); cursor = m["next-cursor"]; } };
const day = (work) => work.created["date-time"].slice(0, 10);
const clean = (text) => (text ?? "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const people = (work) => (work.author ?? []).map((a) => clean(a.name ?? `${a.given ?? ""} ${a.family ?? ""}`)).filter(Boolean);
const brief = (work) => { const by = people(work); return { doi: work.DOI, title: clean(work.title?.[0]), date: day(work), by: by.slice(0, 2), more: Math.max(0, by.length - 2) }; };

const ours = (await all(OURS)).sort((a, b) => a.created.timestamp - b.created.timestamp);
const works = [], firsts = {}, left = { trials: 0, unknown: [] };
for (const work of ours) {
  const series = work.DOI.slice(OURS.length + 1), recent = day(work) >= SINCE;
  if (TRIALS.some((rule) => rule.test(series))) { if (recent) left.trials++; continue; }
  const org = orgOf(series);
  if (!org) { if (recent) left.unknown.push(work.DOI); continue; }
  firsts[org] ??= day(work);
  if (recent) works.push({ ...brief(work), org });
}

// The University of Burundi registers under a prefix of its own, thousands at a time: only its count on each day
// is kept. Every month since its first DOI is asked for its count, and a month that has any for each of its days.
const DAY = 864e5, iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const count = async (from, to) => (await get(`/prefixes/${BURUNDI}/works?rows=0&filter=from-created-date:${from},until-created-date:${to}`))["total-results"];
const first = await get(`/prefixes/${BURUNDI}/works?rows=1&sort=created&order=asc&select=created`), days = {};
for (let at = first.items.length ? Date.parse(`${day(first.items[0]).slice(0, 7)}-01T00:00:00Z`) : Infinity; at <= Date.now();) {
  const next = Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth() + 1, 1);
  if (await count(iso(at), iso(next - DAY))) for (let d = at; d < next && d <= Date.now(); d += DAY) { const n = await count(iso(d), iso(d)); if (n) days[iso(d)] = n; }
  at = next;
}
const counted = Object.values(days).reduce((a, n) => a + n, 0), total = first["total-results"];
if (counted !== total) throw new Error(`${BURUNDI}: its days hold ${counted} of ${total}.`);

// A DOI is never taken back, so a count under the last one is Crossref answering in part: nothing is written.
// FEWER=1 says the fewer are meant, after a trial or a series was taken out here.
const last = JSON.parse(readFileSync(FILE, "utf8"));
if (!process.env.FEWER && (works.length < last.works.length || counted < last.burundi.total)) throw new Error(`Fewer than the last snapshot: ${works.length} and ${counted}, after ${last.works.length} and ${last.burundi.total}.`);

// Reports handed in to Openscholar and not live yet have no DOI for Crossref to know. Openscholar says how many, by
// day, for the organisations it names and no others (the app's convex/reports/awaiting.ts). When it doesn't answer,
// what it last said stands for WAITING_KEEPS days and is then dropped: a report that has since gone live would
// otherwise be shown twice. OPENSCHOLAR_API names another place to ask, as CROSSREF_API does.
const WAITING_KEEPS = 7, today = iso(Date.now());
const said = await fetch(`${process.env.OPENSCHOLAR_API ?? `${APP}/api`}/reports/awaiting`, { headers: { "User-Agent": "openscholar-doi-activity/1" }, signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const told = Array.isArray(said?.organizations) && said.organizations.every((o) => typeof o.slug === "string" && typeof o.name === "string" && Array.isArray(o.days) && o.days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day) && Number.isInteger(d.count) && d.count > 0));
const kept = last.waiting && Date.parse(today) - Date.parse(last.waiting.asOf) <= WAITING_KEEPS * DAY ? last.waiting : { asOf: today, organizations: [] };
const waiting = told ? { asOf: today, organizations: said.organizations.map((o) => ({ slug: o.slug, name: o.name, days: o.days.map((d) => ({ day: d.day, count: d.count })) })) } : kept;

const out = { asOf: today, source: "Crossref", since: SINCE, left, firsts, works, waiting, burundi: { prefix: BURUNDI, total: counted, days } };
writeFileSync(FILE, JSON.stringify(out, null, 1) + "\n");
console.log(`${works.length} under ${OURS} since ${SINCE} (left out: ${left.trials} trials), ${counted} under ${BURUNDI}.`);
console.log(told ? `${waiting.organizations.reduce((a, o) => a + o.days.reduce((b, d) => b + d.count, 0), 0)} awaiting a DOI, by Openscholar's count.` : `Openscholar did not say what awaits a DOI: ${kept.organizations.length ? `its count of ${kept.asOf} stands` : "none is shown"}.`);
// GitHub shows a line that starts this way as a warning on the run (.github/workflows/marketing-refresh.yml).
if (left.unknown.length) console.log(`::warning::${left.unknown.length} DOI(s) in a series no organisation in doi-orgs.mjs owns, left out of /publithons/: ${left.unknown.join(", ")}`);
