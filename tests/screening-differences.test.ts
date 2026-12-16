// Whether a screening's settings hold anything unsaved: the Settings tab's mark, the bar with Save and what a save sends all read
// differencesOf. A change it misses can't be saved, and one it reports that isn't real leaves a mark with nothing to save.
import { describe, expect, it, vi } from "vitest";
// The data module reaches the app's Convex client as it loads; an address is all it needs here, nothing is fetched.
vi.hoisted(() => { process.env.NEXT_PUBLIC_CONVEX_URL ??= "https://example.convex.cloud"; });
import { checkNameOf, defaultRule, defaultScoring, modelKey, type Criterion, type Reviewer, type Screening } from "../components/screening/data";
import { differencesOf } from "../components/screening/differences";

const criterion = (key: string, text: string): Criterion => ({ key, text, short: text, must: true, terms: [], addedAt: 0 });
const saved = (): Screening => {
  const criteria = [criterion("c1", "Does it evaluate school feeding?"), criterion("c2", "Is attendance measured?")];
  return { id: "j1", retired: [], name: "School feeding", createdBy: "u1", createdAt: 0, question: "", sources: [], criteria, reviewers: [], rule: defaultRule("u1"), scoring: defaultScoring(criteria), destination: { kind: "new", name: "", prune: false }, workspace: { id: "w1", kind: "personal", name: "" }, people: {} } as unknown as Screening;
};

describe("differencesOf", () => {
  it("counts a criterion's marked words as a change to save", () => {
    const draft = saved();
    draft.criteria = draft.criteria.map((one) => (one.key === "c1" ? { ...one, terms: ["meals", "attendance"] } : one));
    expect(differencesOf(saved(), draft)).toEqual([{ field: "criteria", kind: "marked", criteria: [draft.criteria[0]] }]);
  });

  it("finds nothing once an edit is taken back, whatever order the scoring's points are kept in", () => {
    const draft = saved();
    draft.scoring = { ...draft.scoring, points: { c2: draft.scoring.points.c2!, c1: draft.scoring.points.c1! } };
    expect(differencesOf(saved(), draft)).toEqual([]);
  });

  it("counts a reviewer on it asked to check the settled papers as a change to save, so Discard's Undo brings it back, and not one who joins", () => {
    const ann: Reviewer = { id: "u1", kind: "person", name: "Ann Banda", addedAt: 0 };
    const ben: Reviewer = { id: "u2", kind: "person", name: "Ben Phiri", addedAt: 1 };
    const before = { ...saved(), reviewers: [ann] };
    expect(differencesOf(before, { ...before, checkFor: { u1: true } })).toEqual([{ field: "reviewers", kind: "checks", reviewer: ann }]);
    expect(differencesOf(before, { ...before, checkFor: {} })).toEqual([]);
    // Someone who joins is the change: whether they check too goes with it.
    expect(differencesOf(before, { ...before, reviewers: [ann, ben], checkFor: { u2: false } })).toEqual([{ field: "reviewers", kind: "added", reviewers: [ben] }]);
  });
});

describe("checkNameOf", () => {
  it("names a model that comes back by its model, as a save adds it, and anyone on it by their id", () => {
    const model = { id: "openai/gpt-5", effort: "high" } as NonNullable<Reviewer["model"]>;
    const gone: Reviewer = { id: "row1", row: "row1" as Reviewer["row"], kind: "model", name: "GPT-5", model, addedAt: 0, left: 5 };
    const before = { ...saved(), reviewers: [gone] };
    expect(checkNameOf(before, { ...gone, left: undefined })).toBe(modelKey(model));
    expect(checkNameOf({ ...saved(), reviewers: [{ ...gone, left: undefined }] }, { ...gone, left: undefined })).toBe("row1");
  });
});
