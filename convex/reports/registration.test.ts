import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZenodoPublishedLookupError, ProviderHttpError, CrossrefApiClient, ZenodoApiClient, buildCrossrefPublicationXml, buildZenodoRecordPayload, mapCrossrefRecord } from "@opendeved/doi-sync-core";
import { api, internal } from "../_generated/api";
import { registrationRecord, zenodoRecord } from "../../lib/reports/registration-record";
import { createReadySetupFixture, settleScheduledWork } from "../../tests/helpers/evidence-library-setup-fixture";
import { REGISTRATION_TRIES } from "./registration";
import { register } from "./registering";
import { encrypt } from "../lib/crypto";
import { keptAccess } from "../../lib/reports/report";
import { details, live, refused, row, setup, type World, R2_TEST, stubUploads } from "./reports.test-support";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://openscholar.test");
  vi.stubEnv("EL_SMTP_HOST", "");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const settled = (world: World) => world.t.finishAllScheduledFunctions(vi.runAllTimers);
type ReportId = Awaited<ReturnType<typeof live>>["reportId"];
const revOf = async (world: World, reportId: ReportId) => (await world.t.run((ctx) => ctx.db.get("reports", reportId)))!.registrationRev!;
/** A registrar's answer to the report's latest asking, or to the one `rev` names. */
const settle = async (world: World, reportId: ReportId, provider: "crossref" | "zenodo", outcome: "done" | "refused" | "unreached", error?: string, rev?: number) =>
  world.t.mutation(internal.reports.registration.settle, { reportId, rev: rev ?? (await revOf(world, reportId)), provider, outcome, ...(error && { error }) });

describe("a report's record for its registrars", () => {
  const report = { key: "R100001", doi: "10.53832/openscholar-r.r100001" };
  const m = { ...details("Shade trees"), subtitle: "Evidence from Malawi", authors: [{ name: "Chikondi  Banda", given: "Chikondi", family: "Banda", orcid: "0000-0002-1825-0097", openalexId: null, affiliations: [{ id: "I4210087849", name: "LUANAR", country: "MW" }, { id: null, name: "A typed institute", country: "" }], corresponding: true, roles: ["Conceptualization", "Writing, review and editing"] }, { name: "Plato", orcid: "", openalexId: null, affiliations: [], corresponding: false, roles: [] }] };
  const series = { name: "Openscholar Reports", issn: "", publisher: "Openscholar" };

  it("points at each supplement still its own: a linked one where it is, an uploaded one at its own address", () => {
    const supplements = [
      { id: "s1", title: "Survey data", description: "", file: { id: "f1", name: "survey.csv", bytes: 500, type: "text/csv" } },
      { id: "s2", title: "Code", description: "", url: "https://doi.org/10.5281/zenodo.42" },
      { id: "s3", title: "Old appendix", description: "", url: "https://example.org/old", removedAt: 1 },
    ];
    expect(registrationRecord(report, { ...m, supplements }, series, "https://openscholar.ai/").relations).toEqual([
      { type: "isSupplementedBy", identifierType: "uri", identifier: "https://openscholar.ai/papers/R100001/supplements/s1", description: "Survey data" },
      { type: "isSupplementedBy", identifierType: "doi", identifier: "10.5281/zenodo.42", description: "Code" },
    ]);
  });

  it("is one Crossref takes as a report, with each person's family name, roles and affiliations by ROR", () => {
    const record = registrationRecord(report, m, series, "https://openscholar.ai/", { funders: {}, institutions: { I4210087849: "https://ror.org/0188qm081" } });
    expect(record).toMatchObject({ itemType: "Report", license: "cc-by-4.0", title: "Shade trees", subtitle: "Evidence from Malawi", landingUrl: "https://openscholar.ai/papers/R100001", publisher: "Openscholar", institution: "Openscholar Reports", copyright: `© ${m.date.slice(0, 4)} The authors` });
    expect(record.creators).toEqual([
      {
        type: "personal", name: "Banda, Chikondi", creatorType: "author", givenName: "Chikondi", familyName: "Banda", orcid: "0000-0002-1825-0097",
        affiliations: [{ name: "LUANAR", ror: "0188qm081", country: "MW" }, { name: "A typed institute" }],
        roles: ["conceptualization", "writing-review-editing"], corresponding: true,
      },
      { type: "personal", name: "Plato", creatorType: "author", familyName: "Plato" },
    ]);
    // A family name is the one the author is cited by, not the last word of the name.
    const spanish = registrationRecord(report, { ...m, authors: [{ ...m.authors[1]!, name: "Iset Medina Vera", given: "Iset", family: "Medina Vera" }] }, series, "https://openscholar.ai");
    expect(spanish.creators).toEqual([{ type: "personal", name: "Medina Vera, Iset", creatorType: "author", givenName: "Iset", familyName: "Medina Vera" }]);
    // An organisation that wrote the report keeps its name whole.
    const body = registrationRecord(report, { ...m, authors: [{ ...m.authors[1]!, name: "Open Development and Education", organisation: true }] }, series, "https://openscholar.ai");
    expect(body.creators).toEqual([{ type: "organizational", name: "Open Development and Education", creatorType: "author" }]);
    expect(mapCrossrefRecord(body, report.doi)).toMatchObject({ ok: true });
    expect(mapCrossrefRecord(record, report.doi)).toMatchObject({ ok: true, record: { kind: "report", metadata: { doi: report.doi, subtitle: "Evidence from Malawi" } } });
  });

  it("names its publisher as its institution too, with no series title or ISSN, where its series has no name", () => {
    const record = registrationRecord(report, m, { name: "", issn: "2049-3630", publisher: "FCDO" }, "https://openscholar.ai/");
    expect(record).toMatchObject({ publisher: "FCDO", institution: "FCDO", fields: { reportNumber: "R100001" } });
    expect(record.fields).not.toHaveProperty("seriesTitle");
    expect(record.fields).not.toHaveProperty("ISSN");
  });

  it("carries its subjects, places, study design, funders by Registry DOI and ROR, references, links, pages and full text, in its series", () => {
    const full = {
      ...m,
      topics: [{ id: "T10439", name: "Climate change impacts on agriculture", score: 0.8 }],
      sdgs: ["2"],
      studyDesigns: ["observational-study"],
      countries: ["MW", "eastern_africa"],
      funding: [{ funder: { id: "https://openalex.org/F4320306076", name: "National Science Foundation" }, awards: ["CHE-1152342"] }, { funder: { id: null, name: "A local trust" }, awards: [], type: "investor" as const }],
      references: ["10.1000/cited.1"],
      relations: [
        { kind: "data" as const, target: "https://doi.org/10.5281/zenodo.42" },
        { kind: "version" as const, target: "https://example.org/preprint" },
      ],
    };
    const record = registrationRecord({ ...report, pages: 12, hasPdf: true }, full, { ...series, issn: "2049-3630" }, "https://openscholar.ai", { funders: { F4320306076: { doi: "https://doi.org/10.13039/100000001", ror: "https://ror.org/021nxhr62" } }, institutions: {} });
    expect(record).toMatchObject({
      subjects: ["Climate change impacts on agriculture", "SDG 2: Zero hunger"],
      methods: "Observational study",
      locations: [{ place: "Malawi", country: "MW" }, { place: "Eastern Africa" }],
      funding: [{ funderName: "National Science Foundation", funderIdentifier: "https://doi.org/10.13039/100000001", funderRor: "021nxhr62", awards: ["CHE-1152342"] }, { funderName: "A local trust", funderType: "investor", awards: [] }],
      references: ["10.1000/cited.1"],
      relations: [
        { type: "isSupplementedBy", identifierType: "doi", identifier: "10.5281/zenodo.42", description: "Data" },
        { type: "hasVersion", identifierType: "uri", identifier: "https://example.org/preprint", description: "Other version" },
      ],
      pages: 12,
      formats: ["application/pdf"],
      fullTextUrl: "https://openscholar.ai/papers/R100001/report.pdf",
    });
    expect(mapCrossrefRecord(record, report.doi)).toMatchObject({ ok: true, record: { series: { title: "Openscholar Reports", issns: ["2049-3630"] }, freeToRead: true } });
  });

  it("names each person by their role, and sends each reference by its DOI or, without one, as written", () => {
    const people = { ...m, authors: [m.authors[0]!, { ...m.authors[1]!, name: "Ada Okafor", kind: "editor" as const }] };
    const record = registrationRecord(report, { ...people, citations: [{ text: "Poor Economics (2011)." }, { text: "Scaling up successfully (2018).", doi: "10.1007/s10833-018-9325-4" }], references: ["10.1007/s10833-018-9325-4"] }, series, "https://openscholar.ai");
    expect(record.creators.map((creator) => creator.creatorType)).toEqual(["author", "editor"]);
    expect(record.references).toEqual(["Poor Economics (2011).", "10.1007/s10833-018-9325-4"]);
    expect(mapCrossrefRecord(record, report.doi)).toMatchObject({ ok: true });
    // A report whose references were never written out keeps sending its DOIs.
    expect(registrationRecord(report, { ...m, references: ["10.1038/nature12373"] }, series, "https://openscholar.ai").references).toEqual(["10.1038/nature12373"]);
  });

  it("sends a funder only ROR knows by its ROR ID, with the Funder Registry DOI ROR lists for it where it lists one", () => {
    const funding = [
      { funder: { id: null, name: "The LEGO Foundation", ror: "https://ror.org/020yc1y85" }, awards: ["G-1"] },
      { funder: { id: null, name: "Foreign, Commonwealth & Development Office", ror: "https://ror.org/037wke960" }, awards: [] },
    ];
    const record = registrationRecord(report, { ...m, funding }, series, "https://openscholar.ai", { funders: {}, institutions: {}, rorFunders: { "020yc1y85": "10.13039/100018325" } });
    expect(record.funding).toEqual([
      { funderName: "The LEGO Foundation", funderIdentifier: "https://doi.org/10.13039/100018325", funderRor: "020yc1y85", awards: ["G-1"] },
      // Not in the Funder Registry: Crossref still knows it by its ROR ID.
      { funderName: "Foreign, Commonwealth & Development Office", funderRor: "037wke960", awards: [] },
    ]);
  });

  it("keeps a date its PDF gives as a month as a month for Crossref, and gives Zenodo, which takes only a whole date, the first of it", () => {
    const record = registrationRecord(report, { ...m, date: "2026-10" }, series, "https://openscholar.ai");
    const mapped = mapCrossrefRecord(record, report.doi);
    if (!mapped.ok) throw new Error("Crossref refused the record");
    const xml = buildCrossrefPublicationXml({ batchId: "b", timestamp: "1", depositorName: "d", emailAddress: "e@example.org", registrant: "r", record: mapped.record });
    expect(xml.match(/<publication_date[^>]*>[\s\S]*?<\/publication_date>/)?.[0].replace(/\s+/g, "")).toBe('<publication_datemedia_type="online"><month>10</month><year>2026</year></publication_date>');
    const { landingUrl, doi, ...metadata } = zenodoRecord(record, { ...m, date: "2026-10" });
    expect(buildZenodoRecordPayload({ doiPolicy: "external-crossref", metadata: { ...metadata, doi }, resourceUrl: landingUrl }).metadata.publication_date).toBe("2026-10-01");
  });

  it("keeps its file private on Zenodo, or private until a day, as its access says, and an own licence that isn't open isn't free to read", () => {
    const zenodo = (record: ReturnType<typeof registrationRecord>) => {
      const { landingUrl, doi, ...metadata } = zenodoRecord(record, m);
      return buildZenodoRecordPayload({ doiPolicy: "external-crossref", metadata: { ...metadata, doi }, resourceUrl: landingUrl }).access;
    };
    const closed = { name: "Our terms", url: "https://example.org/terms", open: false };
    const readers = registrationRecord({ ...report, fileAccess: { mode: "readers" } }, { ...m, licence: closed }, series, "https://openscholar.ai");
    expect(readers).toMatchObject({ freeToRead: false, fileAccess: { restricted: true } });
    expect(zenodo(readers)).toMatchObject({ files: "restricted" });
    const embargoed = registrationRecord({ ...report, fileAccess: { mode: "embargo", until: "2027-06-01" } }, m, series, "https://openscholar.ai");
    expect(zenodo(embargoed)).toMatchObject({ files: "restricted", embargo: { active: true, until: "2027-06-01" } });
    // Anyone may have it: nothing is said, as for every report published before.
    expect(registrationRecord(report, m, series, "https://openscholar.ai")).not.toHaveProperty("fileAccess");
  });

  it("carries its licence to both registrars: one of Creative Commons' by its name there, and an author's own by its name and address", () => {
    const sent = (licence: typeof m.licence) => {
      const record = registrationRecord(report, { ...m, licence }, series, "https://openscholar.ai");
      const { landingUrl, doi, ...metadata } = zenodoRecord(record, { ...m, licence });
      const crossref = mapCrossrefRecord(record, doi);
      return { crossref: crossref.ok ? crossref.record.licenseUrl : crossref, zenodo: buildZenodoRecordPayload({ doiPolicy: "external-crossref", metadata: { ...metadata, doi }, resourceUrl: landingUrl }).metadata.rights };
    };
    expect(sent("CC BY-NC 4.0")).toEqual({ crossref: "https://creativecommons.org/licenses/by-nc/4.0/legalcode", zenodo: [{ id: "cc-by-nc-4.0" }] });
    expect(sent({ name: "Licence Ouverte 2.0", url: "https://www.etalab.gouv.fr/licence-ouverte-open-licence" })).toEqual({
      crossref: "https://www.etalab.gouv.fr/licence-ouverte-open-licence",
      zenodo: [{ title: { en: "Licence Ouverte 2.0" }, link: "https://www.etalab.gouv.fr/licence-ouverte-open-licence" }],
    });
  });

  it("goes to Zenodo as the kind of work its author chose", () => {
    const zenodoType = (type: string) => {
      const record = registrationRecord(report, { ...m, type }, series, "https://openscholar.ai");
      const { landingUrl, doi, ...metadata } = zenodoRecord(record, { ...m, type });
      expect(mapCrossrefRecord(record, doi).ok).toBe(true);
      return buildZenodoRecordPayload({ doiPolicy: "external-crossref", metadata: { ...metadata, doi }, resourceUrl: landingUrl }).metadata.resource_type;
    };
    expect(zenodoType("article")).toEqual({ id: "publication-article" });
    expect(zenodoType("dataset")).toEqual({ id: "dataset" });
    expect(zenodoType("report")).toEqual({ id: "publication-report" });
    expect(zenodoType("presentation")).toEqual({ id: "presentation" });
    expect(zenodoType("paratext")).toEqual({ id: "publication-other" });
    // A dissertation is awarded by its author's university, never by Openscholar, the publisher.
    const thesis = (authors: typeof m.authors) => {
      const record = registrationRecord(report, { ...m, authors, type: "dissertation" }, series, "https://openscholar.ai");
      const { landingUrl, doi, ...metadata } = zenodoRecord(record, { ...m, authors, type: "dissertation" });
      const payload = buildZenodoRecordPayload({ doiPolicy: "external-crossref", metadata: { ...metadata, doi }, resourceUrl: landingUrl });
      return { type: payload.metadata.resource_type, thesis: payload.custom_fields["thesis:thesis"] };
    };
    expect(thesis(m.authors)).toMatchObject({ type: { id: "publication-dissertation" }, thesis: { university: "LUANAR" } });
    // Its first author has no institution: no university to name, so it stays a report.
    expect(thesis([m.authors[1]!, m.authors[0]!])).toEqual({ type: { id: "publication-report" }, thesis: undefined });
  });

  it("goes to Crossref as a thesis awarded by its university with its degree where its series has no ISSN, and as a report paper in one that has", () => {
    const thesis = { ...m, type: "dissertation", degree: "Licence en Psychologie" };
    const crossref = (issn: string) => {
      const record = registrationRecord(report, thesis, { ...series, issn }, "https://openscholar.ai");
      const mapped = mapCrossrefRecord(record, record.doi);
      if (!mapped.ok) throw new Error(JSON.stringify(mapped.issues));
      return mapped.record;
    };
    expect(crossref("")).toMatchObject({ kind: "dissertation", institution: "LUANAR", degree: "Licence en Psychologie" });
    expect(crossref("2049-3630")).toMatchObject({ kind: "report" });
    // Zenodo names the degree as the thesis's type.
    const record = registrationRecord(report, thesis, series, "https://openscholar.ai");
    const { landingUrl, doi, ...metadata } = zenodoRecord(record, thesis);
    expect(buildZenodoRecordPayload({ doiPolicy: "external-crossref", metadata: { ...metadata, doi }, resourceUrl: landingUrl }).custom_fields["thesis:thesis"]).toEqual({ university: "LUANAR", type: "Licence en Psychologie" });
  });

  it("says so in its title once the report is withdrawn, with the day, and no longer points at its file", () => {
    const withdrawnAt = Date.UTC(2026, 10, 10, 15);
    const record = registrationRecord({ ...report, withdrawnAt, hasPdf: true }, m, series, "https://openscholar.ai");
    expect(record).toMatchObject({ title: "WITHDRAWN: Shade trees", withdrawnOn: "2026-11-10", doi: report.doi });
    expect(record).not.toHaveProperty("fullTextUrl");
  });
});

describe("registering a live report", () => {
  it.each(["added", "existing", "queued", "returned"] as const)("hands off production reports once and respects the community response (%s)", async (outcome) => {
    const fixture = await createReadySetupFixture("reports_delivery");
    await settleScheduledWork(fixture);
    const libraryId = fixture.created.libraryId;
    const world = await setup({ t: fixture.t });
    const { key, reportId } = await live(world);
    await settled(world);
    const encryptionKey = "ab".repeat(32);
    vi.stubEnv("ENCRYPTION_KEY", encryptionKey);
    await world.t.run(async (ctx) => {
      const settings = (await ctx.db.query("reportSettings").first())!;
      const accountsId = await ctx.db.insert("reportAccounts", { publication: { ...settings.publication, crossref: { ...settings.publication.crossref, mode: "custom" } } });
      await ctx.db.patch("reports", reportId, { accountsId, deposit: "queued" });
      await ctx.db.patch("evidenceLibraries", libraryId, { slug: "openscholar-reports" });
      const credential = await ctx.db.query("evidenceLibraryCredentials").withIndex("by_libraryId_and_credentialKey", (q) => q.eq("libraryId", libraryId).eq("credentialKey", "library-service")).unique();
      const encryptedValue = encrypt("delivery-test", encryptionKey);
      if (credential) await ctx.db.patch("evidenceLibraryCredentials", credential._id, { encryptedValue });
      else await ctx.db.insert("evidenceLibraryCredentials", { libraryId, credentialKey: "library-service", encryptedValue, credentialDigest: "test", validationState: "valid", createdByClerkUserId: "owner", updatedByClerkUserId: "owner", createdAt: 1, updatedAt: 1 });
    });
    const read = () => world.t.query(internal.reports.registration.communityReport, { reportId });
    vi.stubEnv("REPORTS_COMMUNITY_ID", libraryId);
    expect(await read()).toBeNull();
    const jobs = () => world.t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((job) => job.name.includes("publishReport") && job.args[0]?.reportId === reportId));
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { archive: "queued" }));
    await settle(world, reportId, "zenodo", "done");
    expect(await jobs()).toHaveLength(0);
    await settle(world, reportId, "crossref", "done");
    expect(await jobs()).toHaveLength(1);
    await settleScheduledWork(fixture);
    vi.stubEnv("REPORTS_COMMUNITY_ID", "");
    expect(await read()).toBeNull();
    vi.stubEnv("REPORTS_COMMUNITY_ID", libraryId);
    const { doi, updatedAt } = await row(world.t, key);
    expect(await read()).toEqual({ libraryId, reportKey: key, doi });
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { ownSeries: true }));
    expect(await read()).toBeNull();
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { ownSeries: undefined, zenodoHost: "sandbox.zenodo.org" }));
    expect(await read()).toBeNull();
    await world.t.mutation(internal.reports.registration.reconcileCommunity, {});
    expect(await jobs()).toHaveLength(1);
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { zenodoHost: undefined }));
    const send = vi.fn().mockResolvedValueOnce(Response.json({ results: [{ at: 0, outcome: "not_found" }] }))
      .mockResolvedValueOnce(Response.json({ results: [{ at: 0, outcome }] }))
      .mockResolvedValueOnce(Response.json({ results: [{ at: 0, outcome, itemKey: "ABC12345" }] }));
    vi.stubGlobal("fetch", send);
    try {
      await expect(world.t.action(internal.evidenceLibraries.sourceActions.publishReport, { reportId })).rejects.toThrow("not_found");
      await expect(world.t.action(internal.evidenceLibraries.sourceActions.publishReport, { reportId })).rejects.toThrow(outcome);
      expect(await read()).toMatchObject({ reportKey: key });
      await world.t.mutation(internal.reports.registration.reconcileCommunity, {});
      await settled(world);
      expect(send).toHaveBeenCalledWith(expect.stringContaining("/api/v1/openscholar/papers"), expect.objectContaining({
        method: "POST", body: JSON.stringify({ reportKey: key, doi }), headers: expect.objectContaining({ Authorization: "Bearer delivery-test" }),
      }));
      expect(await read()).toBeNull();
      await world.t.mutation(internal.reports.registration.reconcileCommunity, {});
      await settled(world);
      expect(send).toHaveBeenCalledTimes(3);
      expect(await row(world.t, key)).toMatchObject({ updatedAt, status: "live", deposit: "deposited", communityDelivery: { libraryId, doi, itemKey: "ABC12345", outcome } });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is refused in words when no registrar is connected, tells the team, and a reviewer alone can send it again", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await settled(world);
    expect(await row(world.t, key)).toMatchObject({ status: "live", deposit: "failed", registrationError: expect.stringContaining("Crossref isn't connected") });
    expect(await world.t.run(async (ctx) => (await ctx.db.query("reportEmails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).take(20)).map((email) => email.event))).toContain("Registration refused");
    await expect(world.author.mutation(api.reports.registration.retry, { key })).rejects.toMatchObject(refused("FORBIDDEN"));
    await world.reviewer.mutation(api.reports.registration.retry, { key });
    expect(await row(world.t, key)).toMatchObject({ deposit: "queued" });
    expect(await row(world.t, key)).not.toHaveProperty("registrationError");
    await settled(world);
    // Sent again with nothing connected, it is refused again; with nothing refused there is nothing to send.
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { deposit: "deposited" }));
    await expect(world.reviewer.mutation(api.reports.registration.retry, { key })).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("only queues a historical Zenodo verification for the failed revision and its own record", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await settled(world);
    const rev = await revOf(world, reportId);
    const host = "zenodo.org" as const;
    const recordId = "25210389";
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, {
      registration: { crossref: true, zenodo: true, policy: "reuse-crossref" },
      deposit: "deposited", archive: "failed", zenodoRecordId: recordId, zenodoHost: host,
    }));
    const verify = internal.reports.registration.verifyPublished;
    await expect(world.t.mutation(verify, { key, rev: rev - 1, host, recordId })).rejects.toMatchObject(refused("CONFLICT"));
    await expect(world.t.mutation(verify, { key, rev, host, recordId: "123" })).rejects.toMatchObject(refused("CONFLICT"));
    await world.t.mutation(verify, { key, rev, host, recordId });
    expect(await world.t.mutation(internal.reports.registration.begin, { reportId, rev })).toMatchObject({
      waiting: ["zenodo"], zenodoVerification: { recordId, host, part: "report" },
    });
  });

  it.each(["automatic", "manual", "access check", "lost response"] as const)("verifies a published correction after HTTP 500 without sending it again on %s retry", async (retry) => {
    const KEY = "11".repeat(32);
    vi.stubEnv("ENCRYPTION_KEY", KEY);
    const world = await setup();
    const { key, reportId } = await live(world);
    await settled(world);
    const recordId = "638432";
    const sent = vi.spyOn(ZenodoApiClient.prototype, "updateRecordMetadata").mockRejectedValue(new ZenodoPublishedLookupError(recordId, new ProviderHttpError({ provider: "zenodo", status: 500, body: "lookup unavailable" })));
    const reads: string[] = [];
    let matches = false;
    let first: ReturnType<typeof buildZenodoRecordPayload> | undefined;
    if (retry === "access check") sent.mockResolvedValueOnce({ latestRecordId: recordId, parentId: "638431", publishedAt: new Date(), links: {} });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      reads.push(`${init.method ?? "GET"} ${path}`);
      if (retry === "access check" && reads.length === 1) return new Response(null, { status: 500 });
      if (path === `/api/deposit/depositions/${recordId}`) return Response.json({ submitted: true, state: "done", files: [{ id: "42", filename: `${key}.pdf`, filesize: 128, checksum: "md5:0123456789abcdef0123456789abcdef" }] });
      const expected = first ?? buildZenodoRecordPayload(sent.mock.calls[0]![0]);
      return Response.json({ ...expected, id: recordId, parent: { id: "638431" }, created: "2026-11-20T10:00:00Z", pids: { doi: { identifier: "10.5072/zenodo.638432" } }, metadata: matches ? { ...expected.metadata, description: String(expected.metadata.description).replace("R&D", "R&amp;D") } : { ...expected.metadata, title: "Old title" }, access: { files: "public", record: "public", embargo: { active: false } } });
    });
    try {
      await world.t.run(async (ctx) => {
        const data = (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!;
        await ctx.db.patch("reportDetails", data._id, { metadata: { ...data.metadata!, abstract: "R&D in education", authors: [{ name: "Plato", orcid: "", openalexId: null, affiliations: [], corresponding: false, roles: [] }] } });
        const settings = (await ctx.db.query("reportSettings").first())!;
        await ctx.db.patch("reportSettings", settings._id, { publication: { ...settings.publication, zenodo: { ...settings.publication.zenodo, mode: "sandbox" } }, encryptedCredentials: encrypt(JSON.stringify({ zenodoToken: "zen" }), KEY) });
        const report = (await ctx.db.get("reports", reportId))!;
        await ctx.db.patch("reports", reportId, { accountsId: undefined, registration: { ...report.registration, crossref: false, zenodo: true }, deposit: "none", archive: "queued", zenodoRecordId: recordId, zenodoHost: "sandbox.zenodo.org", registrationError: undefined });
      });
      if (retry === "lost response") {
        const rev = await revOf(world, reportId);
        await world.t.run((ctx) => ctx.db.patch("reports", reportId, { zenodoRecordId: undefined, zenodoDraftId: recordId, zenodoDraftRev: rev }));
        const job = (await world.t.mutation(internal.reports.registration.begin, { reportId, rev }))!;
        await world.t.mutation(internal.reports.registration.end, { reportId });
        const { landingUrl, doi: _, ...metadata } = zenodoRecord(registrationRecord({ ...job, hasPdf: !!job.pdf, pages: job.pdf?.pages }, job.metadata, job.series, "https://openscholar.test"), job.metadata);
        first = buildZenodoRecordPayload({ doiPolicy: "dual", metadata, resourceUrl: landingUrl });
      }
      const attempt = async () => world.t.action(internal.reports.registrar.register, { reportId, rev: await revOf(world, reportId) });
      await attempt();
      expect(await row(world.t, key)).toMatchObject({ archive: "queued", registrationTries: 1 });
      if (retry === "manual") {
        for (let tries = 1; tries < REGISTRATION_TRIES; tries++) await attempt();
        expect(await row(world.t, key)).toMatchObject({ archive: "failed", registrationError: expect.stringContaining("metadata.title") });
        await settled(world);
        await world.reviewer.mutation(api.reports.registration.retry, { key });
      }
      matches = true;
      await settled(world);
      const emails = await world.t.run((ctx) => ctx.db.query("reportEmails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).take(20));
      expect(emails.filter((email) => email.event === "Zenodo verification incomplete")).toHaveLength(retry === "manual" ? 1 : 0);
      expect(await row(world.t, key)).toMatchObject({ archive: "archived", zenodoDoi: "10.5072/zenodo.638432" });
      expect(sent).toHaveBeenCalledTimes(first ? 0 : 1);
      expect(reads).toContain("GET /api/records/638432");
      expect(reads.every((read) => read.startsWith("GET "))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("keeps each registrar's answer, tries one that couldn't be reached again, and ignores an answer about an older record", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await settled(world);
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { deposit: "queued", registrationError: undefined }));
    for (let tried = 1; tried < REGISTRATION_TRIES; tried++) {
      await settle(world, reportId, "crossref", "unreached", "Crossref answered 503");
      expect(await row(world.t, key)).toMatchObject({ deposit: "queued", registrationTries: tried });
    }
    await settle(world, reportId, "crossref", "unreached", "Crossref answered 503");
    expect(await row(world.t, key)).toMatchObject({ deposit: "failed", registrationError: "Crossref answered 503" });
    // Already settled: a late answer changes nothing.
    await settle(world, reportId, "crossref", "done");
    expect(await row(world.t, key)).toMatchObject({ deposit: "failed" });
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { deposit: "queued" }));
    await settle(world, reportId, "crossref", "done");
    expect(await row(world.t, key)).toMatchObject({ deposit: "deposited" });
  });

  it("never takes an answer about the record as it was for the record as it is, and holds a report for one action at a time", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await settled(world);
    const before = await revOf(world, reportId);
    // Corrected while an action for the record as it was is still out: that action's answer registers nothing.
    await world.reviewer.action(api.reports.checks.editDetails, { key, seenAt: (await row(world.t, key)).updatedAt, metadata: details("A corrected title") });
    expect(await revOf(world, reportId)).toBe(before + 1);
    expect(await settle(world, reportId, "crossref", "done", undefined, before)).toBe(false);
    expect(await row(world.t, key)).toMatchObject({ deposit: "queued" });
    // The record Zenodo made is the report's whichever asking made it.
    await world.t.mutation(internal.reports.registration.settle, { reportId, rev: before, provider: "zenodo", outcome: "done", zenodoRecordId: "638432", zenodoHost: "sandbox.zenodo.org" });
    expect(await row(world.t, key)).toMatchObject({ zenodoRecordId: "638432", zenodoHost: "sandbox.zenodo.org" });
    // Two actions for the same asking: the first is given the report, the second nothing until the first lets go.
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { registrationLease: undefined }));
    const rev = await revOf(world, reportId);
    expect(await world.t.mutation(internal.reports.registration.begin, { reportId, rev })).toMatchObject({ key, waiting: ["crossref"] });
    expect(await world.t.mutation(internal.reports.registration.begin, { reportId, rev })).toBeNull();
    await world.t.mutation(internal.reports.registration.end, { reportId });
    expect(await world.t.mutation(internal.reports.registration.begin, { reportId, rev })).not.toBeNull();
    expect(await world.t.mutation(internal.reports.registration.begin, { reportId, rev: before })).toBeNull();
  });

  it("sends Crossref the address of the place its DOI leads, only once its series allows that place, and never one leading back here", async () => {
    const KEY = "11".repeat(32);
    vi.stubEnv("ENCRYPTION_KEY", KEY);
    // Crossref takes every deposit: what it is sent is the record the registrar sends.
    const asked = vi.spyOn(CrossrefApiClient.prototype, "submitPublication").mockResolvedValue({ status: "succeeded" } as never);
    try {
      const world = await setup();
      const { key, reportId } = await live(world);
      await settled(world);
      await world.t.run(async (ctx) => {
        const settings = (await ctx.db.query("reportSettings").first())!;
        await ctx.db.patch("reportSettings", settings._id, { encryptedCredentials: encrypt(JSON.stringify({ crossrefLoginId: "login", crossrefPassword: "secret" }), KEY) });
        await ctx.db.patch("reports", reportId, { accountsId: undefined });
      });
      const edit = async (landing: { place: "page" | "notice" | "official"; url: string }) =>
        world.reviewer.action(api.reports.checks.editDetails, { key, seenAt: (await row(world.t, key)).updatedAt, metadata: { ...details(), landing } });
      const sentTo = async () => {
        asked.mockClear();
        await world.t.run(async (ctx) => register(ctx, (await ctx.db.get("reports", reportId))!));
        await settled(world);
        return (asked.mock.calls.at(-1)![0].record as { landingUrl: string }).landingUrl;
      };
      const official = "https://www.example.org/reports/shade-trees";
      // The series lets its DOIs lead only to their page until an admin allows more.
      await expect(edit({ place: "official", url: official })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
      await world.reviewer.mutation(api.reports.settings.update, { landing: { official: true, notice: true } });
      await expect(edit({ place: "official", url: "https://doi.org/10.53832/elsewhere" })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
      await expect(edit({ place: "official", url: "https://doi.org./10.53832/elsewhere" })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
      await edit({ place: "official", url: official });
      expect(await sentTo()).toBe(official);
      await edit({ place: "notice", url: official });
      expect(await sentTo()).toBe(`https://openscholar.test/papers/${key}?via=doi`);
      // Its page again: the address typed for another place stays with the form, not the report.
      await edit({ place: "page", url: official });
      expect((await world.t.run((ctx) => ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique()))!.metadata).not.toHaveProperty("landing");
      expect(await sentTo()).toBe(`https://openscholar.test/papers/${key}`);
      // A DOI always leads somewhere.
      await expect(world.reviewer.mutation(api.reports.settings.update, { landing: { page: false, notice: false, official: false } })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("sends a correction with the ISSN the report went live with, never one its series got since", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await settled(world);
    await world.reviewer.mutation(api.reports.settings.update, { series: { issn: "2049-3630" } });
    await world.reviewer.action(api.reports.checks.editDetails, { key, seenAt: (await row(world.t, key)).updatedAt, metadata: details("A corrected title") });
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { registrationLease: undefined }));
    expect(await world.t.mutation(internal.reports.registration.begin, { reportId, rev: await revOf(world, reportId) })).toMatchObject({ series: { issn: "" } });
    // One that goes live from then on carries it. In the organisation, as a plan starts one report a day.
    const next = await live(world, world.author, world.lab);
    expect(await world.t.mutation(internal.reports.registration.begin, { reportId: next.reportId, rev: await revOf(world, next.reportId) })).toMatchObject({ series: { issn: "2049-3630" } });
  });

  it("adds the PDF to the DOCiD record it already holds once the embargo ends, never twice, and says so when DOCiD can't take it", async () => {
    const KEY = "11".repeat(32);
    vi.stubEnv("ENCRYPTION_KEY", KEY);
    // DOCiD as its API answers (Africa-PID-Alliance/DOCiD publications.py, publication_edit.py), holding record 4321.
    const sent: string[] = [];
    const held: Array<Record<string, unknown>> = [];
    // The report's PDF, kept in R2 (convex/files/r2.ts).
    stubUploads();
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      // aws4fetch hands fetch a signed Request, not an address.
      if (String((url as unknown as Request).url ?? url).startsWith(R2_TEST)) return new Response(new Blob(["%PDF-1.7 a report"], { type: "application/pdf" }), { headers: { "Content-Type": "application/pdf" } });
      const path = new URL(url).pathname.replace("/api/v1", "");
      if (url.includes("docid")) sent.push(`${init.method ?? "GET"} ${path}`);
      const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (path === "/auth/login") return answer({ user_id: 203, token: "jwt", refresh_token: "refresh" });
      if (path === "/publications/get-list-publication-types") return answer([{ id: 18, publication_type_name: "Report" }, { id: 5, publication_type_name: "Monograph" }]);
      if (path.startsWith("/publications/get-list-")) return answer([]);
      if (path === "/publications/get-publication-for-edit/4321") return answer({ id: 4321, publications_files: held });
      if (path === "/publications/4321/files") {
        held.push({ id: 77, file_name: `3fa85f6457b2_${(init.body as FormData).get("file") instanceof File ? ((init.body as FormData).get("file") as File).name : ""}`, handle_identifier: "20.500.14351/c0ffee" });
        return answer({ message: "File added", id: 77, handle: "20.500.14351/c0ffee" }, 201);
      }
      if (path === "/publications/update-publication/4321") return answer({ message: "Publication updated" });
      return answer({ results: [] });
    });
    try {
      const world = await setup();
      const { key, reportId } = await live(world);
      await settled(world);
      await world.t.run(async (ctx) => {
        const settings = (await ctx.db.query("reportSettings").first())!;
        await ctx.db.patch("reportSettings", settings._id, {
          publication: { ...settings.publication, docid: { mode: "custom", email: "docid@test.local", options: { resourceTypes: [], publicationTypes: [], funderTypes: [] } } },
          encryptedCredentials: encrypt(JSON.stringify({ docidPassword: "secret" }), KEY),
        });
        const report = (await ctx.db.get("reports", reportId))!;
        // Deposited while embargoed, so DOCiD's record has no file yet.
        await ctx.db.patch("reports", reportId, {
          accountsId: undefined,
          registration: { ...report.registration, crossref: false, zenodo: false, docid: true },
          deposit: "none",
          archive: "none",
          registrations: { docid: { state: "registered", handle: "20.500.14351/9f2c1e", sandbox: false, publicationId: 4321 } },
          ...keptAccess({ mode: "embargo", until: "2026-12-01" }),
        });
      });
      vi.setSystemTime(new Date("2026-12-01T00:30:00Z"));
      expect(await world.t.mutation(internal.reports.fileAccess.openEmbargoes, {})).toBe(1);
      await settled(world);
      expect(sent.filter((call) => call === "POST /publications/4321/files")).toHaveLength(1);
      let report = await row(world.t, key);
      expect(report.registrations?.docid).toMatchObject({ state: "registered", fileHandle: "20.500.14351/c0ffee" });
      expect(report).not.toHaveProperty("registrationError");

      // Registered again, as a correction does: DOCiD is known to hold it, so nothing is asked or sent.
      sent.length = 0;
      await world.t.run(async (ctx) => register(ctx, (await ctx.db.get("reports", reportId))!));
      await settled(world);
      expect(sent).toContain("PUT /publications/update-publication/4321");
      expect(sent.filter((call) => call.includes("/files") || call.includes("get-publication-for-edit"))).toEqual([]);

      // A try whose answer was lost: DOCiD's record already has the file, which is found and kept, not sent again.
      sent.length = 0;
      await world.t.run(async (ctx) => {
        const now = (await ctx.db.get("reports", reportId))!;
        await ctx.db.patch("reports", reportId, { registrations: { docid: { ...now.registrations!.docid!, fileHandle: undefined } } });
        await register(ctx, (await ctx.db.get("reports", reportId))!);
      });
      await settled(world);
      expect(sent).toContain("GET /publications/get-publication-for-edit/4321");
      expect(sent).not.toContain("POST /publications/4321/files");
      expect((await row(world.t, key)).registrations?.docid).toMatchObject({ state: "registered", fileHandle: "20.500.14351/c0ffee" });

      // A PDF over DOCiD's 25 MB: the registration is done without it, and says why.
      sent.length = 0;
      held.length = 0;
      await world.t.run(async (ctx) => {
        const now = (await ctx.db.get("reports", reportId))!;
        const big = await ctx.storage.store(new Blob([new Uint8Array(26 * 1024 * 1024)], { type: "application/pdf" }));
        await ctx.db.patch("reports", reportId, { pdf: { ...now.pdf!, file: big }, registrations: { docid: { ...now.registrations!.docid!, fileHandle: undefined } } });
        await register(ctx, (await ctx.db.get("reports", reportId))!);
      });
      await settled(world);
      expect(sent).not.toContain("POST /publications/4321/files");
      report = await row(world.t, key);
      expect(report.registrations?.docid).toMatchObject({ state: "registered" });
      expect(report.registrations?.docid).not.toHaveProperty("fileHandle");
      expect(report.registrationError).toContain("25 MB");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sends a PDF that replaced the report's to Zenodo under the same record and in place of DOCiD's file, once each (#1696)", async () => {
    const KEY = "11".repeat(32);
    vi.stubEnv("ENCRYPTION_KEY", KEY);
    stubUploads();
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      if (String((url as unknown as Request).url ?? url).startsWith(R2_TEST)) return new Response(new Blob(["%PDF-1.7 the corrected report"], { type: "application/pdf" }));
      const path = new URL(url).pathname.replace("/api/v1", "");
      sent.push(`${init.method ?? "GET"} ${path}`);
      const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      // Zenodo, after its file update: the record as it now shows it.
      if (path === "/api/records/638432") return answer({ access: { files: "public" } });
      if (path === "/auth/login") return answer({ user_id: 203, token: "jwt", refresh_token: "refresh" });
      if (path === "/publications/get-list-publication-types") return answer([{ id: 18, publication_type_name: "Report" }]);
      if (path.startsWith("/publications/get-list-")) return answer([]);
      if (path === "/publications/get-publication-for-edit/4321") return answer({ id: 4321, publications_files: [{ id: 77, file_name: "3fa85f6457b2_R100001.pdf", handle_identifier: "20.500.14351/c0ffee" }] });
      if (path === "/publications/4321/files/77/replace") return answer({ message: "File replaced" });
      if (path === "/publications/update-publication/4321") return answer({ message: "Publication updated" });
      return answer({ results: [] });
    });
    const files = vi.spyOn(ZenodoApiClient.prototype, "updateRecordFiles").mockResolvedValue({ latestRecordId: "638432", parentId: "638431", publishedAt: new Date("2026-11-20T10:00:00Z"), versionDoi: "10.5072/zenodo.638432", links: {} });
    // A file update leaves Zenodo's details as they were: they are sent after it.
    const metadata = vi.spyOn(ZenodoApiClient.prototype, "updateRecordMetadata").mockResolvedValue({ latestRecordId: "638432", parentId: "638431", publishedAt: new Date("2026-11-20T10:00:00Z"), links: {} });
    try {
      const world = await setup();
      const { key, reportId } = await live(world);
      await settled(world);
      // Only the registration asked for now: running every timer would jump past its 12-minute hold while it runs and start more.
      const registerNow = async () => {
        await world.t.run(async (ctx) => register(ctx, (await ctx.db.get("reports", reportId))!));
        vi.runOnlyPendingTimers();
        await world.t.finishInProgressScheduledFunctions();
      };
      await world.t.run(async (ctx) => {
        const settings = (await ctx.db.query("reportSettings").first())!;
        await ctx.db.patch("reportSettings", settings._id, {
          publication: { ...settings.publication, zenodo: { ...settings.publication.zenodo, mode: "sandbox" }, docid: { mode: "custom", email: "docid@test.local", options: { resourceTypes: [], publicationTypes: [], funderTypes: [] } } },
          encryptedCredentials: encrypt(JSON.stringify({ zenodoToken: "zen", docidPassword: "secret" }), KEY),
        });
        const report = (await ctx.db.get("reports", reportId))!;
        // Archived and deposited before, and a new PDF since, which both are still to be sent.
        await ctx.db.patch("reports", reportId, {
          accountsId: undefined,
          registration: { ...report.registration, crossref: false, zenodo: true, docid: true },
          deposit: "none",
          zenodoRecordId: "638432",
          zenodoHost: "sandbox.zenodo.org",
          registrations: { docid: { state: "registered", handle: "20.500.14351/9f2c1e", sandbox: false, publicationId: 4321, fileHandle: "20.500.14351/c0ffee" } },
          filePending: { at: (await ctx.db.get("reports", reportId))!.pdf!.at, zenodo: true, docid: true },
        });
      });
      await registerNow();
      expect(files).toHaveBeenCalledOnce();
      expect(metadata).toHaveBeenCalledOnce();
      expect(files.mock.invocationCallOrder[0]).toBeLessThan(metadata.mock.invocationCallOrder[0]!);
      expect(new TextDecoder().decode((files.mock.calls[0]![0].files[0] as { bytes: Uint8Array }).bytes)).toBe("%PDF-1.7 the corrected report");
      expect(files.mock.calls[0]![0]).toMatchObject({ latestRecordId: "638432", files: [{ filename: `${key}.pdf` }] });
      expect(sent).toContain("POST /publications/4321/files/77/replace");
      let report = await row(world.t, key);
      expect(report).not.toHaveProperty("filePending");
      expect(report).not.toHaveProperty("registrationError");
      expect(report.zenodoPublishedAt).toBe(new Date("2026-11-20T10:00:00Z").getTime());
      // Registered again, as the next correction does: the details only, the file isn't sent again.
      sent.length = 0;
      await registerNow();
      expect(files).toHaveBeenCalledOnce();
      expect(metadata).toHaveBeenCalledTimes(2);
      expect(sent.filter((call) => call.includes("/files"))).toEqual([]);
      report = await row(world.t, key);
      expect(report).not.toHaveProperty("registrationError");
      // Word that a PDF since replaced was sent leaves the newer one still to send.
      await world.t.run((ctx) => ctx.db.patch("reports", reportId, { filePending: { at: 2, zenodo: true } }));
      await world.t.mutation(internal.reports.registration.noted, { reportId, rev: await revOf(world, reportId), fileSent: { to: "zenodo", at: 1 } });
      expect((await row(world.t, key)).filePending).toEqual({ at: 2, zenodo: true });
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("keeps its uploaded supplements in a Zenodo record of their own, streamed, changed in place for 30 days and in a new version after (#1697)", async () => {
    const KEY = "11".repeat(32);
    vi.stubEnv("ENCRYPTION_KEY", KEY);
    stubUploads();
    vi.stubGlobal("fetch", async (url: string) => {
      if (String((url as unknown as Request).url ?? url).startsWith(R2_TEST)) return new Response("school,tank\n1,1\n");
      // Zenodo, after its update of the report's record: who may get its file.
      return new Response(JSON.stringify({ access: { files: "public" } }), { headers: { "Content-Type": "application/json" } });
    });
    const at = new Date("2026-12-02T10:00:00Z");
    // The 30 days Zenodo lets files change for are counted from here, whatever day the test runs on.
    vi.setSystemTime(at);
    const archived = { latestRecordId: "700001", parentId: "700000", publishedAt: at, versionDoi: "10.5072/zenodo.700001", conceptDoi: "10.5072/zenodo.700000", links: {} };
    const sent: Array<{ key: string; filename: string; size?: number; body: string }> = [];
    const created = vi.spyOn(ZenodoApiClient.prototype, "prepareCreateRecord").mockImplementation(async (input) => {
      await input.onPreparedDraft?.({ api: "legacy_deposition", depositionId: "d-1", draftRecordId: "700001" } as never);
      for (const file of input.files) sent.push({ key: file.key, filename: file.filename, size: "size" in file ? file.size : undefined, body: "open" in file ? await new Response(await file.open()).text() : "" });
      return { api: "legacy_deposition", depositionId: "d-1", draftRecordId: "700001" } as never;
    });
    vi.spyOn(ZenodoApiClient.prototype, "publishDraft").mockResolvedValue(archived);
    const metadata = vi.spyOn(ZenodoApiClient.prototype, "updateRecordMetadata").mockImplementation(async (input) => (input.latestRecordId === "638432" ? { latestRecordId: "638432", parentId: "638431", publishedAt: at, links: {} } : { ...archived, latestRecordId: input.latestRecordId }));
    const files = vi.spyOn(ZenodoApiClient.prototype, "updateRecordFiles").mockResolvedValue(archived);
    const version = vi.spyOn(ZenodoApiClient.prototype, "createNewVersion").mockResolvedValue({ ...archived, latestRecordId: "700002", versionDoi: "10.5072/zenodo.700002" });
    try {
      const world = await setup();
      const { key, reportId } = await live(world);
      await settled(world);
      const registerNow = async () => {
        await world.t.run(async (ctx) => register(ctx, (await ctx.db.get("reports", reportId))!));
        vi.runOnlyPendingTimers();
        await world.t.finishInProgressScheduledFunctions();
      };
      const withSupplement = (fileName: string) =>
        world.t.run(async (ctx) => {
          const file = await ctx.db.insert("storedFiles", { key: `kept/test/${fileName}`, name: fileName, contentType: "text/csv", bytes: 16, purpose: "report-supplement", state: "kept", keptAt: Date.now(), heldBy: `report:${reportId}` });
          const details = (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!;
          await ctx.db.patch("reportDetails", details._id, { metadata: { ...details.metadata!, supplements: [{ id: "s1", title: "Survey data", description: "Household survey", file: { id: file, name: fileName, bytes: 16, type: "text/csv" } }] } });
        });
      await world.t.run(async (ctx) => {
        const settings = (await ctx.db.query("reportSettings").first())!;
        await ctx.db.patch("reportSettings", settings._id, { publication: { ...settings.publication, zenodo: { ...settings.publication.zenodo, mode: "sandbox" } }, encryptedCredentials: encrypt(JSON.stringify({ zenodoToken: "zen" }), KEY) });
        const report = (await ctx.db.get("reports", reportId))!;
        await ctx.db.patch("reports", reportId, { accountsId: undefined, registration: { ...report.registration, crossref: false, zenodo: true }, deposit: "none", zenodoRecordId: "638432", zenodoHost: "sandbox.zenodo.org" });
      });
      await withSupplement("survey.csv");
      await registerNow();
      // Its own record, its file streamed from R2, and the report's record pointing at it by the DOI that stays across versions.
      expect(sent).toEqual([{ key: "s1", filename: "survey.csv", size: 16, body: "school,tank\n1,1\n" }]);
      expect(created.mock.calls[0]![0]).toMatchObject({ doiPolicy: "dual", metadata: { itemType: "Dataset", relations: [{ type: "isSupplementTo", identifier: (await row(world.t, key)).doi }] } });
      expect((await row(world.t, key)).supplementArchive).toMatchObject({ recordId: "700001", conceptDoi: "10.5072/zenodo.700000", publishedAt: at.getTime() });
      expect(metadata.mock.calls.find(([input]) => input.latestRecordId === "638432")![0].metadata.relations).toContainEqual({ type: "isSupplementedBy", identifierType: "doi", identifier: "10.5072/zenodo.700000", description: "Supplementary material" });
      // Sent again unchanged: nothing more goes to its supplements' record.
      metadata.mockClear();
      await registerNow();
      expect(metadata.mock.calls.map(([input]) => input.latestRecordId)).toEqual(["638432"]);
      expect(created).toHaveBeenCalledOnce();
      // Another file within 30 days: the record's files change in place. After 30 days: a new version holds it.
      await withSupplement("survey-v2.csv");
      await registerNow();
      expect(files).toHaveBeenCalledOnce();
      expect(version).not.toHaveBeenCalled();
      vi.setSystemTime(new Date(at.getTime() + 31 * 24 * 60 * 60 * 1000));
      version.mockRejectedValueOnce(new ZenodoPublishedLookupError("700002", new Error("lookup unavailable")));
      await withSupplement("survey-v3.csv");
      await registerNow();
      expect(version).toHaveBeenCalledOnce();
      expect((await row(world.t, key)).supplementArchive).toMatchObject({ recordId: "700002" });
      // A correction supersedes the failed lookup. Its edit must use the new version, not publish another.
      expect((await row(world.t, key)).zenodoVerification).toMatchObject({ part: "supplements", recordId: "700002" });
      metadata.mockClear();
      await registerNow();
      expect(version).toHaveBeenCalledOnce();
      expect(metadata.mock.calls.map(([input]) => input.latestRecordId)).toEqual(["700002", "638432"]);
      // Withdrawn, its supplements are held back from everyone on Zenodo too.
      await world.t.run((ctx) => ctx.db.patch("reports", reportId, { withdrawnAt: Date.now() }));
      metadata.mockClear();
      await registerNow();
      expect(metadata.mock.calls.find(([input]) => input.latestRecordId === "700002")![0].metadata).toMatchObject({ fileAccess: { restricted: true } });
      expect(await row(world.t, key)).not.toHaveProperty("registrationError");
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("gives DOCiD each uploaded supplement as a file of its record where there is no Zenodo, and takes a removed one off (#1698)", async () => {
    const KEY = "11".repeat(32);
    vi.stubEnv("ENCRYPTION_KEY", KEY);
    stubUploads();
    const sent: string[] = [];
    const forms: FormData[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      if (String((url as unknown as Request).url ?? url).startsWith(R2_TEST)) return new Response("school,tank\n1,1\n");
      const path = new URL(url).pathname.replace("/api/v1", "");
      sent.push(`${init.method ?? "GET"} ${path}`);
      const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (path === "/auth/login") return answer({ user_id: 203, token: "jwt", refresh_token: "refresh" });
      if (path === "/publications/get-list-publication-types") return answer([{ id: 18, publication_type_name: "Report" }, { id: 5, publication_type_name: "Monograph" }]);
      if (path.startsWith("/publications/get-list-")) return answer([]);
      if (path === "/publications/get-publication-for-edit/4321") return answer({ id: 4321, publications_files: [] });
      if (path === "/publications/4321/files" && init.method === "POST") {
        forms.push(init.body as FormData);
        return answer({ message: "File added", id: 88, handle: "20.500.14351/5u99" }, 201);
      }
      if (path === "/publications/4321/files/88") return answer({ message: "File deleted" });
      return answer({ message: "ok" });
    });
    try {
      const world = await setup();
      const { reportId } = await live(world);
      await settled(world);
      const registerNow = async () => {
        await world.t.run(async (ctx) => register(ctx, (await ctx.db.get("reports", reportId))!));
        vi.runOnlyPendingTimers();
        await world.t.finishInProgressScheduledFunctions();
      };
      const supplementsAre = (supplements: unknown[]) =>
        world.t.run(async (ctx) => {
          const details = (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!;
          await ctx.db.patch("reportDetails", details._id, { metadata: { ...details.metadata!, supplements: supplements as never } });
        });
      const file = await world.t.run(async (ctx) => ctx.db.insert("storedFiles", { key: "kept/test/survey.csv", name: "survey.csv", contentType: "text/csv", bytes: 16, purpose: "report-supplement", state: "kept", keptAt: Date.now(), heldBy: `report:${reportId}` }));
      await world.t.run(async (ctx) => {
        const settings = (await ctx.db.query("reportSettings").first())!;
        await ctx.db.patch("reportSettings", settings._id, { publication: { ...settings.publication, docid: { mode: "custom", email: "docid@test.local", options: { resourceTypes: [], publicationTypes: [], funderTypes: [] } } }, encryptedCredentials: encrypt(JSON.stringify({ docidPassword: "secret" }), KEY) });
        const report = (await ctx.db.get("reports", reportId))!;
        await ctx.db.patch("reports", reportId, { accountsId: undefined, registration: { ...report.registration, crossref: false, zenodo: false, docid: true }, deposit: "none", archive: "none", registrations: { docid: { state: "registered", handle: "20.500.14351/9f2c1e", sandbox: false, publicationId: 4321, fileHandle: "20.500.14351/c0ffee" } } });
      });
      await supplementsAre([{ id: "s1", title: "Survey data", description: "Household survey", file: { id: file, name: "survey.csv", bytes: 16, type: "text/csv" } }]);
      await registerNow();
      expect(sent.filter((call) => call.includes("/files"))).toEqual(["POST /publications/4321/files"]);
      expect([forms[0]!.get("title"), forms[0]!.get("description"), (forms[0]!.get("file") as File).name]).toEqual(["Survey data", "Household survey", "s1_survey.csv"]);
      expect((await row(world.t, (await world.t.run((ctx) => ctx.db.get("reports", reportId)))!.key)).docidSupplements).toEqual([{ id: "s1", file, fileId: 88, handle: "20.500.14351/5u99", said: JSON.stringify(["Survey data", "Household survey"]) }]);
      // Sent again, it isn't added twice; taken off the report, it is taken off DOCiD's record.
      sent.length = 0;
      await registerNow();
      expect(sent.filter((call) => call.includes("/files"))).toEqual([]);
      // Its title corrected: DOCiD's file says so, under the same Handle.
      await supplementsAre([{ id: "s1", title: "Household survey data", description: "Household survey", file: { id: file, name: "survey.csv", bytes: 16, type: "text/csv" } }]);
      await registerNow();
      expect(sent.filter((call) => call.includes("/files"))).toEqual(["PUT /publications/4321/files/88"]);
      await supplementsAre([{ id: "s1", title: "Survey data", description: "Household survey", file: { id: file, name: "survey.csv", bytes: 16, type: "text/csv" }, removedAt: 1 }]);
      await registerNow();
      expect(sent).toContain("DELETE /publications/4321/files/88");
      expect((await world.t.run((ctx) => ctx.db.get("reports", reportId)))!.docidSupplements).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("goes to its registrars again when it is withdrawn and when it is reinstated", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await settled(world);
    const decide = async (decision: "withdraw" | "reinstate") => world.reviewer.mutation(api.reports.review.decide, { key, decision, seenPdfAt: (await row(world.t, key)).pdf!.at });
    for (const decision of ["withdraw", "reinstate"] as const) {
      await world.t.run((ctx) => ctx.db.patch("reports", reportId, { deposit: "deposited", registrationError: undefined }));
      await decide(decision);
      expect(await row(world.t, key)).toMatchObject({ deposit: "queued" });
      await settled(world);
    }
  });
});
