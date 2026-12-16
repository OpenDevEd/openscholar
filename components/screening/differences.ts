// What differs between a screening as saved and as its settings are being edited. The one test of
// whether anything is unsaved: the draft that is kept, the Settings tab's Unsaved mark, the bar with
// Save, the list of changes and what a save sends all go by it, so none of them can say otherwise.

import { activeReviewers, defaultScoring, isNamed, type Criterion, type Reviewer, type Screening, type Source } from "./data";

/** A setting a save changes on the server (./screening-form.tsx `changeOf`). */
export type Field = "name" | "question" | "sources" | "living" | "criteria" | "scoring" | "reviewers" | "rule" | "destination";

export type Difference =
  | { field: "name" | "question" | "scoring" | "destination" }
  | { field: "sources"; kind: "added" | "removed" | "ranged"; sources: Source[] }
  | { field: "living"; kind: "started" | "stopped" | "every" }
  | { field: "criteria"; kind: "added" | "removed" | "reworded" | "guided" | "marked"; criteria: Criterion[] }
  | { field: "criteria"; kind: "renamed"; renamed: Array<{ was: Criterion; is: Criterion }> }
  | { field: "reviewers"; kind: "added" | "removed"; reviewers: Reviewer[] }
  /** Invitations taken back on Save, by address. */
  | { field: "reviewers"; kind: "uninvited"; emails: string[] }
  /** A reviewer on it already, asked to check the papers settled before they came: one at a time, as each is named. */
  | { field: "reviewers"; kind: "checks"; reviewer: Reviewer }
  /** When the votes are seen is a change of its own: it settles no paper differently. */
  | { field: "rule"; kind: "settling" | "seeing" };

/** The papers of a source a screening asks for: all of it, or a range of it. */
const scopeOf = (source: Source) => (source.scope === "range" ? source.range.join("-") : "all");
/** The sources a change asks for other papers of. */
export const rangedIn = (before: Screening, after: Screening) => after.sources.filter((source) => { const was = before.sources.find((one) => one.id === source.id); return was !== undefined && scopeOf(was) !== scopeOf(source); });

/**
 * Whether someone changed the scoring itself. Points that come and go with a criterion are that
 * criterion's change, and stars nobody set follow the number of criteria by themselves.
 */
export function scoringChanged(before: Screening, after: Screening) {
  const followed = (screening: Screening) => JSON.stringify(screening.scoring.stars) === JSON.stringify(defaultScoring(screening.criteria).stars);
  const stars = JSON.stringify(before.scoring.stars) !== JSON.stringify(after.scoring.stars) && !(followed(before) && followed(after));
  return stars || before.criteria.some((criterion) => after.criteria.some((one) => one.key === criterion.key) && JSON.stringify(before.scoring.points[criterion.key]) !== JSON.stringify(after.scoring.points[criterion.key]));
}

/** Everything that differs, in the order the settings show it. */
export function differencesOf(before: Screening, after: Screening): Difference[] {
  const out: Difference[] = [];
  const gone = <T extends { id?: string; key?: string }>(a: T[], b: T[]) => a.filter((x) => !b.some((y) => (y.id ?? y.key) === (x.id ?? x.key)));
  if (before.name !== after.name) out.push({ field: "name" });
  if (before.question !== after.question) out.push({ field: "question" });
  const sources = { added: gone(after.sources, before.sources), removed: gone(before.sources, after.sources), ranged: rangedIn(before, after) };
  for (const kind of ["added", "removed", "ranged"] as const) if (sources[kind].length) out.push({ field: "sources", kind, sources: sources[kind] });
  if (Boolean(before.living) !== Boolean(after.living)) out.push({ field: "living", kind: after.living ? "started" : "stopped" });
  else if (before.living?.every !== after.living?.every) out.push({ field: "living", kind: "every" });
  const criteria = { added: gone(after.criteria, before.criteria), removed: gone(before.criteria, after.criteria) };
  for (const kind of ["added", "removed"] as const) if (criteria[kind].length) out.push({ field: "criteria", kind, criteria: criteria[kind] });
  // Each criterion on both sides, as it was and as it is.
  const kept = after.criteria.flatMap((is) => { const was = before.criteria.find((one) => one.key === is.key); return was ? [{ was, is }] : []; });
  const changed = (kind: "reworded" | "guided" | "marked", test: (was: Criterion, is: Criterion) => boolean) => {
    const list = kept.filter(({ was, is }) => test(was, is)).map(({ is }) => is);
    if (list.length) out.push({ field: "criteria", kind, criteria: list });
  };
  changed("reworded", (was, is) => was.must !== is.must || was.text !== is.text);
  changed("guided", (was, is) => (was.note ?? "") !== (is.note ?? ""));
  changed("marked", (was, is) => was.terms.join("\n") !== is.terms.join("\n"));
  // A short name that only followed its reworded question is part of that change, not one of its own.
  const renamed = kept.filter(({ was, is }) => was.short !== is.short && (isNamed(was) || isNamed(is)));
  if (renamed.length) out.push({ field: "criteria", kind: "renamed", renamed });
  if (scoringChanged(before, after)) out.push({ field: "scoring" });
  const [was, is] = [activeReviewers(before), activeReviewers(after)];
  if (gone(is, was).length) out.push({ field: "reviewers", kind: "added", reviewers: gone(is, was) });
  if (gone(was, is).length) out.push({ field: "reviewers", kind: "removed", reviewers: gone(was, is) });
  if (after.uninviting?.length) out.push({ field: "reviewers", kind: "uninvited", emails: after.uninviting });
  for (const reviewer of is) if (after.checkFor?.[reviewer.id] && was.some((one) => one.id === reviewer.id)) out.push({ field: "reviewers", kind: "checks", reviewer });
  const { blind: blindBefore, ...ruleBefore } = before.rule;
  const { blind: blindAfter, ...ruleAfter } = after.rule;
  if (JSON.stringify(ruleBefore) !== JSON.stringify(ruleAfter)) out.push({ field: "rule", kind: "settling" });
  if (blindBefore !== blindAfter) out.push({ field: "rule", kind: "seeing" });
  if (JSON.stringify(before.destination) !== JSON.stringify(after.destination)) out.push({ field: "destination" });
  return out;
}
