import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { Id } from "../_generated/dataModel";
import { DEFAULT_CHECKS } from "../../lib/reports/settings";
import { api, internal } from "../_generated/api";
import { stageOf, type Metadata } from "../../lib/reports/report";
import { startsLeft } from "./limits";
import { activate, live, atDetails, checked, details, passed, read, refused, row, setup, sign, uploaded, fileRow } from "./reports.test-support";
import { purgeWorkspace } from "../workspaces/purge";
import { ensureWorkspace } from "../workspaces/create";

describe("starting a report", () => {
  it("starts separately from a displayed reservation and rejects a replay without revising either licence", async () => {
    const { author, lab: workspaceId } = await setup();
    const fields = { workspaceId, name: "Ada", onBehalfOfAll: true, version: 1 };
    const key = await author.mutation(api.reports.flow.sign, { ...fields, licence: "CC BY-SA 4.0" });
    const first = await read(author, workspaceId, key);
    expect(await author.query(api.reports.flow.starts, { workspaceId, now: Date.now() })).toMatchObject({ lastLicence: "CC BY-SA 4.0", untouched: key });
    const next = { ...fields, licence: "CC BY 4.0" as const, newAfter: key };
    const other = await author.mutation(api.reports.flow.sign, next);
    expect((await read(author, workspaceId, other)).doi).not.toBe(first.doi);
    expect(await read(author, workspaceId, key)).toMatchObject({ licence: "CC BY-SA 4.0", signedAt: first.signedAt });
    await expect(author.mutation(api.reports.flow.sign, next)).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("lets the signer correct a licence without losing the PDF, DOI or metadata, and invalidates old checks", async () => {
    vi.useFakeTimers();
    onTestFinished(() => { vi.useRealTimers(); });
    const world = await setup();
    const { author, own: workspaceId } = world;
    const { key } = await checked(world, [passed("byline", false)]);
    const before = await read(author, workspaceId, key);
    const file = (await row(world.t, key)).pdf!.file;
    const change = { workspaceId, name: "Ada", onBehalfOfAll: true, version: 1, licence: "CC BY-SA 4.0" as const, revise: { key, updatedAt: before.updatedAt } };
    expect(await author.mutation(api.reports.flow.sign, change)).toBe(key);
    expect(await row(world.t, key)).toMatchObject({ status: "draft", step: "upload", doi: before.doi, pdf: { file } });
    const after = await read(author, workspaceId, key);
    expect(after).toMatchObject({ licence: change.licence, asked: false, metadata: { title: before.metadata!.title, licence: change.licence } });
    expect(after.byline).toContain(change.licence);
    expect(after.results).toBeUndefined();
    await expect(author.mutation(api.reports.flow.sign, change)).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("does not let a workspace administrator sign for another author or a signer change a live agreement", async () => {
    vi.useFakeTimers();
    onTestFinished(() => { vi.useRealTimers(); });
    const world = await setup();
    const { author, lab: workspaceId } = world;
    const key = await sign(author, workspaceId);
    const before = await read(author, workspaceId, key);
    const args = { workspaceId, name: "Ada", onBehalfOfAll: true, version: 1, licence: "CC BY-SA 4.0" as const, revise: { key, updatedAt: before.updatedAt } };
    await expect(world.orgAdmin.mutation(api.reports.flow.sign, args)).rejects.toMatchObject(refused("FORBIDDEN"));
    const published = await live(world);
    const current = await read(author, world.own, published.key);
    await expect(author.mutation(api.reports.flow.sign, { ...args, workspaceId: world.own, revise: { key: current.key, updatedAt: current.updatedAt } })).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("reserves a key and a DOI, and counts against the workspace's day", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    expect(key).toBe("R100001");
    expect(await read(world.author, world.own, key)).toMatchObject({ doi: "10.53832/openscholar-r.r100001", step: "doi", status: "draft", mine: true, signer: "Ada Author" });
    // Signing again before doing anything with it, as after a reload that lost the answer, gives the same report.
    expect(await sign(world.author, world.own)).toBe("R100001");
    expect(await world.author.query(api.reports.flow.starts, { workspaceId: world.own, now: Date.now() })).toMatchObject({ left: 0, untouched: "R100001" });
    // Once it has moved on, a person's own workspace starts no other that day; the organisation's count is its own.
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "upload" });
    await expect(sign(world.author, world.own)).rejects.toMatchObject(refused("FORBIDDEN"));
    expect(await sign(world.author, world.lab)).toBe("R100002");
  });

  it("is refused while publishing is off, for an agreement that changed, and without a name", async () => {
    const world = await setup();
    await expect(world.author.mutation(api.reports.flow.sign, { workspaceId: world.own, name: "Ada", onBehalfOfAll: false, version: 7, licence: "CC BY 4.0" })).rejects.toMatchObject(refused("CONFLICT"));
    await expect(world.author.mutation(api.reports.flow.sign, { workspaceId: world.own, name: "   ", onBehalfOfAll: false, version: 1, licence: "CC BY 4.0" })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await world.t.run(async (ctx) => ctx.db.patch("reportSettings", (await ctx.db.query("reportSettings").first())!._id, { enabled: false }));
    await expect(sign(world.author, world.own)).rejects.toMatchObject(refused("FEATURE_DISABLED"));
    // Nothing a refused signing asked for was kept or counted.
    expect(await world.t.run((ctx) => ctx.db.query("reports").take(5))).toHaveLength(0);
    expect(await world.t.run((ctx) => startsLeft(ctx, world.own, Date.now()))).toMatchObject({ left: 1 });
  });

  it("is refused while new reports are closed, though publishing is on, and starts once they open", async () => {
    // A Monday at noon, UTC, well inside the hours below whatever time the suite runs at.
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 30, 12) });
    onTestFinished(() => void vi.useRealTimers());
    const world = await setup();
    const intake = (patch: Partial<Parameters<typeof world.reviewer.mutation<typeof api.reports.intake.save>>[1]>) => world.reviewer.mutation(api.reports.intake.save, { mode: "on", opensAt: null, closesAt: null, timezone: "UTC", limits: [], ...patch });
    const closed = { data: expect.objectContaining({ code: "FEATURE_DISABLED", reason: "intake" }) };
    await intake({ mode: "off" });
    await expect(sign(world.author, world.own)).rejects.toMatchObject(closed);
    await intake({ mode: "dates", opensAt: Date.now() + 3_600_000 });
    await expect(sign(world.author, world.own)).rejects.toMatchObject(closed);
    expect(await world.t.run((ctx) => ctx.db.query("reports").take(5))).toHaveLength(0);
    // Between the dates, but not on a day its hours fall on.
    const today = new Date().getUTCDay();
    const allDay = { from: 0, to: 24 * 60 - 1 };
    await intake({ mode: "dates", opensAt: Date.now() - 1, closesAt: Date.now() + 3_600_000, hours: { ...allDay, days: [0, 1, 2, 3, 4, 5, 6].filter((day) => day !== today) } });
    await expect(sign(world.author, world.own)).rejects.toMatchObject(closed);
    await intake({ mode: "dates", opensAt: Date.now() - 1, closesAt: Date.now() + 3_600_000, hours: { ...allDay, days: [today] } });
    expect(await sign(world.author, world.own)).toBe("R100001");
  });

  it("counts a limit from when it was added, whatever the mode, dates or number change to, and afresh once removed", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 29, 9) });
    onTestFinished(() => void vi.useRealTimers());
    const world = await setup();
    const added = Date.now();
    const total = { id: "total", count: 1000, period: "window" as const, reset: "rolling" as const };
    const save = (patch: Partial<Parameters<typeof world.reviewer.mutation<typeof api.reports.intake.save>>[1]>) => world.reviewer.mutation(api.reports.intake.save, { mode: "on", opensAt: null, closesAt: null, timezone: "UTC", limits: [total], ...patch });
    const since = async () => (await world.t.run((ctx) => ctx.db.query("reportSettings").first()))!.intake!.limits.map((limit) => limit.since);
    await save({});
    expect(await since()).toEqual([added]);
    vi.setSystemTime(added + 3_600_000);
    // A request's own `since` is never taken.
    await save({ mode: "dates", opensAt: Date.now() + 86_400_000, limits: [{ ...total, count: 1200, since: 0 }] });
    await save({ mode: "off" });
    await save({ mode: "on" });
    expect(await since()).toEqual([added]);
    // Removed and added again, it starts again.
    await save({ limits: [] });
    await save({});
    expect(await since()).toEqual([Date.now()]);
  });

  it("keeps a discarded report's start used", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    await world.author.mutation(api.reports.flow.discard, { workspaceId: world.own, key });
    expect(await world.author.query(api.reports.flow.get, { workspaceId: world.own, key })).toBeNull();
    await expect(sign(world.author, world.own)).rejects.toMatchObject(refused("FORBIDDEN"));
  });
});

describe("how a report is paid for", () => {
  it("is chosen with its licence, stays with the report, and can change until it is live without moving the report", async () => {
    // On fake timers: what these steps schedule (the PDF's reading, registering, emails) never runs. This file
    // otherwise runs on real ones, where such work can fire after the file has ended and break the tests after it.
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const world = await setup();
    const key = await world.author.mutation(api.reports.flow.sign, { workspaceId: world.own, name: "Ada Author", onBehalfOfAll: true, version: 1, licence: "CC BY 4.0", payWith: "card", voucher: { code: " HALFOFF ", off: 0.5 } });
    expect(await read(world.author, world.own, key)).toMatchObject({ payWith: "card", voucher: { code: "HALFOFF", off: 0.5 } });
    // A form opened on the report tells it from a changed one by when it last changed: choosing leaves that alone.
    const { updatedAt } = await row(world.t, key);
    await world.author.mutation(api.reports.flow.choosePayment, { workspaceId: world.own, key, payWith: "balance", voucher: null });
    const chosen = await read(world.author, world.own, key);
    expect(chosen).toMatchObject({ payWith: "balance" });
    expect(chosen.voucher).toBeUndefined();
    expect((await row(world.t, key)).updatedAt).toBe(updatedAt);
    // Someone outside the workspace changes nothing, and neither does anyone once it is live.
    await expect(world.stranger.mutation(api.reports.flow.choosePayment, { workspaceId: world.own, key, payWith: "card" })).rejects.toThrow();
    const live = await checked(world, [passed("byline")], world.orgAdmin, world.lab);
    await activate(world, live.key, { as: "orgadmin", workspaceId: world.lab });
    await expect(world.orgAdmin.mutation(api.reports.flow.choosePayment, { workspaceId: world.lab, key: live.key, payWith: "card" })).rejects.toMatchObject(refused("CONFLICT"));
  });
});

describe("a report archived in its author's own Zenodo account", () => {
  it("is signed only while their account is connected and accepted, and goes there under its Crossref DOI", async () => {
    // On fake timers: what signing schedules never runs (see the next describe).
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const world = await setup();
    const signOwn = () => world.author.mutation(api.reports.flow.sign, { workspaceId: world.own, name: "Ada Author", onBehalfOfAll: true, version: 1, licence: "CC BY 4.0", archive: "own" });
    await expect(signOwn()).rejects.toMatchObject(refused("CONFLICT"));
    const authorId = await world.t.run(async (ctx) => (await ctx.db.query("users").collect()).find((user) => user.clerkId === "author")!._id);
    const connectionId = await world.t.run((ctx) => ctx.db.insert("zenodoConnections", { userId: authorId, encryptedTokens: "sealed", expiresAt: 0, connectedAt: 1, broken: true }));
    // One Zenodo no longer accepts is no account to archive in.
    await expect(signOwn()).rejects.toMatchObject(refused("CONFLICT"));
    await world.t.run((ctx) => ctx.db.patch("zenodoConnections", connectionId, { broken: undefined }));
    const key = await signOwn();
    // Archived even though Openscholar's own Zenodo is off here, and under the report's Crossref DOI.
    expect(await row(world.t, key)).toMatchObject({ archiveOwnerId: authorId, registration: { zenodo: true, policy: "reuse-crossref" } });

    // Two renewals of the same tokens at once: the one that saves second finds them changed and keeps nothing.
    const renew = (from: string, encryptedTokens: string) => world.t.mutation(internal.zenodo.connection.renewed, { userId: authorId, from, encryptedTokens, expiresAt: 2 });
    expect(await renew("sealed", "first")).toBe(true);
    expect(await renew("sealed", "second")).toBe(false);
    expect(await world.t.run((ctx) => ctx.db.get("zenodoConnections", connectionId))).toMatchObject({ encryptedTokens: "first" });

    // The same Zenodo account connected from another Openscholar account ends this one's: Zenodo keeps one sign-in of it.
    const otherId = await world.t.run(async (ctx) => (await ctx.db.query("users").collect()).find((user) => user.clerkId === "stranger")!._id);
    await world.t.run((ctx) => ctx.db.patch("zenodoConnections", connectionId, { zenodoUserId: "z1" }));
    await world.t.mutation(internal.zenodo.connection.keep, { userId: otherId, encryptedTokens: "theirs", expiresAt: 3, zenodoUserId: "z1" });
    expect(await world.t.run((ctx) => ctx.db.get("zenodoConnections", connectionId))).toMatchObject({ broken: true });
    await world.t.run((ctx) => ctx.db.patch("zenodoConnections", connectionId, { broken: undefined }));

    // Connected again, a withdrawn report whose archiving failed goes to Zenodo again; what Crossref holds stays as it is.
    const reportId = (await row(world.t, key))._id;
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { status: "live", withdrawnAt: 2, activatedAt: 1, deposit: "deposited", archive: "failed" }));
    await world.t.mutation(internal.zenodo.connection.resend, { userId: authorId, cursor: null });
    expect(await row(world.t, key)).toMatchObject({ deposit: "deposited", archive: "queued" });
  });
});

describe("an author's own licence", () => {
  it("is kept by name and address, and only with a name the page added to a PDF can print", async () => {
    // On fake timers: what these steps schedule (the PDF's reading, registering, emails) never runs. This file
    // otherwise runs on real ones, where such work can fire after the file has ended and break the tests after it.
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const world = await setup();
    const own = (name: string) => world.author.mutation(api.reports.flow.sign, { workspaceId: world.own, name: "Ada Author", onBehalfOfAll: true, version: 1, licence: { name, url: "https://example.org/licence", open: true } });
    // The byline carries the licence's name, and the added page writes the byline in Latin letters only.
    await expect(own("许可证")).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    const key = await own("Licence Ouverte – Etalab 2.0");
    expect(await read(world.author, world.own, key)).toMatchObject({ licence: { name: "Licence Ouverte – Etalab 2.0", url: "https://example.org/licence" } });
    expect((await row(world.t, key)).byline).toContain("Licence Ouverte – Etalab 2.0");
  });
});

describe("a report's details sent under another licence", () => {
  it("are checked, kept and printed under the licence it was signed with", async () => {
    // On fake timers: what these steps schedule (the PDF's reading, registering, emails) never runs. This file
    // otherwise runs on real ones, where such work can fire after the file has ended and break the tests after it.
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const world = await setup();
    const report = await atDetails(world);
    await world.t.run((ctx) => ctx.db.patch("reports", report.reportId, { licence: "CC BY-NC 4.0" }));
    // A form that says CC BY, as a changed or older page could send: the signed licence is the report's.
    const started = await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key: report.key, metadata: { ...details(), licence: "CC BY 4.0" }, runId: "run-licence", from: { pdfAt: report.pdfAt } });
    // What the run hands on is what the page added to the PDF is written with.
    expect(started).toMatchObject({ licence: "CC BY-NC 4.0" });
    const kept = await world.t.run(async (ctx) => (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", report.reportId)).unique())!.metadata);
    expect(kept?.licence).toBe("CC BY-NC 4.0");
  });
});

describe("reports that wait in a person's other workspaces", () => {
  it("tells an admin of the lab, from their own workspace, and the member who made it that it isn't live yet", async () => {
    const world = await setup();
    const labReport = await checked(world, [passed("byline"), passed("harm")], world.member, world.lab);
    const ownOf = (clerkId: string) => world.t.run(async (ctx) => ensureWorkspace(ctx, { kind: "personal", userId: (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId)).unique())!._id }));
    expect(await world.orgAdmin.query(api.reports.flow.waitingElsewhere, { workspaceId: await ownOf("orgadmin") })).toEqual({ ready: 1, workspaces: [{ name: "Learning Lab", slug: "lab", ready: 1, unfinished: 0 }] });
    // In the lab itself its own Publish says so, and a member activates nothing.
    expect(await world.orgAdmin.query(api.reports.flow.waitingElsewhere, { workspaceId: world.lab })).toEqual({ ready: 0, workspaces: [] });
    // A member activates nothing, but finds their own report from their own workspace, where they may have landed.
    expect(await world.member.query(api.reports.flow.waitingElsewhere, { workspaceId: await ownOf("member") })).toEqual({ ready: 0, workspaces: [{ name: "Learning Lab", slug: "lab", ready: 0, unfinished: 1, only: labReport.key }] });
    // A person's own ready report is said in the lab, where they are only a member.
    await checked(world, [passed("byline"), passed("harm")]);
    expect(await world.author.query(api.reports.flow.waitingElsewhere, { workspaceId: world.lab })).toEqual({ ready: 1, workspaces: [{ name: "", slug: null, ready: 1, unfinished: 0 }] });
  });
});

describe("a PDF read while its author went back", () => {
  it("leaves the report at its DOI, with the details read, and the upload a step away", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    const file = await uploaded(world, { bytes: 17 });
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file, name: "report.pdf" });
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "doi" });
    const { _id: reportId, pdf } = await row(world.t, key);
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdf!.at, pages: 12, metadata: details() });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "doi", pdf: { pages: 12 }, metadata: { title: details().title } });
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "details" });
  });
});

describe("who works on a workspace's report", () => {
  it("lets every member see it, and only its owner and the workspace's admins change it", async () => {
    const world = await setup();
    const key = await sign(world.author, world.lab);
    expect(await read(world.member, world.lab, key)).toMatchObject({ mine: false });
    expect(await read(world.orgAdmin, world.lab, key)).toMatchObject({ mine: true });
    expect((await world.member.query(api.reports.flow.page, { workspaceId: world.lab, page: 1 })).rows).toMatchObject([{ key, mine: false }]);
    await expect(world.member.mutation(api.reports.flow.discard, { workspaceId: world.lab, key })).rejects.toMatchObject(refused("FORBIDDEN"));
    await expect(world.member.mutation(api.reports.flow.startUpload, { workspaceId: world.lab, key })).rejects.toMatchObject(refused("FORBIDDEN"));
    await expect(world.member.mutation(internal.reports.checkRuns.start, { workspaceId: world.lab, key, metadata: details(), runId: "r", from: { pdfAt: 1 } })).rejects.toMatchObject(refused("FORBIDDEN"));
    await world.orgAdmin.mutation(api.reports.flow.discard, { workspaceId: world.lab, key });
  });

  it("shows it to nobody outside the workspace, and names its workspace to a member who asks from another", async () => {
    const world = await setup();
    const key = await sign(world.author, world.lab);
    await expect(world.stranger.query(api.reports.flow.get, { workspaceId: world.lab, key })).rejects.toMatchObject(refused("NOT_FOUND"));
    // Asked from the author's own workspace, the organisation's report is named, not shown.
    expect(await world.author.query(api.reports.flow.get, { workspaceId: world.own, key })).toEqual({ elsewhere: { name: "Learning Lab", slug: "lab" } });
    // A change sent to the wrong workspace is refused.
    await expect(world.author.mutation(api.reports.flow.discard, { workspaceId: world.own, key })).rejects.toMatchObject(refused("NOT_FOUND"));
  });
});

describe("a report's PDF", () => {
  it("takes only a PDF within its size, deleting anything else and saying why", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    const text = await uploaded(world, { bytes: 5 });
    expect(await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file: text, name: "notes.txt" })).toBe("Choose a PDF.");
    expect(await fileRow(world, text)).toBeNull();
    const empty = await uploaded(world, { bytes: 0 });
    expect(await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file: empty, name: "empty.pdf" })).toMatch(/empty/);
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "doi" });
  });

  it("is never a file that isn't this upload's, and such a file is left alone", async () => {
    const world = await setup();
    const first = await atDetails(world);
    const firstPdf = (await row(world.t, first.key)).pdf!.file;
    // The first report's PDF, named again for a report in another workspace with a name that would be refused.
    const other = await sign(world.author, world.lab);
    expect(await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.lab, key: other, file: firstPdf as Id<"storedFiles">, name: "not-a-pdf.txt" })).toMatch(/didn't arrive/);
    expect(await fileRow(world, firstPdf)).not.toBeNull();
    expect((await read(world.author, world.own, first.key)).pdf?.url).toEqual(expect.any(String));
    expect((await read(world.author, world.lab, other)).step).toBe("doi");
  });

  it("is given up when its report was discarded while it was on its way", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    const file = await uploaded(world, { bytes: 8 });
    await world.author.mutation(api.reports.flow.discard, { workspaceId: world.own, key });
    expect(await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file, name: "report.pdf" })).toMatch(/discarded/);
    expect(await fileRow(world, file)).toBeNull();
  });

  it("reads its details again from the PDF that replaced another, when its author asks, and only then", async () => {
    const world = await setup();
    const first = await atDetails(world);
    // Read from its first PDF, the details aren't kept from anything: there is nothing to read again.
    await expect(world.author.mutation(api.reports.flow.readAgain, { workspaceId: world.own, key: first.key })).rejects.toMatchObject(refused("CONFLICT"));
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key: first.key, step: "upload" });
    const file = await uploaded(world, { bytes: 23 });
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key: first.key, file, name: "right.pdf" });
    const at = (await row(world.t, first.key)).pdf!.at;
    await world.t.mutation(internal.reports.readingState.finish, { reportId: first.reportId, at, pages: 3 });
    expect(await read(world.author, world.own, first.key)).toMatchObject({ step: "details", pdf: { kept: true }, metadata: { title: "Shade trees and maize yields" } });
    // Asked for, the kept details go and the PDF is read as a first one is.
    await world.author.mutation(api.reports.flow.readAgain, { workspaceId: world.own, key: first.key });
    expect(await read(world.author, world.own, first.key)).toMatchObject({ step: "upload" });
    expect((await read(world.author, world.own, first.key)).metadata).toBeUndefined();
    const again_at = (await row(world.t, first.key)).pdf!.at;
    await world.t.mutation(internal.reports.readingState.finish, { reportId: first.reportId, at: again_at, pages: 3, metadata: details("The right file's title") });
    // A Details form left open on the kept details, in another tab, changes nothing when it saves.
    await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key: first.key, changes: details("Typed over the kept details"), pdfAt: at });
    const again = await read(world.author, world.own, first.key);
    expect(again).toMatchObject({ step: "details", metadata: { title: "The right file's title" } });
    expect(again.pdf?.kept).toBeUndefined();
  });

  it("has the byline's page added to a PDF that lacks the line, when its author asks, and moves on with the new file, keeping the one uploaded", async () => {
    const world = await setup();
    const { key, reportId } = await atDetails(world);
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "upload" });
    const file = await uploaded(world, { bytes: 16 });
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file, name: "no-line.pdf", bylineBy: "self" });
    // Nothing to add while the PDF hasn't been found lacking.
    await expect(world.author.mutation(api.reports.flow.addByline, { workspaceId: world.own, key })).rejects.toMatchObject(refused("CONFLICT"));
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: (await row(world.t, key)).pdf!.at, pages: 4, lacksByline: true });
    // A reason the page couldn't be added is kept only with a page asked for: this author said they add the line.
    expect((await row(world.t, key)).pdf!.bylineTrouble).toBeUndefined();
    await world.author.mutation(api.reports.flow.addByline, { workspaceId: world.own, key });
    const asked = (await row(world.t, key)).pdf!;
    expect(asked).toMatchObject({ file, bylineBy: "added" });
    expect((await world.t.query(internal.reports.readingState.begin, { reportId, at: asked.at }))?.added).toBe(true);
    // The reading adds the page: readers get the file with it, and the upload is kept as its original.
    const added = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.7 no line, and a page with it"])));
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: asked.at, pages: 5, withByline: { file: added, bytes: 36 } });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "details", pdf: { pages: 5, bytes: 36, bylineBy: "added" }, metadata: { title: "Shade trees and maize yields" } });
    expect((await row(world.t, key)).pdf!).toMatchObject({ file: added, stamped: true, original: file });
    expect(await fileRow(world, file)).not.toBeNull();
    // A reading again is given the original, the report's own pages, to read.
    expect((await world.t.query(internal.reports.readingState.begin, { reportId, at: asked.at }))?.original).toBe(file);
    // The checks write the page again with the details they read, from the original: that file takes the last one's place.
    const again = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.7 no line, and the page again"])));
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { run: { id: "run-1", at: Date.now() } }));
    await world.t.mutation(internal.reports.readingState.restamped, { reportId, runId: "run-1", at: asked.at, file: again, bytes: 37 });
    expect((await row(world.t, key)).pdf!).toMatchObject({ file: again, bytes: 37, stamped: true, original: file });
    expect(await fileRow(world, added)).toBeNull();
    expect(await fileRow(world, file)).not.toBeNull();
    // One written by a run that is no longer the report's is given up.
    const late = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.7 late"])));
    await world.t.mutation(internal.reports.readingState.restamped, { reportId, runId: "run-0", at: asked.at, file: late, bytes: 13 });
    expect((await row(world.t, key)).pdf!.file).toBe(again);
    expect(await fileRow(world, late)).toBeNull();
    // Details changed after the checks (corrections going live) have the page written again with them, from the original.
    const redo = (await world.t.query(internal.reports.readingState.pageToRedo, { reportId }))!;
    expect(redo).toMatchObject({ page: { file: again, original: file, at: asked.at }, details: { title: "Shade trees and maize yields" } });
    const redone = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.7 the page with the edit"])));
    await world.t.mutation(internal.reports.readingState.pageRedone, { reportId, at: asked.at, says: redo.says, file: redone, bytes: 31 });
    expect((await row(world.t, key)).pdf!).toMatchObject({ file: redone, bytes: 31, original: file });
    expect(await fileRow(world, again)).toBeNull();
    // A page made from details that changed again before it was stored is given up.
    const stale = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.7 stale"])));
    await world.t.run(async (ctx) => {
      const details = (await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique())!;
      await ctx.db.patch("reportDetails", details._id, { metadata: { ...details.metadata!, title: "Shade trees and maize yields, edited" } });
    });
    await world.t.mutation(internal.reports.readingState.pageRedone, { reportId, at: asked.at, says: redo.says, file: stale, bytes: 14 });
    expect((await row(world.t, key)).pdf!.file).toBe(redone);
    expect(await fileRow(world, stale)).toBeNull();
    // A new upload takes the place of both: the PDF with the page and its original.
    const replacing = await uploaded(world, { bytes: 21 });
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "upload" });
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file: replacing, name: "another.pdf", bylineBy: "added" });
    expect(await fileRow(world, again)).toBeNull();
    expect(await fileRow(world, file)).toBeNull();
    expect((await row(world.t, key)).pdf!.original).toBeUndefined();
    // Its page couldn't be added, as it is protected against changes: its author is told why.
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: (await row(world.t, key)).pdf!.at, pages: 2, lacksByline: true, bylineTrouble: "protected" });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "upload", pdf: { lacksByline: true, bylineTrouble: "protected", bylineBy: "added" } });
  });

  it("stays at the upload, saying so, when its PDF's text doesn't carry the byline, with the way on to its details", async () => {
    const world = await setup();
    // A first PDF, read, then replaced by one without the line: the reading is what finds it missing.
    const { key, reportId } = await atDetails(world);
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "upload" });
    const file = await uploaded(world, { bytes: 16 });
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file, name: "no-line.pdf" });
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: (await row(world.t, key)).pdf!.at, pages: 4, lacksByline: true });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "upload", pdf: { pages: 4, lacksByline: true }, metadata: { title: "Shade trees and maize yields" } });
    // The line is looked for only while the byline check is switched on: with it off, the reading is given none.
    const at = (await row(world.t, key)).pdf!.at;
    expect((await world.t.query(internal.reports.readingState.begin, { reportId, at }))?.byline).toBe((await row(world.t, key)).byline);
    await world.t.run(async (ctx) => {
      const settings = (await ctx.db.query("reportSettings").first())!;
      await ctx.db.patch("reportSettings", settings._id, { checks: (settings.checks ?? DEFAULT_CHECKS).map((check) => (check.id === "byline" ? { ...check, enabled: false } : check)) });
    });
    expect((await world.t.query(internal.reports.readingState.begin, { reportId, at }))?.byline).toBeNull();
    // Its details are read all the same, so its author can go on to them.
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "details" });
    expect((await read(world.author, world.own, key)).step).toBe("details");
  });

  it("keeps the details it has when its PDF is replaced, and a save typed over the PDF before it changes nothing", async () => {
    const world = await setup();
    const first = await atDetails(world);
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key: first.key, step: "upload" });
    const file = await uploaded(world, { bytes: 24 });
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key: first.key, file, name: "second.pdf" });
    const second = (await row(world.t, first.key)).pdf!.at;
    await world.t.mutation(internal.reports.readingState.finish, { reportId: first.reportId, at: second, pages: 3, metadata: details("The second PDF's title") });
    // A tab left open on the first PDF's details saves, and asks for the checks.
    await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key: first.key, changes: details("Typed over the first PDF"), pdfAt: first.pdfAt });
    await expect(world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key: first.key, metadata: details("Typed over the first PDF"), runId: "stale", from: { pdfAt: first.pdfAt } })).rejects.toMatchObject(refused("CONFLICT"));
    // The details stay as they were before the second PDF: neither its reading nor the stale tab's typing replaces them.
    expect(await read(world.author, world.own, first.key)).toMatchObject({ step: "details", pdf: { name: "second.pdf", pages: 3 }, metadata: { title: "Shade trees and maize yields" } });
  });

  it("fills the signer's own author row from their profile where the PDF gave no iD or institution", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    const { _id: reportId, ownerId } = await row(world.t, key);
    const lab = { id: "I1", name: "University of Ghana", country: "GH" };
    await world.t.run((ctx) => ctx.db.patch("users", ownerId, { profile: { affiliations: [lab], orcid: "0000-0002-1825-0097", emails: { updates: false, news: false, research: false } } }));
    const file = await uploaded(world, { bytes: 17 });
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file, name: "report.pdf" });
    const author = (name: string, orcid = "") => ({ name, orcid, openalexId: null, affiliations: [], corresponding: false, roles: [] });
    // The signer's iD wasn't printed: ORCID's search guessed one, which their own profile comes before.
    const readFromPdf = { ...details(), authors: [author("Kofi Mensah", "0000-0001-5109-3700"), { ...author("ada  AUTHOR", "0000-0003-1415-9269"), orcidFound: "University of Lagos" }, author("Ama Owusu")] };
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: (await row(world.t, key)).pdf!.at, pages: 12, metadata: readFromPdf });
    const { metadata } = await read(world.author, world.own, key);
    // The signer, matched by the name signed with however it is spaced or cased; the others keep what the PDF gave.
    expect(metadata?.authors).toMatchObject([{ orcid: "0000-0001-5109-3700", affiliations: [] }, { orcid: "0000-0002-1825-0097", affiliations: [lab] }, { orcid: "", affiliations: [] }]);
    expect(metadata?.authors[1]?.orcidFound).toBeUndefined();
  });

  it("opens its details once read, and ignores the reading of a PDF since replaced", async () => {
    const world = await setup();
    const first = await atDetails(world);
    expect(await read(world.author, world.own, first.key)).toMatchObject({ step: "details", metadata: { title: "Shade trees and maize yields" }, pdf: { pages: 12 } });
    // A second PDF keeps the details, and its own step waits until it is read.
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key: first.key, step: "upload" });
    // A change typed just before stepping back arrives after it, and is kept.
    expect(await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key: first.key, changes: { keywords: ["agroforestry"] }, pdfAt: first.pdfAt })).toBe(true);
    expect((await read(world.author, world.own, first.key)).metadata?.keywords).toEqual(["agroforestry"]);
    const file = await uploaded(world, { bytes: 24 });
    await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key: first.key, file, name: "second.pdf" });
    const replaced = await read(world.author, world.own, first.key);
    expect(replaced.step).toBe("upload");
    expect(replaced.metadata?.title).toBe("Shade trees and maize yields");
    await expect(world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key: first.key, step: "details" })).rejects.toMatchObject(refused("CONFLICT"));
    await world.t.mutation(internal.reports.readingState.finish, { reportId: first.reportId, at: first.pdfAt, pages: 12, metadata: details("The first PDF's title") });
    expect((await read(world.author, world.own, first.key)).step).toBe("upload");
  });

  it("keeps each person's role and the references as written, and refuses a reference with neither words nor a DOI", async () => {
    const world = await setup();
    const first = await atDetails(world);
    const authors = [{ name: "Chikondi Banda", orcid: "", openalexId: null, affiliations: [], corresponding: true, roles: [] }, { name: "Ada Okafor", orcid: "", openalexId: null, affiliations: [], corresponding: false, roles: [], kind: "editor" as const }];
    const citations = [{ text: "Banerjee, A., & Duflo, E. (2011). Poor Economics. PublicAffairs." }, { text: "Piper, B. (2018). Scaling up successfully.", doi: "10.1007/s10833-018-9325-4" }];
    await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key: first.key, changes: { authors, citations, references: ["10.1007/s10833-018-9325-4"] }, pdfAt: first.pdfAt });
    expect((await read(world.author, world.own, first.key)).metadata).toMatchObject({ authors: [{ name: "Chikondi Banda" }, { name: "Ada Okafor", kind: "editor" }], citations, references: ["10.1007/s10833-018-9325-4"] });
    await expect(world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key: first.key, changes: { citations: [{ text: " " }] }, pdfAt: first.pdfAt })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await expect(world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key: first.key, changes: { citations: [{ text: "A reference", doi: " " }] }, pdfAt: first.pdfAt })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
  });

  it("keeps a thesis's degree trimmed, and refuses one Crossref wouldn't take", async () => {
    const world = await setup();
    const first = await atDetails(world);
    const save = (degree: string) => world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key: first.key, changes: { type: "dissertation", degree }, pdfAt: first.pdfAt });
    await save("  Licence en Psychologie ");
    expect((await read(world.author, world.own, first.key)).metadata?.degree).toBe("Licence en Psychologie");
    await expect(save("X")).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await expect(save("L".repeat(201))).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await save(" ");
    expect((await read(world.author, world.own, first.key)).metadata).not.toHaveProperty("degree");
  });

  it("wears the picture drawn of it, and drops one that is too big to be a cover", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    const attach = async (cover: Blob) => {
      const [file, picture] = [await uploaded(world, { bytes: 8 }), await uploaded(world, { bytes: cover.size, purpose: "report-cover", contentType: cover.type || "application/octet-stream" })];
      await world.author.mutation(api.reports.flow.attachPdf, { workspaceId: world.own, key, file, name: "report.pdf", cover: picture });
      return picture;
    };
    const huge = await attach(new Blob([new Uint8Array(3 * 1024 * 1024)], { type: "image/jpeg" }));
    expect((await read(world.author, world.own, key)).coverUrl).toBeNull();
    expect(await fileRow(world, huge)).toBeNull();
    await attach(new Blob(["jpeg"], { type: "image/jpeg" }));
    expect((await read(world.author, world.own, key)).coverUrl).toEqual(expect.any(String));
  });

  it("wears the picture its reading drew when none came with it, and gives up one drawn of an older PDF or after another picture", async () => {
    const world = await setup();
    const { key, reportId, pdfAt } = await atDetails(world);
    const drawn = async (at: number) => {
      const file = await uploaded(world, { bytes: 9, purpose: "report-cover" });
      await world.t.mutation(internal.reports.readingState.pictured, { reportId, at, file, shape: 0.7 });
      return file;
    };
    const cover = async () => (await row(world.t, key)).cover?.file;
    expect(await fileRow(world, await drawn(pdfAt - 1))).toBeNull();
    expect(await cover()).toBeUndefined();
    const kept = await drawn(pdfAt);
    expect(await cover()).toBe(kept);
    expect((await read(world.author, world.own, key)).coverUrl).toEqual(expect.any(String));
    expect(await fileRow(world, await drawn(pdfAt))).toBeNull();
    expect(await cover()).toBe(kept);
  });

  it("says when it couldn't be opened, and when its details couldn't be read", async () => {
    const world = await setup();
    const { key, reportId, pdfAt } = await atDetails(world);
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "upload" });
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdfAt });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "upload", pdf: { trouble: "unopened" } });
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdfAt, pages: 3, metadata: details(), trouble: "unread" });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "details", pdf: { trouble: "unread" } });
  });
});

describe("a report's checks", () => {
  it("make it ready when all pass, and wait for a reviewer exactly while review is on", async () => {
    const world = await setup({ humanReview: true });
    const { key } = await checked(world, [passed("byline"), passed("harm")]);
    const report = await read(world.author, world.own, key);
    expect(report).toMatchObject({ step: "done", status: "passed", results: [{ checkId: "byline", pass: true }, { checkId: "harm", pass: true }] });
    // An author's page never gets the model behind an answer.
    expect(report.results![0]).not.toHaveProperty("model");
    expect(stageOf(report, true)).toBe("review");
    // Nothing about review is kept on the report: switched off, the same report is ready.
    expect(stageOf(report, false)).toBe("ready");
    expect(await world.author.query(api.reports.flow.counts, { workspaceId: world.own })).toMatchObject({ review: 1, ready: 0 });
  });

  it("go live when its author activates it, and only once no review is owed", async () => {
    const world = await setup({ humanReview: true });
    const { key } = await checked(world, [passed("byline")]);
    await expect(activate(world, key)).rejects.toMatchObject(refused("CONFLICT"));
    await world.t.run(async (ctx) => ctx.db.patch("reportSettings", (await ctx.db.query("reportSettings").first())!._id, { humanReview: false }));
    await activate(world, key);
    // Its route was Crossref alone, so only Crossref's registration is queued.
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "live", deposit: "queued", archive: "none" });
    await expect(activate(world, key)).rejects.toMatchObject(refused("CONFLICT"));
    await expect(world.author.mutation(api.reports.flow.discard, { workspaceId: world.own, key })).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("stop it when a blocking check fails, and flag it for a reviewer when another does", async () => {
    const world = await setup();
    const blocked = await checked(world, [passed("byline", false), passed("harm")]);
    expect(await read(world.author, world.own, blocked.key)).toMatchObject({ status: "failed" });
    const flagged = await checked(world, [passed("byline"), passed("published", false, false)], world.author, world.lab);
    const report = await read(world.author, world.lab, flagged.key);
    expect(report).toMatchObject({ status: "passed", flagged: true });
    expect(stageOf(report, false)).toBe("review");
    // The assistant is told where it stands as the Publish page shows it, waiting for review, not just that it passed.
    const asked = { userId: world.authorId, workspaceId: world.lab };
    expect(await world.t.query(internal.reports.flow.getForAssistant, { ...asked, key: flagged.key })).toMatchObject({ report: { stage: "review" } });
    expect((await world.t.query(internal.reports.flow.pageForAssistant, { ...asked, page: 1 })).rows).toMatchObject([{ key: flagged.key, stage: "review" }]);
  });

  it("save nothing from a run that a newer run or a new PDF replaced", async () => {
    const world = await setup();
    const { key, reportId, pdfAt } = await atDetails(world);
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details(), runId: "old", from: { pdfAt } });
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details("Corrected title"), runId: "new", from: { pdfAt } });
    await world.t.mutation(internal.reports.checkRuns.answer, { reportId, runId: "old", result: passed("byline", false) });
    await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "old", results: [passed("byline", false)], version: 1 });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "details", status: "draft", run: { results: [] }, metadata: { title: "Corrected title" } });
    await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "new", results: [passed("byline")], version: 1 });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "done", status: "passed" });
    // Checked, it takes no more runs, saves or uploads.
    await expect(world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details(), runId: "late", from: { pdfAt } })).rejects.toMatchObject(refused("CONFLICT"));
    await expect(world.author.mutation(api.reports.flow.startUpload, { workspaceId: world.own, key })).rejects.toMatchObject(refused("CONFLICT"));
    // A save that comes too late says it saved nothing.
    expect(await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key, changes: details("Changed after the checks"), pdfAt })).toBe(false);
    expect((await read(world.author, world.own, key)).metadata?.title).toBe("Corrected title");
  });

  it("let a failed report ask for a person, go back for a new PDF, or be discarded", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline", false)]);
    await world.author.mutation(api.reports.flow.requestReview, { workspaceId: world.own, key, comment: "  The byline is on page 2.  " });
    expect(await read(world.author, world.own, key)).toMatchObject({ asked: true, reviewRequest: { comment: "The byline is on page 2." } });
    // Its details open again without a new PDF, and its PDF can be replaced.
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "details" });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "details", status: "failed", metadata: { title: "Shade trees and maize yields" } });
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "upload" });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "upload", status: "failed" });
    await world.author.mutation(api.reports.flow.discard, { workspaceId: world.own, key });
    expect(await world.t.run((ctx) => ctx.db.query("reportDetails").take(5))).toHaveLength(0);
  });

  it("returns a failed report to its checks with its review request, after its steps were opened with nothing changed", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline", false)]);
    await world.author.mutation(api.reports.flow.requestReview, { workspaceId: world.own, key, comment: "The byline is on page 2." });
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "doi" });
    // Only looked at, it still waits for the reviewer its author asked for: not a draft in the list or the queue.
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "doi", reopened: true, stage: "failed", asked: true });
    await world.author.mutation(api.reports.flow.backToChecks, { workspaceId: world.own, key });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "done", status: "failed", asked: true, reviewRequest: { comment: "The byline is on page 2." } });
  });

  it("takes one note for the reviewer of a report a check sent to review, as its flag may need words the check can't have", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("research", false, false)]);
    expect(await read(world.author, world.own, key)).toMatchObject({ stage: "review" });
    await world.author.mutation(api.reports.flow.requestReview, { workspaceId: world.own, key, comment: " Published before in our newsletter. " });
    await world.author.mutation(api.reports.flow.requestReview, { workspaceId: world.own, key, comment: "Again" });
    expect(await read(world.author, world.own, key)).toMatchObject({ stage: "review", reviewRequest: { comment: "Published before in our newsletter." } });
  });

  it("can't be asked about or discarded once it has passed", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline")]);
    await expect(world.author.mutation(api.reports.flow.requestReview, { workspaceId: world.own, key, comment: "" })).rejects.toMatchObject(refused("CONFLICT"));
    await expect(world.author.mutation(api.reports.flow.discard, { workspaceId: world.own, key })).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("goes back from its checks until it is activated, and returns to them unchanged without running them again", async () => {
    const world = await setup();
    const { key, reportId, pdfAt } = await checked(world, [passed("byline")]);
    const back = (step: "doi" | "upload" | "details") => world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step });
    const toChecks = () => world.author.mutation(api.reports.flow.backToChecks, { workspaceId: world.own, key });

    await back("doi");
    await back("details");
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "details", status: "passed", reopened: true, stage: "ready" });
    await toChecks();
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "done", status: "passed", reopened: false, results: [{ checkId: "byline" }] });
    await expect(toChecks()).rejects.toMatchObject(refused("CONFLICT"));

    // Sent to the checks again, it can't return to the old ones, even if that run never finishes.
    await back("details");
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details("Shade trees, sent again"), runId: "run-2", from: { pdfAt } });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "details", reopened: false });
    await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "run-2", results: [passed("byline")], version: 1 });

    // A change to its details runs the checks again.
    await back("details");
    await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key, changes: { title: "Shade trees and maize yields, revised" }, pdfAt });
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "details", reopened: false });
    await expect(toChecks()).rejects.toMatchObject(refused("CONFLICT"));

    // While a payment for it is being charged or waits on the bank, it stays as it is. A charge left behind by an action
    // that died long ago holds nothing.
    const paying = await checked(world, [passed("byline")], world.author, world.lab);
    const by = await world.t.run(async (ctx) => (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", "author")).unique())!._id);
    const charge = (state: "charging" | "pending", at: number) => world.t.run((ctx) => ctx.db.insert("reportActivations", { workspaceId: world.lab, reportId: paying.reportId, at, by, state }));
    const toDetails = () => world.author.mutation(api.reports.flow.goTo, { workspaceId: world.lab, key: paying.key, step: "details" });
    await charge("charging", Date.now() - 10 * 60_000);
    for (const state of ["charging", "pending"] as const) {
      const id = await charge(state, Date.now());
      await expect(toDetails()).rejects.toMatchObject(refused("CONFLICT"));
      expect(await world.author.query(api.reports.activation.terms, { workspaceId: world.lab, key: paying.key })).toMatchObject({ paying: { until: state === "charging" ? expect.any(Number) : null } });
      await world.t.run((ctx) => ctx.db.delete("reportActivations", id));
    }
    expect(await read(world.author, world.lab, paying.key)).toMatchObject({ step: "done", reopened: false });
    expect(await world.author.query(api.reports.activation.terms, { workspaceId: world.lab, key: paying.key })).toMatchObject({ paying: null });
    await toDetails();
    expect(await read(world.author, world.lab, paying.key)).toMatchObject({ step: "details", reopened: true });

    // Live, it changes through its corrections instead.
    const live = await checked(world, [passed("byline")], world.author, world.lab);
    await activate(world, live.key, { as: "orgadmin", workspaceId: world.lab });
    await expect(world.author.mutation(api.reports.flow.goTo, { workspaceId: world.lab, key: live.key, step: "details" })).rejects.toMatchObject(refused("CONFLICT"));
  });
});

describe("a deleted workspace's reports", () => {
  it("go with it when they never went live, files included, and stay published when they did", async () => {
    const world = await setup();
    const draft = await atDetails(world, world.author, world.lab);
    const draftFile = (await row(world.t, draft.key)).pdf!.file;
    const published = await checked(world, [passed("byline")], world.author, world.lab);
    await activate(world, published.key, { as: "orgadmin", workspaceId: world.lab });

    expect(await world.t.run((ctx) => purgeWorkspace(ctx, world.lab))).toBe(true);
    expect(await row(world.t, draft.key)).toBeNull();
    expect(await fileRow(world, draftFile)).toBeNull();
    expect(await world.t.run((ctx) => ctx.db.query("reportStarts").withIndex("by_workspaceId_and_at", (q) => q.eq("workspaceId", world.lab)).collect())).toEqual([]);
    expect(await row(world.t, published.key)).toMatchObject({ status: "live" });
  });
});

describe("a report's links and words", () => {
  it("are saved while typed, hold the checks while a link leads nowhere, and drop a link left empty", async () => {
    const world = await setup();
    const { key, pdfAt } = await atDetails(world);
    const withLinks = (...targets: string[]) => ({ ...details(), relations: targets.map((target) => ({ kind: "data" as const, target })) });
    const run = (metadata: ReturnType<typeof details>, runId: string) => world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata, runId, from: { pdfAt } });
    // Half typed, it is kept as it is: the form saves on every pause.
    await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key, changes: withLinks("javascript:alert(1)"), pdfAt });
    await expect(run(withLinks("javascript:alert(1)"), "bad-link")).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await expect(run(withLinks("https://?"), "no-host")).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    // A value that has a list is one of the list's, whoever sends it: the registrars take no other.
    for (const stray of [{ language: "English" }, { type: "essay" }, { sdgs: ["18"] }, { studyDesigns: ["survey"] }, { countries: ["Atlantis"] }, { countries: ["world"] }])
      await expect(run({ ...details(), ...stray }, "off-list")).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    // A DOI and its doi.org address are the same link: the first is kept.
    await run(withLinks("https://example.org/data", "  ", "10.5281/zenodo.1234567", "https://doi.org/10.5281/ZENODO.1234567"), "good-links");
    expect((await read(world.author, world.own, key)).metadata!.relations.map((relation) => relation.target)).toEqual(["https://example.org/data", "10.5281/zenodo.1234567"]);
    // A keyword longer than a keyword is refused, wherever it is saved from.
    const other = await atDetails(world, world.author, world.lab);
    await expect(world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.lab, key: other.key, changes: { ...details(), keywords: ["k".repeat(101)] }, pdfAt: other.pdfAt })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
  });
});

describe("a report's details", () => {
  it("are refused with an ORCID iD that isn't one, or a title past its limit, and kept otherwise", async () => {
    const world = await setup();
    const { key, pdfAt } = await atDetails(world);
    const author = (orcid: string) => ({ name: "Ada Author", orcid, openalexId: null, affiliations: [], corresponding: true, roles: [] });
    const save = (metadata: Metadata) => world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key, changes: metadata, pdfAt });
    await expect(save({ ...details(), authors: [author("banana")] })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await expect(save({ ...details(), authors: [author("0000-0002-1825-0098")] })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await expect(save({ ...details("x".repeat(501)) })).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    await save({ ...details("A kept title"), authors: [author("0000-0002-1825-0097")] });
    expect(await read(world.author, world.own, key)).toMatchObject({ title: "A kept title", metadata: { authors: [{ orcid: "0000-0002-1825-0097" }] } });
  });

  it("keep a field another tab saved when this tab saves a different one", async () => {
    const world = await setup();
    const { key, pdfAt } = await atDetails(world);
    const save = (changes: Partial<Metadata>) => world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.own, key, changes, pdfAt });
    await save({ title: "Title from tab one" });
    await save({ subtitle: "Subtitle from tab two" });
    expect(await read(world.author, world.own, key)).toMatchObject({ title: "Title from tab one", metadata: { title: "Title from tab one", subtitle: "Subtitle from tab two" } });
  });
});

describe("a workspace's list of reports", () => {
  it("files a failed report whose author asked for a review under In review, as its row says", async () => {
    const world = await setup();
    const failed = await checked(world, [passed("byline", false)], world.author, world.lab);
    await world.author.mutation(api.reports.flow.requestReview, { workspaceId: world.lab, key: failed.key, comment: "The byline is on page 2." });
    expect(await world.author.query(api.reports.flow.page, { workspaceId: world.lab, page: 1, show: "review" })).toMatchObject({ rows: [{ key: failed.key, asked: true }], total: 1 });
    expect((await world.author.query(api.reports.flow.page, { workspaceId: world.lab, page: 1, show: "failed" })).total).toBe(0);
    expect(await world.author.query(api.reports.flow.counts, { workspaceId: world.lab })).toMatchObject({ failed: 0, review: 1 });
  });

  it("lists the newest first and keeps one stage when asked", async () => {
    const world = await setup();
    // A second apart, as people work: reports made in the same instant have no order to list them in.
    vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    const ready = await checked(world, [passed("byline")], world.author, world.lab);
    vi.advanceTimersByTime(1000);
    const failed = await checked(world, [passed("byline", false)], world.author, world.lab);
    vi.advanceTimersByTime(1000);
    const draft = await sign(world.author, world.lab);
    const all = await world.author.query(api.reports.flow.page, { workspaceId: world.lab, page: 1 });
    expect(all.rows.map((r) => r.key)).toEqual([draft, failed.key, ready.key]);
    // A page past the last answers the last, and says which it is.
    expect(await world.author.query(api.reports.flow.page, { workspaceId: world.lab, page: 999, show: "failed" })).toMatchObject({ rows: [{ key: failed.key }], page: 1, pages: 1, total: 1 });
    expect(await world.author.query(api.reports.flow.counts, { workspaceId: world.lab })).toMatchObject({ all: 3, draft: 1, failed: 1, ready: 1 });
    // The assistant reads the same, as the person who asked: which reports the workspace has, and where one stands.
    const asked = { userId: world.authorId, workspaceId: world.lab };
    expect((await world.t.query(internal.reports.flow.pageForAssistant, { ...asked, page: 1 })).rows.map((r) => r.key)).toEqual([draft, failed.key, ready.key]);
    expect(await world.t.query(internal.reports.flow.getForAssistant, { ...asked, key: failed.key })).toMatchObject({ report: { key: failed.key, status: "failed" } });
    expect(await world.t.query(internal.reports.flow.countsForAssistant, asked)).toMatchObject({ all: 3 });
    // Someone outside the organisation is told nothing of its reports through it.
    await expect(world.t.query(internal.reports.flow.pageForAssistant, { userId: world.strangerId, workspaceId: world.lab, page: 1 })).rejects.toThrow();
  });
});

describe("where the DOI leads, picked on the DOI step", () => {
  it("goes into the details once the PDF is read, follows the details after, and can't change once the checks start", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://openscholar.test");
    onTestFinished(() => void vi.unstubAllEnvs());
    const world = await setup();
    const { author, own } = world;
    const key = await sign(author, own);
    const official = { place: "official" as const, url: "https://www.example.org/reports/shade-trees" };
    await author.mutation(api.reports.flow.chooseLanding, { workspaceId: own, key, landing: official });
    expect((await read(author, own, key)).landing).toEqual(official);
    // Read from the PDF, the details take it: the reading itself knows nothing of it.
    const file = await uploaded(world, { by: author, bytes: 17 });
    await author.mutation(api.reports.flow.attachPdf, { workspaceId: own, key, file, name: "report.pdf" });
    const { _id: reportId, pdf } = await row(world.t, key);
    await world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdf!.at, pages: 12, metadata: details() });
    expect((await read(author, own, key)).metadata?.landing).toEqual(official);
    // Back on the DOI step, a new pick changes the details too.
    const page = { place: "page" as const, url: official.url };
    await author.mutation(api.reports.flow.chooseLanding, { workspaceId: own, key, landing: page });
    expect((await read(author, own, key)).metadata?.landing).toEqual(page);
    // A pick made on a report reopened from its checks sends it through them again.
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { reopened: true }));
    await author.mutation(api.reports.flow.chooseLanding, { workspaceId: own, key, landing: official });
    expect(await row(world.t, key)).not.toHaveProperty("reopened");
    await author.mutation(internal.reports.checkRuns.start, { workspaceId: own, key, metadata: details(), runId: "run-1", from: { pdfAt: pdf!.at } });
    await expect(author.mutation(api.reports.flow.chooseLanding, { workspaceId: own, key, landing: official })).rejects.toMatchObject(refused("CONFLICT"));
  });
});
