import { describe, expect, it } from "vitest";
import { agreementProblem, fillAgreement } from "./agreement";
import type { ServiceId } from "./identifiers";
import { DEFAULT_AGREEMENT } from "./agreement-text";

// The signed agreement is a legal contract: it has to name exactly the identifiers and archive the report gets.
const filled = (services: ServiceId[], ownArchive = false) => fillAgreement("2.1. Openscholar will publish the Work. [identifiers]", { name: "A Name", date: new Date("2026-11-26"), byline: "", licence: "CC BY 4.0", services, ownArchive, series: "Openscholar Reports", publisher: "Openscholar" });

describe("the services an agreement names", () => {
  it("names a Crossref DOI and Openscholar's Zenodo copy, and nothing it doesn't get", () => {
    const text = filled(["crossref", "zenodo"]);
    expect(text).toContain("Crossref");
    expect(text).toContain("on Zenodo");
    expect(text).not.toContain("DOCiD");
    expect(text).not.toContain("to be confirmed");
  });

  it("says the copy is in the author's own Zenodo account when they archive there", () => {
    expect(filled(["crossref", "zenodo"], true)).toContain("Author’s own Zenodo account");
  });

  it("names DOCiD only when the report gets one", () => {
    expect(filled(["crossref", "zenodo", "docid"])).toContain("DOCiD");
  });
});

// Someone the authors asked may sign for them, and a report is promised only the identifier it gets.
describe("who signs the agreement we ship, and the identifier it promises", () => {
  const facts = { name: "A Name", date: new Date("2026-11-26"), byline: "", licence: "CC BY 4.0" as const, ownArchive: false, series: "Openscholar Reports", publisher: "Openscholar" };

  it("names the signer as signing for the work's authors, and leaves no blank open", () => {
    const text = fillAgreement(DEFAULT_AGREEMENT, { ...facts, services: ["crossref", "zenodo"] });
    expect(text).toContain("The author or authors of the Work (the “Author”), for whom A Name signs.");
    expect(text).toContain("no DOI is registered");
    expect(text).not.toContain("to be confirmed");
    expect(text).not.toContain("DOCiD");
  });

  it("speaks of a DOCiD where the report gets no DOI", () => {
    const text = fillAgreement(DEFAULT_AGREEMENT, { ...facts, services: ["docid"] });
    expect(text).toContain("no DOCiD is registered");
    expect(text).toContain("a DOCiD is permanent and cannot be deleted");
    expect(text).toContain("the DOCiD will continue to resolve");
    expect(fillAgreement(DEFAULT_AGREEMENT, { ...facts, services: ["crossref", "zenodo", "docid"] })).toContain("a DOI is permanent");
  });

  it("still names the signer of a version signed before, as its Author", () => {
    expect(fillAgreement("1. [Name of author(s) or organisation] (the “Author”).", { ...facts, services: [] })).toBe("1. A Name (the “Author”).");
  });
});

// What is signed names who publishes the work, and binds its author only to clauses that apply to it.
describe("the series and the byline an agreement names", () => {
  const text = "# Agreement ([series])\n\n2.1. Openscholar will publish the Work in the series [series], published by [publisher], and keep a page for it.\n\n2.2. The Work will carry the byline [byline] on its cover.\n\n2.3. Openscholar may correct its details.\n\n3.1. The Author keeps the copyright.";
  const facts = { name: "A Name", date: new Date("2026-11-26"), byline: "Published in X", licence: "CC BY 4.0" as const, services: [] as ServiceId[], ownArchive: false, series: "Openscholar Reports", publisher: "Openscholar" };

  it("names the report's own series and publisher", () => {
    const filled = fillAgreement(text, { ...facts, series: "Working Papers", publisher: "EdTech Hub" });
    expect(filled).toContain("# Agreement (Working Papers)");
    expect(filled).toContain("in the series Working Papers, published by EdTech Hub,");
  });

  it("says a work with no series is published on behalf of its publisher", () => {
    const filled = fillAgreement(text, { ...facts, series: "", publisher: "FCDO" });
    expect(filled).toContain("# Agreement\n");
    expect(filled).toContain("publish the Work on behalf of FCDO, and keep a page for it.");
    expect(filled).not.toContain("series");
  });

  it("leaves out the section that holds the fee where what is signed for costs nothing, and numbers the sections after it one less", () => {
    const paid = fillAgreement(DEFAULT_AGREEMENT, facts);
    expect(paid).toContain("## 7. Fee\n\n7.1. Publishing the Work costs the publication fee shown on openscholar.ai when the Work is made live.");
    expect(paid).toContain("## 8. General\n\n8.1.");
    const free = fillAgreement(DEFAULT_AGREEMENT, { ...facts, feeOff: true });
    expect(free).not.toContain("Fee");
    expect(free).not.toContain("publication fee");
    // The section after it takes its number, clauses and all, and the signature line stays.
    expect(free).toContain("6.3. If the Work has to be withdrawn");
    expect(free).toContain("## 7. General\n\n7.1. This agreement is governed");
    expect(free).toContain("7.3. The Author signs this agreement");
    expect(free).not.toContain("8.1.");
    expect(free).toContain("Signed for the Author:");
    // A text with no fee blank, as one signed before there was one, reads as it was signed.
    expect(fillAgreement("## 1. Fee\n\n1.1. It costs ten dollars.", { ...facts, feeOff: true })).toBe("## 1. Fee\n\n1.1. It costs ten dollars.");
  });

  it("leaves the whole byline clause out when it runs over several lines, or is the text's last", () => {
    const wrapped = fillAgreement("2.1. Openscholar publishes the Work.\n\n2.2. The Work carries this line\non its cover: [byline]\n\n2.3. Openscholar may correct its details.", { ...facts, bylineOff: true });
    expect(wrapped).toBe("2.1. Openscholar publishes the Work.\n\n2.2. Openscholar may correct its details.");
    expect(fillAgreement("2.1. Openscholar publishes the Work.\n\n2.2. The Work carries [byline]", { ...facts, bylineOff: true })).toBe("2.1. Openscholar publishes the Work.\n\n");
  });

  it("leaves out the clause that holds the byline where none is asked for, and numbers the clauses after it one less", () => {
    const filled = fillAgreement(text, { ...facts, bylineOff: true });
    expect(filled).not.toContain("byline");
    expect(filled).toContain("2.2. Openscholar may correct its details.");
    expect(filled).toContain("3.1. The Author keeps the copyright.");
  });
});

// An admin's own wording can't put the fee or the byline where a report without one would still be signed for it.
describe("where an agreement may speak of the fee and the byline", () => {
  it("accepts the agreement we ship, and one that names neither", () => {
    expect(agreementProblem(DEFAULT_AGREEMENT)).toBeNull();
    expect(agreementProblem("# Agreement\n\n1.1. Openscholar publishes the Work.")).toBeNull();
  });

  it("refuses a fee outside a numbered section and a byline outside a numbered clause", () => {
    expect(agreementProblem("## Fee\n\nPublishing costs [fee].")).toBe("fee");
    expect(agreementProblem("## 2. Publication\n\nPrint [byline] in the PDF.")).toBe("byline");
  });
});
