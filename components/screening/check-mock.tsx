"use client";

// MOCK (mock/model-checks-settled-papers). A reviewer added to a screening whose papers are settled can check those
// papers. Nothing on the server does that yet, so this lays it over the real screening in the browser: the reviewer's
// votes come from a fixture (or, for a person checking, from the votes they cast here), and each paper's result is
// worked out from them with the real rule (lib/screening/rules.ts `settle`). Every page reads through it, so the frame,
// the Overview, Papers and Screen agree.
//
// The address turns it on, and it stays on for the screening while its pages are moved between:
// `?check=reading|done&who=<reviewer id>` names a reviewer already on it. A reviewer being added names itself too,
// `&wkind=model|person&wname=<name>&wmodel=<slug>`. `?check=off` ends it.

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { CheckMockContext, type CheckMockLayer } from "@/lib/screening/check-mock";
import { advisory, isFinal, settle, type Ballot, type Decision, type Result, type Rule } from "@/lib/screening/rules";
import { inWorkspace, useWorkspace } from "@/lib/workspaces/url";
import { useTranslations } from "next-intl";
import { GitCompare } from "@/components/icons";
import { cn } from "@/lib/utils";
import { pricingOf, screeningPaperCredits } from "@/lib/pricing/estimate";
import { StateChip, TONE } from "./pieces";
import { useWords } from "./words";
import type { Paper } from "./data";

type View = NonNullable<(typeof api.screening.view.get)["_returnType"]>;
type ViewReviewer = View["reviewers"][number];
type Cast = Paper["cast"][number];
type State = "reading" | "done";
type Who = { id: string; kind: "model" | "person"; name: string; model?: string };
type Kept = { job: string; state: State; who: Who };

/** How a model votes on each paper, by the paper's place: where it is missing, it agrees with the paper's result. */
const MODEL_VOTES: Record<number, Decision> = { 4: "exclude", 25: "maybe", 27: "exclude", 10: "exclude", 15: "exclude", 16: "exclude", 21: "include" };
/** How a person checking votes, the same way. */
const PERSON_VOTES: Record<number, Decision> = { 4: "exclude", 29: "maybe", 16: "exclude", 6: "include" };
/** How far each has got while it checks: the papers before this place. */
const READ_SO_FAR = { model: 12, person: 8 } as const;
/** The model a reviewer added by name is priced as, where the screening doesn't have it yet. */
const JEV = { _id: "p57262j5zt4gj50vj95a2mejw98fbxrg", available: true, contextLength: 262144, files: false, inputPricePerMillion: 0.042, modelId: "typesafe/jev-1.13", name: "Jev 1.13", outputPricePerMillion: 0 };

/** What one paper comes to once the reviewer checking it has voted. */
export type Outcome = {
  /** Its result before the check. */
  was: Result;
  /** Its result now. */
  result: Result;
  /** The checking reviewer's vote, once cast. */
  vote?: Decision;
  /** The vote disagrees, and the paper kept its result: settled by hand, or a vote that is advice. */
  marked: boolean;
  /** The vote sent it back to conflict. */
  reopened: boolean;
  /** Someone settled it by hand, before the check or since. */
  byHand: boolean;
  /** Settled here, after the check sent it back to conflict. */
  here: boolean;
};

export type CheckMock = {
  state: State;
  who: Who;
  /** The reviewer as the pages name them, with the screening's own row where they are on it already. */
  reviewerId: string;
  /** Whether their votes count toward a result, or are advice beside the people's. */
  counts: boolean;
  outcome: (paperId: string) => Outcome | undefined;
  /** Every settled paper they have voted on. */
  voted: number;
  total: number;
  disagree: number;
  reopened: number;
  marked: number;
  /** How the screening settles a paper, for the words around it. */
  rule: Pick<Rule, "settle" | "models">;
  /** Ends the mock and goes back to the screening as it is. */
  offHref: string;
};

const CheckMockInfo = createContext<CheckMock | null>(null);
/** The check of the settled papers this screening shows, or null where it shows none. */
export const useCheckMock = () => useContext(CheckMockInfo);

/** The address that shows a reviewer checking the settled papers, from Save in Settings. */
export function checkHref(base: string, state: State, who: Who) {
  const query = new URLSearchParams({ check: state, who: who.id, wkind: who.kind, wname: who.name, ...(who.model ? { wmodel: who.model } : {}) });
  return `${base}?${query.toString()}`;
}

const byPlace = (papers: Paper[]) => [...papers].sort((a, b) => a.place - b.place);

export function CheckMockProvider({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const asked = search.get("check");
  // Kept for the screening while its pages are moved between, since their links don't carry it.
  const [kept, setKept] = useState<Kept | null>(null);
  const named: Kept | null =
    (asked === "reading" || asked === "done") && search.get("who")
      ? { job: id, state: asked, who: { id: search.get("who")!, kind: search.get("wkind") === "person" ? "person" : "model", name: search.get("wname") ?? "Jev 1.13", ...(search.get("wmodel") ? { model: search.get("wmodel")! } : {}) } }
      : null;
  if (named && JSON.stringify(named) !== JSON.stringify(kept)) setKept(named);
  if (asked === "off" && kept) setKept(null);
  const on = named ?? (kept?.job === id && asked !== "off" ? kept : null);
  if (!on) return <>{children}</>;
  return <Layer key={`${on.job}:${on.state}:${on.who.id}`} on={on}>{children}</Layer>;
}

function Layer({ on, children }: { on: Kept; children: ReactNode }) {
  const workspace = useWorkspace();
  const jobId = on.job as Id<"screeningJobs">;
  // Read below the layer: these are the screening and its papers as the server has them.
  const view = useProtectedQuery(api.screening.view.get, inWorkspace(workspace, { jobId })).data;
  const listed = useProtectedQuery(api.screening.paperViews.list, inWorkspace(workspace, { jobId, paginationOpts: { numItems: 100, cursor: null } })).data;
  // Votes the person checking casts here, and conflicts settled here, by paper.
  const [cast, setCast] = useState<Record<string, Decision>>({});
  const [settled, setSettled] = useState<Record<string, Decision>>({});

  const built = useMemo(() => {
    if (!view || !listed) return null;
    const rule = { settle: view.settle as Rule["settle"], models: (view.modelVotes ?? "vote") as Rule["models"] };
    const row = view.reviewers.find((one) => one.id === on.who.id || one.row === on.who.id || (on.who.model && one.model?.modelId === on.who.model));
    const reviewerId = row?.id ?? on.who.id;
    const kinds = new Map(view.reviewers.map((one) => [one.id, one.kind]));
    const fixture = on.who.kind === "model" ? MODEL_VOTES : PERSON_VOTES;
    const sofar = on.state === "done" ? Infinity : READ_SO_FAR[on.who.kind];
    // A model's votes are advice where the screening says so, or under "first vote decides"; a person's vote can't change what the first vote decided.
    const counts = on.who.kind === "model" ? !advisory(rule) : rule.settle !== "one";
    const papers = byPlace(listed.page.filter((paper) => !paper.withdrawn));
    const outcomes = new Map<string, Outcome>();
    for (const paper of papers) {
      const was = paper.result;
      const vote = cast[paper.id] ?? (paper.place < sofar ? (fixture[paper.place] ?? (isFinal(was) ? (was as Decision) : undefined)) : undefined);
      const byHand = Boolean(paper.resolved) || settled[paper.id] !== undefined;
      let result: Result = was;
      if (vote && !paper.resolved) {
        const ballots: Ballot[] = paper.cast.flatMap((one): Ballot[] => (one.vote ? [{ status: "cast", decision: one.vote.decision, kind: kinds.get(one.reviewer) ?? "person" }] : []));
        result = settle(rule.settle, [...ballots, { status: "cast", decision: vote, kind: on.who.kind }], rule.models);
      }
      if (settled[paper.id]) result = settled[paper.id]!;
      const disagrees = vote !== undefined && vote !== was;
      outcomes.set(paper.id, { was, result, ...(vote ? { vote } : {}), marked: disagrees && !(result === "conflict" && was !== "conflict") && !settled[paper.id], reopened: result === "conflict" && was !== "conflict", byHand, here: settled[paper.id] !== undefined });
    }
    const all = [...outcomes.values()];
    const voted = all.filter((one) => one.vote).length;
    const resultCounts = { waiting: 0, conflict: 0, include: 0, maybe: 0, exclude: 0 } as Record<Result, number>;
    for (const one of all) resultCounts[one.result]++;
    const decisions = (decision: Decision) => all.filter((one) => one.vote === decision).length;
    const model = on.who.kind === "model" ? (row?.model ?? { ...JEV, name: on.who.name, modelId: on.who.model ?? JEV.modelId }) : undefined;
    const perPaper = model ? screeningPaperCredits(pricingOf(model as never), undefined) : 0;
    // The papers the screening includes now that it voted to exclude.
    const missed = all.filter((one) => one.vote === "exclude" && one.result === "include").length;
    const tally = { dealt: papers.length, cast: voted, closed: 0, failed: 0, missed, include: decisions("include"), maybe: decisions("maybe"), exclude: decisions("exclude"), waiting: papers.length - voted, spent: perPaper * voted };
    const at = (paper: Paper) => (view.activeAt ?? Date.now()) + (paper.place + 1) * 61_000;
    const keys = view.criteria.map((criterion) => criterion.key);
    // A vote as the pages show it: a model answers every criterion, and its vote follows its must-haves; a person gives a decision, and a reason on Exclude.
    const voteOf = (paper: Paper, decision: Decision): NonNullable<Cast["vote"]> => {
      const last = keys.at(-1)!;
      const answers = Object.fromEntries(keys.map((key) => [key, key === last ? (decision === "exclude" ? "no" : decision === "maybe" ? "unclear" : "yes") : "yes"]));
      return {
        decision,
        at: at(paper),
        ...(decision === "exclude" ? { reason: last } : {}),
        ...(on.who.kind === "model" ? { answers, confidences: Object.fromEntries(keys.map((key, i) => [key, [0.93, 0.88, 0.74][i % 3]!])) } : { answers: {} }),
      } as NonNullable<Cast["vote"]>;
    };
    const lookingIsChecker = view.me === reviewerId;
    const patchPaper = (paper: Paper): Paper => {
      const outcome = outcomes.get(paper.id);
      if (!outcome) return paper;
      const theirs: Cast = outcome.vote ? { reviewer: reviewerId, vote: voteOf(paper, outcome.vote) } : { reviewer: reviewerId };
      const rest = paper.cast.filter((one) => one.reviewer !== reviewerId);
      // The person checking sees the other votes on a paper once they have voted on it, as on any paper that waits for them.
      const blind = lookingIsChecker && !outcome.vote;
      return {
        ...paper,
        result: outcome.result,
        ...(settled[paper.id] ? { resolved: { by: view.me as Id<"users">, at: Date.now() } } : {}),
        cast: [...(blind ? rest.map((one) => ({ reviewer: one.reviewer, hidden: true })) : rest), theirs],
        sees: blind ? false : paper.sees,
        mine: lookingIsChecker ? true : paper.mine,
      };
    };
    const patchView = (data: View): View => {
      const reviewers: ViewReviewer[] = row
        ? data.reviewers.map((one) => (one.id === row.id ? { ...one, ...tally } : one))
        : [...data.reviewers, { addedAt: Date.now(), id: reviewerId, row: reviewerId, kind: on.who.kind, name: on.who.name, ...tally, ...(model ? { model } : {}) } as ViewReviewer];
      return {
        ...data,
        reviewers,
        counts: resultCounts,
        conflicts: resultCounts.conflict,
        ...(on.who.kind === "model" && voted < papers.length ? { models: "reading" } : {}),
        ...(lookingIsChecker ? { forYou: papers.length - voted, isReviewer: true } : {}),
      } as View;
    };
    // Its agreement with each person on the papers both voted on: include, maybe and exclude, theirs by row.
    const ORDER: Decision[] = ["include", "maybe", "exclude"];
    const people = view.reviewers.filter((one) => one.kind === "person" && one.id !== reviewerId).map((one) => one.id);
    const pairs = people.map((other) => {
      const matrix = Array<number>(9).fill(0);
      for (const paper of papers) {
        const mine = outcomes.get(paper.id)?.vote;
        const theirs = paper.cast.find((one) => one.reviewer === other)?.vote?.decision;
        if (mine && theirs) matrix[ORDER.indexOf(mine) * 3 + ORDER.indexOf(theirs)]!++;
      }
      return { a: reviewerId, b: other, matrix };
    });
    const patchFigures = <F extends { pairs: { a: string; b: string; matrix: number[] }[] }>(data: F): F => ({ ...data, pairs: [...data.pairs.filter((pair) => pair.a !== reviewerId && pair.b !== reviewerId), ...pairs.filter((pair) => pair.matrix.some(Boolean))] });
    const disagree = all.filter((one) => one.vote && one.vote !== one.was).length;
    const info: CheckMock = {
      state: on.state,
      who: on.who,
      reviewerId,
      counts,
      outcome: (paperId) => outcomes.get(paperId),
      voted,
      total: papers.length,
      disagree,
      reopened: all.filter((one) => one.reopened).length,
      marked: all.filter((one) => one.marked).length,
      rule,
      offHref: "?check=off",
    };
    return { info, patchPaper, patchView, patchFigures, outcomes, reviewerId, lookingIsChecker };
  }, [view, listed, on, cast, settled]);

  const layer = useMemo((): CheckMockLayer => {
    // Until the layer has what it works from, the screening's reads wait too, so the pages never show it without the check first.
    if (!built) return { version: "waiting", swap: () => null, patch: (name, args, data) => (args.jobId === on.job && name.startsWith("screening/") ? undefined : data) };
    const { patchPaper, patchView, patchFigures, outcomes, reviewerId, lookingIsChecker } = built;
    const job = on.job;
    const memo = new WeakMap<object, unknown>();
    const once = <T,>(data: object, make: () => T): T => {
      if (!memo.has(data)) memo.set(data, make());
      return memo.get(data) as T;
    };
    const keeps = (args: Record<string, unknown>) => (paper: Paper) => {
      const outcome = outcomes.get(paper.id);
      if (args.result && (outcome?.result ?? paper.result) !== args.result) return false;
      if (args.disagrees && !(outcome?.vote && outcome.vote !== outcome.was)) return false;
      if (args.reviewer === reviewerId) {
        if (args.voted === "none") return !outcome?.vote;
        if (!outcome?.vote) return false;
        if (args.voted && args.voted !== "any" && outcome.vote !== args.voted) return false;
      }
      if (args.queue === "conflicts") return outcome?.result === "conflict";
      if (args.queue === "todo") return !outcome?.vote;
      if (args.queue === "done") return Boolean(outcome?.vote) && (!args.voted || outcome!.vote === args.voted);
      return true;
    };
    return {
      version: JSON.stringify([built.info.voted, built.info.reopened, built.info.marked, outcomes.size]),
      swap: (name, args) => {
        if (args.jobId !== job) return null;
        if (name === "screening/paperViews:list" && (args.result || args.disagrees || args.reviewer === reviewerId)) {
          const { result: _r, disagrees: _d, reviewer: _w, voted: _v, ...rest } = args;
          return { query: api.screening.paperViews.list, args: args.reviewer === reviewerId ? rest : { ...rest, ...(args.reviewer ? { reviewer: args.reviewer, ...(args.voted ? { voted: args.voted } : {}) } : {}) } };
        }
        if (name === "screening/paperViews:queue" && (args.queue === "conflicts" || (lookingIsChecker && (args.queue === "todo" || args.queue === "done")))) {
          const { queue: _q, order: _o, voted: _v, ...rest } = args;
          return { query: api.screening.paperViews.list, args: rest };
        }
        if (name === "screening/paperViews:counts" && args.reviewer === reviewerId) return { query: api.screening.paperViews.counts, args: { jobId: args.jobId } };
        return null;
      },
      patch: (name, args, data) => {
        if (!data || typeof data !== "object" || args.jobId !== job) return data;
        if (name === "screening/view:get") return once(data, () => patchView(data as View));
        if (name === "screening/view:figures") return once(data, () => patchFigures(data as { pairs: { a: string; b: string; matrix: number[] }[] }));
        if (name === "screening/paperViews:paper") return once(data, () => patchPaper(data as Paper));
        if (name === "screening/paperViews:list" || name === "screening/paperViews:queue") {
          return once(data, () => {
            const page = data as { page: Paper[] };
            return { ...page, page: page.page.map(patchPaper).filter(keeps(args)) };
          });
        }
        if (name === "screening/paperViews:counts" && args.reviewer === reviewerId) {
          return once(data, () => {
            const counts = { waiting: 0, conflict: 0, include: 0, maybe: 0, exclude: 0 } as Record<Result, number>;
            for (const outcome of outcomes.values()) {
              if (!outcome.vote) continue;
              if (args.voted && args.voted !== "any" && outcome.vote !== args.voted) continue;
              counts[outcome.result]++;
            }
            return counts;
          });
        }
        return data;
      },
    };
  }, [built, on.job]);

  const actions = useMemo(() => ({
    vote: (paperId: string, decision: Decision | null) => setCast((now) => { const next = { ...now }; if (decision) next[paperId] = decision; else delete next[paperId]; return next; }),
    resolve: (paperId: string, decision: Decision | null) => setSettled((now) => { const next = { ...now }; if (decision) next[paperId] = decision; else delete next[paperId]; return next; }),
  }), []);

  return (
    <CheckMockContext.Provider value={layer}>
      <CheckMockActions.Provider value={built ? { ...actions, checker: built.lookingIsChecker, outcomes: built.outcomes } : null}>
        <CheckMockInfo.Provider value={built?.info ?? null}>
          {children}
          <Switcher on={on} />
        </CheckMockInfo.Provider>
      </CheckMockActions.Provider>
    </CheckMockContext.Provider>
  );
}

/** MOCK: steps between the check's states on the page that is open, for review. Not part of the design. */
function Switcher({ on }: { on: Kept }) {
  const t = useTranslations("screening.check");
  const pathname = usePathname();
  const states = [
    { key: "reading", label: t("mockReading"), href: checkHref(pathname, "reading", on.who) },
    { key: "done", label: t("mockDone"), href: checkHref(pathname, "done", on.who) },
    { key: "off", label: t("mockOff"), href: `${pathname}?check=off` },
  ] as const;
  return (
    <div className="fixed bottom-4 left-4 z-40 lg:left-24 flex items-center gap-1 rounded-full border border-dashed border-border bg-background/95 p-1 text-xs shadow-sm backdrop-blur">
      <span className="px-2 font-medium text-muted-foreground">{t("mock")}</span>
      {states.map((one) => (
        <Link key={one.key} href={one.href} scroll={false} className={cn("rounded-full px-2.5 py-1 transition-colors", on.state === one.key ? "bg-foreground text-background" : "hover:bg-muted")}>
          {one.label}
        </Link>
      ))}
    </div>
  );
}

type Actions = { vote: (paperId: string, decision: Decision | null) => void; resolve: (paperId: string, decision: Decision | null) => void; checker: boolean; outcomes: Map<string, Outcome> };
const CheckMockActions = createContext<Actions | null>(null);
/** Where a vote or a settlement on a paper the mock holds goes: kept here, not sent. */
export const useCheckMockActions = () => useContext(CheckMockActions);

/**
 * What a screening's settled papers are, for the switch in Settings: how many, how many someone settled by hand, and
 * how many the people agreed on. Counted in the browser from its papers here; the save's preview counts them for real.
 */
export function useSettledFacts(jobId: string | undefined) {
  const workspace = useWorkspace();
  const listed = useProtectedQuery(api.screening.paperViews.list, inWorkspace(workspace, jobId ? { jobId: jobId as Id<"screeningJobs">, paginationOpts: { numItems: 100, cursor: null } } : "skip")).data;
  return useMemo(() => {
    if (!listed) return null;
    const settled = listed.page.filter((paper) => !paper.withdrawn && isFinal(paper.result));
    const byHand = settled.filter((paper) => paper.resolved).length;
    return { settled: settled.length, byHand, agreed: settled.length - byHand, open: listed.page.filter((paper) => !paper.withdrawn && !isFinal(paper.result)).length };
  }, [listed]);
}

/**
 * MOCK (mock/model-checks-settled-papers): a settled paper the reviewer checking it voted on another way. Back in
 * conflict, its chip says what it was settled as; where its result stands, what the reviewer voted.
 */
export function CheckedMark({ paper, long = false, className }: { paper: Pick<Paper, "id">; /** Said in full, where there is room for a sentence. */ long?: boolean; className?: string }) {
  const check = useCheckMock();
  const t = useTranslations("screening.check");
  const words = useWords();
  const outcome = check?.outcome(paper.id);
  if (!check || !outcome?.vote || outcome.vote === outcome.was || outcome.here) return null;
  const name = check.who.kind === "person" ? words.firstName(check.who.name) : check.who.name;
  const why = outcome.byHand ? "hand" : !check.counts ? (check.rule.settle === "one" ? "first" : "advice") : "majority";
  if (long) return <span>{outcome.reopened ? t("wasSettled", { result: outcome.was, decision: outcome.vote, name }) : t("stands", { name, decision: outcome.vote, why })}</span>;
  return (
    <StateChip tone={outcome.reopened ? "warning" : "info"} icon={GitCompare} className={cn("shrink-0 whitespace-nowrap", className)}>
      {t("voted", { name, decision: outcome.vote })}
    </StateChip>
  );
}

/** MOCK (mock/model-checks-settled-papers): the sentence under a checked paper's result in its panel. */
export function CheckedSentence({ paper }: { paper: Pick<Paper, "id"> }) {
  const check = useCheckMock();
  const outcome = check?.outcome(paper.id);
  if (!check || !outcome?.vote || outcome.vote === outcome.was || outcome.here) return null;
  return (
    <p className={cn("flex items-start gap-2 rounded-xl px-3 py-2 text-sm", outcome.reopened ? TONE.warning.panel : TONE.info.panel)}>
      <GitCompare aria-hidden className={cn("mt-0.5 size-4 shrink-0", outcome.reopened ? TONE.warning.ink : TONE.info.ink)} />
      <CheckedMark paper={paper} long />
    </p>
  );
}

/** MOCK (mock/model-checks-settled-papers): on Screen, what a person checking the settled papers is told on each one that waits for them. */
export function CheckingYou({ paper }: { paper: Pick<Paper, "id"> }) {
  const check = useCheckMock();
  const actions = useCheckMockActions();
  const t = useTranslations("screening.check");
  const outcome = check?.outcome(paper.id);
  if (!check || !actions?.checker || !outcome || outcome.vote) return null;
  return (
    <div className={cn("flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-sm", TONE.primary.panel)}>
      <GitCompare aria-hidden className={cn("mt-0.5 size-4 shrink-0", TONE.primary.ink)} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2 font-medium">{t("checkingYou")}<span className="text-xs font-normal tabular-nums text-muted-foreground">{t("progress", { done: check.voted, count: check.total })}</span></span>
        <span className="block text-xs text-muted-foreground">{t("checkingYouSays")}</span>
      </span>
    </div>
  );
}
