import { describe, expect, it } from "vitest";
import { currentCheck, DEFAULT_CHECKS } from "../../lib/reports/settings";
import { carries, bylineMismatch } from "../../lib/reports/report";

// The byline check passes without a model only when the PDF's text carries the line whole (#1261).
describe("finding the byline in a PDF's text", () => {
  const byline = "This publication is an Openscholar Report, ISSN {pending}, https://doi.org/10.53832/openscholar-r.r100268";
  it("finds it however the PDF wrapped it", () => {
    expect(carries("Cover\nThis publication is an Openscholar\nReport, ISSN {pending}, https://doi.org/10.53832/openscholar-\nr.r100268\n\nAbstract", byline)).toBe(true);
  });
  it("doesn't take a DOI that runs on into more digits for it", () => {
    expect(carries("This publication is an Openscholar Report, ISSN {pending}, https://doi.org/10.53832/openscholar-r.r1002689", byline)).toBe(false);
  });
});

it("identifies a different licence on the same byline without blaming a wrap, punctuation or an unrelated citation", () => {
  const line = "Published in Openscholar Reports, https://doi.org/10.53832/openscholar-reports.r100004, under CC BY 4.0";
  const wrapped = line.replace("doi.org", "doi.\norg") + ".";
  expect(bylineMismatch(wrapped, line)).toBeUndefined();
  expect(bylineMismatch(wrapped.replace("BY ", "BY-SA "), line)).toEqual({ expected: "CC BY 4.0", found: "CC BY-SA 4.0" });
  expect(bylineMismatch(wrapped.replace("r100004", "r100005"), line)).toBeUndefined();
  expect(bylineMismatch(wrapped.replace("reports.r", "re-\nports.r"), line)).toBeUndefined();
  const ending = line.split(", under")[0]!;
  expect(bylineMismatch(ending.replace("004", "005") + ". This report was funded", ending)).toBeUndefined();
  expect(bylineMismatch("Other source under CC BY-SA 4.0", line)).toBeUndefined();
});

it("updates only the original research question and preserves the administrator's choices", () => {
  const research = DEFAULT_CHECKS.find((check) => check.id === "research")!;
  const saved = { ...research, threshold: 0.8, question: "Is this a research output, rather than an advertisement, a sales brochure or a page that mostly links to unrelated sites? Judge its title and abstract as well as its text: a title or abstract that advertises or sells something is not a research output's." };
  expect(currentCheck(saved)).toEqual({ ...saved, question: research.question });
  const own = { ...saved, question: "Is this a field study?" };
  expect(currentCheck(own)).toEqual(own);
});
