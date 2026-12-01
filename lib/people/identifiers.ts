// People found on ORCID and institutions found on ROR, for a report's authors and a person's profile. Both public APIs
// answer a search without a token. The site's lookups ask them from the Next server; reading a report asks from Convex.

const ORCID_SEARCH = "https://pub.orcid.org/v3.0/expanded-search/";
/** ORCID and ROR both ask a client to name itself. */
const USER_AGENT = "Openscholar (https://openscholar.ai)";
/**
 * ORCID's public API: anonymous use has a daily quota for each address, which a busy day of readings used up on
 * 2026-11-30 (every search then answered 429). Openscholar's read-public token (ORCID_TOKEN, from its Public API client)
 * has the registered quota instead: 100,000 reads a day for the client, shared by dev and prod.
 */
const orcidHeaders = () => ({ Accept: "application/json", "User-Agent": USER_AGENT, ...(process.env.ORCID_TOKEN && { Authorization: `Bearer ${process.env.ORCID_TOKEN}` }) });

/** Someone on ORCID: their name as ORCID shows it, the given and family names it keeps, and where they worked. */
export type OrcidPerson = { orcid: string; name: string; given: string; family: string; institutions: string[] };

/** The people on one page of an ORCID search, and how many it found in all. */
async function searchOrcidPage(q: string, rows: number): Promise<{ people: OrcidPerson[]; found: number }> {
  const url = new URL(ORCID_SEARCH);
  url.searchParams.set("q", q);
  url.searchParams.set("rows", String(rows));
  const response = await fetch(url, { headers: orcidHeaders(), signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`ORCID search ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const body = (await response.json()) as { "expanded-result": Array<{ "orcid-id": string; "given-names"?: string | null; "family-names"?: string | null; "institution-name"?: string[] }> | null; "num-found"?: number };
  const people = (body["expanded-result"] ?? []).map((r) => ({
    orcid: r["orcid-id"],
    name: [r["given-names"], r["family-names"]].filter(Boolean).join(" "),
    given: r["given-names"]?.trim() ?? "",
    family: r["family-names"]?.trim() ?? "",
    institutions: [...new Set(r["institution-name"] ?? [])],
  }));
  return { people, found: body["num-found"] ?? people.length };
}
const searchOrcid = async (q: string, rows: number) => (await searchOrcidPage(q, rows)).people;

/** People on ORCID for the words typed, best first: those at one of the author's institutions, then everyone else. */
export async function findOrcidPeople(words: string, institutions: string[] = []) {
  const at = atInstitutions(institutions);
  const [near, all] = await Promise.all([
    at ? searchOrcid(`given-and-family-names:(${words.replace(/[():"\\]/g, " ")}) AND ${at}`, 5) : [],
    searchOrcid(words, 8),
  ]);
  const seen = new Set(near.map((person) => person.orcid));
  return [...near.map((person) => ({ ...person, near: true })), ...all.filter((person) => !seen.has(person.orcid)).map((person) => ({ ...person, near: false }))];
}

/** Words that tell one organisation's name from another's; "The Research and Evaluation Centre" is research, evaluation, centre. */
const LINKING_WORDS = new Set(["and", "of", "the", "for", "in", "at"]);
const telling = (words: string) => words.split(" ").filter((word) => word && !LINKING_WORDS.has(word));
/** The same words with their accents: ORCID's affiliation search reads "montreal" and "montréal" as different words. */
const queryWords = (name: string) => telling(name.normalize("NFC").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim());
/** ORCID's search for anyone with an affiliation holding every word of one of these institutions; none for no words. */
const atInstitutions = (institutions: string[]) => {
  const each = institutions.map(queryWords).filter((words) => words.length);
  return each.length ? `(${each.map((words) => `affiliation-org-name:(${words.map((w) => `+${w}`).join(" ")})`).join(" OR ")})` : "";
};

const ROR_API = "https://api.ror.org/v2/organizations";
type RorRecord = { id: string; status: string; names: Array<{ value: string; types: string[] }>; locations: Array<{ geonames_details?: { name?: string; country_name?: string } }> };
/**
 * An organisation on ROR: its ROR ID, its name as ROR shows it, its other names and acronyms ("FCDO", "Bill & Melinda
 * Gates Foundation"), and its city and country as "Cambridge, United Kingdom".
 */
export type RorOrganisation = { ror: string; name: string; aliases: string[]; place: string };

const rorName = (record: RorRecord) => record.names.find((n) => n.types.includes("ror_display"))?.value ?? record.names[0]?.value ?? "";
const placeOf = (record: RorRecord) => [record.locations[0]?.geonames_details?.name, record.locations[0]?.geonames_details?.country_name].filter(Boolean).join(", ");
const organisationOf = (record: RorRecord): RorOrganisation => {
  const name = rorName(record);
  return { ror: record.id, name, aliases: record.names.map((n) => n.value).filter((value) => value !== name), place: placeOf(record) };
};

/** ROR's API asks no key; it allows 2,000 requests in five minutes from one address. */
async function rorGet<T>(parameters: Record<string, string>): Promise<T> {
  const url = new URL(ROR_API);
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`ROR ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return (await response.json()) as T;
}

/**
 * Active organisations on ROR whose names hold every word typed, the last one as the start of a word, so a name half
 * typed finds them: ROR's plain search matches whole words only.
 */
export async function findRorOrganisations(words: string): Promise<RorOrganisation[]> {
  const terms = words.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 8);
  if (!terms.length) return [];
  const query = terms.map((term, i) => (i === terms.length - 1 ? `${term}*` : term)).join(" AND ");
  const { items } = await rorGet<{ items: RorRecord[] }>({ "query.advanced": `names.value:(${query})` });
  return items.filter((record) => record.status === "active").slice(0, 6).map(organisationOf);
}

/**
 * What ROR says of an organisation: the Funder Registry ID it lists (`100000001`), which Crossref's funder DOIs are made
 * from, or none when Crossref has no such funder; and its first type ("education", "funder"…). Both are null for an
 * organisation ROR doesn't have. Unreadable answers throw, so a deposit waits rather than going without them.
 */
export async function rorFacts(ror: string): Promise<{ fundref: string | null; type: string | null }> {
  const response = await fetch(`${ROR_API}/${encodeURIComponent(ror)}`, { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(10_000) });
  if (response.status === 404) return { fundref: null, type: null };
  if (!response.ok) throw new Error(`ROR ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const record = (await response.json()) as { types?: string[]; external_ids?: Array<{ type: string; preferred: string | null; all: string[] }> };
  const fundref = record.external_ids?.find((id) => id.type === "fundref");
  return { fundref: fundref?.preferred ?? fundref?.all[0] ?? null, type: record.types?.[0] ?? null };
}

type OrcidDate = { year?: { value: string } | null } | null;
type OrcidAffiliation = { organization: { name: string; address?: { city?: string; country?: string } }; "role-title"?: string | null; "department-name"?: string | null; "start-date"?: OrcidDate; "end-date"?: OrcidDate };
const yearsOf = (a: OrcidAffiliation) => {
  const start = a["start-date"]?.year?.value, end = a["end-date"]?.year?.value;
  return start || end ? ` (${start ?? ""}–${end ?? ""})` : "";
};
const affiliationLine = (a: OrcidAffiliation) => `${a.organization.name}${a.organization.address?.country ? `, ${a.organization.address.country}` : ""}${a["role-title"] ? `, ${a["role-title"]}` : ""}${yearsOf(a)}`;

/**
 * What a public ORCID record says of its person, for telling namesakes apart: where they worked and studied, with
 * roles and years, their keywords and sites, and how many works they list with a few titles. Empty when it can't be read.
 */
export async function orcidProfile(orcid: string): Promise<string> {
  const read = () => fetch(`https://pub.orcid.org/v3.0/${orcid}/record`, { headers: orcidHeaders(), signal: AbortSignal.timeout(10_000) });
  let response = await read();
  // ORCID turns a burst away (503 or 429) and answers the same request a moment later.
  if (response.status === 503 || response.status === 429) response = await new Promise((wait) => setTimeout(wait, 1500)).then(read);
  if (!response.ok) throw new Error(`ORCID record ${response.status}`);
  const record = (await response.json()) as {
    person?: { keywords?: { keyword?: Array<{ content: string }> }; "researcher-urls"?: { "researcher-url"?: Array<{ url: { value: string } }> }; "other-names"?: { "other-name"?: Array<{ content: string }> } };
    "activities-summary"?: Record<string, { "affiliation-group"?: Array<{ summaries: Array<Record<string, OrcidAffiliation>> }>; group?: Array<{ "work-summary": Array<{ title?: { title?: { value: string } } }> }> }>;
  };
  const activities = record["activities-summary"] ?? {};
  const held = (kind: string, summary: string) => (activities[kind]?.["affiliation-group"] ?? []).map((g) => g.summaries[0]?.[summary]).filter((a): a is OrcidAffiliation => !!a?.organization);
  const works = activities.works?.group ?? [];
  return [
    held("employments", "employment-summary").length ? `worked at ${held("employments", "employment-summary").slice(0, 6).map(affiliationLine).join("; ")}` : "",
    held("educations", "education-summary").length ? `studied at ${held("educations", "education-summary").slice(0, 3).map(affiliationLine).join("; ")}` : "",
    record.person?.["other-names"]?.["other-name"]?.length ? `also known as ${record.person["other-names"]["other-name"].map((n) => n.content).join(", ")}` : "",
    record.person?.keywords?.keyword?.length ? `keywords ${record.person.keywords.keyword.slice(0, 8).map((k) => k.content).join(", ")}` : "",
    record.person?.["researcher-urls"]?.["researcher-url"]?.length ? `sites ${record.person["researcher-urls"]["researcher-url"].slice(0, 3).map((u) => u.url.value).join(", ")}` : "",
    `${works.length} works listed${works.length ? `, such as ${works.slice(0, 4).map((w) => `"${w["work-summary"][0]?.title?.title?.value ?? ""}"`).join(", ")}` : ""}`,
  ].filter(Boolean).join("; ");
}

/**
 * What ROR says of an organisation beyond its names, for telling it from others named alike: what kind it is, when it
 * was founded, its website, and the organisations it is part of or contains (a country office is UNICEF's child).
 */
export async function rorProfile(ror: string): Promise<string> {
  const response = await fetch(`${ROR_API}/${encodeURIComponent(ror.replace("https://ror.org/", ""))}`, { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`ROR ${response.status}`);
  const r = (await response.json()) as { types?: string[]; established?: number | null; links?: Array<{ type: string; value: string }>; relationships?: Array<{ type: string; label: string }> };
  const related = (type: string) => (r.relationships ?? []).filter((x) => x.type === type).map((x) => x.label);
  return [
    r.types?.length ? `a ${r.types.join(" and ")} organisation` : "",
    r.established ? `founded ${r.established}` : "",
    r.links?.find((l) => l.type === "website")?.value ? `website ${r.links.find((l) => l.type === "website")!.value}` : "",
    related("parent").length ? `part of ${related("parent").join(", ")}` : "",
    related("child").length ? `contains ${related("child").length} organisations such as ${related("child").slice(0, 3).join(", ")}` : "",
  ].filter(Boolean).join("; ");
}

/**
 * Organisations ROR's affiliation matcher finds in a printed line, however it is written ("Dept. of CS, Univ. of Dar es
 * Salaam, P.O. Box 35091"), each with whether ROR itself chose it: candidates to pick from, never an answer alone.
 */
export async function rorAffiliationMatches(affiliation: string): Promise<Array<RorOrganisation & { chosen: boolean }>> {
  const { items } = await rorGet<{ items: Array<{ chosen: boolean; score: number; organization: RorRecord }> }>({ affiliation });
  return items.filter((item) => item.chosen || item.score >= 0.8).slice(0, 4).map((item) => ({ ...organisationOf(item.organization), chosen: item.chosen }));
}

/** A person's given and family names as their own ORCID record has them; null when it gives no family name. */
export async function orcidName(orcid: string): Promise<{ given: string; family: string } | null> {
  const response = await fetch(`https://pub.orcid.org/v3.0/${orcid}/person`, { headers: orcidHeaders(), signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`ORCID person ${response.status}`);
  const name = ((await response.json()) as { name?: { "given-names"?: { value: string } | null; "family-name"?: { value: string } | null } | null }).name;
  const family = name?.["family-name"]?.value?.trim();
  return family ? { given: name?.["given-names"]?.value?.trim() ?? "", family } : null;
}
