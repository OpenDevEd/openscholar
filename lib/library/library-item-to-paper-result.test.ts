import { describe, expect, it } from "vitest";
import type { Doc } from "@/convex/_generated/dataModel";
import { libraryItemToPaperResult } from "./library-item-to-paper-result";

const item = (paperData?: string) => ({ paperKey: "openalex:W7", title: "Tutoring at scale", authors: ["Ada Okafor", "Ben Mwangi"], publicationYear: 2021, paperData }) as Doc<"libraryItems">;

describe("a saved paper as its card shows it", () => {
  it("is the record stored with it, or its saved fields when that isn't a paper's record", () => {
    const stored = { id: "https://openalex.org/W7", title: "Tutoring at scale", type: "article" };
    expect(libraryItemToPaperResult(item(JSON.stringify(stored)))).toMatchObject({ ...stored, publication_year: 2021, authorships: [{ author: { display_name: "Ada Okafor" } }, { author: { display_name: "Ben Mwangi" } }] });
    // A record with no ID of its own, text that isn't JSON, and no record at all: the card is built from what the library kept.
    for (const paperData of [JSON.stringify({ title: "Something else" }), "null", "not json", undefined]) {
      expect(libraryItemToPaperResult(item(paperData))).toMatchObject({ id: "https://openalex.org/W7", title: "Tutoring at scale", publication_year: 2021, authorships: [{ author: { display_name: "Ada Okafor" } }, { author: { display_name: "Ben Mwangi" } }] });
    }
  });
  it("keeps the saved name when a source author is missing and the next author’s profile when it matches", () => {
    const second = { author: { id: "https://openalex.org/A2", display_name: "Ben Mwangi" } };
    const saved = item(JSON.stringify({ id: "https://openalex.org/W7", authorships: [{ author: null }, second] }));

    expect(libraryItemToPaperResult(saved).authorships).toEqual([
      { author: { id: "", display_name: "Ada Okafor" } },
      second,
    ]);
  });
  it("retains profiles after unnamed authors were omitted from the saved or recovered byline", () => {
    const first = { author: { id: "https://openalex.org/A1", display_name: "Ada Okafor" } };
    const second = { author: { id: "https://openalex.org/A2", display_name: "Ben Mwangi" } };
    const saved = item(JSON.stringify({ id: "https://openalex.org/W7", authorships: [{ author: null }, first, { author: { display_name: " " } }, second] }));

    expect(libraryItemToPaperResult(saved).authorships).toEqual([first, second]);
    expect(libraryItemToPaperResult({ ...saved, authors: undefined }).authorships).toEqual([first, second]);
    expect(libraryItemToPaperResult({ ...saved, authors: ["Ben Mwangi", "Ada Okafor"] }).authorships?.[0].author.id).toBe("");
  });

  it("preserves unknown access and unparsed author text without inventing a status or authors", () => {
    const saved = { ...item(), authors: undefined, authorsUnparsed: "Smith, Jr., John, ليلى", isOpenAccess: true };
    const shown = libraryItemToPaperResult(saved);
    expect(shown.open_access).toEqual({ is_oa: true });
    expect(shown.authorships).toBeUndefined();
    expect(shown.authors_unparsed).toBe(saved.authorsUnparsed);
    expect(libraryItemToPaperResult(item()).open_access).toBeUndefined();
  });
});
