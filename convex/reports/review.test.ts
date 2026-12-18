import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { extractPdfJsTextPages } from "../extraction/pdfjs_extract";
import { buildPageTextFromItems } from "../../lib/extraction/pdfjs-text";
import { api, internal } from "../_generated/api";
import { stageOf } from "../../lib/reports/report";
import { SAME_PDF_ADVICE } from "./corrections";
import { activate, atDetails, checked, details, fileRow, live, passed, read, refused, row, setReview, setup, stubUploads, uploaded, type World } from "./reports.test-support";
import { purgeWorkspace } from "../workspaces/purge";

const seen = async (world: World, key: string) => (await row(world.t, key)).pdf!.at;
const decide = async (world: World, key: string, decision: "approve" | "decline" | "withdraw" | "reinstate", note?: string) =>
  world.reviewer.mutation(api.reports.review.decide, { key, decision, seenPdfAt: await seen(world, key), ...(note && { note }) });
const reviewed = async (world: World, key: string) => (await world.reviewer.query(api.reports.review.get, { key }))!;

/** Changes to a live report run through the checks, each answering as given. */
async function change(world: World, key: string, title: string, results: Array<ReturnType<typeof passed> & { fix?: string }> = [passed("byline"), passed("harm")], who = world.author, workspaceId = world.own) {
  const report = await row(world.t, key);
  const started = await who.mutation(internal.reports.checkRuns.start, { workspaceId, key, metadata: details(title), runId: `run-${title}`, from: { changesSince: await openedOn(world, key) } });
  if ("unchanged" in started) return started;
  await world.t.mutation(internal.reports.checkRuns.finish, { reportId: report._id, runId: `run-${title}`, results, version: 1, metadata: details(title) });
  return started;
}

/** What a form of changes opened now would be opened on: the changes that wait, else the live details. */
const openedOn = async (world: World, key: string) => {
  const report = await row(world.t, key);
  const details = await world.t.run((ctx) => ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", report._id)).unique());
  return details!.correction?.at ?? report.correctedAt ?? report.activatedAt!;
};

describe("reviewing", () => {
  it("is Openscholar's admins' alone", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline", false)]);
    const no = refused("FORBIDDEN");
    await expect(world.author.query(api.reports.review.page, { page: 1 })).rejects.toMatchObject(no);
    await expect(world.author.query(api.reports.review.get, { key })).rejects.toMatchObject(no);
    await expect(world.author.mutation(api.reports.review.decide, { key, decision: "approve", seenPdfAt: await seen(world, key) })).rejects.toMatchObject(no);
    await expect(world.author.action(api.reports.checks.editDetails, { key, seenAt: 1, metadata: details("Mine") })).rejects.toMatchObject(no);
    await expect(world.author.mutation(api.reports.review.decideChanges, { key, decision: "approve", seenAt: 1 })).rejects.toMatchObject(no);
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "failed" });
  });

  it("is deleted with a declined report when its workspace is", async () => {
    const world = await setup();
    const { key, reportId } = await checked(world, [passed("byline", false)]);
    await decide(world, key, "decline", "Not research");
    expect(await world.t.run((ctx) => purgeWorkspace(ctx, world.own))).toBe(true);
    expect(await row(world.t, key)).toBeNull();
    expect(await world.t.run((ctx) => ctx.db.query("reportReviews").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).take(5))).toEqual([]);
  });

  it("is never given over another reviewer's without seeing it: a decline asked before an approval is refused, and a decline unapproves", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline", false)]);
    const opened = (await row(world.t, key)).updatedAt;
    await decide(world, key, "approve");
    // The second reviewer's Decline was asked when the report was still failed: it is told what happened instead.
    await expect(world.reviewer.mutation(api.reports.review.decide, { key, decision: "decline", seenPdfAt: await seen(world, key), seenAt: opened })).rejects.toMatchObject(refused("CONFLICT"));
    expect(await row(world.t, key)).toMatchObject({ status: "failed", approved: true });
    // Seeing the approval, they decline anyway: the report is declined, and no longer approved.
    await world.reviewer.mutation(api.reports.review.decide, { key, decision: "decline", seenPdfAt: await seen(world, key), seenAt: (await row(world.t, key)).updatedAt });
    const declined = await row(world.t, key);
    expect(declined.status).toBe("declined");
    expect(declined.approved).toBeUndefined();
  });

  it("approves a report whatever its checks said, so its author can activate it", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline", false)]);
    await decide(world, key, "approve");
    const report = await read(world.author, world.own, key);
    expect(stageOf(report, false)).toBe("ready");
    // The author's page never gets who reviewed it; the reviewer's does, by name.
    expect(report).not.toHaveProperty("reviews");
    expect((await reviewed(world, key)).reviews).toMatchObject([{ decision: "approve", by: "reviewer" }]);
    await expect(decide(world, key, "approve")).rejects.toMatchObject(refused("CONFLICT"));
    await activate(world, key);
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "live" });
  });

  it("decides on a report its author went back to look at, putting it back on its checks", async () => {
    const world = await setup({ humanReview: true });
    const { key } = await checked(world, [passed("byline")]);
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "details" });
    expect(stageOf(await row(world.t, key), true)).toBe("review");
    // Looking at it took nothing from the reviewers' list: it is still there to decide on, and found by its key.
    const listed = async (args: { show?: "review"; q?: string }) => (await world.reviewer.query(api.reports.review.page, { page: 1, ...args })).rows.map((listed) => listed.key);
    expect(await listed({ show: "review" })).toContain(key);
    expect(await listed({ q: key })).toEqual([key]);
    await decide(world, key, "approve");
    expect(await read(world.author, world.own, key)).toMatchObject({ step: "done", reopened: false, stage: "ready" });
  });

  it("declines with a note the author reads, once", async () => {
    const world = await setup({ humanReview: true });
    const { key } = await checked(world, [passed("byline")]);
    await decide(world, key, "decline", "  A copy of the ministry's report.  ");
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "declined", withdrawn: false, note: "A copy of the ministry's report." });
    await expect(decide(world, key, "decline")).rejects.toMatchObject(refused("CONFLICT"));
    await expect(decide(world, key, "approve")).rejects.toMatchObject(refused("CONFLICT"));
    await expect(activate(world, key)).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("leaves a declined report its author's to change and send round again, and a withdrawn one down", async () => {
    const world = await setup({ humanReview: true });
    const { key, reportId, pdfAt } = await checked(world, [passed("byline"), passed("harm")]);
    await decide(world, key, "decline", "A more specific title, please");
    expect(stageOf(await row(world.t, key), true)).toBe("declined");
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "details" });
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details("Shade trees and maize yields in Kakamega"), runId: "run-2", from: { pdfAt } });
    await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "run-2", results: [passed("byline"), passed("harm")], version: 1 });
    // Round again: it waits for a reviewer, with the new title.
    expect(stageOf(await row(world.t, key), true)).toBe("review");
    // One that went live and was taken down is not its author's to reopen.
    await setReview(world, false);
    const published = await live(world, world.member, world.lab);
    await decide(world, published.key, "withdraw", "Taken down");
    await expect(world.member.mutation(api.reports.flow.goTo, { workspaceId: world.lab, key: published.key, step: "details" })).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("never takes a late decline for a withdrawal: withdrawing a live report is its own word", async () => {
    const world = await setup();
    const { key } = await live(world);
    // Opened before it went live, the reviewer's Decline changes nothing.
    await expect(decide(world, key, "decline", "Not research.")).rejects.toMatchObject(refused("CONFLICT"));
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "live" });
    await decide(world, key, "withdraw", "Published by mistake.");
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "declined", withdrawn: true, note: "Published by mistake." });
    await decide(world, key, "reinstate");
    const again = await read(world.author, world.own, key);
    expect(again).toMatchObject({ status: "live", withdrawn: false });
    expect(again.note).toBeUndefined();
    expect((await reviewed(world, key)).reviews.map((r) => r.decision)).toEqual(["withdraw", "reinstate"]);
  });

  it("is refused for a PDF uploaded since the reviewer opened the report, and for one its author took back", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline", false)]);
    await expect(world.reviewer.mutation(api.reports.review.decide, { key, decision: "approve", seenPdfAt: 1 })).rejects.toMatchObject(refused("CONFLICT"));
    await world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "upload" });
    await expect(decide(world, key, "approve")).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("lists what wants a reviewer, follows the review switch, and finds a report by its words", async () => {
    const world = await setup({ humanReview: true });
    const waiting = await checked(world, [passed("byline")], world.author, world.lab);
    const failed = await checked(world, [passed("byline", false)], world.author, world.lab);
    await world.author.mutation(api.reports.flow.saveDetails, { workspaceId: world.lab, key: failed.key, changes: details("Unused"), pdfAt: failed.pdfAt });
    const list = (args: { show?: "all" | "review" | "ready" | "failed"; q?: string } = {}) => world.reviewer.query(api.reports.review.page, { page: 1, ...args });
    expect((await list()).rows.map((r) => r.key)).toEqual([failed.key, waiting.key]);
    expect(await list({ show: "review" })).toMatchObject({ rows: [{ key: waiting.key }], counts: { all: 2, review: 1, failed: 1 }, total: 1 });
    // A failed report whose author asks for a person wants a reviewer too.
    await world.author.mutation(api.reports.flow.requestReview, { workspaceId: world.lab, key: failed.key, comment: "The byline is there." });
    expect((await list({ show: "review" })).counts.review).toBe(2);
    expect((await list({ q: waiting.key.toLowerCase() })).rows.map((r) => r.key)).toEqual([waiting.key]);
    // Review switched off, the report that waited only for it is ready, with nothing done to it.
    await setReview(world, false);
    expect(await list({ show: "ready" })).toMatchObject({ rows: [{ key: waiting.key }] });
    expect((await list({ show: "review" })).rows.map((r) => r.key)).toEqual([failed.key]);
  });
});

describe("changes to a live report", () => {
  it("are checked as the report was published: by its version of the checks and the byline it was signed with", async () => {
    const world = await setup();
    const report = await live(world);
    const signed = (await row(world.t, report.key)).byline;
    expect(signed).toBe(`Published in Openscholar Reports, https://doi.org/${(await row(world.t, report.key)).doi}, under CC BY 4.0`);
    // Since then the series got its ISSN and a new wording, and a check was dropped.
    await world.reviewer.mutation(api.reports.settings.update, { series: { issn: "2049-3630", byline: "An Openscholar Report, ISSN {issn}: {doi} ({licence})" } });
    await world.reviewer.mutation(api.reports.settings.removeCheck, { id: "harm" });
    const started = await change(world, report.key, "A corrected title");
    if ("unchanged" in started) throw new Error("the changes were taken for none");
    expect(started.byline).toBe(signed);
    expect(started.version).toBe(1);
    // Already published runs only on a new report: this one is published.
    expect(started.checks.map((check) => check.id)).toEqual(["byline", "harm", "rights", "research"]);
    // A report signed now carries the new line, and its first checks are today's.
    // In the organisation's workspace: the author's own has started its one report today.
    const next = await atDetails(world, world.author, world.lab);
    expect((await row(world.t, next.key)).byline).toBe(`An Openscholar Report, ISSN 2049-3630: https://doi.org/${(await row(world.t, next.key)).doi} (CC BY 4.0)`);
    const first = await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.lab, key: next.key, metadata: details(), runId: "run-next", from: { pdfAt: next.pdfAt } });
    if ("unchanged" in first) throw new Error("a first run is never unchanged");
    expect(first.checks.map((check) => check.id)).not.toContain("harm");
  });

  it("go live at once when every check passes and review is off, and its registrations are queued again", async () => {
    const world = await setup();
    const { key } = await live(world);
    await world.t.run(async (ctx) => ctx.db.patch("reports", (await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique())!._id, { deposit: "deposited" }));
    await change(world, key, "A corrected title");
    const report = await read(world.author, world.own, key);
    expect(report).toMatchObject({ status: "live", title: "A corrected title", deposit: "queued", metadata: { title: "A corrected title" } });
    expect(report.correction).toBeUndefined();
    expect(report.correctedAt).toEqual(expect.any(Number));
  });

  it("are refused from a form opened before the report last changed, so one tab never undoes another", async () => {
    const world = await setup();
    const { key } = await live(world);
    const opened = (await row(world.t, key)).activatedAt!;
    await change(world, key, "Changed in the first tab");
    await expect(world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details("Typed in the stale tab"), runId: "stale", from: { changesSince: opened } })).rejects.toMatchObject(refused("CONFLICT"));
    expect((await read(world.author, world.own, key)).metadata?.title).toBe("Changed in the first tab");
  });

  it("wait for a reviewer while review is on, who approves them or declines them with a note", async () => {
    const world = await setup();
    const { key } = await live(world);
    await setReview(world, true);
    await change(world, key, "Waiting for a person");
    const waiting = await read(world.author, world.own, key);
    expect(waiting).toMatchObject({ changes: "review", title: "Shade trees and maize yields", correction: { metadata: { title: "Waiting for a person" } } });
    const at = waiting.correction!.at;
    // Changes the author has since replaced are never the ones decided.
    await expect(world.reviewer.mutation(api.reports.review.decideChanges, { key, decision: "approve", seenAt: at - 1 })).rejects.toMatchObject(refused("CONFLICT"));
    await world.reviewer.mutation(api.reports.review.decideChanges, { key, decision: "decline", seenAt: at, note: "The title is misleading." });
    expect(await read(world.author, world.own, key)).toMatchObject({ changes: "declined", title: "Shade trees and maize yields", correction: { declined: { note: "The title is misleading." } } });
    // Sent again, they wait again, and approved they are the report's.
    await change(world, key, "A fairer title");
    const again = await read(world.author, world.own, key);
    await world.reviewer.mutation(api.reports.review.decideChanges, { key, decision: "approve", seenAt: again.correction!.at });
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "live", title: "A fairer title" });
    expect((await reviewed(world, key)).reviews.map((r) => r.decision)).toEqual(["decline-changes", "approve-changes"]);
  });

  it("are released when review is switched off, unless a check failed them", async () => {
    const world = await setup();
    const clean = await live(world);
    const flagged = await live(world, world.author, world.lab);
    await setReview(world, true);
    await change(world, clean.key, "Passed and waiting");
    await change(world, flagged.key, "Flagged and waiting", [passed("byline"), passed("published", false, false)], world.author, world.lab);
    await setReview(world, false);
    await world.t.finishAllScheduledFunctions(() => undefined);
    expect(await read(world.author, world.own, clean.key)).toMatchObject({ title: "Passed and waiting" });
    expect(await read(world.author, world.lab, flagged.key)).toMatchObject({ title: "Shade trees and maize yields", changes: "review" });
  });

  it("that a check newly fails are the author's to send again, ask about or discard, and say the PDF is the same", async () => {
    const world = await setup();
    const { key } = await live(world);
    await change(world, key, "Fails the byline now", [{ ...passed("byline", false), fix: "Upload the PDF again." }, passed("harm")]);
    const failed = await read(world.author, world.own, key);
    expect(failed).toMatchObject({ changes: "failed", title: "Shade trees and maize yields" });
    expect(failed.correction!.results[0]!.fix).toBe(SAME_PDF_ADVICE);
    await world.author.mutation(api.reports.flow.requestChangesReview, { workspaceId: world.own, key, seenAt: failed.correction!.at, comment: "The byline hasn't moved." });
    expect(await read(world.author, world.own, key)).toMatchObject({ changes: "review", correction: { request: { comment: "The byline hasn't moved." } } });
    await world.author.mutation(api.reports.flow.discardChanges, { workspaceId: world.own, key, seenAt: failed.correction!.at });
    const kept = await read(world.author, world.own, key);
    expect(kept.correction).toBeUndefined();
    expect(kept.changes).toBeUndefined();
  });

  it("need a reviewer again when the report was approved over a check", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline", false)]);
    await decide(world, key, "approve");
    await activate(world, key);
    // The same check fails the changes: it was a reviewer's to overrule, and is again.
    await change(world, key, "Changed after an approval", [passed("byline", false)]);
    expect(await read(world.author, world.own, key)).toMatchObject({ changes: "review", title: "Shade trees and maize yields" });
  });

  it("put back to what the report says are no changes, and leave any that wait as they were", async () => {
    const world = await setup();
    const { key } = await live(world);
    await setReview(world, true);
    await change(world, key, "Waiting");
    expect(await change(world, key, "Shade trees and maize yields")).toEqual({ unchanged: true, waiting: true });
    expect(await read(world.author, world.own, key)).toMatchObject({ changes: "review", correction: { metadata: { title: "Waiting" } } });
  });

  it("are kept while their checks run, so a run that never ends loses none, and end when the report is set another way", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await setReview(world, true);
    await change(world, key, "First");
    const first = (await read(world.author, world.own, key)).correction!.at;
    // A second set is being checked when a reviewer approves the first: the run ends there, and its late answer changes nothing.
    const report = await row(world.t, key);
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details("Second"), runId: "run-second", from: { changesSince: await openedOn(world, key) } });
    expect(await read(world.author, world.own, key)).toMatchObject({ trying: { title: "Second" } });
    await world.reviewer.mutation(api.reports.review.decideChanges, { key, decision: "approve", seenAt: first });
    expect(await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "run-second", results: [passed("byline")], version: 1, metadata: details("Second") })).toBeNull();
    const after = await read(world.author, world.own, key);
    expect(after).toMatchObject({ metadata: { title: "First" } });
    expect(after.run).toBeUndefined();
    expect(after.trying).toBeUndefined();
  });

  it("sent from a form opened before other changes were sent to wait are refused, and those stay as they were", async () => {
    const world = await setup();
    const { key } = await live(world);
    await setReview(world, true);
    // The second tab's form was opened on the live details, before the first tab's changes went to wait.
    const opened = await openedOn(world, key);
    await change(world, key, "From the first tab");
    await expect(world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details("From the second tab"), runId: "second-tab", from: { changesSince: opened } })).rejects.toMatchObject(refused("CONFLICT"));
    expect(await read(world.author, world.own, key)).toMatchObject({ changes: "review", correction: { metadata: { title: "From the first tab" } } });
    // Opened on the waiting changes, a form may replace them: that is editing them.
    await change(world, key, "Edited while waiting");
    expect(await read(world.author, world.own, key)).toMatchObject({ correction: { metadata: { title: "Edited while waiting" } } });
  });

  it("are kept as they are typed, for their author to come back to, and given up on Cancel", async () => {
    const world = await setup();
    const { key } = await live(world, world.author, world.lab);
    const since = await openedOn(world, key);
    const type = (who: World["author"], metadata: ReturnType<typeof details> | null, at = since) => who.mutation(api.reports.flow.typeChanges, { workspaceId: world.lab, key, since: at, changes: metadata });
    await type(world.author, details("Half typed"));
    expect(await read(world.author, world.lab, key)).toMatchObject({ trying: { title: "Half typed" }, metadata: { title: "Shade trees and maize yields" } });
    // A member who may only read it gets none of what its owner typed, and types nothing into it.
    expect((await read(world.member, world.lab, key)).trying).toBeUndefined();
    await expect(type(world.member, details("Not mine"))).rejects.toMatchObject(refused("FORBIDDEN"));
    // Typed over a report that changed since the form opened, nothing is kept.
    await type(world.author, details("From a stale form"), since - 1);
    expect(await read(world.author, world.lab, key)).toMatchObject({ trying: { title: "Half typed" } });
    await type(world.author, null);
    expect((await read(world.author, world.lab, key)).trying).toBeUndefined();
  });

  it("go live as the run kept them: a link row left empty is never published", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    const metadata = { ...details("With an empty link row"), relations: [{ kind: "data" as const, target: " " }] };
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata, runId: "run-link", from: { changesSince: await openedOn(world, key) } });
    expect(await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "run-link", results: [passed("byline")], version: 1, metadata })).toBe("live");
    expect((await read(world.author, world.own, key)).metadata).toMatchObject({ title: "With an empty link row", relations: [] });
  });

  it("are checked one set at a time: a second sent while the first runs is refused, not put in its place", async () => {
    const world = await setup();
    const { key } = await live(world);
    const report = await row(world.t, key);
    const start = (title: string) => world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details(title), runId: `run-${title}`, from: { changesSince: report.activatedAt! } });
    await start("From the first tab");
    await expect(start("From the second tab")).rejects.toMatchObject(refused("CONFLICT"));
    expect((await row(world.t, key)).run).toMatchObject({ id: "run-From the first tab" });
  });

  it("stop being checked when the report is withdrawn, which leaves nothing running on it", async () => {
    const world = await setup();
    const { key } = await live(world);
    const report = await row(world.t, key);
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details("Mid-run"), runId: "run-mid", from: { changesSince: report.activatedAt! } });
    await decide(world, key, "withdraw");
    expect((await row(world.t, key)).run).toBeUndefined();
  });
});

describe("a live report's new PDF (#1696)", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const attach = (world: World, key: string, file: Awaited<ReturnType<typeof uploaded>>) => world.author.mutation(api.reports.nextPdf.attachNextPdf, { workspaceId: world.own, key, file, name: "corrected.pdf" });

  it("is read, its details offered, and becomes the report's PDF with the changes, for the registrars that keep the file", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await world.t.run(async (ctx) => ctx.db.patch("reports", reportId, { registration: { ...(await ctx.db.get("reports", reportId))!.registration, zenodo: true } }));
    const before = (await row(world.t, key)).pdf!;
    const community = async () => (await world.t.query(internal.reports.paper.forCommunity, { dois: [(await row(world.t, key)).doi], libraryId: "community-1" }))[0]!;
    const held = await community();
    const file = await uploaded(world);
    expect(await attach(world, key, file)).toBeNull();
    // Still being read: the changes wait for it, as the checks read its text.
    await expect(change(world, key, "A corrected title")).rejects.toMatchObject(refused("CONFLICT"));
    await world.t.mutation(internal.reports.nextPdf.finish, { reportId, at: (await row(world.t, key)).nextPdf!.at, pages: 14, metadata: details("Read from the new PDF") });
    // Offered, never put over the report's details, and nothing about the live report changes yet.
    expect(await read(world.author, world.own, key)).toMatchObject({ title: "Shade trees and maize yields", nextRead: { title: "Read from the new PDF" }, nextPdf: { name: "corrected.pdf", pages: 14 }, pdf: { name: "report.pdf", pages: 12 } });
    // With nothing else changed, the new PDF alone is a change, and a new PDF is looked for elsewhere as a new report is.
    const started = await change(world, key, "Shade trees and maize yields");
    if ("unchanged" in started) throw new Error("a new PDF is a change");
    expect(started.checks.map((check) => check.builtIn)).toContain("already-published");
    const after = await row(world.t, key);
    expect(after.pdf).toMatchObject({ file, name: "corrected.pdf", pages: 14 });
    expect(after.nextPdf).toBeUndefined();
    expect(after.filePending).toEqual({ at: after.pdf!.at, zenodo: true });
    expect(await fileRow(world, before.file)).toBeNull();
    // Communities are told of another PDF, so one that hosts the report fetches the new file instead of keeping the old.
    const now = await community();
    if (held.state !== "live" || now.state !== "live") throw new Error("The report isn't live");
    expect(now.pdfVersion).toEqual(expect.any(String));
    expect(now.pdfVersion).not.toBe(held.pdfVersion);
  });

  it("is taken for 30 days after Zenodo published the record, and given up leaves the report's PDF as it was", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    // Gone live 40 days ago, on Zenodo 10 days ago: the days count from Zenodo's record.
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { activatedAt: Date.now() - 40 * DAY, zenodoPublishedAt: Date.now() - 10 * DAY }));
    const file = await uploaded(world);
    expect(await attach(world, key, file)).toBeNull();
    await world.author.mutation(api.reports.nextPdf.dropNextPdfFor, { workspaceId: world.own, key });
    const kept = await row(world.t, key);
    expect(kept.nextPdf).toBeUndefined();
    expect(await fileRow(world, kept.pdf!.file)).not.toBeNull();
    expect(await fileRow(world, file)).toBeNull();
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { zenodoPublishedAt: Date.now() - 31 * DAY }));
    await expect(world.author.mutation(api.reports.nextPdf.startNextUpload, { workspaceId: world.own, key })).rejects.toMatchObject(refused("CONFLICT"));
    const late = await uploaded(world);
    expect(await attach(world, key, late)).toMatch(/30 days/);
    expect(await fileRow(world, late)).toBeNull();
  });

  it("stays as it was sent while the changes wait for a reviewer, and goes when they are approved after the 30 days", async () => {
    const world = await setup();
    const { key, reportId } = await live(world);
    await setReview(world, true);
    const before = (await row(world.t, key)).pdf!;
    const file = await uploaded(world);
    expect(await attach(world, key, file)).toBeNull();
    await world.t.mutation(internal.reports.nextPdf.finish, { reportId, at: (await row(world.t, key)).nextPdf!.at, pages: 14 });
    await change(world, key, "A corrected title");
    expect(await read(world.author, world.own, key)).toMatchObject({ changes: "review", nextPdf: { name: "corrected.pdf" } });
    await expect(attach(world, key, await uploaded(world))).rejects.toMatchObject(refused("CONFLICT"));
    await expect(world.author.mutation(api.reports.nextPdf.dropNextPdfFor, { workspaceId: world.own, key })).rejects.toMatchObject(refused("CONFLICT"));
    // Approved once Zenodo no longer takes a new file: the changes go live, the PDF stays the report's own.
    await world.t.run((ctx) => ctx.db.patch("reports", reportId, { zenodoPublishedAt: Date.now() - 31 * DAY }));
    await world.reviewer.mutation(api.reports.review.decideChanges, { key, decision: "approve", seenAt: (await reviewed(world, key)).correction!.at });
    const after = await row(world.t, key);
    expect(after).toMatchObject({ title: "A corrected title", pdf: { file: before.file } });
    expect(after.nextPdf).toBeUndefined();
    expect(after.filePending).toBeUndefined();
    expect(await fileRow(world, file)).toBeNull();
  });
});

describe("the reviewers' list", () => {
  it("finds a report by its key", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline", false)]);
    await checked(world, [passed("byline", false)], world.author, world.lab);
    const found = await world.reviewer.query(api.reports.review.page, { page: 1, q: key.toLowerCase() });
    expect(found.rows.map((row) => row.key)).toEqual([key]);
  });
});

describe("a reviewer's own edit", () => {
  it("is the report's at once, recorded, and refused while the author's changes wait or the report changed since", async () => {
    const world = await setup();
    const { key } = await live(world);
    const opened = (await row(world.t, key)).updatedAt;
    const edit = (seenAt: number, title: string) => world.reviewer.action(api.reports.checks.editDetails, { key, seenAt, metadata: details(title) });
    await expect(edit(opened, "Shade trees and maize yields")).rejects.toMatchObject(refused("VALIDATION_ERROR"));
    expect(await edit(opened, "Fixed by a reviewer")).toBe("Title");
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "live", title: "Fixed by a reviewer", deposit: "queued" });
    // The form it was made from is now behind the report.
    await expect(edit(opened, "From the stale form")).rejects.toMatchObject(refused("CONFLICT"));
    await setReview(world, true);
    await change(world, key, "The author's own change");
    await expect(edit((await row(world.t, key)).updatedAt, "Over the author's change")).rejects.toMatchObject(refused("CONFLICT"));
    expect((await reviewed(world, key)).reviews).toMatchObject([{ decision: "edit", note: "Title" }]);
  });

  it("has the page Openscholar added to the PDF written again with it, from the PDF as uploaded", async () => {
    const world = await setup({ humanReview: true });
    const { key } = await checked(world, [passed("byline")]);
    const report = await row(world.t, key);
    const doc = await PDFDocument.create();
    doc.addPage([300, 400]).drawText("The report's own page", { x: 20, y: 300, size: 12 });
    const original = await world.t.run(async (ctx) => ctx.storage.store(new Blob([(await doc.save()).slice()], { type: "application/pdf" })));
    await world.t.run((ctx) => ctx.db.patch("reports", report._id, { pdf: { ...report.pdf!, file: original, original, stamped: true, bylineBy: "added" } }));
    // The page is kept in R2 (convex/files/r2.ts), which these tests stand in for.
    stubUploads();
    const kept: ArrayBuffer[] = [];
    vi.stubGlobal("fetch", async (request: Request) => (request.method === "PUT" ? (kept.push(await request.arrayBuffer()), new Response(null)) : new Response(null, { status: 404 })));
    // Written with the edit, and saved with it: the PDF the details are read with already says them.
    await world.reviewer.action(api.reports.checks.editDetails, { key, seenAt: (await row(world.t, key)).updatedAt, metadata: details("Fixed by a reviewer") });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    const pdf = (await row(world.t, key)).pdf!;
    expect(pdf).toMatchObject({ original, stamped: true, bytes: kept[0]!.byteLength });
    expect(await fileRow(world, pdf.file)).not.toBeNull();
    const text = (await extractPdfJsTextPages(kept[0]!)).pages.map((page) => buildPageTextFromItems(page.items).text).join("\n");
    expect(text).toContain("The report's own page");
    expect(text).toContain("Fixed by a reviewer");
  });

  it("has a live report's Zenodo record sent the PDF its page was written again on", async () => {
    const world = await setup();
    const { key } = await live(world);
    const report = await row(world.t, key);
    // Archived on Zenodo, which takes a new file for 30 days.
    const doc = await PDFDocument.create();
    doc.addPage([300, 400]).drawText("The report's own page", { x: 20, y: 300, size: 12 });
    const original = await world.t.run(async (ctx) => ctx.storage.store(new Blob([(await doc.save()).slice()], { type: "application/pdf" })));
    await world.t.run((ctx) => ctx.db.patch("reports", report._id, { pdf: { ...report.pdf!, file: original, original, stamped: true, bylineBy: "added" }, registration: { ...report.registration, zenodo: true } }));
    stubUploads();
    vi.stubGlobal("fetch", async (request: Request) => new Response(null, { status: request.method === "PUT" ? 200 : 404 }));
    await world.reviewer.action(api.reports.checks.editDetails, { key, seenAt: (await row(world.t, key)).updatedAt, metadata: details("Fixed by a reviewer") });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    const after = await row(world.t, key);
    expect(after.pdf!.file).not.toBe(original);
    expect(after.filePending).toEqual({ at: after.pdf!.at, zenodo: true });
  });

  it("reaches a report that isn't live without making it so", async () => {
    const world = await setup({ humanReview: true });
    const { key } = await checked(world, [passed("byline")]);
    await world.reviewer.action(api.reports.checks.editDetails, { key, seenAt: (await row(world.t, key)).updatedAt, metadata: details("Tidied before approval") });
    expect(await read(world.author, world.own, key)).toMatchObject({ status: "passed", title: "Tidied before approval" });
  });
});
