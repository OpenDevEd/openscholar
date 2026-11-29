"use client";

// MOCK (mock/extraction-getting-papers): a new job's papers are read from its sources a step at a time after the job
// page opens (convex/extraction/actions.ts). Until the first step lands the page said "No results found"; now it says
// the papers are on their way, the way a screening does while it gathers its own.

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { create } from "zustand";
import type { Doc } from "@/convex/_generated/dataModel";
import { Hourglass } from "@/components/icons";
import { ListEmpty } from "@/components/evidence-libraries/list-controls";
import { AnimatedNumber } from "@/components/screening/parts";

/**
 * MOCK: how many papers each job started here was given. The real build saves this on the job when it starts
 * (convex/extraction/mutations/jobs.ts already counts it as `bucketLimits.effectiveCount`).
 */
export const useExpectedPapers = create<{ expected: Record<string, number>; expect: (jobId: string, papers: number) => void }>()((set) => ({
  expected: {},
  expect: (jobId, papers) => set((state) => ({ expected: { ...state.expected, [jobId]: papers } })),
}));

export type Getting = { done: number; of: number | null; simulated: boolean };

/** How many papers wait for one setup step to land, in the simulation. */
const STEPS = 8;

/**
 * Where a job's papers stand while its setup reads them, or null once they are all in. With `?mock=setup` the page
 * plays it on any job: no papers for a moment, then its own papers arriving a step at a time.
 */
export function useGettingPapers(job: Doc<"extractionJobs"> | undefined): Getting | null {
  const simulate = useSearchParams()?.get("mock") === "setup";
  const expected = useExpectedPapers((state) => (job ? state.expected[job._id] : undefined));
  const of = job?.totalPapers ?? 0;
  const [done, setDone] = useState(0);
  // The simulation's clock: a timer, the outside system, that lands a step of papers every 700 ms after 1.5 s of none.
  useEffect(() => {
    if (!simulate || !of) return;
    const step = Math.max(1, Math.ceil(of / STEPS));
    let timer = setTimeout(function land() {
      setDone((now) => {
        const next = Math.min(of, now + step);
        if (next < of) timer = setTimeout(land, 700);
        return next;
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [simulate, of]);
  if (!job) return null;
  if (simulate) return done < of ? { done, of, simulated: true } : null;
  if (!job.setup || job.setup.done) return null;
  return { done: job.setup.papers, of: expected ?? null, simulated: false };
}

/** The progress bar's caption while the papers arrive: what is happening, and how far it has got. A phone keeps the figures. */
export function GettingPapersCaption({ getting }: { getting: Getting }) {
  const pieces = useTranslations("screening.pieces");
  const frame = useTranslations("screening.frame");
  return (
    <span>
      <span className="font-medium text-foreground max-sm:sr-only">{pieces("modelsSay.gathering.says")} </span>
      {/* MOCK: a job started in another tab has no total here; the real build reads it from the job. */}
      {getting.of === null ? null : <span className="tabular-nums">{frame.rich("banner.counting", { of: getting.of, done: () => <AnimatedNumber value={getting.done} /> })}</span>}
    </span>
  );
}

/** The results' place while no paper has arrived yet: the same words a screening's list has while it gathers. */
export function PapersOnTheirWay({ getting }: { getting: Getting }) {
  const t = useTranslations("screening.screen");
  return (
    <ListEmpty icon={Hourglass} description={getting.of === null ? undefined : t("empty.arrived", { done: getting.done, count: getting.of })}>
      {t("empty.onTheirWay")}
    </ListEmpty>
  );
}
