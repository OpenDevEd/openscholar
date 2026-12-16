"use client";

// A reviewer checking the papers settled before they came (convex/screening/reviewers.ts `checkSettled`): each paper
// keeps its result until their vote comes, which then counts as any vote does. These say, wherever a paper or the
// screening shows, what the check did: a paper it sent back to conflict, one whose result stands against the vote, the
// papers that wait for the person checking them, and how far each check has got.

import { useTranslations } from "next-intl";
import { GitCompare } from "@/components/icons";
import { advisory, isFinal } from "@/lib/screening/rules";
import { cn } from "@/lib/utils";
import { StateChip, TONE } from "./pieces";
import { useWords } from "./words";
import type { Paper, Reviewer, Screening } from "./data";

type Rules = Pick<Screening, "reviewers" | "rule">;

/**
 * What a check of the settled papers did to one paper: the reviewer who checked it and voted another way than it was
 * settled, what it was settled as, their vote, whether that sent it back to be settled again, and else why its result
 * stands. Null where nobody checking it disagreed, or how they voted is kept from the person looking.
 */
export function checkedOn(screening: Rules, paper: Pick<Paper, "cast" | "result" | "resolved">) {
  const entry = paper.cast.find((one) => one.checked && one.vote && one.vote.decision !== one.checked);
  const reviewer = entry ? screening.reviewers.find((one) => one.id === entry.reviewer) : undefined;
  if (!entry || !reviewer) return null;
  // A model's vote is advice where the screening says so or under "first vote decides", and a later person's vote can't change what the first vote decided.
  const counts = reviewer.kind === "model" ? !advisory(screening.rule) : screening.rule.settle !== "one";
  const why = paper.resolved ? ("hand" as const) : !counts ? (screening.rule.settle === "one" ? ("first" as const) : ("advice" as const)) : ("majority" as const);
  return { reviewer, was: entry.checked!, vote: entry.vote!.decision, back: !isFinal(paper.result), why };
}

/** A reviewer as these name them: a person by their first name, a model by its own. */
function useCalled() {
  const words = useWords();
  return (reviewer: Pick<Reviewer, "kind" | "name">) => (reviewer.kind === "person" ? words.firstName(reviewer.name) : reviewer.name);
}

/** A settled paper the reviewer checking it voted on another way: back in conflict, or marked where its result stands. */
export function CheckedMark({ screening, paper, className }: { screening: Rules; paper: Pick<Paper, "cast" | "result" | "resolved">; className?: string }) {
  const t = useTranslations("screening.check");
  const called = useCalled();
  const checked = checkedOn(screening, paper);
  if (!checked) return null;
  return (
    <StateChip tone={checked.back ? "warning" : "info"} icon={GitCompare} className={cn("shrink-0 whitespace-nowrap", className)}>
      {t("voted", { name: called(checked.reviewer), decision: checked.vote })}
    </StateChip>
  );
}

/** The same, said in full under a paper's facts where it is open. */
export function CheckedSentence({ screening, paper }: { screening: Rules; paper: Pick<Paper, "cast" | "result" | "resolved"> }) {
  const t = useTranslations("screening.check");
  const called = useCalled();
  const checked = checkedOn(screening, paper);
  if (!checked) return null;
  const name = called(checked.reviewer);
  return (
    <p className={cn("flex items-start gap-2 rounded-xl px-3 py-2 text-sm", checked.back ? TONE.warning.panel : TONE.info.panel)}>
      <GitCompare aria-hidden className={cn("mt-0.5 size-4 shrink-0", checked.back ? TONE.warning.ink : TONE.info.ink)} />
      <span>{checked.back ? t("wasSettled", { result: checked.was, decision: checked.vote, name }) : t("stands", { name, decision: checked.vote, why: checked.why })}</span>
    </p>
  );
}

/** On Screen, what a person checking the settled papers is told on each one that waits for their vote. */
export function CheckingYou({ screening, me, paper }: { screening: Rules; me: string; paper: Pick<Paper, "cast"> }) {
  const t = useTranslations("screening.check");
  const mine = paper.cast.find((one) => one.reviewer === me);
  const reviewer = screening.reviewers.find((one) => one.id === me);
  if (!mine?.checked || mine.vote || !reviewer?.checking) return null;
  return (
    <div className={cn("flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-sm", TONE.primary.panel)}>
      <GitCompare aria-hidden className={cn("mt-0.5 size-4 shrink-0", TONE.primary.ink)} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2 font-medium">
          {t("checkingYou")}
          <span className="text-xs font-normal tabular-nums text-muted-foreground">{t("progress", { done: reviewer.checking.done, count: reviewer.checking.papers })}</span>
        </span>
        <span className="block text-xs text-muted-foreground">{t("checkingYouSays")}</span>
      </span>
    </div>
  );
}
