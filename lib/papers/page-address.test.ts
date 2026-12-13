import { describe, expect, it } from "vitest";
import { barePaperRequest, ourPaperPage, paperPageId, paperPath, paperSlug } from "./page-address";

describe("paper page addresses", () => {
  it("only checks bare work addresses early, keeping the requested case and a single via value", () => {
    expect(barePaperRequest("/papers/os2", "?q=1&via=%64oi")).toEqual({ id: "os2", via: "doi" });
    expect(barePaperRequest("/papers/W3", "?via=doi&via=doi")).toEqual({ id: "W3", via: undefined });
    expect(barePaperRequest("/papers/OS2/", "")).toEqual({ id: "OS2", via: undefined });
    for (const path of ["/", "/papers/", "/papers/R2", "/papers/r2", "/papers/OSA2", "/papers/OS2/title", "/papers/OS2/cite.ris", "/papers/doi/OS2", "/authors/W1"]) {
      expect(barePaperRequest(path, "")).toBeNull();
    }
  });

  it("links to the indexed record, keeps reports on their own page and leaves outside items alone", () => {
    const work = { id: "https://openalex.org/W1", display_name: "Fallback name" };
    expect(ourPaperPage(work)).toBe("/papers/W1/fallback-name");
    expect(ourPaperPage({ ...work, openscholar_id: "https://openscholar.ai/OS2", title: "First" })).toBe("/papers/OS2/first");
    expect(ourPaperPage({ id: "openalex:W1" })).toBe("/papers/W1");
    expect(ourPaperPage({ id: "R100001", openscholar_id: "OS2" })).toBe("/papers/R100001");
    expect(ourPaperPage({ id: "library:example:ABCDEFGH" })).toBeNull();
  });

  it("takes our IDs and OpenAlex's, in any case, and nothing else", () => {
    expect(paperPageId("os257997330")).toBe("OS257997330");
    expect(paperPageId("W4362640605")).toBe("W4362640605");
    expect(paperPageId("OSA31035595")).toBeNull();
    expect(paperPageId("%")).toBeNull();
  });

  it("gives a title in any script an address a redirect can carry, which reads back as the slug the page compares", () => {
    for (const title of ["健康教育と栄養教育 (1) 健康教育の歴史と栄養教育", "Perception des enfants à l’égard d’un programme", "School Feeding: A 3-Arm Trial"]) {
      const path = paperPath("OS1", title);
      expect(path).toMatch(/^[\x21-\x7e]+$/);
      expect(decodeURIComponent(path.split("/")[3]!)).toBe(paperSlug(title));
    }
    expect(paperPath("OS1", "  ")).toBe("/papers/OS1");
  });
});
