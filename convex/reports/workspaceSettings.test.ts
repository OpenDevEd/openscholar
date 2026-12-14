// A workspace's own publishing settings (Settings > Admin > Workspace publishing): which sections its reports take
// from it and which from the series, what a report keeps of them when it is signed, and how its DOIs are numbered.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { Section } from "../../lib/reports/settings";
import { actorFor } from "../workspaces/actor";
import { purgeWorkspace } from "../workspaces/purge";
import { atDetails, checked, details, live, passed, read, refused, row, setup, sign, type World } from "./reports.test-support";

// On fake timers throughout: these tests attach PDFs, activate reports and sign where DOIs are numbered, which book
// readings, emails and reservations. On real timers that work fires after the file has ended, in a worker the next
// files share, and fails them.
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Makes sections of the lab's its own, or with `follows` puts them back on the series'. */
const switchTo = (world: World, sections: Section[], follows = false) => world.reviewer.mutation(api.reports.settings.follow, { workspace: world.lab, sections, follows });
const settingsOf = (world: World, workspace?: Id<"workspaces">) => world.reviewer.query(api.reports.settings.admin, workspace ? { workspace } : {});
const labSeries = (world: World, series: { name?: string; publisher?: string; namespace?: string; bylineOff?: boolean; numbering?: "key" | "numbered" }) => world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, series });

describe("a workspace's own publishing settings", () => {
  it("start as the series', leave the series' alone, and come back as they were left after following it again", async () => {
    const world = await setup();
    await switchTo(world, ["prices"]);
    expect(await settingsOf(world, world.lab)).toMatchObject({ own: ["prices"], prices: { standard: 10 } });
    await world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, prices: { standard: 25 } });
    await world.reviewer.mutation(api.reports.settings.update, { prices: { standard: 12 } });
    expect((await settingsOf(world, world.lab)).prices.standard).toBe(25);
    expect((await settingsOf(world)).prices.standard).toBe(12);
    // Following the series shows the series', and its own are kept for the next switch.
    await switchTo(world, ["prices"], true);
    expect(await settingsOf(world, world.lab)).toMatchObject({ own: [], prices: { standard: 12 } });
    await switchTo(world, ["prices"]);
    expect((await settingsOf(world, world.lab)).prices.standard).toBe(25);
  });

  it("change only while the section is the workspace's own, and only for Openscholar's admins", async () => {
    const world = await setup();
    await expect(world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, humanReview: true })).rejects.toMatchObject(refused("CONFLICT"));
    await switchTo(world, ["publishing"]);
    await switchTo(world, ["publishing"], true);
    await expect(world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, humanReview: true })).rejects.toMatchObject(refused("CONFLICT"));
    // The workspace's own admin is not Openscholar's.
    await expect(world.orgAdmin.mutation(api.reports.settings.follow, { workspace: world.lab, sections: ["prices"], follows: false })).rejects.toMatchObject(refused("FORBIDDEN"));
    await expect(world.orgAdmin.query(api.reports.settings.admin, { workspace: world.lab })).rejects.toMatchObject(refused("FORBIDDEN"));
  });

  it("price its reports, where its prices are its own", async () => {
    const world = await setup();
    await switchTo(world, ["prices"]);
    await world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, prices: { standard: 25 } });
    const { key } = await checked(world, [passed("byline")], world.author, world.lab);
    const actor = await world.t.run(async (ctx) => actorFor(ctx, (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", "orgadmin")).unique())!, world.lab));
    const begin = (price: number) => world.t.mutation(internal.reports.activation.begin, { actor, key, payWith: "balance", price });
    await expect(begin(10)).rejects.toMatchObject({ data: expect.objectContaining({ code: "CONFLICT", reason: "changed" }) });
    expect(await begin(25)).toBeTruthy();
    // Its agreement has its fee section, as signed at a price. One signed once its workspace asks nothing leaves it out.
    const signed = async (report: string) => (await world.author.query(api.reports.flow.agreement, { workspaceId: world.lab, key: report }))!.feeOff;
    expect(await signed(key)).toBe(false);
    await world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, prices: { standard: 0 } });
    const free = await sign(world.author, world.lab);
    expect(await signed(free)).toBe(true);
    // The first keeps its own, whatever its workspace asks now.
    expect(await signed(key)).toBe(false);
    // And one signed for nothing stays so when a price comes back: its agreement has no fee section to charge it under.
    await world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, prices: { standard: 25 } });
    const priceOf = async (report: string) => (await world.orgAdmin.query(api.reports.activation.terms, { workspaceId: world.lab, key: report }))!.price;
    expect([await priceOf(free), await priceOf(key)]).toEqual([0, 25]);
  });

  it("give their checks and their agreement versions no other wording has, the series' included", async () => {
    const world = await setup();
    await switchTo(world, ["agreement"]);
    expect((await settingsOf(world, world.lab)).agreement.version).toBe(1);
    await world.reviewer.mutation(api.reports.settings.setAgreement, { workspace: world.lab, text: "The lab's own terms." });
    await world.reviewer.mutation(api.reports.settings.setAgreement, { text: "The series' new terms." });
    expect((await settingsOf(world, world.lab)).agreement).toMatchObject({ version: 2, text: "The lab's own terms." });
    expect((await settingsOf(world)).agreement).toMatchObject({ version: 3, text: "The series' new terms." });
    // A report is signed under the version its workspace is on, and reads that wording afterwards.
    const key = await world.author.mutation(api.reports.flow.sign, { workspaceId: world.lab, name: "Ada Author", onBehalfOfAll: true, version: 2, licence: "CC BY 4.0" });
    expect(await world.author.query(api.reports.flow.agreement, { workspaceId: world.lab, key })).toMatchObject({ version: 2, text: "The lab's own terms." });
    await expect(world.author.mutation(api.reports.flow.sign, { workspaceId: world.own, name: "Ada Author", onBehalfOfAll: true, version: 2, licence: "CC BY 4.0" })).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("are what the Publish page reads in that workspace, and the series' for anyone outside it", async () => {
    const world = await setup();
    await switchTo(world, ["publishing"]);
    await world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, enabled: false });
    expect(await world.author.query(api.reports.settings.open, { workspaceId: world.lab })).toBe(false);
    expect(await world.author.query(api.reports.settings.open, { workspaceId: world.own })).toBe(true);
    expect(await world.stranger.query(api.reports.settings.open, { workspaceId: world.lab })).toBe(true);
    await expect(sign(world.author, world.lab)).rejects.toMatchObject(refused("FEATURE_DISABLED"));
  });
});

describe("a report signed in a workspace with its own series", () => {
  it("keeps that series' name, publisher and namespace, and one signed elsewhere the series'", async () => {
    const world = await setup();
    await switchTo(world, ["series"]);
    // A series with no name can't be named in the byline.
    await expect(labSeries(world, { name: "" })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await labSeries(world, { bylineOff: true });
    await labSeries(world, { name: "", publisher: "FCDO", namespace: "Evidence-Fund" });
    await expect(labSeries(world, { namespace: "-bad-" })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    const theirs = await sign(world.author, world.lab);
    expect(await row(world.t, theirs)).toMatchObject({ seriesName: "", publisher: "FCDO", bylineOff: true, ownSeries: true, doi: `10.53832/evidence-fund.${theirs.toLowerCase()}` });
    const mine = await sign(world.author, world.own);
    const kept = await row(world.t, mine);
    expect(kept).toMatchObject({ seriesName: "Openscholar Reports", publisher: "Openscholar", doi: `10.53832/openscholar-r.${mine.toLowerCase()}` });
    expect(kept.bylineOff).toBeUndefined();
    expect(kept.ownSeries).toBeUndefined();
    // Renaming the series afterwards names only reports signed after.
    await labSeries(world, { publisher: "Another publisher" });
    expect(await world.author.query(api.reports.flow.agreement, { workspaceId: world.lab, key: theirs })).toMatchObject({ series: "", publisher: "FCDO", bylineOff: true });
    // Its workspace's list and its own page name the series it was signed in too, not the one the workspace has now.
    expect((await world.author.query(api.reports.flow.page, { workspaceId: world.lab, page: 1 })).rows[0]).toMatchObject({ key: theirs, series: { name: "", publisher: "FCDO" } });
    // So does a reviewer's dialog: what the report goes out under.
    expect(await world.reviewer.query(api.reports.review.get, { key: theirs })).toMatchObject({ series: { name: "", publisher: "FCDO" } });
  });

  it("has no byline looked for in its PDF, by its reading or by its checks, where none is asked for", async () => {
    const world = await setup();
    await switchTo(world, ["series"]);
    await labSeries(world, { bylineOff: true });
    const ran = async (workspaceId: Id<"workspaces">) => {
      const { key, reportId, pdfAt } = await atDetails(world, world.author, workspaceId);
      await world.t.run((ctx) => ctx.db.patch("reports", reportId, { step: "upload" }));
      const reading = await world.t.query(internal.reports.readingState.begin, { reportId, at: pdfAt });
      await world.t.run((ctx) => ctx.db.patch("reports", reportId, { step: "details" }));
      // What the Publish page lists before the run starts: the checks a run of this report would run.
      const listed = (await read(world.author, workspaceId, key)).checks.map((check) => check.id);
      const run = await world.author.mutation(internal.reports.checkRuns.start, { workspaceId, key, metadata: details(), runId: "run-1", from: { pdfAt } });
      return { looksFor: reading?.byline, listed, checks: "checks" in run ? run.checks.map((check) => check.id) : [] };
    };
    const theirs = await ran(world.lab);
    expect(theirs.looksFor).toBeNull();
    expect(theirs.checks).not.toContain("byline");
    expect(theirs.checks).toContain("harm");
    const mine = await ran(world.own);
    expect(mine.looksFor).toEqual(expect.stringContaining("https://doi.org/"));
    expect(mine.checks).toContain("byline");
    // The Publish page lists the checks that will run, in each workspace.
    expect(theirs.listed).toEqual(theirs.checks);
    expect(mine.listed).toEqual(mine.checks);
  });
});

describe("a deleted workspace's publishing settings", () => {
  it("go with it, its registrar accounts too, but for the series its published reports are in", async () => {
    const world = await setup();
    await switchTo(world, ["series", "registration", "prices"]);
    await labSeries(world, { name: "Lab Papers" });
    await world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, series: { issn: "2049-3630" } });
    const { key } = await live(world, world.author, world.lab);
    expect(await world.t.run((ctx) => purgeWorkspace(ctx, world.lab))).toBe(true);
    const kept = await world.t.run((ctx) => ctx.db.query("workspaceReportSettings").withIndex("by_workspaceId", (q) => q.eq("workspaceId", world.lab)).unique());
    expect(kept).toMatchObject({ owns: false, series: { name: "Lab Papers", issn: "2049-3630" } });
    expect(kept?.registration).toBeUndefined();
    expect(kept?.prices).toBeUndefined();
    // Its published report still reads as that series'.
    expect(await world.t.query(api.reports.paper.get, { key })).toMatchObject({ state: "live", series: { name: "Lab Papers", issn: "2049-3630" } });
  });
});

describe("DOIs a workspace numbers itself", () => {
  /** Crossref's list of the prefix's DOIs, and doi.org's word on whether one is registered. */
  function registries(inCrossref: string[], registered: string[] = []) {
    vi.stubGlobal("fetch", async (url: string) => {
      if (String(url).startsWith("https://api.crossref.org/prefixes/")) return Response.json({ message: { items: inCrossref.map((DOI) => ({ DOI })) } });
      const doi = decodeURI(String(url).replace("https://doi.org/api/handles/", "").replace("?type=URL", ""));
      return Response.json({ responseCode: registered.includes(doi) ? 1 : 100 }, { status: registered.includes(doi) ? 200 : 404 });
    });
  }
  const under = "10.53832/evidence-fund";
  async function numbered() {
    const world = await setup();
    await switchTo(world, ["series"]);
    registries([`${under}.0146`, `${under}.0147`, "10.53832/edtechhub.1251"]);
    await labSeries(world, { namespace: "evidence-fund", numbering: "numbered" });
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    return world;
  }

  it("go on from the highest Crossref holds under the namespace, as wide, one number a report", async () => {
    const world = await numbered();
    // Read when the numbering was saved, so the settings page says where the next one starts.
    expect((await settingsOf(world, world.lab)).numbers).toEqual({ count: 2, next: "0148" });
    const first = await sign(world.author, world.lab);
    // Until Crossref has been read again, it waits for its DOI, and no PDF goes up without the line that names it.
    expect(await row(world.t, first)).toMatchObject({ doi: "", doiUnder: under });
    expect((await read(world.author, world.lab, first)).doiWaits).toEqual({});
    await expect(world.author.mutation(api.reports.flow.startUpload, { workspaceId: world.lab, key: first })).rejects.toMatchObject(refused("CONFLICT"));
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    const reserved = await row(world.t, first);
    expect(reserved.doi).toBe(`${under}.0148`);
    expect(reserved.doiUnder).toBeUndefined();
    expect(reserved.byline).toContain(`https://doi.org/${under}.0148`);
    // The next report gets the next number, though Crossref doesn't show the first one's yet.
    const second = await sign(world.orgAdmin, world.lab);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await row(world.t, second)).doi).toBe(`${under}.0149`);
  });

  it("skip a number doi.org already knows, which Crossref's list may not show yet", async () => {
    const world = await numbered();
    registries([`${under}.0147`], [`${under}.0148`, `${under}.0149`]);
    const key = await sign(world.author, world.lab);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await row(world.t, key)).doi).toBe(`${under}.0150`);
  });

  it("skip a number a report holds already, which its author typed in and doi.org won't know until it is live", async () => {
    const world = await numbered();
    const typed = await sign(world.orgAdmin, world.lab);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    // As ownDoi.ts leaves a report whose author chose the next number, printed on their PDF.
    await world.t.run(async (ctx) => {
      const report = (await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", typed)).unique())!;
      await ctx.db.patch("reports", report._id, { doi: `${under}.0149`, reservedDoi: report.doi });
    });
    const key = await sign(world.author, world.lab);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await row(world.t, key)).doi).toBe(`${under}.0150`);
  });

  it("keep saying why a number couldn't be reserved when DOCiD mints its DOCiD meanwhile", async () => {
    const world = await numbered();
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    const key = await sign(world.author, world.lab);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    const { _id: reportId } = await row(world.t, key);
    await world.t.mutation(internal.reports.registration.mintedAtSigning, { reportId, handle: "20.500.14351/abc", sandbox: true });
    expect((await read(world.author, world.lab, key)).doiWaits).toEqual({ refused: expect.stringContaining("503") });
  });

  it("say why on the report when Crossref can't be read, and reserve once it is asked again", async () => {
    const world = await numbered();
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    const key = await sign(world.author, world.lab);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await read(world.author, world.lab, key)).doiWaits).toEqual({ refused: expect.stringContaining("503") });
    registries([`${under}.0147`]);
    await world.author.mutation(api.reports.flow.mintAgain, { workspaceId: world.lab, key });
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await read(world.author, world.lab, key)).toMatchObject({ doi: `${under}.0148` });
  });
});

describe("the registrar accounts a report keeps", () => {
  const crossref = (prefix: string) => ({ mode: "sandbox" as const, prefix, suffixNamespace: "", depositorName: "d", email: "d@test.local", registrant: "r" });
  const zenodoIn = (mode: "off" | "sandbox") => ({ mode, license: "cc-by-4.0", defaultIdentifierPolicy: "mint-zenodo" as const });
  const zenodo = zenodoIn("off");
  /** Saves accounts as the action does once they are verified: prepared, then saved with what it was prepared on. */
  const save = async (world: World, prefix: string, { rotated, meanwhile, archives = "off" }: { /** New secrets for the same accounts, which the reports already signed keep. */ rotated?: string; /** What happens between preparing and saving. */ meanwhile?: () => Promise<unknown>; /** Zenodo's account, which every Crossref DOI's copy then goes to. */ archives?: "off" | "sandbox" } = {}) => {
    const prepared = await world.reviewer.query(internal.reports.publication.prepare, {});
    await meanwhile?.();
    return world.reviewer.mutation(internal.reports.publication.saveVerified, {
      settings: { zenodo: zenodoIn(archives), crossref: crossref(prefix) },
      encryptedCredentials: rotated ?? `secrets for ${prefix}`,
      customAccounts: { crossref: null, zenodoToken: false, crossrefLogin: false },
      encryptedCustomCredentials: "",
      expectedUpdatedAt: prepared.savedAt,
      expectedAccountsId: prepared.signedUnder?.id ?? null,
      ...(rotated && { signedUnder: { publication: { zenodo, crossref: crossref(prefix) }, encryptedCredentials: rotated } }),
    });
  };
  const accountsOf = async (world: World, key: string) => {
    const { accountsId } = await row(world.t, key);
    return world.t.run(async (ctx) => (await ctx.db.get("reportAccounts", accountsId!))!);
  };

  it("are the ones it was signed under, whatever accounts the series is given afterwards", async () => {
    const world = await setup();
    const before = await sign(world.author, world.own);
    // Another account: reports signed from now on are its, and the one signed before keeps the first.
    await save(world, "10.99999");
    const after = await sign(world.orgAdmin, world.lab);
    expect((await accountsOf(world, before)).publication.crossref.prefix).toBe("10.53832");
    expect(await accountsOf(world, after)).toMatchObject({ publication: { crossref: { prefix: "10.99999" } }, encryptedCredentials: "secrets for 10.99999" });
    expect((await row(world.t, after)).doi).toMatch(/^10\.99999\//);
  });

  it("take new secrets saved for the same accounts", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    await save(world, "10.53832", { rotated: "a token made again" });
    expect(await accountsOf(world, key)).toMatchObject({ encryptedCredentials: "a token made again" });
    // The next report is signed under the same accounts.
    expect((await row(world.t, await sign(world.orgAdmin, world.lab))).accountsId).toBe((await row(world.t, key)).accountsId);
  });

  it("stay with a reserved DOI when its author signs again after the series took other accounts", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    const first = await row(world.t, key);
    await save(world, "10.99999");
    // Signing again before doing anything with it gives the same report, its DOI and the accounts that DOI's prefix is under.
    expect(await sign(world.author, world.own)).toBe(key);
    expect(await row(world.t, key)).toMatchObject({ doi: first.doi, accountsId: first.accountsId });
  });

  it("uses the new accounts for a separate reservation without moving the earlier DOI", async () => {
    const world = await setup();
    const key = await sign(world.author, world.lab);
    const first = await row(world.t, key);
    await save(world, "10.99999", { archives: "sandbox" });
    const next = await world.author.mutation(api.reports.flow.sign, { workspaceId: world.lab, name: "Ada Author", onBehalfOfAll: true, version: 1, licence: "CC BY 4.0", newAfter: key });
    const again = await row(world.t, next);
    expect(await row(world.t, key)).toMatchObject({ doi: first.doi, accountsId: first.accountsId, registration: first.registration });
    expect(again.registration).toMatchObject({ crossref: true, zenodo: true });
    expect(again.doi).toBe(`10.99999/openscholar-r.${next.toLowerCase()}`);
    expect(again.accountsId).not.toBe(first.accountsId);
    expect((await accountsOf(world, next)).publication).toMatchObject({ crossref: { prefix: "10.99999" }, zenodo: { mode: "sandbox" } });
  });

  it("are saved again when the first report was signed under them while new secrets were being verified", async () => {
    const world = await setup();
    // Prepared before any report had kept the accounts, the save knows of none to give the new secrets to.
    await expect(save(world, "10.53832", { meanwhile: () => sign(world.author, world.own) })).rejects.toMatchObject(refused("CONFLICT"));
  });
});

describe("the reviewers' list", () => {
  it("holds each report for a reviewer by its own workspace's rule, and lists one workspace's on its own", async () => {
    const world = await setup();
    await switchTo(world, ["publishing"]);
    await world.reviewer.mutation(api.reports.settings.update, { workspace: world.lab, humanReview: true });
    const theirs = await checked(world, [passed("byline")], world.author, world.lab);
    const mine = await checked(world, [passed("byline")]);
    const all = await world.reviewer.query(api.reports.review.page, { page: 1 });
    expect(Object.fromEntries(all.rows.map((listed) => [listed.key, listed.stage]))).toEqual({ [theirs.key]: "review", [mine.key]: "ready" });
    expect(all.counts).toMatchObject({ all: 2, review: 1 });
    const lab = await world.reviewer.query(api.reports.review.page, { page: 1, workspace: world.lab });
    expect(lab.rows.map((listed) => listed.key)).toEqual([theirs.key]);
    expect(lab.counts).toMatchObject({ all: 1, review: 1 });
    // Its author's own page says the same.
    expect((await read(world.author, world.lab, theirs.key)).stage).toBe("review");
    expect((await read(world.author, world.own, mine.key)).stage).toBe("ready");
  });
});

describe("limits on new reports", () => {
  it("count a workspace's activations against its own limits, and the series' only for workspaces that follow them", async () => {
    const world = await setup();
    const day = { mode: "on" as const, opensAt: null, closesAt: null, timezone: "UTC", limits: [{ id: "day", count: 1, period: "day" as const, reset: "rolling" as const }] };
    await world.reviewer.mutation(api.reports.intake.save, day);
    await switchTo(world, ["intake"]);
    const theirs = await checked(world, [passed("byline")], world.author, world.lab);
    const mine = await checked(world, [passed("byline")]);
    const actorOf = (clerkId: string, workspaceId: Id<"workspaces">) => world.t.run(async (ctx) => actorFor(ctx, (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId)).unique())!, workspaceId));
    const begin = async (clerkId: string, workspaceId: Id<"workspaces">, key: string) => world.t.mutation(internal.reports.activation.begin, { actor: await actorOf(clerkId, workspaceId), key, payWith: "balance", price: 10 });
    // The lab's one place a day is its own: taking it leaves the series' place free.
    const taken = await begin("orgadmin", world.lab, theirs.key);
    expect(await world.t.run((ctx) => ctx.db.get("reportActivations", taken))).toMatchObject({ limits: world.lab });
    expect(await begin("author", world.own, mine.key)).toBeTruthy();
    // Its own place is then taken: its next report waits.
    await expect(sign(world.orgAdmin, world.lab)).rejects.toMatchObject({ data: expect.objectContaining({ code: "FEATURE_DISABLED", reason: "intake" }) });
  });
});

it("uses the workspace's own series when the signer updates an earlier agreement", async () => {
  const world = await setup();
  const { author, lab: workspaceId } = world;
  const key = await sign(author, workspaceId);
  await switchTo(world, ["series"]);
  await labSeries(world, { name: "Technical reports" });
  const before = await read(author, workspaceId, key);
  await author.mutation(api.reports.flow.sign, { workspaceId, licence: "CC BY-SA 4.0", name: "Ada", version: 1, onBehalfOfAll: true, revise: { key, updatedAt: before.updatedAt } });
  expect(await row(world.t, key)).toMatchObject({ ownSeries: true, seriesName: "Technical reports", doi: before.doi });
});

it("versions the research question once and keeps the old checks for live corrections", async () => {
  const { t } = await setup();
  const old = "Is this a research output, rather than an advertisement, a sales brochure or a page that mostly links to unrelated sites? Judge its title and abstract as well as its text: a title or abstract that advertises or sells something is not a research output's.";
  const original = await t.run(async (ctx) => {
    const site = (await ctx.db.query("reportSettings").first())!;
    const saved = (await ctx.db.query("reportCheckVersions").first())!;
    const checks = site.checks.map((check) => check.id === "research" ? { ...check, question: old } : check);
    await ctx.db.patch("reportSettings", site._id, { checks });
    await ctx.db.patch("reportCheckVersions", saved._id, { checks });
    return { version: site.checksVersion, checks };
  });
  const upgrade = (dryRun: boolean) => t.mutation(internal.reports.settings.upgradeResearch, { dryRun });
  const from = original.version;
  const to = from + 1;
  expect(await upgrade(true)).toEqual({ from, to });
  expect(await upgrade(false)).toEqual({ from, to });
  expect(await upgrade(false)).toEqual({ from: to, to });
  await t.run(async (ctx) => {
    const site = (await ctx.db.query("reportSettings").first())!;
    const version = (number: number) => ctx.db.query("reportCheckVersions").withIndex("by_version", (q) => q.eq("version", number)).unique();
    expect((await version(from))?.checks).toEqual(original.checks);
    expect(site.checksVersion).toBe(to);
    expect((await version(to))?.checks).toEqual(site.checks);
    expect(site.checks.find((check) => check.id === "research")?.question).toContain("technical contribution");
  });
});
