import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { activate, checked, details, live, passed, row, setReview, setup, sign, type World } from "./reports.test-support";

// The emails are sent by scheduled actions: the tests run them, with no mail service set up, and read what each
// report's record says was written.
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://openscholar.test");
  vi.stubEnv("EL_SMTP_HOST", "");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const emailed = async (world: World, key: string) => {
  await world.t.finishAllScheduledFunctions(vi.runAllTimers);
  const { _id } = await row(world.t, key);
  // Without registrars' accounts in these tests every registration is refused, which ./registration.test.ts covers. No
  // page is open in them either, so each reading tells its uploader its details are ready, which a test below covers.
  return world.t.run(async (ctx) => (await ctx.db.query("reportEmails").withIndex("by_reportId", (q) => q.eq("reportId", _id)).take(50)).filter((email) => email.event !== "Registration refused" && email.event !== "Details ready").map((email) => `${email.audience}: ${email.event}`).sort());
};
const decide = async (world: World, key: string, decision: "approve" | "decline" | "withdraw" | "reinstate", note?: string) =>
  world.reviewer.mutation(api.reports.review.decide, { key, decision, seenPdfAt: (await row(world.t, key)).pdf!.at, ...(note && { note }) });

/** What a form of changes opened now would be opened on: the changes that wait, else the live details. */
const openedOn = async (world: World, key: string) => {
  const report = await row(world.t, key);
  const details = await world.t.run((ctx) => ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", report._id)).unique());
  return details!.correction?.at ?? report.correctedAt ?? report.activatedAt!;
};

describe("the emails about a report", () => {
  it("tell whoever uploaded a PDF that its details are ready when they left before its reading finished, and nobody who saw them", async () => {
    const world = await setup();
    // The author starts a report in the organisation and its admin uploads the PDF.
    const upload = async (title: string) => {
      const key = await sign(world.author, world.lab);
      const file = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF-1.7 a report"], { type: "application/pdf" })));
      expect(await world.orgAdmin.mutation(api.reports.flow.attachPdf, { workspaceId: world.lab, key, file, name: "report.pdf" })).toBeNull();
      const { _id: reportId, pdf } = await row(world.t, key);
      return { key, finish: () => world.t.mutation(internal.reports.readingState.finish, { reportId, at: pdf!.at, pages: 12, metadata: details(title) }) };
    };
    const beat = (key: string) => world.orgAdmin.mutation(api.presence.heartbeat, { workspaceId: world.lab, kind: "report", id: key, sessionId: `page-${key}` });
    // What a finished reading went on to write, and to whom.
    const readyFor = async (key: string) => {
      const { _id } = await row(world.t, key);
      const sent = await world.t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((job) => job.name.includes("mailer") && job.args[0]?.reportId === _id && job.args[0]?.event === "details-ready"));
      return sent.map((job) => (job.args[0] as { report: { authorEmail: string | null } }).report.authorEmail);
    };

    // Its page open when the reading finished beats at once, and its details were seen: nothing is sent, even when the
    // page is closed straight after.
    const watched = await upload("Watched");
    await beat(watched.key);
    await watched.finish();
    const token = await beat(watched.key);
    await world.orgAdmin.mutation(api.presence.leave, { sessionToken: token });
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await readyFor(watched.key)).toEqual([]);

    // Its page closed before the reading finished, the admin who uploaded it hears, not the author who started it.
    const left = await upload("Left");
    await beat(left.key);
    vi.advanceTimersByTime(60_000);
    await world.t.finishInProgressScheduledFunctions();
    await left.finish();
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await readyFor(left.key)).toEqual(["orgadmin@test.local"]);
    const text = await world.t.run(async (ctx) => (await ctx.db.query("reportEmails").take(50)).find((email) => email.event === "Details ready" && email.subject.includes("Left"))!.text);
    expect(text).toContain(`https://openscholar.test/o/lab/publish?report=${left.key}`);
  });

  it("tell the team it went live and its author too, and nothing before", async () => {
    const world = await setup();
    const report = await checked(world, [passed("byline"), passed("harm")]);
    expect(await emailed(world, report.key)).toEqual([]);
    await activate(world, report.key);
    expect(await emailed(world, report.key)).toEqual(["author: Live", "team: Went live"]);
  });

  it("tell the team of a report waiting for review and of a request for one, and the author what the reviewer decided", async () => {
    const world = await setup({ humanReview: true });
    const waiting = await checked(world, [passed("byline")]);
    expect(await emailed(world, waiting.key)).toEqual(["team: Waiting for review"]);
    await decide(world, waiting.key, "approve");
    expect(await emailed(world, waiting.key)).toEqual(["author: Approved", "team: Waiting for review"]);

    await setReview(world, false);
    const failed = await checked(world, [passed("byline", false)], world.author, world.lab);
    expect(await emailed(world, failed.key)).toEqual([]);
    await world.author.mutation(api.reports.flow.requestReview, { workspaceId: world.lab, key: failed.key, comment: "It is there" });
    await decide(world, failed.key, "decline", "Not research");
    expect(await emailed(world, failed.key)).toEqual(["author: Declined", "team: Review requested"]);
    // The email carries the reviewer's note and the author's own words, and opens the report where its next step is:
    // in the organisation it was started in, not one step away in the author's own workspace.
    const text = await world.t.run(async (ctx) => (await ctx.db.query("reportEmails").take(50)).find((email) => email.event === "Declined")!.text);
    expect(text).toContain("Not research");
    expect(text).toContain(`https://openscholar.test/o/lab/publish?report=${failed.key}`);
  });

  it("tell an author their report was withdrawn and reinstated, and that a reviewer edited its details", async () => {
    const world = await setup();
    const { key } = await live(world);
    await decide(world, key, "withdraw", "Duplicate");
    await decide(world, key, "reinstate");
    await world.reviewer.mutation(internal.reports.review.saveEdit, { key, seenAt: (await row(world.t, key)).updatedAt, metadata: details("A better title") });
    expect(await emailed(world, key)).toEqual(["author: Details edited", "author: Live", "author: Reinstated", "author: Withdrawn", "team: Went live"]);
  });

  it("tell the team of changes that wait, and the author when they go live or are declined", async () => {
    const world = await setup({ humanReview: true });
    const { key, reportId } = await checked(world, [passed("byline")]);
    await decide(world, key, "approve");
    // What an approval sets off runs at once (activation.ts `activateApproved`), before its author can activate it.
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);
    await activate(world, key);
    const change = async (title: string) => {
      const report = await row(world.t, key);
      await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details(title), runId: `run-${title}`, from: { changesSince: await openedOn(world, key) } });
      await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: `run-${title}`, results: [passed("byline")], version: 1, metadata: details(title) });
      return (await world.t.run((ctx) => ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique()))!.correction!.at;
    };
    const first = await change("Second title");
    await world.reviewer.mutation(api.reports.review.decideChanges, { key, decision: "decline", seenAt: first, note: "No" });
    const second = await change("Third title");
    await world.reviewer.mutation(api.reports.review.decideChanges, { key, decision: "approve", seenAt: second });
    expect(await emailed(world, key)).toEqual([
      "author: Approved", "author: Changes declined", "author: Changes live", "author: Live",
      "team: Changes waiting for review", "team: Changes waiting for review", "team: Waiting for review", "team: Went live",
    ]);
  });

  it("quote the reviewer's note as it was when they decided, whatever the author did a moment later", async () => {
    const world = await setup({ humanReview: true });
    const { key, reportId } = await checked(world, [passed("byline")]);
    await decide(world, key, "approve");
    await activate(world, key);
    const report = await row(world.t, key);
    await world.author.mutation(internal.reports.checkRuns.start, { workspaceId: world.own, key, metadata: details("Another title"), runId: "run-note", from: { changesSince: report.activatedAt! } });
    await world.t.mutation(internal.reports.checkRuns.finish, { reportId, runId: "run-note", results: [passed("byline")], version: 1, metadata: details("Another title") });
    const at = (await world.t.run((ctx) => ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).unique()))!.correction!.at;
    await world.reviewer.mutation(api.reports.review.decideChanges, { key, decision: "decline", seenAt: at, note: "The title overclaims" });
    // Discarded before the email is written: the email still says why.
    await world.author.mutation(api.reports.flow.discardChanges, { workspaceId: world.own, key, seenAt: at });
    await emailed(world, key);
    const text = await world.t.run(async (ctx) => (await ctx.db.query("reportEmails").take(50)).find((email) => email.event === "Changes declined")!.text);
    expect(text).toContain("The title overclaims");
  });

  it("tell authors whose reports waited only for a reviewer once review is switched off", async () => {
    const world = await setup({ humanReview: true });
    const waiting = await checked(world, [passed("byline")]);
    const flagged = await checked(world, [passed("byline"), passed("research", false, false)], world.author, world.lab);
    await setReview(world, false);
    expect(await emailed(world, waiting.key)).toEqual(["author: Ready to activate", "team: Waiting for review"]);
    expect(await emailed(world, flagged.key)).toEqual(["team: Waiting for review"]);
  });
});
