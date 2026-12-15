import { describe, expect, it, vi, afterEach } from "vitest";
import { paperToCitationData } from "@/lib/citations/paper-data";
import { getPaperCitationMetadata } from "@/lib/citations/server";
import { citationRequest, loadCitation } from "@/lib/citations/client";
import { APA, commonStyle } from "@/lib/citations/formats";

const paper = { id: "https://openalex.org/W12345", title: "Schools in Kenya", publication_year: 2025,
  authorships: [{ author: { id: "https://openalex.org/A1", display_name: "Jane Smith" } }],
  biblio: { first_page: "12", last_page: "20", volume: "4", issue: "2" },
  primary_location: { source: { id: "https://openalex.org/S1", display_name: "Education", type: "journal" } },
};
afterEach(() => vi.unstubAllGlobals());

describe("paper citations", () => {
  it.each(["author", "editor"] as const)("distinguishes names with the same surname and initial in Harvard (%s)", async role => {
    const data = paperToCitationData(paper)!;
    const names = ["John", "Jane"].map(given => ({ given, family: "Smith" }));
    const record = { ...data, author: undefined, [role]: names };
    const result = await loadCitation(citationRequest(record, "en-GB", commonStyle("harvard")!));
    expect(result.text).toContain("Smith, John and Smith, Jane");
    expect(result.html).toContain("Smith, John and Smith, Jane");
  });

  it("formats a loaded DOI record without waiting for any network request", async () => {
    const fetch = vi.fn(() => { throw new Error("Network unavailable"); }); vi.stubGlobal("fetch", fetch);
    const data = paperToCitationData({ ...paper, doi: "10.1234/education" })!;
    const result = await loadCitation(citationRequest(data, "en-GB", APA));
    expect(result.text).toBe("Jane Smith. (2025). Schools in Kenya. Education, 4(2), 12–20. https://doi.org/10.1234/education");
    expect((await loadCitation(citationRequest(data, "en-GB", commonStyle("bibtex")!))).text).toMatch(/^@article\{os_W12345,/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("uses structured publisher author names when the DOI supplies them", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      DOI: "10.1234/education", type: "journal-article", title: "Schools in Kenya",
      ISSN: ["0002-8282"],
      author: [{ family: "Smith", given: "Jane" }], issued: { "date-parts": [[2025]] },
    })));
    const data = await getPaperCitationMetadata(paperToCitationData({ ...paper, doi: "https://doi.org/10.1234/education" })!);
    const result = await loadCitation(citationRequest(data, "en-GB", APA));
    expect(result.text).toContain("Smith, J. (2025).");
    expect(result.text).toContain("Education, 4(2), 12–20.");
    expect((await loadCitation(citationRequest(data, "en-GB", commonStyle("bibtex")!))).text).toMatch(/^@article\{os_W12345,/);
  });
  it("still provides a citation when DOI metadata is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline")));
    const data = await getPaperCitationMetadata(paperToCitationData({ ...paper, doi: "10.1234/education" })!);
    const result = await loadCitation(citationRequest(data, "en-GB", APA));
    expect(result.text).toContain("Schools in Kenya.");
  });
  it("keeps an Openscholar Report's series through the metadata the Cite menu downloads from", async () => {
    const report = { ...paper, id: "https://openscholar.ai/papers/R100018", type: "report", doi: "10.53832/openscholar-reports.r100018", primary_location: { source: { id: "", display_name: "Openscholar Reports", type: "repository" } } } as unknown as Parameters<typeof paperToCitationData>[0];
    const data = await getPaperCitationMetadata(paperToCitationData(report)!);
    expect(data["collection-title"]).toBe("Openscholar Reports");
    // Cited as a numbered report in its series, which names the series once.
    const apa = (await loadCitation(citationRequest(data, "en-GB", APA))).text;
    expect(apa.split("Openscholar Reports")).toHaveLength(2);
    expect(apa).toContain("R100018");
  });
  it("cites a report by the publisher of its own series, and one with no series by its number and publisher alone", () => {
    const report = (source: { display_name: string; host_organization_name: string | null }) => paperToCitationData({ ...paper, id: "https://openscholar.ai/papers/R100022", type: "report", primary_location: { source: { id: "", type: "repository", ...source } } } as unknown as Parameters<typeof paperToCitationData>[0])!;
    expect(report({ display_name: "TCLR Working Papers", host_organization_name: "Tamale Centre for Learning Research" })).toMatchObject({ "collection-title": "TCLR Working Papers", "collection-number": "R100022", publisher: "Tamale Centre for Learning Research" });
    // A series named as its publisher is still a series.
    expect(report({ display_name: "EdTech Hub", host_organization_name: "EdTech Hub" })).toMatchObject({ "collection-title": "EdTech Hub", publisher: "EdTech Hub" });
    // No series: the source is the publisher itself, with no host over it (lib/reports/report-paper.ts), never cited as a series too.
    const alone = report({ display_name: "FCDO", host_organization_name: null });
    expect(alone).toMatchObject({ "collection-number": "R100022", publisher: "FCDO" });
    expect(alone["collection-title"]).toBeUndefined();
  });

  it("cites an Openscholar Report's authors by the names they are cited by, and an organisation by its whole name", () => {
    const report = {
      ...paper,
      id: "https://openscholar.ai/papers/R100018",
      authorships: [
        { author: { id: null, display_name: "Iset Medina Vera", given: "Iset", family: "Medina Vera" } },
        { author: { id: null, display_name: "Open Development and Education", organisation: true } },
      ],
    } as unknown as Parameters<typeof paperToCitationData>[0];
    expect(paperToCitationData(report)?.author).toEqual([{ family: "Medina Vera", given: "Iset" }, { literal: "Open Development and Education" }]);
  });

  it("does not fabricate missing names or display a citation action without a title", () => {
    expect(paperToCitationData({ ...paper, title: undefined })).toBeNull();
    expect(paperToCitationData(paper)?.author).toEqual([{ literal: "Jane Smith" }]);
  });
});

it("exports Unicode names and TeX characters as reusable BibTeX", async () => {
  const { Cite } = await import("@citation-js/core");
  const name = "研究 & Development 50% $5 #1_A";
  const result = await loadCitation(citationRequest(paperToCitationData({
    ...paper, title: "Éducation au Sénégal et 教育", language: "fr",
    authorships: [{ author: { id: "https://openalex.org/A1", display_name: name } }],
  })!, "en-GB", commonStyle("bibtex")!));
  const [parsed] = new Cite(result.text).data;
  expect(parsed).toMatchObject({ title: "Éducation au Sénégal et 教育", language: "fr", author: [{ family: name }] });
});


it("preserves styled bibliography text and clickable DOI links alongside plain text", async () => {
  const { formatCitation } = await import("@/lib/citations/formatter");
  const apa = await formatCitation({
    id: "rich", "citation-key": "rich", type: "article-journal", title: "Evidence & education",
    author: [{ family: "Smith", given: "Jane" }], issued: { "date-parts": [[2026]] },
    "container-title": "Journal of Education", volume: "42", DOI: "10.1234/evidence",
  }, "en-GB", APA);
  expect(apa.html).toContain("<i>Journal of Education</i>");
  expect(apa.html).toContain('href="https://doi.org/10.1234/evidence"');
  expect(apa.text).toContain("Evidence & education");
  expect(apa.text).not.toMatch(/<[^>]+>/);
});


it("omits reference numbering from a standalone numeric citation without stripping title numbers", async () => {
 const { formatCitation } = await import("@/lib/citations/formatter");
 const vancouver = await formatCitation({
  id: "standalone", "citation-key": "standalone", type: "report", title: "2026 education outcomes",
  author: [{ family: "Smith", given: "Jane" }], issued: { "date-parts": [[2026]] },
 }, "en-GB", commonStyle("vancouver")!);
 expect(vancouver.text).toMatch(/^Smith J\./);
 expect(vancouver.text).toContain("2026 education outcomes");
 expect(vancouver.html?.replace(/<[^>]+>/g, "").trim()).toMatch(/^Smith J\./);
});
