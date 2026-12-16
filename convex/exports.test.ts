import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { digestOpaqueToken } from "./lib/opaqueTokenDigest";
import { EXPORT_LINK_MS } from "../lib/export";
import { exportLibrary, exportParts } from "./exports.test-support";
import { parseImportFile } from "../lib/import";
import { importSearchRecord, serializeSearch } from "../lib/research/records";
import { personalWorkspaceOf } from "./workspaces/actor";
import { paperOf } from "./lib/paperRef.test-support";

const view = { sortBy: "savedAt" as const, sortOrder: "desc" as const };

async function seed(t: ReturnType<typeof convexTest>, clerkId: string, titles: string[]) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId, email: `${clerkId}@example.org`, state: "active", createdAt: 1, updatedAt: 1 });
    for (const [i, title] of titles.entries()) {
      await ctx.db.insert("libraryItems", { userId, ...paperOf(`https://openalex.org/W${clerkId}${i}`), title, searchableText: title, savedAt: 1_000 + i, updatedAt: 1_000 + i });
    }
    return userId;
  });
}

afterEach(() => vi.useRealTimers());

describe("library export", () => {
  it("writes the person's view as CSV, quoting what needs it", async () => {
    const t = convexTest(schema);
    await seed(t, "owner", ["Plain title", 'Has "quotes", and commas']);
    await seed(t, "someone_else", ["Not theirs"]);
    const { response, text } = await exportLibrary(t, t.withIdentity({ subject: "owner" }), view, "csv");

    expect(response.headers.get("Content-Disposition")).toMatch(/^attachment; filename="library-export-\d{4}-\d{2}-\d{2}\.csv"$/);
    const [header, ...rows] = text.trimEnd().split("\n");
    // Excel reads a CSV as UTF-8 only after a byte order mark.
    expect(header).toBe("\ufeffabstract,authors,authorsUnparsed,citedByCount,doi,isOpenAccess,journal,oaStatus,oaUrl,pdfUrl,workType,metadataRecoveredAt,openalexId,paper,publicationYear,rating,savedAt,title,updatedAt");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain(',"Has ""quotes"", and commas",');
    expect(text).not.toContain("Not theirs");
  });

  it("writes JSON that counts its papers at the end", async () => {
    const t = convexTest(schema);
    await seed(t, "owner", ["One", "Two"]);
    const { text } = await exportLibrary(t, t.withIdentity({ subject: "owner" }), view);

    expect(JSON.parse(text)).toMatchObject({ totalItems: 2, items: [{ title: "Two" }, { title: "One" }] });
  });

  it("works once", async () => {
    const t = convexTest(schema);
    await seed(t, "owner", ["One"]);
    const { token, response } = await exportLibrary(t, t.withIdentity({ subject: "owner" }), view);

    expect(response.status).toBe(200);
    expect((await t.fetch(`/export?token=${token}`)).status).toBe(410);
    expect((await t.fetch("/export?token=guessed")).status).toBe(410);
  });

  it("stops working when the link expires", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema);
    await seed(t, "owner", ["One"]);
    const as = t.withIdentity({ subject: "owner" });
    await as.mutation(api.exports.start, { digest: await digestOpaqueToken("late"), format: "csv", source: { kind: "library", view } });
    vi.advanceTimersByTime(EXPORT_LINK_MS + 1);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await t.fetch("/export?token=late")).status).toBe(410);
    expect(await t.run((ctx) => ctx.db.query("exports").take(1))).toEqual([]);
  });
});

describe("an export for a connection", () => {
  type Written = { url: string; name: string; rows: number; bytes: number; next?: string };
  it("writes the same file the pages' export downloads, and keeps it an hour at an address of its own", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema);
    const userId = await seed(t, "owner", ["Plain title", "Another"]);
    await seed(t, "someone_else", ["Not theirs"]);
    const workspaceId = await t.run((ctx) => personalWorkspaceOf(ctx, userId));
    const held = () => t.run(async (ctx) => Promise.all((await ctx.db.system.query("_storage").collect()).map(async (file) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(await (await ctx.storage.get(file._id))!.arrayBuffer()))));

    const file = (await t.action(internal.exports.fileForAccess, { userId, workspaceId, what: "library", format: "csv" })) as Written;
    expect(file).toMatchObject({ url: expect.stringMatching(/^https?:/), name: expect.stringMatching(/^library-export-\d{4}-\d{2}-\d{2}\.csv$/), rows: 2 });
    expect(file).not.toHaveProperty("next");
    const [text] = await held();
    // The file the pages' export downloads: its header, then the person's papers newest saved first, and nobody else's.
    const { text: paged } = await exportLibrary(t, t.withIdentity({ subject: "owner" }), view, "csv");
    expect(text).toBe(paged);
    expect(new TextEncoder().encode(text).byteLength).toBe(file.bytes);

    // Narrowed as the library's own list narrows it.
    expect(await t.action(internal.exports.fileForAccess, { userId, workspaceId, what: "library", format: "json", search: "another" })).toMatchObject({ rows: 1 });

    // After its hour the file is gone.
    vi.advanceTimersByTime(60 * 60_000 + 1);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await held()).toEqual([]);
  });

  it("ends a file at what one read holds, and writes what follows from where it says", async () => {
    const t = convexTest(schema);
    const userId = await seed(t, "reader", Array.from({ length: 501 }, (_, at) => `Paper ${at}`));
    const workspaceId = await t.run((ctx) => personalWorkspaceOf(ctx, userId));
    const first = (await t.action(internal.exports.fileForAccess, { userId, workspaceId, what: "library", format: "csv" })) as Written;
    expect(first).toMatchObject({ rows: 500, next: expect.any(String) });
    const rest = (await t.action(internal.exports.fileForAccess, { userId, workspaceId, what: "library", format: "csv", from: first.next })) as Written;
    expect(rest.rows).toBe(1);
    expect(rest).not.toHaveProperty("next");
  });
});

describe("search history export", () => {
  async function seedSearches(t: ReturnType<typeof convexTest>, clerkId: string, queries: string[]) {
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { clerkId, email: `${clerkId}@example.org`, state: "active", createdAt: 1, updatedAt: 1 });
      const owner = { workspaceId: await personalWorkspaceOf(ctx, userId), createdBy: userId };
      await ctx.db.insert("queryShortcuts", { ...owner, data: { shorthand: "rct", expansion: "randomized controlled trial", createdAt: 1 } });
      for (const [i, query] of queries.entries()) {
        const at = `2026-09-0${i + 1}T00:00:00.000Z`;
        const data = { id: `${clerkId}-${i}`, query, field: "title" as const, count: 10 + i, queryHistoryCount: 1, questionCount: 0, questionText: "", screeningQuestions: [], screeningResponses: [], createdAt: at, updatedAt: at, dateRange: { from: "2020-01-01", to: "2025-12-31" }, yearRange: [2020, 2025], workTypes: ["article", "preprint"], openAccessOnly: true, sortBy: "cited_by_count:desc" };
        await ctx.db.insert("searches", { ...owner, localId: data.id, revision: 1, data });
      }
    });
  }

  it("writes the person's searches newest first, with their shortcuts expanded, as the list the upload takes back", async () => {
    const t = convexTest(schema);
    await seedSearches(t, "owner", ["tutoring", "rct... AND reading, phonics", "unknown... AND maths"]);
    await seedSearches(t, "someone_else", ["not theirs"]);
    const as = t.withIdentity({ subject: "owner" });

    const json = await exportParts(t, as, { kind: "history" });
    expect(json.response.headers.get("Content-Disposition")).toBe('attachment; filename="search_history.json"');
    const csv = await exportParts(t, as, { kind: "history" }, "csv");
    for (const [format, content] of [["json", json.text], ["csv", csv.text]] as const) {
      const rows = parseImportFile(content, format).map(row => serializeSearch(importSearchRecord(row)));
      expect(rows.map(row => ({ query: row.query, count: row.count, field: row.field }))).toEqual([
        { count: 12, field: "title", query: "unknown... AND maths" },
        { count: 11, field: "title", query: "randomized controlled trial AND reading, phonics" },
        { count: 10, field: "title", query: "tutoring" },
      ]);
      expect(rows[1]).toMatchObject({ id: "import:owner-1", createdAt: "2026-09-02T00:00:00.000Z", dateRange: { from: "2020-01-01", to: "2025-12-31" }, yearRange: [2020, 2025], workTypes: ["article", "preprint"], openAccessOnly: true, sortBy: "cited_by_count:desc", importSource: { query: "rct... AND reading, phonics", resolution: "at_export" } });
      expect(rows[1].screeningResponses).toEqual([]);
    }
    expect(JSON.parse(json.text)).toMatchObject({ format: "openscholar.searches", version: 1, scope: "current search specifications" });
  });
});

describe("shortcut export", () => {
  it("writes the person's shortcuts as the list the Bookmarks page's upload takes back", async () => {
    const t = convexTest(schema);
    await t.run(async (ctx) => {
      for (const clerkId of ["owner", "someone_else"]) {
        const userId = await ctx.db.insert("users", { clerkId, email: `${clerkId}@example.org`, state: "active", createdAt: 1, updatedAt: 1 });
        await ctx.db.insert("queryShortcuts", { workspaceId: await personalWorkspaceOf(ctx, userId), createdBy: userId, data: { shorthand: "rct", expansion: `randomized, "controlled" trial by ${clerkId}`, createdAt: 1_700_000_000_000 }, sortName: "rct" });
      }
    });
    const as = t.withIdentity({ subject: "owner" });

    const json = await exportParts(t, as, { kind: "shortcuts" });
    expect(json.response.headers.get("Content-Disposition")).toBe('attachment; filename="bookmarks.json"');
    expect(JSON.parse(json.text)).toEqual([{ name: "rct", expansion: 'randomized, "controlled" trial by owner', createdAt: 1_700_000_000_000 }]);

    const csv = await exportParts(t, as, { kind: "shortcuts" }, "csv");
    expect(csv.text.trimEnd().split("\n")).toEqual(["\ufeffcreatedAt,expansion,name", '2023-11-14T22:13:20.000Z,"randomized, ""controlled"" trial by owner",rct']);
  });
});
