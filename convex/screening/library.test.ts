// A screening reads an Evidence Library's records (plans/evidence-library-sources): the library turns the source into
// keys once, as the person who added it may read it, and the screening reads those records by key.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { seedCreditsForTest } from "../billing/billing.test-support";
import { encrypt } from "../lib/crypto";
import { personalWorkspaceOf } from "../workspaces/personal";
import { runReading } from "./reviewers.test-support";
import { setupScreeningWorkpool } from "./workpool.test-support";
import { createReadySetupFixture, settleScheduledWork } from "../../tests/helpers/evidence-library-setup-fixture";

const KEY = "1".repeat(64);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const record = (key: string, extra: Record<string, unknown> = {}) => ({ key, revision: 1, itemType: "JournalArticle", title: `Record ${key}`, abstract: "Tutors help", creators: [{ name: "Ada Okafor" }], year: 2021, venue: "A journal", url: null, crossRefs: {}, files: [], ...extra });

/** A running library whose service the screening reads, and the person who reads it in their own workspace. */
async function library(name: string) {
  const fixture = await createReadySetupFixture(name);
  // The fixture completed setup by hand. Its queued actions must not run against the screening’s fetch stub.
  await settleScheduledWork(fixture);
  const { t, created, clerkUserId } = fixture;
  const libraryId = created.libraryId;
  setupScreeningWorkpool(t);
  vi.stubEnv("ENCRYPTION_KEY", KEY);
  const { userId, workspaceId } = await t.run(async (ctx) => {
    const credential = (await ctx.db.query("evidenceLibraryCredentials").withIndex("by_libraryId", (q) => q.eq("libraryId", libraryId)).collect()).find((row) => row.credentialKey === "library-service")!;
    await ctx.db.patch("evidenceLibraryCredentials", credential._id, { encryptedValue: encrypt("machine-secret", KEY) });
    const userId = (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkUserId)).unique())!._id;
    await seedCreditsForTest(ctx, { userId, free: 100_000 });
    return { userId, workspaceId: await personalWorkspaceOf(ctx, userId) };
  });
  // A screening of the library's source, read by the screening's own reading.
  const screen = (source: Record<string, unknown>) => t.mutation(internal.screening.screenings.open, { userId, workspaceId, author: "user", name: "Library records", criteria: [{ text: "Is it randomized?", must: true }], rule: { each: 1, settle: "all", blind: "after" }, sources: [{ set: { kind: "evidenceLibrary", libraryId, source } as never, name: "Library" }], people: [userId], models: [], saveTo: { kind: "none" } });
  return { t, libraryId, clerkUserId, screen };
}

it("reads a library collection by the keys the library gave, as the person who added it", async () => {
  const { t, libraryId, clerkUserId, screen } = await library("libscreen");
  const calls: Array<{ path: string; body: unknown; headers: Record<string, string> }> = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ path: url.pathname, body, headers: init?.headers as Record<string, string> });
    if (url.pathname === "/api/v1/openscholar/sources/resolve") return Response.json({ keys: ["AAAAAAAA", "BBBBBBBB", "CCCCCCCC"], total: 3, truncated: false });
    if (url.pathname === "/api/v1/openscholar/records/batch") {
      const keys = body.keys as string[];
      // The library no longer shows one of them.
      return Response.json({ records: keys.filter((key) => key !== "BBBBBBBB").map((key) => (key === "AAAAAAAA" ? record(key, { crossRefs: { openalexId: "W7", doi: "10.1000/abc" }, files: [{ attachmentKey: "PDFAAAAA", filename: "a.pdf", contentType: "application/pdf" }] }) : record(key))), unread: [] });
    }
    return new Response("Not found", { status: 404 });
  }));
  const source = { readerCollection: "6f1c2a7e-0000-4000-8000-000000000001" };
  const { jobId } = await screen(source);
  await runReading(t);

  const results = await t.run((ctx) => ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId as Id<"screeningJobs">)).collect());
  expect(results.map((result) => result.paperKey).sort()).toEqual([`library:${libraryId}:AAAAAAAA`, `library:${libraryId}:CCCCCCCC`]);
  expect(results.find((result) => result.paperKey.endsWith("AAAAAAAA"))).toMatchObject({ title: "Record AAAAAAAA", authors: ["Ada Okafor"], publicationYear: 2021, venue: "A journal", doi: "10.1000/abc" });

  // The library was asked as the person, with its credential and the contract version.
  const resolve = calls.find((call) => call.path === "/api/v1/openscholar/sources/resolve")!;
  expect(resolve.body).toMatchObject({ reader: clerkUserId, source });
  expect(resolve.headers).toMatchObject({ Authorization: "Bearer machine-secret", "OpenScholar-Contract": "1" });
  // Read, the keys go.
  expect(await t.run((ctx) => ctx.db.query("paperSetKeys").collect())).toEqual([]);
});

it("leaves a private collection's source failed, saying the library refused it", async () => {
  const { t, screen } = await library("libscreen2");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "private", message: "This collection is private." }, { status: 403 })));
  const { jobId } = await screen({ readerCollection: "6f1c2a7e-0000-4000-8000-000000000002" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  await runReading(t);
  const sources = await t.run((ctx) => ctx.db.query("screeningSources").withIndex("by_job", (q) => q.eq("jobId", jobId as Id<"screeningJobs">)).collect());
  expect(sources).toMatchObject([{ state: "failed", failure: expect.stringMatching(/private/) }]);
  expect(await t.run((ctx) => ctx.db.query("screeningResults").collect())).toEqual([]);
});

it("asks for a source past one window of keys a window at a time", { tags: ["size"], timeout: 600_000 }, async () => {
  const { t, screen } = await library("libwindows");
  const held = Array.from({ length: 6_200 }, (_, i) => `K${String(i).padStart(7, "0")}`);
  const windows: Array<[number, number]> = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body));
    if (url.pathname === "/api/v1/openscholar/sources/resolve") {
      windows.push([body.first, body.last]);
      return Response.json({ keys: held.slice(body.first - 1, body.last), total: held.length, truncated: false });
    }
    return Response.json({ records: (body.keys as string[]).map((key) => record(key)), unread: [] });
  }));
  await screen({ library: true });
  await runReading(t);
  // A window at a time, each as wide as one: the screening learns where the source ends from what a window gives back.
  expect(windows.slice(0, 2)).toEqual([[1, 5_000], [5_001, 10_000]]);
});
