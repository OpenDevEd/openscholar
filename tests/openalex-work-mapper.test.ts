import { describe, it, expect } from "vitest";
import { mapOpenAlexWorkToPaperData } from "../lib/openalex/work-mapper";

/**
 * Pure tests for mapOpenAlexWorkToPaperData — the work-to-PaperData
 * mapper lifted out of convex/extraction/actions.ts. No fetch, no env.
 */

describe("mapOpenAlexWorkToPaperData — id + title", () => {
  it("names the work by its key", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1234",
      display_name: "Title",
    });
    expect(paper.paper).toBe("openalex:W1234");
  });

  it("falls back to empty string when id is missing", () => {
    const paper = mapOpenAlexWorkToPaperData({ display_name: "Title" });
    expect(paper.paper).toBe("");
  });

  it("falls back to 'Untitled' when display_name is missing", () => {
    const paper = mapOpenAlexWorkToPaperData({ id: "https://openalex.org/W1" });
    expect(paper.title).toBe("Untitled");
  });
});

describe("mapOpenAlexWorkToPaperData — abstract reconstruction", () => {
  it("reconstructs the abstract from an inverted index", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      abstract_inverted_index: {
        Hello: [0],
        world: [1],
      },
    });
    expect(paper.abstract).toBe("Hello world");
  });

  it("keeps the publisher's markup and the last word at a shared position", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      abstract_inverted_index: { "<p>First": [0], old: [1], "new</p>": [1] },
    });
    expect(paper.abstract).toBe("<p>First new</p>");
  });

  it("leaves abstract undefined when no inverted index is present", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
    });
    expect(paper.abstract).toBeUndefined();
  });
});

describe("mapOpenAlexWorkToPaperData — authors", () => {
  it("extracts author display names from authorships", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      authorships: [
        { author: { display_name: "Ada Lovelace" } },
        { author: { display_name: "Alan Turing" } },
      ],
    });
    expect(paper.authors).toEqual(["Ada Lovelace", "Alan Turing"]);
  });

  it("filters out authorships with missing display_name", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      authorships: [
        { author: { display_name: "A" } },
        { author: {} },
        {},
        { author: { display_name: "B" } },
      ],
    });
    expect(paper.authors).toEqual(["A", "B"]);
  });

  it("returns empty array when authorships is missing", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
    });
    expect(paper.authors).toEqual([]);
  });
});

describe("mapOpenAlexWorkToPaperData — open access", () => {
  it("keeps an open access landing page separate from a known PDF URL", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      open_access: { oa_url: "https://example.com/paper", is_oa: true },
    });
    expect(paper.oaUrl).toBe("https://example.com/paper");
    expect(paper.pdfUrl).toBeUndefined();
    expect(paper.isOpenAccess).toBe(true);
  });

  it("keeps access unknown when the source does not report it", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
    });
    expect(paper.isOpenAccess).toBeUndefined();
    expect(paper.pdfUrl).toBeUndefined();
  });
});

describe("mapOpenAlexWorkToPaperData — simple passthrough fields", () => {
  it("passes doi and publicationYear through when present", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      doi: "https://doi.org/10.1234/abc",
      publication_year: 2024,
    });
    expect(paper.doi).toBe("https://doi.org/10.1234/abc");
    expect(paper.publicationYear).toBe(2024);
  });

  it("leaves doi and publicationYear undefined when missing", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
    });
    expect(paper.doi).toBeUndefined();
    expect(paper.publicationYear).toBeUndefined();
  });
});

describe("mapOpenAlexWorkToPaperData — citation count", () => {
  it("extracts cited_by_count when present", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      cited_by_count: 42,
    });
    expect(paper.citedByCount).toBe(42);
  });

  // OpenAlex returns 0 for never-cited papers and that is real signal,
  // not noise — the chat prompt should still render it. This locks the
  // distinction between `?? undefined` (preserves 0) and `|| undefined`
  // (drops 0).
  it("preserves cited_by_count of 0 (never-cited paper, not 'unknown')", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      cited_by_count: 0,
    });
    expect(paper.citedByCount).toBe(0);
  });

  it("leaves citedByCount undefined when cited_by_count is missing", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
    });
    expect(paper.citedByCount).toBeUndefined();
  });
});

describe("mapOpenAlexWorkToPaperData — venue name", () => {
  it("extracts venueName from primary_location.source.display_name", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      primary_location: { source: { display_name: "Nature" } },
    });
    expect(paper.venueName).toBe("Nature");
  });

  it("leaves venueName undefined when primary_location is missing", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
    });
    expect(paper.venueName).toBeUndefined();
  });

  it("leaves venueName undefined when source is missing on primary_location", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      primary_location: {},
    });
    expect(paper.venueName).toBeUndefined();
  });

  it("leaves venueName undefined when display_name is missing on source", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      primary_location: { source: {} },
    });
    expect(paper.venueName).toBeUndefined();
  });
});

describe("mapOpenAlexWorkToPaperData — work type", () => {
  it("extracts workType from the OpenAlex `type` field", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
      type: "review",
    });
    expect(paper.workType).toBe("review");
  });

  it("leaves workType undefined when type is missing", () => {
    const paper = mapOpenAlexWorkToPaperData({
      id: "https://openalex.org/W1",
      display_name: "T",
    });
    expect(paper.workType).toBeUndefined();
  });
});
