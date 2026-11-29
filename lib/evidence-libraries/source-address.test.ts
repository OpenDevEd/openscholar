import { describe, expect, it } from "vitest";
import { fittingCollectionName, parseSourceAddress, sourceAddress, type LibrarySource } from "./source-address";

describe("a pasted library address as a source", () => {
  it("reads the search page as a search with its filters and sort, a whole library or one collection", () => {
    expect(parseSourceAddress("https://aied.example.org/lib?search=tutoring&type=journalArticle&sort=desc&page=3&referrer=x")).toEqual({
      origin: "https://aied.example.org",
      source: { search: "search=tutoring&type=journalArticle&sort=desc" },
    });
    expect(parseSourceAddress("aied.example.org/lib")).toEqual({ origin: "https://aied.example.org", source: { library: true } });
    expect(parseSourceAddress("https://aied.example.org/")).toEqual({ origin: "https://aied.example.org", source: { library: true } });
    expect(parseSourceAddress("https://aied.example.org/lib?collections=ABCD1234")).toEqual({ origin: "https://aied.example.org", source: { libraryCollection: "ABCD1234" } });
    // An order is kept: taking the first N takes the ones the page showed first.
    expect(parseSourceAddress("https://aied.example.org/lib?collections=ABCD1234&sort=asc")).toEqual({ origin: "https://aied.example.org", source: { search: "collections=ABCD1234&sort=asc" } });
    expect(parseSourceAddress("https://aied.example.org/lib?sort=desc")).toEqual({ origin: "https://aied.example.org", source: { search: "sort=desc" } });
    // Two collections, or a collection with words, are a search.
    expect(parseSourceAddress("https://aied.example.org/lib?collections=ABCD1234,EFGH5678")).toMatchObject({ source: { search: "collections=ABCD1234%2CEFGH5678" } });
  });

  it("reads a record's page as that record and a reader's collection as that collection, in any language", () => {
    expect(parseSourceAddress("https://aied.example.org/fr/lib/27BGDU89")).toEqual({ origin: "https://aied.example.org", source: { records: ["27BGDU89"] } });
    expect(parseSourceAddress("https://aied.example.org/profile/reader-1?collectionId=6f1c")).toEqual({ origin: "https://aied.example.org", source: { readerCollection: "6f1c" } });
    expect(parseSourceAddress("https://aied.example.org/en/profile/reader-1?collectionId=6f1c&search=coaching")).toMatchObject({ source: { search: "search=coaching", readerCollection: "6f1c" } });
  });

  it("says why it can't read an address", () => {
    expect(parseSourceAddress("https://aied.example.org/profile/reader-1")).toEqual({ error: "profile" });
    expect(parseSourceAddress("https://aied.example.org/digests/2026-10")).toEqual({ error: "unknownPage" });
    expect(parseSourceAddress("ftp://aied.example.org/lib")).toEqual({ error: "notAddress" });
    expect(parseSourceAddress("https://aied.example.org/lib/lowercase")).toEqual({ error: "notFound" });
  });
});

it("names a new library collection within the library's 24 characters", () => {
  expect(fittingCollectionName("Included in tutoring", "tutoring")).toBe("Included in tutoring");
  expect(fittingCollectionName("Included in Randomized trials", "Randomized trials")).toBe("Randomized trials");
  expect(fittingCollectionName("Included in a very long search name", "a very long search name here")).toBe("a very long search name…");
});

it("links every source to a community page that reads back as the same source", () => {
  const sources: LibrarySource[] = [{ library: true }, { libraryCollection: "ABCD1234" }, { search: "search=tutoring&type=journalArticle" }, { readerCollection: "6f1c" }, { search: "search=coaching", readerCollection: "6f1c" }, { records: ["ABCD1234"] }];
  for (const source of sources) expect(parseSourceAddress(sourceAddress("https://aied.example.org/", source)!)).toEqual({ origin: "https://aied.example.org", source });
  // Several records together have no page of their own.
  expect(sourceAddress("https://aied.example.org", { records: ["ABCD1234", "EFGH5678"] })).toBeNull();
});
