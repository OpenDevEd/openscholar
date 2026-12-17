// Writes doi-activity.json, the snapshot /publithons/ shows, from Crossref: `node src/data/doi-activity.snapshot.mjs`.
// Every date is Crossref's `created`, the day a DOI was first deposited, which never moves afterwards.
// Under 10.53832 each organisation registers in a series of its own, the part of the DOI before the first full stop
// (10.53832/edtechhub.1053), so the series says whose a DOI is. ORG_OF below is that rule and its only copy:
// publithons.mjs names and colours the same ids.
import { writeFileSync } from "node:fs";

const SINCE = "2025-01-01", OURS = "10.53832", BURUNDI = "10.71105";
const ORG_OF = [
  // One Evidence Fund report was registered in our own series before the fund had one.
  [/^(opendeved\.)?evidence-fund\./, "fund"],
  [/^edtechhub\./, "eth"],
  [/^unlockingdata\./, "ud"],
  [/^ekitabu\./, "ek"],
  [/^opendeved\./, "ode"],
  [/^openscholar-reports\./, "os"],
  [/^be2\./, "be2"],
];
// Not research anybody published: trials of the registration itself, and a placeholder record.
const TRIALS = [/^opendevedtest\./, /^caitlin-release-verification/, /^be2\.0001$/];
// Left out by request: reports a member of our own team uploaded to Openscholar Reports by hand.
const OWN = ["r100007", "r100009", "r100010", "r100012", "r100021", "r100024", "r100029"].map((r) => `openscholar-reports.${r}`);

const get = async (url) => {
  for (let i = 0; i < 6; i++) { const r = await fetch(url, { headers: { "User-Agent": "openscholar-doi-activity/1" } }); if (r.ok) return (await r.json()).message; await new Promise((done) => setTimeout(done, 1500 * (i + 1))); }
  throw new Error(`Crossref did not answer: ${url}`);
};
const all = async (prefix) => { const items = []; for (let cursor = "*"; ;) { const m = await get(`https://api.crossref.org/prefixes/${prefix}/works?rows=500&cursor=${encodeURIComponent(cursor)}&select=DOI,title,created,author`); items.push(...m.items); if (!m.items.length || items.length >= m["total-results"]) return items; cursor = m["next-cursor"]; } };
const day = (work) => work.created["date-time"].slice(0, 10);
const clean = (text) => (text ?? "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const people = (work) => (work.author ?? []).map((a) => clean(a.name ?? `${a.given ?? ""} ${a.family ?? ""}`)).filter(Boolean);
const brief = (work) => { const by = people(work); return { doi: work.DOI, title: clean(work.title?.[0]), date: day(work), by: by.slice(0, 2), more: Math.max(0, by.length - 2) }; };

const ours = (await all(OURS)).sort((a, b) => a.created.timestamp - b.created.timestamp);
const works = [], firsts = {}, left = { trials: 0, own: 0 };
for (const work of ours) {
  const series = work.DOI.slice(OURS.length + 1), recent = day(work) >= SINCE;
  if (TRIALS.some((rule) => rule.test(series))) { if (recent) left.trials++; continue; }
  if (OWN.includes(series)) { if (recent) left.own++; continue; }
  const org = ORG_OF.find(([rule]) => rule.test(series))?.[1];
  if (!org) { if (recent) throw new Error(`No organisation for the series of ${work.DOI}: add it to ORG_OF.`); continue; }
  firsts[org] ??= day(work);
  if (recent) works.push({ ...brief(work), org });
}

// The University of Burundi registers under a prefix of its own: its days' counts, and its newest few.
const theirs = await get(`https://api.crossref.org/prefixes/${BURUNDI}/works?rows=4&sort=created&order=desc&select=DOI,title,created,author&facet=published:*`);
const days = {};
for (let at = Date.parse(`${day(theirs.items.at(-1) ?? { created: { "date-time": SINCE } }).slice(0, 7)}-01T00:00:00Z`), counted = 0; at <= Date.now() && counted < theirs["total-results"]; at += 864e5) {
  const iso = new Date(at).toISOString().slice(0, 10), n = (await get(`https://api.crossref.org/prefixes/${BURUNDI}/works?rows=0&filter=from-created-date:${iso},until-created-date:${iso}`))["total-results"];
  if (n) { days[iso] = n; counted += n; }
}
const counted = Object.values(days).reduce((a, n) => a + n, 0);
if (counted !== theirs["total-results"]) throw new Error(`${BURUNDI}: its days hold ${counted} of ${theirs["total-results"]}. It registered before the month this starts counting in.`);

const out = { asOf: new Date().toISOString().slice(0, 10), source: "Crossref", since: SINCE, left, firsts, works, burundi: { prefix: BURUNDI, total: counted, days, latest: theirs.items.map(brief) } };
writeFileSync(new URL("./doi-activity.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log(`${works.length} under ${OURS} since ${SINCE} (left out: ${left.trials} trials, ${left.own} of our own), ${counted} under ${BURUNDI}.`);
