// The details read from a new PDF take the form's place only where the PDF gave something: a date or a list it
// couldn't find leaves the form's, and the licence is always the report's.
import { describe, expect, it } from "vitest";
import { blankDetails, readOver } from "./report";

describe("details read from a new PDF over the form's", () => {
  it("replace each the PDF gave and keep the rest", () => {
    const form = { ...blankDetails("report.pdf", "2026-11-10"), title: "Old title", keywords: ["water"], countries: ["KE"], licence: "CC BY 4.0" as const };
    const read = { ...blankDetails("report.pdf", ""), title: "New title", type: "preprint", keywords: [], countries: ["TZ"], licence: "CC BY-SA 4.0" as const };
    expect(readOver(form, read)).toMatchObject({ title: "New title", type: "preprint", date: "2026-11-10", keywords: ["water"], countries: ["TZ"], licence: "CC BY 4.0" });
  });
});
