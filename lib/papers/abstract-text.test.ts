import { expect, it } from "vitest";
import { abstractFromIndex, plainAbstract, rawAbstract } from "./abstract-text";

it("leaves a publisher's markup out of an abstract and keeps its comparisons", () => {
  expect(plainAbstract('We propose <inline-formula> <tex-math notation="LaTeX">$IntelliDaM$ </tex-math></inline-formula>, a framework.')).toBe("We propose $IntelliDaM$ , a framework.");
  expect(plainAbstract("<jats:p>Scores rose (p < 0.05) when x > 3.</jats:p>")).toBe("Scores rose (p < 0.05) when x > 3.");
  expect(plainAbstract("We kept samples with x<y and z>0.")).toBe("We kept samples with x<y and z>0.");
  expect(abstractFromIndex({ "<jats:p>Tutoring": [0], "helps.</jats:p>": [1] })).toBe("Tutoring helps.");
});

it("reads repeated words in position order and keeps the publisher's text on raw reads", () => {
  const index = { end: [4], "<p>": [0], that: [3, 1], "": [2], "</p>": [5], unused: [] };
  expect(rawAbstract(index)).toBe("<p> that  that end </p>");
  expect(abstractFromIndex(index)).toBe("that that end");
  expect(rawAbstract(null)).toBe("");
  expect(abstractFromIndex({})).toBe("");
});

it("keeps ties in input order except where extraction and overviews take the last word", () => {
  for (const end of [3, Number.MAX_SAFE_INTEGER]) {
    const index = { first: [1], second: [1], start: [0], end: [end] };
    expect(rawAbstract(index)).toBe("start first second end");
    expect(rawAbstract(index, "last")).toBe("start second end");
    expect(rawAbstract(index, "slots")).toBe(end === 3 ? "start second end" : "start second");
  }
});

it("rejects malformed search data but reads numeric array slots on unvalidated overviews", () => {
  const malformed = JSON.parse('{"a":"12","b":[0]}');
  expect(() => rawAbstract(malformed)).toThrow(TypeError);
  expect(() => rawAbstract({ sparse: [100], ...malformed })).toThrow(TypeError);
  expect(rawAbstract(malformed, "slots")).toBe("b a a");
  const indexed = JSON.parse('{"a":["1","02","-1"],"b":[0]}');
  expect(rawAbstract(indexed, "slots")).toBe("b a");
});
