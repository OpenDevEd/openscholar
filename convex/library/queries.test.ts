import { convexTest } from "convex-test";
import { toPaperKey } from "../../lib/papers/paper-ref";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { exportedTitles } from "../exports.test-support";
import { personalWorkspaceOf } from "../workspaces/personal";
import { madeBy } from "../workspaces/actor.test-support";
import { personalRatingRow } from "../ratings";
import { paperOf } from "../lib/paperRef.test-support";

// Helper: create a user directly in the mock DB, return user doc
async function seedUser(
  t: ReturnType<typeof convexTest>,
  clerkId: string,
  email: string,
  overrides: Partial<{
    libraryItemCount: number;
  }> = {},
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId,
      email,
      firstName: "Test",
      lastName: "User",
      state: "active" as const,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastLoginAt: Date.now(),
    });
    await ctx.db.insert("libraryCounts", { workspaceId: await personalWorkspaceOf(ctx, userId), count: overrides.libraryItemCount ?? 0 });
    return await ctx.db.get("users", userId);
  });
}

// Helper: seed a library item for a given userId
async function seedLibraryItem(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
  overrides: Partial<{
    openalexId: string;
    rating: number;
    title: string;
    authors: string[];
    doi: string;
    abstract: string;
    publicationYear: number;
    journal: string;
    citedByCount: number;
    isOpenAccess: boolean;
    oaStatus: string;
    searchableText: string;
    savedAt: number;
    updatedAt: number;
  }> = {}
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const title = overrides.title ?? "Default Title";
    const authors = overrides.authors ?? ["Author A"];
    const abstract = overrides.abstract ?? "Default abstract text";
    const searchableText =
      overrides.searchableText ?? [title, abstract, authors].join(" ");

    const id = await ctx.db.insert("libraryItems", {
      userId,
      ...paperOf(overrides.openalexId ?? `https://openalex.org/W${now}`),
      rating: overrides.rating ?? 3,
      title,
      authors,
      doi: overrides.doi,
      abstract,
      publicationYear: overrides.publicationYear,
      journal: overrides.journal,
      citedByCount: overrides.citedByCount,
      isOpenAccess: overrides.isOpenAccess,
      oaStatus: overrides.oaStatus,
      searchableText,
      savedAt: overrides.savedAt ?? now,
      updatedAt: overrides.updatedAt ?? now,
    });
    return await ctx.db.get("libraryItems", id);
  });
}

describe("browseLibrary", () => {
  it("returns paginated results for authenticated user sorted by savedAt desc (default)", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    // Seed items with different savedAt values
    await seedLibraryItem(t, user!._id, {
      title: "Paper A",
      savedAt: 1000,
      openalexId: "https://openalex.org/WA",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Paper C",
      savedAt: 3000,
      openalexId: "https://openalex.org/WC",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Paper B",
      savedAt: 2000,
      openalexId: "https://openalex.org/WB",
    });

    const result = await asUser.query(api.library.queries.browseLibrary, {
      sortBy: "savedAt",
      sortOrder: "desc",
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(3);
    expect(result.page[0].title).toBe("Paper C");
    expect(result.page[1].title).toBe("Paper B");
    expect(result.page[2].title).toBe("Paper A");
    expect(result.isDone).toBe(true);
  });

  it('sorts by rating asc when sortBy="rating", sortOrder="asc"', async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "High rated",
      rating: 5,
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Low rated",
      rating: 1,
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Mid rated",
      rating: 3,
      openalexId: "https://openalex.org/W3",
    });

    const result = await asUser.query(api.library.queries.browseLibrary, {
      sortBy: "rating",
      sortOrder: "asc",
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(3);
    expect(result.page[0].title).toBe("Low rated");
    expect(result.page[1].title).toBe("Mid rated");
    expect(result.page[2].title).toBe("High rated");
  });

  it('sorts by publicationYear desc when sortBy="publicationYear", sortOrder="desc"', async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "Old paper",
      publicationYear: 2010,
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "New paper",
      publicationYear: 2024,
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Mid paper",
      publicationYear: 2018,
      openalexId: "https://openalex.org/W3",
    });

    const result = await asUser.query(api.library.queries.browseLibrary, {
      sortBy: "publicationYear",
      sortOrder: "desc",
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(3);
    expect(result.page[0].title).toBe("New paper");
    expect(result.page[1].title).toBe("Mid paper");
    expect(result.page[2].title).toBe("Old paper");
  });

  it('sorts by citedByCount desc when sortBy="citedByCount", sortOrder="desc"', async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "Low cited",
      citedByCount: 4,
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "High cited",
      citedByCount: 18,
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Mid cited",
      citedByCount: 9,
      openalexId: "https://openalex.org/W3",
    });

    const result = await asUser.query(api.library.queries.browseLibrary, {
      sortBy: "citedByCount",
      sortOrder: "desc",
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(3);
    expect(result.page[0].title).toBe("High cited");
    expect(result.page[1].title).toBe("Mid cited");
    expect(result.page[2].title).toBe("Low cited");
  });

  it("filters to items with rating >= minRating when minRating is provided", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "1 star",
      rating: 1,
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "3 star",
      rating: 3,
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user!._id, {
      title: "5 star",
      rating: 5,
      openalexId: "https://openalex.org/W3",
    });

    const result = await asUser.query(api.library.queries.browseLibrary, {
      sortBy: "savedAt",
      sortOrder: "desc",
      minRating: 3,
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(2);
    expect(result.page.every((item: { rating?: number; title: string }) => item.rating! >= 3)).toBe(true);
  });

  it("applies maxRating and savedBefore together when they are provided", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "Older 2 star",
      rating: 2,
      savedAt: 1000,
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Older 5 star",
      rating: 5,
      savedAt: 1500,
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Recent 2 star",
      rating: 2,
      savedAt: 4000,
      openalexId: "https://openalex.org/W3",
    });

    const result = await asUser.query(api.library.queries.browseLibrary, {
      sortBy: "savedAt",
      sortOrder: "desc",
      maxRating: 2,
      savedBefore: 2000,
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(1);
    expect(result.page[0].title).toBe("Older 2 star");
  });

  it("returns empty page when user has no library items", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    const result = await asUser.query(api.library.queries.browseLibrary, {
      sortBy: "savedAt",
      sortOrder: "desc",
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(0);
    expect(result.isDone).toBe(true);
  });

  it("does NOT return items belonging to other users", async () => {
    const t = convexTest(schema);
    const user1 = await seedUser(t, "clerk_user1", "user1@test.com");
    const user2 = await seedUser(t, "clerk_user2", "user2@test.com");
    const asUser1 = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user1!._id, {
      title: "User1 paper",
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user2!._id, {
      title: "User2 paper",
      openalexId: "https://openalex.org/W2",
    });

    const result = await asUser1.query(api.library.queries.browseLibrary, {
      sortBy: "savedAt",
      sortOrder: "desc",
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(1);
    expect(result.page[0].title).toBe("User1 paper");
  });
});

describe("searchLibrary", () => {
  it("sorts searched items using the requested sort order across pages", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "Gamma machine paper",
      searchableText: "machine gamma paper",
      savedAt: 3000,
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Alpha machine paper",
      searchableText: "machine alpha paper",
      savedAt: 1000,
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Beta machine paper",
      searchableText: "machine beta paper",
      savedAt: 2000,
      openalexId: "https://openalex.org/W3",
    });

    const firstPage = await asUser.query(api.library.queries.searchLibrary, {
      searchText: "machine",
      sortBy: "title",
      sortOrder: "asc",
      paginationOpts: { numItems: 2, cursor: null },
    });

    expect(firstPage.page.map((item) => item.title)).toEqual([
      "Alpha machine paper",
      "Beta machine paper",
    ]);
    expect(firstPage.total).toEqual({ count: 3, capped: false });
    expect(firstPage.isDone).toBe(false);

    const secondPage = await asUser.query(api.library.queries.searchLibrary, {
      searchText: "machine",
      sortBy: "title",
      sortOrder: "asc",
      paginationOpts: { numItems: 2, cursor: firstPage.continueCursor },
    });

    expect(secondPage.page.map((item) => item.title)).toEqual([
      "Gamma machine paper",
    ]);
    expect(secondPage.total).toEqual(firstPage.total);
    expect(secondPage.isDone).toBe(true);
  });

  it("returns results matching search text against searchableText field", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "Machine Learning for Climate",
      searchableText: "Machine Learning for Climate some abstract Author A",
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Quantum Computing Algorithms",
      searchableText: "Quantum Computing Algorithms quantum theory Author B",
      openalexId: "https://openalex.org/W2",
    });

    const result = await asUser.query(api.library.queries.searchLibrary, {
      searchText: "Machine Learning",
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page.length).toBeGreaterThanOrEqual(1);
    expect(result.page.some((item: { rating?: number; title: string }) => item.title.includes("Machine"))).toBe(
      true
    );
  });

  it("filters by minRating when provided (rating >= N)", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "ML Paper Low",
      rating: 1,
      searchableText: "machine learning low rated paper",
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "ML Paper High",
      rating: 5,
      searchableText: "machine learning high rated paper",
      openalexId: "https://openalex.org/W2",
    });

    const result = await asUser.query(api.library.queries.searchLibrary, {
      searchText: "machine learning",
      minRating: 4,
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.total).toEqual({ count: 1, capped: false });
    expect(result.page.every((item: { rating?: number; title: string }) => item.rating! >= 4)).toBe(true);
  });

  it("returns empty page when search text matches nothing", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "Machine Learning Paper",
      searchableText: "Machine Learning Paper abstract Author A",
      openalexId: "https://openalex.org/W1",
    });

    const result = await asUser.query(api.library.queries.searchLibrary, {
      searchText: "xyznonexistentquerythatmatchesnothing",
      paginationOpts: { numItems: 10, cursor: null },
    });

    expect(result.page).toHaveLength(0);
  });

  it("does NOT return items belonging to other users", async () => {
    const t = convexTest(schema);
    const user1 = await seedUser(t, "clerk_user1", "user1@test.com");
    const user2 = await seedUser(t, "clerk_user2", "user2@test.com");
    const asUser1 = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user1!._id, {
      title: "User1 ML Paper",
      searchableText: "machine learning user1 paper",
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user2!._id, {
      title: "User2 ML Paper",
      searchableText: "machine learning user2 paper",
      openalexId: "https://openalex.org/W2",
    });

    const result = await asUser1.query(api.library.queries.searchLibrary, {
      searchText: "machine learning",
      paginationOpts: { numItems: 10, cursor: null },
    });

    // Should only contain user1's paper
    expect(
      result.page.every((item: { rating?: number; title: string }) => item.title.includes("User1"))
    ).toBe(true);
  });
});

describe("a filtered library view, read page by page", () => {
  it("keeps each page's place when a paper before it is removed", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });
    const items: Array<Awaited<ReturnType<typeof seedLibraryItem>>> = [];
    for (let i = 1; i <= 4; i++) items.push(await seedLibraryItem(t, user!._id, { title: `Paper ${i}`, rating: 4, savedAt: 1_000 - i, openalexId: `https://openalex.org/W${i}` }));
    const view = { sortBy: "savedAt" as const, sortOrder: "desc" as const, minRating: 3 };
    const read = (cursor: string | null, endCursor?: string) => asUser.query(api.library.queries.browseLibrary, { ...view, paginationOpts: { cursor, numItems: 2, ...(endCursor ? { endCursor } : {}) } });
    const first = await read(null);
    const second = await read(first.continueCursor);

    await t.run((ctx) => ctx.db.delete("libraryItems", items[0]!._id));
    // The page hook asks again for each page between the cursors it already has.
    const again = [...(await read(null, first.continueCursor)).page, ...(await read(first.continueCursor, second.continueCursor)).page];
    expect(again.map((item) => item.title)).toEqual(["Paper 2", "Paper 3", "Paper 4"]);
  });

  it("returns every match once, in the view's order, as an export reads it", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });
    const collectionId = (await asUser.mutation(api.library.collections.createCollection, { name: "Picked" })).id;
    for (let i = 0; i < 24; i++) {
      const item = await seedLibraryItem(t, user!._id, { title: `Paper ${i}`, rating: (i % 5) + 1, publicationYear: 2010 + (i % 12), savedAt: 1_000 + i, openalexId: `https://openalex.org/W${i}` });
      if (i % 3 !== 0) await asUser.mutation(api.library.collections.addToCollection, { collectionId, libraryItemId: item!._id });
    }
    const view = { sortBy: "savedAt" as const, sortOrder: "desc" as const, minRating: 2, maxRating: 4, yearFrom: 2012, collectionId };
    const exported = await exportedTitles(t, asUser, view);

    const expected = Array.from({ length: 24 }, (_, i) => i)
      .filter((i) => i % 3 !== 0 && (i % 5) + 1 >= 2 && (i % 5) + 1 <= 4 && 2010 + (i % 12) >= 2012)
      .reverse()
      .map((i) => `Paper ${i}`);
    expect(expected.length).toBeGreaterThan(4);
    expect(exported).toEqual(expected);
    expect(await asUser.query(api.library.queries.getLibraryFilteredCount, view)).toEqual({ count: expected.length, capped: false });
  });
});

describe("getLibraryCount", () => {
  it("returns 0 for user with no items", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    const count = await asUser.query(api.library.queries.getLibraryCount, {});

    expect(count).toBe(0);
  });

  it("returns the stored counter for user with multiple items", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com", {
      libraryItemCount: 3,
    });
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user!._id, {
      openalexId: "https://openalex.org/W3",
    });

    const count = await asUser.query(api.library.queries.getLibraryCount, {});

    expect(count).toBe(3);
  });


  it("does NOT count items belonging to other users", async () => {
    const t = convexTest(schema);
    const user1 = await seedUser(t, "clerk_user1", "user1@test.com", {
      libraryItemCount: 2,
    });
    const user2 = await seedUser(t, "clerk_user2", "user2@test.com", {
      libraryItemCount: 1,
    });
    const asUser1 = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user1!._id, {
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user1!._id, {
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user2!._id, {
      openalexId: "https://openalex.org/W3",
    });

    const count = await asUser1.query(api.library.queries.getLibraryCount, {});

    expect(count).toBe(2);
  });

});

describe("getLibraryFilteredCount", () => {
  it("returns the collection item count when only collection filtering is active", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com", {
      libraryItemCount: 3,
    });
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    const collectionId = (await asUser.mutation(api.library.collections.createCollection, { name: "Focus set" })).id;
    const otherCollectionId = (await asUser.mutation(api.library.collections.createCollection, { name: "Other set" })).id;

    const item1 = await seedLibraryItem(t, user!._id, {
      title: "Paper 1",
      openalexId: "https://openalex.org/W1",
    });
    const item2 = await seedLibraryItem(t, user!._id, {
      title: "Paper 2",
      openalexId: "https://openalex.org/W2",
    });
    const item3 = await seedLibraryItem(t, user!._id, {
      title: "Paper 3",
      openalexId: "https://openalex.org/W3",
    });

    await asUser.mutation(api.library.collections.addToCollection, {
      collectionId,
      libraryItemId: item1!._id,
    });
    await asUser.mutation(api.library.collections.addToCollection, {
      collectionId,
      libraryItemId: item2!._id,
    });
    await asUser.mutation(api.library.collections.addToCollection, {
      collectionId: otherCollectionId,
      libraryItemId: item3!._id,
    });

    const count = await asUser.query(api.library.queries.getLibraryFilteredCount, {
      sortBy: "savedAt",
      sortOrder: "desc",
      collectionId,
    });

    expect(count).toEqual({ count: 2, capped: false });
  });

  it("returns the exact filtered count for search and numeric filters", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com", {
      libraryItemCount: 4,
    });
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await seedLibraryItem(t, user!._id, {
      title: "Keep Alpha",
      abstract: "machine learning methods",
      rating: 4,
      publicationYear: 2022,
      openalexId: "https://openalex.org/W1",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Keep Beta",
      abstract: "machine learning benchmark",
      rating: 5,
      publicationYear: 2021,
      openalexId: "https://openalex.org/W2",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Wrong year",
      abstract: "machine learning archive",
      rating: 5,
      publicationYear: 2018,
      openalexId: "https://openalex.org/W3",
    });
    await seedLibraryItem(t, user!._id, {
      title: "Wrong topic",
      abstract: "biology only",
      rating: 5,
      publicationYear: 2022,
      openalexId: "https://openalex.org/W4",
    });

    const count = await asUser.query(api.library.queries.getLibraryFilteredCount, {
      sortBy: "savedAt",
      sortOrder: "desc",
      searchText: "machine",
      minRating: 4,
      yearFrom: 2020,
    });

    expect(count).toEqual({ count: 2, capped: false });
  });

});

describe("library counter", () => {

  it("saveToLibrary increments counter for new items", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W1",
      rating: 3,
      title: "Paper 1",
    });
    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W2",
      rating: 4,
      title: "Paper 2",
    });

    const count = await asUser.query(api.library.queries.getLibraryCount, {});
    expect(count).toBe(2);
  });

  it("saveToLibrary re-rate does not double-count", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W1",
      rating: 3,
      title: "Paper 1",
    });
    // Re-rate same paper
    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W1",
      rating: 5,
      title: "Paper 1",
    });

    const count = await asUser.query(api.library.queries.getLibraryCount, {});
    expect(count).toBe(1);
  });

  it("removeFromLibrary decrements counter", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W1",
      rating: 3,
      title: "Paper 1",
    });
    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W2",
      rating: 4,
      title: "Paper 2",
    });

    await asUser.mutation(api.library.mutations.removeFromLibrary, {
      paper: "https://openalex.org/W1",
    });

    const count = await asUser.query(api.library.queries.getLibraryCount, {});
    expect(count).toBe(1);
  });

  it("removeFromLibrary with non-existent item does not change counter", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W1",
      rating: 3,
      title: "Paper 1",
    });

    await asUser.mutation(api.library.mutations.removeFromLibrary, {
      paper: "https://openalex.org/W999",
    });

    const count = await asUser.query(api.library.queries.getLibraryCount, {});
    expect(count).toBe(1);
  });

  it("counter does not go below zero", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    // Save and remove to get counter to 0
    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W1",
      rating: 3,
      title: "Paper 1",
    });
    await asUser.mutation(api.library.mutations.removeFromLibrary, {
      paper: "https://openalex.org/W1",
    });

    const count = await asUser.query(api.library.queries.getLibraryCount, {});
    expect(count).toBe(0);

    // Try removing a non-existent item -- counter should stay at 0
    await asUser.mutation(api.library.mutations.removeFromLibrary, {
      paper: "https://openalex.org/W999",
    });

    const countAfter = await asUser.query(api.library.queries.getLibraryCount, {});
    expect(countAfter).toBe(0);
  });

  it("save-remove-save sequence maintains correct count", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    // Save A
    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W101",
      rating: 3,
      title: "Paper A",
    });
    // Save B
    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W102",
      rating: 4,
      title: "Paper B",
    });
    // Remove A
    await asUser.mutation(api.library.mutations.removeFromLibrary, {
      paper: "https://openalex.org/W101",
    });
    // Save C
    await asUser.mutation(api.library.mutations.saveToLibrary, {
      paper: "https://openalex.org/W103",
      rating: 5,
      title: "Paper C",
    });

    const count = await asUser.query(api.library.queries.getLibraryCount, {});
    expect(count).toBe(2);
  });


});

describe("removeFromLibrary", () => {
  it("removes the person's paper and returns it so Undo can put it back", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    const item = await seedLibraryItem(t, user!._id, {
      openalexId: "https://openalex.org/W1",
      rating: 4,
    });

    const removed = await asUser.mutation(api.library.mutations.removeFromLibrary, {
      paper: "https://openalex.org/W1",
    });

    // What Undo needs is kept on the server, under the ID the removal returns.
    expect(await t.run(async (ctx) => await ctx.db.get("libraryRemovals", removed.undo!.args.removalId))).toMatchObject({ item: { paperKey: "openalex:W1", rating: 4, savedAt: item!.savedAt } });
    const deleted = await t.run(async (ctx) => await ctx.db.get("libraryItems", item!._id));
    expect(deleted).toBeNull();
  });

  it("leaves another person's copy of the paper alone", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const user2 = await seedUser(t, "clerk_user2", "user2@test.com");
    const asUser1 = t.withIdentity({ subject: "clerk_user1" });

    const otherItem = await seedLibraryItem(t, user2!._id, {
      openalexId: "https://openalex.org/W1",
    });

    const removed = await asUser1.mutation(api.library.mutations.removeFromLibrary, {
      paper: "https://openalex.org/W1",
    });

    expect(removed.undo).toBeUndefined();
    const kept = await t.run(async (ctx) => await ctx.db.get("libraryItems", otherItem!._id));
    expect(kept).not.toBeNull();
  });
});

describe("saving without a rating", () => {
  const paper = { paper: "https://openalex.org/W1", title: "Paper 1" };

  it("saves an unrated paper and keeps a saved rating when saved again without one", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    const { id: itemId } = await asUser.mutation(api.library.mutations.saveToLibrary, paper);
    expect((await t.run(async (ctx) => await ctx.db.get("libraryItems", itemId)))?.rating).toBeUndefined();

    await asUser.mutation(api.library.mutations.saveToLibrary, { ...paper, rating: 4 });
    await asUser.mutation(api.library.mutations.saveToLibrary, paper);

    expect((await t.run(async (ctx) => await ctx.db.get("libraryItems", itemId)))?.rating).toBe(4);
    expect(await asUser.query(api.library.queries.getLibraryCount, {})).toBe(1);
  });

  it("saves a paper from any source but an upload, keeping what finds it elsewhere when it is saved again without it", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });
    const fromZotero = { paper: "zotero:group:42:ABCD1234", title: "From Zotero" };

    const { id } = await asUser.mutation(api.library.mutations.saveToLibrary, { ...fromZotero, crossRefs: { doi: "10.1000/Example" } });
    await asUser.mutation(api.library.mutations.saveToLibrary, fromZotero);
    expect(await t.run(async (ctx) => await ctx.db.get("libraryItems", id))).toMatchObject({ paperKey: "zotero:group:42:ABCD1234", crossRefs: { doi: "10.1000/example" } });
    // An uploaded PDF's file stays with its job.
    await expect(asUser.mutation(api.library.mutations.saveToLibrary, { paper: "upload:kg2storage", title: "Uploaded" })).rejects.toThrow(/can't be saved to a library/);
  });

  it("clears a rating without removing the paper", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    const { id: itemId } = await asUser.mutation(api.library.mutations.saveToLibrary, { ...paper, rating: 2 });
    await asUser.mutation(api.library.mutations.setLibraryRating, { paper: paper.paper, rating: null });

    const item = await t.run(async (ctx) => await ctx.db.get("libraryItems", itemId));
    expect(item).not.toBeNull();
    expect(item?.rating).toBeUndefined();
    expect(await asUser.query(api.library.queries.getLibraryCount, {})).toBe(1);
  });

  it("leaves unrated papers out of a rating filter", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    await asUser.mutation(api.library.mutations.saveToLibrary, paper);
    await asUser.mutation(api.library.mutations.saveToLibrary, { paper: "https://openalex.org/W2", title: "Paper 2", rating: 1 });

    for (const sortBy of ["savedAt", "rating"] as const) {
      const result = await asUser.query(api.library.queries.browseLibrary, {
        sortBy,
        sortOrder: "desc",
        maxRating: 3,
        paginationOpts: { numItems: 10, cursor: null },
      });
      expect(result.page.map((item) => item.title)).toEqual(["Paper 2"]);
    }
  });

  it("puts a removed paper back with its rating, saved date and collections", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    const collectionId = (await asUser.mutation(api.library.collections.createCollection, { name: "Reading" })).id;
    const { id: itemId } = await asUser.mutation(api.library.mutations.saveToLibrary, { ...paper, rating: 5 });
    await asUser.mutation(api.library.collections.addToCollection, { collectionId, libraryItemId: itemId });
    const savedAt = (await t.run(async (ctx) => await ctx.db.get("libraryItems", itemId)))!.savedAt;

    const removed = await asUser.mutation(api.library.mutations.removeFromLibrary, { paper: paper.paper });
    expect(await asUser.query(api.library.queries.getLibraryCount, {})).toBe(0);

    const { id: restoredId } = await asUser.mutation(api.library.mutations.restoreLibraryItem, removed.undo!.args);
    // An undo works once, and never for someone else's removal.
    await expect(asUser.mutation(api.library.mutations.restoreLibraryItem, removed.undo!.args)).rejects.toThrow(/no longer be undone/);

    const restored = await t.run(async (ctx) => await ctx.db.get("libraryItems", restoredId));
    expect(restored).toMatchObject({ paperKey: toPaperKey(paper.paper), rating: 5, savedAt });
    const holding = await asUser.query(api.library.collections.listCollections, { paginationOpts: { cursor: null, numItems: 10 }, paper: paper.paper });
    expect(holding.page.filter((c) => c.containsItem).map((c) => c._id)).toEqual([collectionId]);
    const collection = await t.run(async (ctx) => await ctx.db.get("collections", collectionId));
    expect(collection?.itemCount).toBe(1);
    expect(await asUser.query(api.library.queries.getLibraryCount, {})).toBe(1);
  });

  it("keeps a removal for a day, then forgets it", async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema);
      await seedUser(t, "clerk_user1", "user1@test.com");
      const asUser = t.withIdentity({ subject: "clerk_user1" });
      await asUser.mutation(api.library.mutations.saveToLibrary, paper);
      const removed = await asUser.mutation(api.library.mutations.removeFromLibrary, { paper: paper.paper });
      await seedUser(t, "clerk_user2", "user2@test.com");
      await expect(t.withIdentity({ subject: "clerk_user2" }).mutation(api.library.mutations.restoreLibraryItem, removed.undo!.args)).rejects.toThrow(/no longer be undone/);

      // Past its day, it can't be undone, whether or not the cleanup has run yet.
      vi.setSystemTime(Date.now() + 24 * 60 * 60_000 + 1);
      await expect(asUser.mutation(api.library.mutations.restoreLibraryItem, removed.undo!.args)).rejects.toThrow(/no longer be undone/);
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      await expect(asUser.mutation(api.library.mutations.restoreLibraryItem, removed.undo!.args)).rejects.toThrow(/no longer be undone/);
      expect(await t.run((ctx) => ctx.db.query("libraryRemovals").take(1))).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts a paper back in every collection it was in, even when rows of a deleted collection came first", { tags: ["size"] }, async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });
    const { id: itemId } = await asUser.mutation(api.library.mutations.saveToLibrary, paper);
    // 600 rows a deleted collection left behind, older than the live ones.
    const gone = (await asUser.mutation(api.library.collections.createCollection, { name: "Gone" })).id;
    await t.run(async (ctx) => {
      for (let i = 0; i < 600; i++) await ctx.db.insert("libraryItemCollections", { collectionId: gone, libraryItemId: itemId, assignedAt: i });
      await ctx.db.delete("collections", gone);
    });
    const live = [];
    for (const name of ["One", "Two", "Three"]) {
      const collectionId = (await asUser.mutation(api.library.collections.createCollection, { name })).id;
      await asUser.mutation(api.library.collections.addToCollection, { collectionId, libraryItemId: itemId });
      live.push(collectionId);
    }

    const removed = await asUser.mutation(api.library.mutations.removeFromLibrary, { paper: paper.paper });
    const { id: restoredId } = await asUser.mutation(api.library.mutations.restoreLibraryItem, removed.undo!.args);
    await t.finishAllScheduledFunctions(() => {});

    const memberships = await t.run((ctx) => ctx.db.query("libraryItemCollections").withIndex("by_item", (q) => q.eq("libraryItemId", restoredId)).take(10));
    expect(memberships.map((membership) => membership.collectionId).sort()).toEqual([...live].sort());
    // The removed paper's own rows are all gone.
    expect(await t.run((ctx) => ctx.db.query("libraryItemCollections").withIndex("by_item", (q) => q.eq("libraryItemId", itemId)).take(1))).toEqual([]);
  });

  it("deletes every membership of a deleted collection, however many, so none is left behind", { tags: ["size"] }, async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });
    const collectionId = (await asUser.mutation(api.library.collections.createCollection, { name: "Big" })).id;
    const { id: itemId } = await asUser.mutation(api.library.mutations.saveToLibrary, paper);
    // More than one transaction deletes.
    for (let start = 0; start < 2_500; start += 500) {
      await t.run(async (ctx) => {
        for (let i = start; i < start + 500; i++) await ctx.db.insert("libraryItemCollections", { collectionId, libraryItemId: itemId, assignedAt: i });
      });
    }
    await asUser.mutation(api.library.collections.deleteCollection, { collectionId });
    await t.finishAllScheduledFunctions(() => {});
    expect(await t.run((ctx) => ctx.db.query("libraryItemCollections").withIndex("by_collection", (q) => q.eq("collectionId", collectionId)).take(1))).toEqual([]);
  });

  it("rates a saved paper with the person's own rating, the one search cards show, which stays when the paper leaves the library", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });
    const ratings = async () =>
      await t.run(async (ctx) => {
        const own = (await personalRatingRow(ctx, user!._id, paper.paper))?.rating ?? null;
        const saved = (await ctx.db.query("libraryItems").collect()).find((item) => item.paperKey === toPaperKey(paper.paper));
        return { own, library: saved ? (saved.rating ?? null) : "not saved" };
      });

    await asUser.mutation(api.library.mutations.saveToLibrary, { ...paper, rating: 3 });
    expect(await ratings()).toEqual({ own: 3, library: 3 });

    await asUser.mutation(api.library.mutations.setLibraryRating, { paper: paper.paper, rating: null });
    expect(await ratings()).toEqual({ own: null, library: null });

    await asUser.mutation(api.library.mutations.saveToLibrary, { ...paper, rating: 5 });
    const removed = await asUser.mutation(api.library.mutations.removeFromLibrary, { paper: paper.paper });
    expect(await ratings()).toEqual({ own: 5, library: "not saved" });

    await asUser.mutation(api.library.mutations.restoreLibraryItem, removed.undo!.args);
    expect(await ratings()).toEqual({ own: 5, library: 5 });
  });

  it("adds an unsaved paper to a collection by saving it once, and takes it out without unsaving it", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    const asUser = t.withIdentity({ subject: "clerk_user1" });

    const collectionId = (await asUser.mutation(api.library.collections.createCollection, { name: "Reading" })).id;
    await asUser.mutation(api.library.mutations.setPaperInCollection, { paper, collectionId, inCollection: true });
    await asUser.mutation(api.library.mutations.setPaperInCollection, { paper, collectionId, inCollection: true });

    const saved = await asUser.query(api.library.queries.savedPaper, { paper: paper.paper });
    expect(saved?.inCollection).toBe(true);
    expect(await asUser.query(api.library.queries.getLibraryCount, {})).toBe(1);
    expect((await t.run(async (ctx) => await ctx.db.get("collections", collectionId)))?.itemCount).toBe(1);

    await asUser.mutation(api.library.mutations.setPaperInCollection, { paper, collectionId, inCollection: false });

    expect(await asUser.query(api.library.queries.savedPaper, { paper: paper.paper })).toEqual({
      libraryItemId: saved!.libraryItemId,
      inCollection: false,
    });
    expect((await t.run(async (ctx) => await ctx.db.get("collections", collectionId)))?.itemCount).toBe(0);
  });

  it("won't put a paper in another person's collection", async () => {
    const t = convexTest(schema);
    await seedUser(t, "clerk_user1", "user1@test.com");
    await seedUser(t, "clerk_user2", "user2@test.com");
    const asUser1 = t.withIdentity({ subject: "clerk_user1" });
    const asUser2 = t.withIdentity({ subject: "clerk_user2" });

    const collectionId = (await asUser2.mutation(api.library.collections.createCollection, { name: "Theirs" })).id;

    await expect(
      asUser1.mutation(api.library.mutations.setPaperInCollection, { paper, collectionId, inCollection: true }),
    ).rejects.toThrow();
    expect(await asUser1.query(api.library.queries.getLibraryCount, {})).toBe(0);
  });
});

describe("undoing a library change (#342)", () => {
  const paper = { paper: "https://openalex.org/W1", title: "Paper 1" };
  const { saveToLibrary, setLibraryRating, removeFromLibrary, restoreLibraryItem, setPaperInCollection } = api.library.mutations;
  const [REMOVE, RATE, IN_COLLECTION, CHANGE] = ["library/mutations:removeFromLibrary", "library/mutations:setLibraryRating", "library/mutations:setPaperInCollection", "research/records:change"] as const;
  /** The undo, once it's checked to go through the action expected. */
  function through<Undo extends { path: string }, Path extends Undo["path"]>(undo: Undo | undefined, path: Path) {
    if (undo?.path !== path) throw new Error(`Expected an undo through ${path}, got ${undo?.path}.`);
    return undo as Extract<Undo, { path: Path }>;
  }
  // A save and a place in a collection are told apart by when they were made, so each step here takes a second.
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: 1_800_000_000_000 }));
  afterEach(() => void vi.useRealTimers());
  async function library() {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_user1", "user1@test.com");
    const signedIn = t.withIdentity({ subject: "clerk_user1" });
    const mutation = ((...args: unknown[]) => {
      vi.advanceTimersByTime(1_000);
      return (signedIn.mutation as (...args: unknown[]) => unknown)(...args);
    }) as unknown as typeof signedIn.mutation;
    const onCards = () =>
      t.run(async (ctx) => (await personalRatingRow(ctx, user!._id, paper.paper))?.rating ?? null);
    return {
      t, mutation, onCards,
      count: () => signedIn.query(api.library.queries.getLibraryCount, {}),
      rating: async () => (await t.run((ctx) => ctx.db.query("libraryItems").first()))?.rating,
      rateOnCards: (rating: number | null) => mutation(api.research.records.change, { accountId: "clerk_user1", requestId: `rate-${Date.now()}`, command: { kind: "rating", paperId: paper.paper, rating } }),
    };
  }

  it("removes a paper its save added, unless the paper changed in between", async () => {
    const { mutation, count, onCards, rateOnCards } = await library();
    const saved = await mutation(saveToLibrary, paper);
    const unsaved = await mutation(removeFromLibrary, through(saved.undo, REMOVE).args);
    expect(await count()).toBe(0);
    // Put back, it's the save it was, so the save can be undone again.
    await mutation(restoreLibraryItem, unsaved.undo!.args);
    expect(await count()).toBe(1);
    await mutation(removeFromLibrary, through(saved.undo, REMOVE).args);
    expect(await count()).toBe(0);
    // Saved afresh, it isn't the paper that save added.
    await mutation(saveToLibrary, paper);
    await expect(mutation(removeFromLibrary, through(saved.undo, REMOVE).args)).rejects.toThrow(/changed since/);
    await mutation(removeFromLibrary, { paper: paper.paper });

    // Rated since its save: undoing the save leaves it. Once that rating is undone, the save can be undone.
    const second = await mutation(saveToLibrary, paper);
    const rated = await mutation(setLibraryRating, { paper: paper.paper, rating: 3 });
    await expect(mutation(removeFromLibrary, through(second.undo, REMOVE).args)).rejects.toThrow(/changed since/);
    await mutation(setLibraryRating, through(rated.undo, RATE).args);
    // Rated on a search card alone since: removing the paper would clear that rating, so it stays too.
    await rateOnCards(5);
    await expect(mutation(removeFromLibrary, through(second.undo, REMOVE).args)).rejects.toThrow(/changed since/);
    expect([await count(), await onCards()]).toEqual([1, 5]);
    await rateOnCards(null);
    await mutation(removeFromLibrary, through(second.undo, REMOVE).args);
    expect(await count()).toBe(0);
  });

  it("leaves a paper put in a collection since its save, and keeps its save and its places through a removal that's undone", async () => {
    const { t, mutation, count } = await library();
    const { id: collectionId } = await mutation(api.library.collections.createCollection, { name: "Reading" });
    const items = async () => (await t.run((ctx) => ctx.db.get("collections", collectionId)))?.itemCount;
    const saved = await mutation(saveToLibrary, paper);
    const added = await mutation(setPaperInCollection, { paper, collectionId, inCollection: true });
    // Undoing the save would take the paper out of the collection.
    await expect(mutation(removeFromLibrary, through(saved.undo, REMOVE).args)).rejects.toThrow(/changed since/);
    expect([await count(), await items()]).toEqual([1, 1]);

    // Removed and put back, it's the same save in the same place, so both steps can still be undone, newest first.
    const removed = await mutation(removeFromLibrary, { paper: paper.paper });
    await mutation(restoreLibraryItem, removed.undo!.args);
    expect([await count(), await items()]).toEqual([1, 1]);
    await mutation(setPaperInCollection, added.undo!.args);
    await mutation(removeFromLibrary, through(saved.undo, REMOVE).args);
    expect([await count(), await items()]).toEqual([0, 0]);
  });

  it("puts the person's rating back to what it was, and refuses once it has changed", async () => {
    const { mutation, rating, onCards, rateOnCards } = await library();
    await mutation(saveToLibrary, paper);
    const rated = await mutation(saveToLibrary, { ...paper, rating: 4 });
    expect(rated.undo).toMatchObject({ path: RATE, args: { paper: "openalex:W1", rating: null, expect: { rating: 4 } } });
    const rerated = await mutation(setLibraryRating, { paper: paper.paper, rating: 2 });
    await expect(mutation(setLibraryRating, through(rated.undo, RATE).args)).rejects.toThrow(/changed since/);
    await mutation(setLibraryRating, through(rerated.undo, RATE).args);
    expect([await rating(), await onCards()]).toEqual([4, 4]);
    // Setting what it already is, and saving again without a rating, change nothing: no undo.
    expect((await mutation(setLibraryRating, { paper: paper.paper, rating: 4 })).undo).toBeUndefined();
    expect((await mutation(saveToLibrary, paper)).undo).toBeUndefined();

    // Rated on a search card since: it's the same rating, which the library follows, so the undo is refused.
    await rateOnCards(5);
    expect([await rating(), await onCards()]).toEqual([5, 5]);
    await expect(mutation(setLibraryRating, through(rated.undo, RATE).args)).rejects.toThrow(/changed since/);

    // A paper removed and saved afresh with the same rating isn't the paper the undo was for.
    const first = await mutation(setLibraryRating, { paper: paper.paper, rating: 3 });
    await mutation(removeFromLibrary, { paper: paper.paper });
    await mutation(saveToLibrary, { ...paper, rating: 3 });
    await expect(mutation(setLibraryRating, through(first.undo, RATE).args)).rejects.toThrow(/changed since/);
    await expect(mutation(setLibraryRating, { paper: "https://openalex.org/W9", rating: 1 })).rejects.toThrow(/isn't in the library/);
  });

  it("shows the rating a paper had on search cards once it's saved, and an undone save leaves the person's rating as it was", async () => {
    const { mutation, rating, onCards, rateOnCards } = await library();
    await rateOnCards(4);
    // Saved with no rating: the library shows the person's 4, and undoing the save leaves it.
    const saved = await mutation(saveToLibrary, paper);
    expect(await rating()).toBe(4);
    await mutation(removeFromLibrary, through(saved.undo, REMOVE).args);
    expect(await onCards()).toBe(4);
    // Saved with another rating: undoing the save puts the 4 back.
    const rerated = await mutation(saveToLibrary, { ...paper, rating: 2 });
    expect(await onCards()).toBe(2);
    await mutation(removeFromLibrary, through(rerated.undo, REMOVE).args);
    expect(await onCards()).toBe(4);

    // Not in the library: clearing its rating clears the person's, and the undo puts it back.
    const cleared = await mutation(setLibraryRating, { paper: paper.paper, rating: null });
    expect(await onCards()).toBeNull();
    await mutation(api.research.records.change, { accountId: "clerk_user1", requestId: "undo-clear", ...through(cleared.undo, CHANGE).args });
    expect(await onCards()).toBe(4);
  });

  it("reverses only the collection change it made, by the paper's ID, and says so when the paper or the collection is gone", async () => {
    const { t, mutation, count } = await library();
    const { id: collectionId } = await mutation(api.library.collections.createCollection, { name: "Reading" });
    const items = async () => (await t.run((ctx) => ctx.db.get("collections", collectionId)))?.itemCount;

    const added = await mutation(setPaperInCollection, { paper, collectionId, inCollection: true });
    expect(added.undo).toMatchObject({ path: IN_COLLECTION, args: { paper: { paper: "openalex:W1" }, collectionId, inCollection: false } });
    // Already there: no undo, so undoing never takes out a paper this call didn't put in.
    expect((await mutation(setPaperInCollection, { paper, collectionId, inCollection: true })).undo).toBeUndefined();
    const takenOut = await mutation(setPaperInCollection, added.undo!.args);
    expect([await items(), await count()]).toEqual([0, 1]);
    // Already out: no undo either.
    expect((await mutation(setPaperInCollection, { paper, collectionId, inCollection: false })).undo).toBeUndefined();
    // Put back by that undo, by its ID alone, it has its place again: the add can be undone once more.
    await mutation(setPaperInCollection, takenOut.undo!.args);
    await mutation(setPaperInCollection, added.undo!.args);
    expect(await items()).toBe(0);
    // Put in again by hand, it's a new place, which the first add's undo leaves.
    await mutation(setPaperInCollection, { paper, collectionId, inCollection: true });
    await expect(mutation(setPaperInCollection, added.undo!.args)).rejects.toThrow(/put in the collection again/);
    expect(await items()).toBe(1);

    const out = await mutation(setPaperInCollection, { paper, collectionId, inCollection: false });
    await mutation(removeFromLibrary, { paper: paper.paper });
    await expect(mutation(setPaperInCollection, out.undo!.args)).rejects.toThrow(/no longer in the library/);
    // Saved afresh, it isn't the paper that was taken out.
    await mutation(saveToLibrary, paper);
    await expect(mutation(setPaperInCollection, out.undo!.args)).rejects.toThrow(/saved again/);
    expect(await items()).toBe(0);
    await mutation(api.library.collections.deleteCollection, { collectionId });
    await expect(mutation(setPaperInCollection, added.undo!.args)).rejects.toThrow(/no longer exists/);
  });
});

describe("the library as the assistant reads it", () => {
  it("lists saved papers a page at a time, narrowed by rating, a collection, years or words, with how many match", async () => {
    const t = convexTest(schema);
    const user = await seedUser(t, "clerk_reader", "reader@test.com", { libraryItemCount: 3 });
    const other = await seedUser(t, "clerk_other", "other@test.com", { libraryItemCount: 1 });
    const asUser = t.withIdentity({ subject: "clerk_reader" });
    const papers = (args: Parameters<typeof asUser.query<typeof api.library.queries.papers>>[1] = {}) => asUser.query(api.library.queries.papers, args);

    const tutoring = await seedLibraryItem(t, user!._id, { title: "Tutoring at scale", authors: ["Ada Okafor"], rating: 5, publicationYear: 2020, journal: "Journal of Trials", savedAt: Date.UTC(2026, 8, 1), openalexId: "https://openalex.org/W1" });
    const phones = await seedLibraryItem(t, user!._id, { title: "Phones and literacy", publicationYear: 2022, savedAt: Date.UTC(2026, 8, 2), openalexId: "https://openalex.org/W2" });
    await seedLibraryItem(t, user!._id, { title: "School feeding", rating: 2, publicationYear: 2018, savedAt: Date.UTC(2026, 8, 3), openalexId: "https://openalex.org/W3" });
    await seedLibraryItem(t, other!._id, { title: "Someone else's paper", openalexId: "https://openalex.org/W4" });
    const collectionId = await t.run(async (ctx) => {
      // The second paper was saved without a rating.
      await ctx.db.patch("libraryItems", phones!._id, { rating: undefined });
      const id = await ctx.db.insert("collections", { ...(await madeBy(ctx, user!._id)), name: "Chapter 2", sortName: ("Chapter 2").toLowerCase(), itemCount: 2, createdAt: 1, updatedAt: 1 });
      for (const item of [tutoring!, phones!]) await ctx.db.insert("libraryItemCollections", { collectionId: id, libraryItemId: item._id, assignedAt: 1 });
      // A place in a collection deleted since, not yet cleared away, isn't one.
      const gone = await ctx.db.insert("collections", { ...(await madeBy(ctx, user!._id)), name: "Deleted", sortName: ("Deleted").toLowerCase(), itemCount: 1, createdAt: 1, updatedAt: 1 });
      const workspaceId = await personalWorkspaceOf(ctx, user!._id);
      const feeding = await ctx.db.query("libraryItems").withIndex("by_workspace_paperKey", (q) => q.eq("workspaceId", workspaceId).eq("paperKey", "openalex:W3")).unique();
      await ctx.db.insert("libraryItemCollections", { collectionId: gone, libraryItemId: feeding!._id, assignedAt: 1 });
      await ctx.db.delete("collections", gone);
      return id;
    });
    // Filtered counts are a moment behind the writes: let the count queue catch up.
    await t.finishAllScheduledFunctions(() => {});

    // The whole library, newest saved first, each paper with what the assistant needs to act on it.
    const all = await papers();
    expect(all.total).toBe(3);
    expect(all.next).toBeUndefined();
    expect(all.papers.map((paper) => paper.title)).toEqual(["School feeding", "Phones and literacy", "Tutoring at scale"]);
    expect(all.papers[2]).toEqual({ libraryItemId: tutoring!._id, id: "openalex:W1", title: "Tutoring at scale", authors: "Ada Okafor", year: 2020, journal: "Journal of Trials", rating: 5, inCollection: true, savedOn: "2026-09-01" });
    // Which papers are in no collection shows on the list itself.
    expect(all.papers.map((paper) => paper.inCollection)).toEqual([false, true, true]);
    // A model that fills in every argument sends null or false for what it doesn't mean: that reads as left out.
    expect((await papers({ search: null, collectionId: null, rated: null, minRating: null, maxRating: null, yearFrom: null, yearTo: null, sort: null, ascending: false, cursor: null })).total).toBe(3);

    // The ones they haven't rated, the ones they have, and a rating range.
    expect((await papers({ rated: false })).papers.map((paper) => paper.title)).toEqual(["Phones and literacy"]);
    expect((await papers({ rated: true })).papers).toHaveLength(2);
    // A narrowed list has no total: counting it is its own read, so a page and a count never share one.
    expect((await papers({ rated: true })).total).toBeUndefined();
    const count = (args: Parameters<typeof asUser.query<typeof api.library.queries.countPapers>>[1] = {}) => asUser.query(api.library.queries.countPapers, args);
    expect([await count({ rated: true }), await count({ rated: false }), await count({ search: "literacy" }), await count({ collectionId, minRating: 4 }), await count()]).toEqual([{ count: 2 }, { count: 1 }, { count: 1 }, { count: 1 }, { count: 3 }]);
    expect((await papers({ minRating: 4 })).papers.map((paper) => paper.title)).toEqual(["Tutoring at scale"]);
    await expect(papers({ rated: false, minRating: 4 })).rejects.toThrow(/not both/);
    // One collection, a span of years, words, and another order.
    expect(await papers({ collectionId })).toMatchObject({ total: 2, papers: [{ title: "Phones and literacy" }, { title: "Tutoring at scale" }] });
    expect((await papers({ yearFrom: 2019, yearTo: 2021 })).papers.map((paper) => paper.title)).toEqual(["Tutoring at scale"]);
    expect((await papers({ search: "literacy" })).papers.map((paper) => paper.title)).toEqual(["Phones and literacy"]);
    expect((await papers({ sort: "year", ascending: true })).papers.map((paper) => paper.year)).toEqual([2018, 2020, 2022]);

    // More than a page: the next one carries on where this stopped.
    for (let i = 0; i < 22; i++) await seedLibraryItem(t, user!._id, { title: `Paper ${i}`, savedAt: Date.UTC(2026, 9, 1) + i, openalexId: `https://openalex.org/W${100 + i}` });
    await t.run(async (ctx) => {
      const workspaceId = await personalWorkspaceOf(ctx, user!._id);
      const row = await ctx.db.query("libraryCounts").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)).unique();
      await ctx.db.patch("libraryCounts", row!._id, { count: 25 });
    });
    const first = await papers();
    expect(first).toMatchObject({ total: 25, next: expect.any(String) });
    expect(first.papers).toHaveLength(20);
    const second = await papers({ cursor: first.next });
    expect(second.papers).toHaveLength(5);
    expect(second.next).toBeUndefined();
    expect(new Set([...first.papers, ...second.papers].map((paper) => paper.id)).size).toBe(25);
  }, 60_000);
});
