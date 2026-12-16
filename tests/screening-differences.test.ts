// Whether a screening's settings hold anything unsaved: the Settings tab's mark, the bar with Save and what a save sends all read
// differencesOf. A change it misses can't be saved, and one it reports that isn't real leaves a mark with nothing to save.
import { describe, expect, it, vi } from "vitest";
// The data module reaches the app's Convex client as it loads; an address is all it needs here, nothing is fetched.
vi.hoisted(() => { process.env.NEXT_PUBLIC_CONVEX_URL ??= "https://example.convex.cloud"; });
import { defaultRule, defaultScoring, type Criterion, type Screening } from "../components/screening/data";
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
});
