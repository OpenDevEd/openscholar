import { describe, expect, it } from "vitest";
import { fileDisposition } from "../files/disposition";
import { reportPdfName } from "./download-name";

describe("report downloads", () => {
  const first = { name: "Latin American and the Caribbean Evidence Hub (HubLAC)", organisation: true };
  const second = { name: "Jéssica Medeiros", family: "Medeiros" };
  const details = { title: "Evidence Ecosystem", date: "2025-05-01", authors: [first, second, { name: "A Reviewer", kind: "reviewer" as const }] };
  it("uses the byline in order, ignoring reviewers and shortening a long byline", () => {
    expect(reportPdfName("R100033", details)).toBe("HubLAC and Medeiros - Evidence Ecosystem - 2025 - R100033.pdf");
    expect(reportPdfName("R100033", { ...details, authors: [...details.authors, { name: "Chen" }] })).toBe("HubLAC et al - Evidence Ecosystem - 2025 - R100033.pdf");
  });
  it("keeps the year and key even after a long Unicode title, without paths or header injection", () => {
    const name = reportPdfName("R100001", { ...details, title: 'a/b: "c"\r\n' + "人".repeat(400), authors: [{ name: "李" }] });
    expect(name).toMatch(/^李 - a b c 人+ - 2025 - R100001\.pdf$/u);
    expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(240);
    const header = fileDisposition(name, true);
    expect(header).toMatch(/^[ -~]+$/);
    expect(decodeURIComponent(header.split("UTF-8''")[1]!)).toBe(name);
  });
  it("falls back to the key before metadata is available", () => {
    expect(reportPdfName("R100012")).toBe("R100012.pdf");
  });
});
