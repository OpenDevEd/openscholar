import { describe, expect, it } from "vitest";
import { papersArriving } from "./arriving";

const setting = { status: "pending", setup: { papers: 3 }, expectedPapers: 12 };

describe("papersArriving", () => {
  it("counts a new job's papers in while its setup reads them", () => {
    expect(papersArriving(setting)).toEqual({ done: 3, of: 12 });
  });

  it("says nothing once setup has read them all", () => {
    expect(papersArriving({ ...setting, setup: { papers: 12, done: true } })).toBeNull();
  });

  it("says nothing for a job that stopped before its papers were all read", () => {
    for (const status of ["paused", "cancelled", "failed", "creditsExhausted"]) expect(papersArriving({ ...setting, status })).toBeNull();
  });

  it("says nothing for a job started before it saved what it was given", () => {
    expect(papersArriving({ status: "pending", setup: { papers: 0 } })).toBeNull();
  });

  it("never counts past what it was given, when one source repeats another", () => {
    expect(papersArriving({ ...setting, setup: { papers: 14 } })).toEqual({ done: 12, of: 12 });
  });
});
