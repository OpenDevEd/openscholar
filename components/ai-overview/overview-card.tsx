"use client";

import { EASE } from "@/lib/motion";
import { paperIdOf, toPaperKey } from "@/lib/papers/paper-ref";

// An AI overview of the search on screen (#967), read through a lens the person picks and written by the Cheap preset's
// model in Convex (convex/research/overviewsAction.ts). On a plan with free overviews the open lens writes itself, and
// past them, or without them, it waits for Write overview and costs credits. Folded, nothing is written: that's how a
// person pauses it.

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import useSWRSubscription from "swr/subscription";
import { useConvex, useMutation } from "convex/react";
import { motion, useReducedMotion } from "motion/react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Grouping } from "@/convex/research/searchValidators";
import type { Locale } from "@/i18n/config";
import { readCitedPapers } from "@/app/actions/overview-papers";
import { AiIcon, ChevronDown, Coins, Copy, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2, Users } from "@/components/icons";
import { WorkingText } from "@/components/assistant/parts";
import { RECORD_CHIP, recordChipStyle } from "@/components/assistant/mentions";
import { SkeletonBar } from "@/components/library/library-item-skeleton";
import { useSpendable } from "@/components/workspaces/credit-check";
import { AutoHeight } from "@/components/ui/auto-height";
import { FadeRow } from "@/components/ui/fade-row";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Pills } from "@/components/ui/pills";
import { Ring } from "@/components/ui/progress-ring";
import { TooltipHint } from "@/components/ui/tooltip";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useResearchScope } from "@/lib/research/reads";
import { useSignInRedirect } from "@/lib/auth/use-sign-in-redirect";
import { BUILT_IN_LENSES, DEFAULT_LENS, SIGNED_OUT_PER_ADDRESS, type BuiltInLens } from "@/convex/research/overviewValidators";
import { getErrorMessage, useAppToast } from "@/lib/toast/use-app-toast";
import type { PaperResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { lensCode, trackOverview } from "@/lib/posthog-overview";
import { useWorkspaceHref } from "@/lib/workspaces/href";
import { ChangeBars, PaperRows, ShareBars, YearBars } from "./charts";
import { openListFocus, usePaperFocus } from "@/lib/store/focus";
import { LensDialog, type Lens } from "./lens-dialog";
import { ensureSignedOut, useSignedOutOverviews, utcDay } from "./signed-out";
import { useTurnstile } from "./turnstile";
import { blocksOf, citedPapers, plainText, type Block, type Cite } from "./text";

type Scope = { accountId: string; workspaceId: Id<"workspaces"> };
type View = FunctionReturnType<typeof api.research.overviews.view>;
type Overview = NonNullable<FunctionReturnType<typeof api.research.overviews.get>["overview"]>;

/** Today in UTC, as the server counts a person's overviews: a new day starts them again. */
const today = () => new Date().toISOString().slice(0, 10);
/** When the day's free overviews come back: midnight UTC. */
const nextDay = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
};
const thisYear = new Date().getUTCFullYear();

/**
 * Asks Convex to write the open lens's overview once nothing is written for it, on a plan where it's free. It's a
 * subscription to the server's work for what's on screen, the way useQuery is to its data: SWR starts it when the card
 * shows a lens that has none, never again for the same key, and the mutation is idempotent, so a second card or a
 * reload finds it written or writing. Folded, the key is null and nothing is asked for.
 */
function subscribeEnsure(convex: ReturnType<typeof useConvex>) {
  return ([, scope, searchId, lens, locale]: [string, Scope, string, string, Locale], { next }: { next: (error?: Error | null, data?: string) => void }) => {
    convex.mutation(api.research.overviews.ensure, { ...scope, searchId, lens, locale }).then(
      (state) => {
        if (state === "started") trackOverview("overview_started", { signed_in: true, lens: lensCode({ id: lens }), trigger: "auto", paid: false });
        next(null, state);
      },
      (error: unknown) => next(error instanceof Error ? error : new Error(String(error))),
    );
    return () => {};
  };
}

/** What every overview here reads, from whatever stays on the page, so a card's row is there the moment it's shown. Signed out there's no account to keep lenses in, and no overview. */
export function useOverviewView(wanted: boolean) {
  const scope = useResearchScope();
  const { data: view } = useProtectedQuery(api.research.overviews.view, wanted && scope ? scope : "skip");
  return scope && view ? { scope, view } : null;
}

export function AiOverview({ read, searchId, total }: { read: { scope: Scope; view: View }; searchId: string; total: number }) {
  return <Card scope={read.scope} view={read.view} searchId={searchId} total={total} />;
}

function Card({ scope, view, searchId, total }: { scope: Scope; view: View; searchId: string; total: number }) {
  const t = useTranslations("overview");
  // Overviews are written in the page's language, and kept apart for each.
  const locale = useLocale() as Locale;
  const toast = useAppToast();
  const convex = useConvex();
  const format = useFormatter();
  const lens = view.lenses.find((one) => one.id === view.open) ?? view.lenses[0];
  const setView = useMutation(api.research.overviews.setView).withOptimisticUpdate((store, { open, collapsed }) => {
    const current = store.getQuery(api.research.overviews.view, scope);
    if (current) store.setQuery(api.research.overviews.view, scope, { ...current, ...(open !== undefined ? { open } : {}), ...(collapsed !== undefined ? { collapsed } : {}) });
  });
  const ensure = useMutation(api.research.overviews.ensure);
  const removeLens = useMutation(api.research.overviews.removeLens);
  const saveLens = useMutation(api.research.overviews.saveLens);
  const [editing, setEditing] = useState<{ lens: Lens | null } | null>(null);

  const day = today();
  const freeUsed = view.day === day ? view.free : 0;
  const paidUsed = view.day === day ? view.paid : 0;
  const freeLeft = view.perDay === null ? null : Math.max(0, view.perDay - freeUsed);
  const free = freeLeft === null || freeLeft > 0;

  const { data: read } = useProtectedQuery(api.research.overviews.get, view.collapsed ? "skip" : { ...scope, searchId, lens: lens.id, locale });
  // While the next lens's overview is read, a card that had none to show keeps what it showed (Write overview, or why
  // there's none), so it doesn't empty and come back. One that had an overview keeps it dimmed below instead.
  const [kept, setKept] = useState(read);
  if (read !== undefined && read !== kept) setKept(read);
  const shown = read ?? (!view.collapsed && kept && !kept.overview ? kept : undefined);
  const overview = shown?.available ? shown.overview : null;
  // A search the workspace doesn't have, such as one shared with the person as a guest, has no overview here.
  const missing = shown?.reason === "missing";
  // Free, an overview nothing has written is started as the card shows it.
  const { error: startError } = useSWRSubscription(shown?.available && !overview && free ? (["ai-overview", scope, searchId, lens.id, locale] as [string, Scope, string, string, Locale]) : null, subscribeEnsure(convex));
  const working = Boolean(shown?.available && ((!overview && free && !startError) || overview?.status === "running"));
  // Between lenses or searches the new overview's read is in flight: the last one stays, dimmed, until it's known.
  const loading = !view.collapsed && shown === undefined;

  // The last overview written stays, dimmed, until the next one is whole, so the card never empties and a chart never
  // gives way to a half-written paragraph. The first one shows its paragraphs as they're written.
  const key = `${searchId}:${lens.id}:${lens.version}:${locale}`;
  const [last, setLast] = useState<{ key: string; overview: Overview } | null>(null);
  if (overview?.status === "done" && last?.key !== key) setLast({ key, overview });
  const live = overview && overview.status !== "failed" && overview.text && (overview.status === "done" || !last) ? { key, overview } : null;
  const showing = live ?? (working || loading ? last : null);
  const blocks = showing ? blocksOf(showing.overview.text) : [];

  const run = async (args: { pay?: boolean; again?: boolean }) => {
    try {
      const state = await ensure({ ...scope, searchId, lens: lens.id, locale, ...args });
      if (state === "started") trackOverview("overview_started", { signed_in: true, lens: lensCode(lens), trigger: args.again ? "again" : "write", paid: Boolean(args.pay) });
      if (state === "limit") trackOverview("overview_limit_reached", { signed_in: true, lens: lensCode(lens) });
      if (state === "limit") toast.error(t("label"), t("ask.limit", { count: view.paidPerDay, time: format.dateTime(nextDay(), { hour: "numeric", minute: "2-digit" }) }));
    } catch (error) {
      toast.error(t("label"), getErrorMessage(error, ""));
    }
  };

  if (missing) return null;
  return (
    <section aria-label={t("label")} className="mb-6 rounded-2xl border border-border-subtle bg-card shadow-surface">
      <header className="@container flex flex-wrap items-center gap-2 pt-3 pe-3 pb-2.5 ps-4">
        <AiIcon size={18} working={working} className="shrink-0" />
        <FadeRow scrolls scrollbar="none" keepInView='[aria-checked="true"]' className="min-w-16 flex-1">
          <div className="w-max">
            <Pills
              label={t("lens")}
              value={lens.id}
              onChange={(open) => {
                trackOverview("overview_lens_switched", { signed_in: true, lens: lensCode({ id: open }) });
                void setView({ ...scope, open });
              }}
              options={view.lenses.map((one) => ({ id: one.id, label: one.builtIn ? t(`lenses.${one.builtIn}`) : (one.name ?? ""), icon: one.shared ? Users : undefined }))}
            />
          </div>
        </FadeRow>
        {view.perDay ? <CapRing left={freeLeft ?? 0} perDay={view.perDay} /> : null}
        {/* Named in words where there's room, so it needs no tooltip. */}
        <button type="button" aria-label={t("newLens")} onClick={() => setEditing({ lens: null })} className="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground sm:px-2.5">
          <Plus className="size-4" />
          <span className="hidden @lg:inline">{t("newLens")}</span>
        </button>
        <DropdownMenu>
          <TooltipHint label={t("options")}>
            <DropdownMenuTrigger aria-label={t("options")} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
          </TooltipHint>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              disabled={overview?.status !== "done"}
              onSelect={() => {
                trackOverview("overview_copied", { signed_in: true, lens: lensCode(lens) });
                void navigator.clipboard.writeText(plainText(blocks));
              }}
            >
              <Copy /> {t("copy")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={working || !shown?.available || view.collapsed} onSelect={() => void run({ again: true, ...(free ? {} : { pay: true }) })}>
              <RefreshCw /> {t("writeAgain")}
            </DropdownMenuItem>
            {lens.mine ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setEditing({ lens })}>
                  <Pencil /> {t("editLens")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void saveLens({ ...scope, id: lens.id, name: lens.name ?? "", instruction: lens.instruction, shared: !lens.shared }).catch((error) => toast.error(t("label"), getErrorMessage(error, "")))}>
                  <Users /> {lens.shared ? t("stopSharing") : t("share")}
                </DropdownMenuItem>
              </>
            ) : null}
            {lens.id !== "overview" ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    trackOverview("overview_lens_removed", { mine: lens.mine });
                    void removeLens({ ...scope, id: lens.id });
                  }}
                >
                  <Trash2 /> {lens.mine ? t("deleteLens") : t("hideLens")}
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        {/* One name in both states, so its tooltip doesn't change words as it closes on the click. */}
        <TooltipHint label={t("fold")}>
          <button type="button" aria-label={t("fold")} aria-expanded={!view.collapsed} onClick={() => {
              trackOverview("overview_folded", { signed_in: true, folded: !view.collapsed });
              void setView({ ...scope, collapsed: !view.collapsed });
            }} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
            <ChevronDown className={cn("size-4 transition-transform duration-300", !view.collapsed && "rotate-180")} />
          </button>
        </TooltipHint>
      </header>

      <AutoHeight>
        {view.collapsed || (!shown && !showing) ? null : (
          <div className="px-4 pb-4">
            {shown && !shown.available ? (
              <p className="text-sm text-muted-foreground">{t(shown.reason === "ratings" ? "unavailable.ratings" : "unavailable.search")}</p>
            ) : overview?.status === "failed" ? (
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span className="flex-1">{t(`failed.${overview.error ?? "failed"}`)}</span>
                <Button size="sm" variant="outline" onClick={() => void run({ again: true, ...(free ? {} : { pay: true }) })}>
                  <RefreshCw /> {t("tryAgain")}
                </Button>
              </div>
            ) : working || showing ? (
              <>
                {/* One line for the whole run: its steps while it works, then what it read. A grid stretches the label
                    across the line, so it keeps its width as its words change. */}
                <p className="grid pb-2 text-sm text-muted-foreground">{working ? <WorkingText>{stepText(t, overview?.step)}</WorkingText> : <span>{showing ? <ReadText overview={showing.overview} /> : null}</span>}</p>
                {showing ? (
                  <div inert={showing.key !== key || showing.overview !== overview} className={cn("transition-opacity duration-300", showing.key !== key && "opacity-40")}>
                    <Written key={showing.key} blocks={blocks} overview={showing.overview} signedIn />
                  </div>
                ) : (
                  // Lines at the text's own height while nothing is written yet; the first paragraph takes their place.
                  <div aria-hidden>
                    {["w-full", "w-[94%]", "w-3/5"].map((width) => (
                      <div key={width} className="flex h-[1.5234rem] items-center">
                        <SkeletonBar className={width} />
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <Ask view={view} total={total} freePlan={view.perDay === 0} paidUsed={paidUsed} onWrite={() => void run({ pay: true })} />
            )}
          </div>
        )}
      </AutoHeight>

      <LensDialog scope={scope} lens={editing?.lens ?? null} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />
    </section>
  );
}

/** The one year a span of years covers, when it starts and ends in it: a label names it alone, never as 2024–2024. */
const oneYear = (from: string | undefined, to: string | undefined) => (from && from === to ? from : null);

/** What the model is doing, in words. */
function stepText(t: ReturnType<typeof useTranslations<"overview">>, step: string | undefined) {
  if (!step) return t("step.reading");
  if (step === "writing") return t("step.writing");
  const [kind, value, from, to] = step.split(":");
  if (kind === "count") {
    const by = t(`by.${value as Grouping}`);
    const year = oneYear(from, to);
    if (year) return t("step.countInYear", { by, year });
    return from || to ? t("step.countIn", { by, from, to }) : t("step.count", { by });
  }
  return t(`step.${value as "cited" | "newest" | "relevance"}`);
}

/** What a run read, in a line: the groupings it counted by and the papers it opened. */
function ReadText({ overview }: { overview: Overview }) {
  const t = useTranslations("overview");
  const locale = useLocale();
  const by = new Intl.ListFormat(locale, { type: "conjunction" }).format([...new Set(overview.counts.map((count) => t(`by.${count.by}`)))]);
  const papers = new Set(overview.lists.flatMap((list) => list.papers.map((paper) => paper.id))).size;
  if (overview.counts.length && papers) return t("read.both", { by, papers });
  if (overview.counts.length) return t("read.counted", { by });
  return papers ? t("read.papers", { papers }) : t("read.none");
}

/**
 * An overview that waits to be asked for, and what it costs: on a plan without free ones, and once the day's free ones
 * are used. With no credits left, or the day's paid ones used, the button can't start one and says why.
 */
function Ask({ view, total, freePlan, paidUsed, onWrite }: { view: View; total: number; freePlan: boolean; paidUsed: number; onWrite: () => void }) {
  const t = useTranslations("overview.ask");
  const href = useWorkspaceHref();
  const format = useFormatter();
  const spendable = useSpendable();
  const time = format.dateTime(nextDay(), { hour: "numeric", minute: "2-digit" });
  const credits = view.credits ?? 0;
  const noCredits = spendable.loaded && spendable.balance < credits;
  const atLimit = paidUsed >= view.paidPerDay;
  const reason = atLimit ? t("limit", { count: view.paidPerDay, time }) : noCredits ? t("noCredits") : undefined;
  // A pill as tall as the lens pills above it.
  const button = (
    <Button variant="ai" onClick={onWrite} disabled={Boolean(reason) || view.credits === null} className="h-9 rounded-full px-4">
      {t("write")}
      <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
        <Coins className="size-3.5" /> {credits}
      </span>
    </Button>
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      {reason ? (
        <TooltipHint label={reason}>
          {/* A disabled button takes no pointer, so its reason hangs on a wrapper that does. */}
          <span tabIndex={0} className="inline-flex rounded-full">
            {button}
          </span>
        </TooltipHint>
      ) : (
        button
      )}
      <span className="text-sm text-muted-foreground">{atLimit ? reason : freePlan ? t("reads", { count: format.number(total) }) : t("back", { time })}</span>
      {noCredits && !atLimit ? (
        <Link href={href("/settings/billing")} className="ms-auto flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <Coins className="size-4" /> {t("getCredits")}
        </Link>
      ) : null}
    </div>
  );
}

function Written({ blocks, overview, signedIn }: { blocks: Block[]; overview: Overview; signedIn: boolean }) {
  const t = useTranslations("overview.chart");
  const reduce = useReducedMotion();
  const cited = citedPapers(blocks, overview.lists);
  // The cited papers' whole records, for focus mode to open with everything a result card shows; read once it's written.
  const ids = cited.map((paper) => paper.id);
  const { data: records } = useSWR(overview.status === "done" && ids.length ? ["ai-overview-cited", ...ids] : null, () => readCitedPapers(ids), {
    revalidateOnFocus: false,
    // Focus mode opened on these papers before their records were read takes the whole records once they are.
    onSuccess: (read) => {
      const open = usePaperFocus.getState().cited;
      if (Array.isArray(read) && read.length === ids.length && open?.length === read.length && open.every((paper, i) => paper.id === read[i].id)) {
        usePaperFocus.setState({ cited: read });
      }
    },
  });
  const works = Array.isArray(records) ? records : null;
  const open = (index: number, from: "text" | "list") => {
    trackOverview("overview_citation_opened", { signed_in: signedIn, from });
    // Until the records are read, a paper opens with what the overview knows of it.
    const papers: PaperResult[] = works?.length === cited.length ? works : cited.map((paper) => ({ id: paperIdOf(toPaperKey(paper.id) ?? paper.id), title: paper.title, display_name: paper.title, publication_year: paper.year, cited_by_count: paper.cited }) as PaperResult);
    openListFocus(index, papers);
  };
  const openId = (id: string) => open(cited.findIndex((paper) => paper.id === id), "text");
  return (
    <div className="space-y-3">
      {blocks.map((block, i) => (
        <motion.div key={i} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, ease: EASE }}>
          {block.kind === "text" ? (
            // Written in the language of its papers, not the page's: its own direction, so English on an Arabic page reads left to right.
            <p dir="auto" className="text-[0.9375rem] leading-relaxed text-foreground">{block.parts.map((part, j) => (typeof part === "string" ? part : <CiteChip key={j} cite={part} overview={overview} onOpen={openId} />))}</p>
          ) : (
            <Chart block={block} overview={overview} t={t} />
          )}
        </motion.div>
      ))}
      {overview.status === "done" && cited.length ? (
        <motion.div initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, ease: EASE }}>
          <PaperRows papers={cited} onOpen={(index) => open(index, "list")} />
        </motion.div>
      ) : null}
    </div>
  );
}

function Chart({ block, overview, t }: { block: Extract<Block, { kind: "chart" }>; overview: Overview; t: ReturnType<typeof useTranslations<"overview.chart">> }) {
  const tb = useTranslations("overview.by");
  const count = overview.counts.find((one) => one.id === block.id);
  if (!count) return null;
  const span = count.years && (count.years.from || count.years.to) ? { from: String(count.years.from ?? ""), to: String(count.years.to ?? "") } : null;
  const year = span && oneYear(span.from, span.to);
  if (count.by === "year") {
    // A year still running is left out: its count only grows. A year OpenAlex returns nothing for had no papers, so
    // the years run on without gaps and each change is on the calendar year before.
    const full = everyYear(count.groups.filter((group) => Number(group.key) < thisYear));
    if (!block.change) return <YearBars groups={full.slice(-20)} label={year ? t("perYearInYear", { year }) : span ? t("perYearIn", span) : t("perYear")} />;
    // A change is only a percentage of a year that had papers: the chart starts after the last year that had none.
    const since = full.findLastIndex((group) => group.count === 0) + 1;
    const counted = full.slice(since);
    const change = counted.slice(1).map((group, i) => ({ ...group, count: Math.round(((group.count - counted[i].count) / counted[i].count) * 100) })).slice(-12);
    return <ChangeBars groups={change} label={t("change")} />;
  }
  const groups = count.by === "openAccess" ? count.groups.map((group) => ({ ...group, name: group.key === "true" ? t("freeToRead") : t("notFree") })) : count.groups;
  const by = tb(count.by);
  return <ShareBars groups={groups.slice(0, 8)} total={count.total} label={year ? t("shareInYear", { by, year }) : span ? t("shareIn", { by, ...span }) : t("share", { by })} />;
}

/** Years from the first to the last a count has, with none left out: a year it doesn't have had no papers. */
function everyYear(groups: Overview["counts"][number]["groups"]) {
  if (!groups.length) return groups;
  const byYear = new Map(groups.map((group) => [Number(group.key), group]));
  const first = Number(groups[0].key);
  const last = Number(groups.at(-1)!.key);
  return Array.from({ length: last - first + 1 }, (_, i) => byYear.get(first + i) ?? { key: String(first + i), name: String(first + i), count: 0 });
}

/**
 * A cited paper as the assistant's record chip, in the words the model chose; the full title shows on hover, and a
 * click opens it in focus mode. A paper no paper list gave stays plain words: there's nothing to open.
 */
function CiteChip({ cite, overview, onOpen }: { cite: Cite; overview: Overview; onOpen: (id: string) => void }) {
  const paper = overview.lists.flatMap((list) => list.papers).find((one) => one.id === cite.id);
  if (!paper) return cite.text;
  return (
    <TooltipHint label={paper.year ? `${paper.title} (${paper.year})` : paper.title}>
      {/* Inline, not a button, so a long title wraps with the sentence it's in instead of standing as a block. */}
      <span
        role="button"
        tabIndex={0}
        onClick={() => onOpen(cite.id)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          onOpen(cite.id);
        }}
        className={cn(RECORD_CHIP, "cursor-pointer text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50")}
        style={recordChipStyle("var(--primary)")}
      >
        {cite.text}
      </span>
    </TooltipHint>
  );
}

function CapRing({ left, perDay }: { left: number; perDay: number }) {
  const t = useTranslations("overview");
  const format = useFormatter();
  const label = left ? t("left", { left, perDay }) : t("noneLeft", { time: format.dateTime(nextDay(), { hour: "numeric", minute: "2-digit" }) });
  return (
    <TooltipHint label={label}>
      <span tabIndex={0} className={cn("relative flex size-6 shrink-0 items-center justify-center text-[10px] font-medium tabular-nums", left ? "text-muted-foreground" : "text-destructive")} aria-label={label}>
        <Ring value={left / perDay} color="var(--primary)" />
        {left}
      </span>
    </TooltipHint>
  );
}

/**
 * The overview for a signed-out visitor (#1070): the built-in lenses, each written as it's shown, within the day's
 * allowance for their address, after Turnstile says they're a person. Nothing is kept past this tab. New lens, and
 * Write overview once the day's are used, send them to sign in.
 */
export function SignedOutOverview({ params }: { params: string }) {
  const t = useTranslations("overview");
  const locale = useLocale() as Locale;
  const signIn = useSignInRedirect();
  const { slot, token, asking } = useTurnstile();
  const [open, setOpen] = useState<BuiltInLens>(DEFAULT_LENS);
  const [collapsed, setCollapsed] = useState(false);
  const key = `${params}~${open}~${locale}`;
  const run = useSignedOutOverviews((state) => state.runs[key]);
  // The day the visitor ran out ends at midnight UTC, and the allowance comes back.
  const out = useSignedOutOverviews((state) => state.outOn) === utcDay();
  const off = useSignedOutOverviews((state) => state.off);
  const request = { params, lens: open, locale };
  // An overview nothing has written is started as the card shows it, once.
  useSWRSubscription(!collapsed && !out && !off && !run ? ["ai-overview-signed-out", key] : null, () => {
    void ensureSignedOut(key, request, token, "auto");
    return () => {};
  });
  const overview = run && "status" in run ? run : null;
  const underway = !collapsed && !out ? !run || overview?.status === "running" : overview?.status === "running";
  // While Cloudflare's checkbox waits for the visitor nothing is being read or written yet, so the card doesn't say it is.
  const working = underway && !asking;

  // As for a signed-in person: the last overview written stays, dimmed, until the next one is whole.
  const [last, setLast] = useState<{ key: string; overview: Overview } | null>(null);
  if (overview?.status === "done" && last?.key !== key) setLast({ key, overview });
  const live = overview && overview.status !== "failed" && overview.text && (overview.status === "done" || !last) ? { key, overview } : null;
  const showing = live ?? (underway ? last : null);
  const blocks = showing ? blocksOf(showing.overview.text) : [];
  const again = () => void ensureSignedOut(key, request, token, "again");
  const toSignIn = (from: "new_lens" | "write") => {
    trackOverview("overview_sign_in_prompted", { from });
    signIn();
  };

  if (off) return null;
  return (
    <section aria-label={t("label")} className="mb-6 rounded-2xl border border-border-subtle bg-card shadow-surface">
      <header className="@container flex flex-wrap items-center gap-2 pt-3 pe-3 pb-2.5 ps-4">
        <AiIcon size={18} working={working} className="shrink-0" />
        <FadeRow scrolls scrollbar="none" keepInView='[aria-checked="true"]' className="min-w-16 flex-1">
          <div className="w-max">
            <Pills
              label={t("lens")}
              value={open}
              onChange={(lens) => {
                trackOverview("overview_lens_switched", { signed_in: false, lens });
                setOpen(lens as BuiltInLens);
              }}
              options={BUILT_IN_LENSES.map((lens) => ({ id: lens.id, label: t(`lenses.${lens.id}`) }))}
            />
          </div>
        </FadeRow>
        <button type="button" aria-label={t("newLens")} onClick={() => toSignIn("new_lens")} className="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground sm:px-2.5">
          <Plus className="size-4" />
          <span className="hidden @lg:inline">{t("newLens")}</span>
        </button>
        <DropdownMenu>
          <TooltipHint label={t("options")}>
            <DropdownMenuTrigger aria-label={t("options")} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
          </TooltipHint>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              disabled={overview?.status !== "done"}
              onSelect={() => {
                trackOverview("overview_copied", { signed_in: false, lens: open });
                void navigator.clipboard.writeText(plainText(blocks));
              }}
            >
              <Copy /> {t("copy")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={working || out || collapsed || !overview} onSelect={again}>
              <RefreshCw /> {t("writeAgain")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <TooltipHint label={t("fold")}>
          <button
            type="button"
            aria-label={t("fold")}
            aria-expanded={!collapsed}
            onClick={() => {
              trackOverview("overview_folded", { signed_in: false, folded: !collapsed });
              setCollapsed(!collapsed);
            }}
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronDown className={cn("size-4 transition-transform duration-300", !collapsed && "rotate-180")} />
          </button>
        </TooltipHint>
      </header>

      <AutoHeight>
        {collapsed ? null : (
          <div className="px-4 pb-4">
            {/* Turnstile's widget, out of sight unless Cloudflare needs the visitor to click. */}
            <div ref={slot} />
            {run && "unavailable" in run ? (
              <p className="text-sm text-muted-foreground">{t(run.unavailable === "ratings" ? "unavailable.ratings" : "unavailable.search")}</p>
            ) : overview?.status === "failed" ? (
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span className="flex-1">{t(run && "because" in run && run.because === "verify" ? "failed.verify" : "failed.failed")}</span>
                <Button size="sm" variant="outline" onClick={again}>
                  <RefreshCw /> {t("tryAgain")}
                </Button>
              </div>
            ) : asking && !showing ? null : working || showing ? (
              <>
                <p className="grid pb-2 text-sm text-muted-foreground">{working ? <WorkingText>{stepText(t, overview?.step)}</WorkingText> : <span>{showing ? <ReadText overview={showing.overview} /> : null}</span>}</p>
                {showing ? (
                  <div inert={showing.key !== key || showing.overview !== overview} className={cn("transition-opacity duration-300", showing.key !== key && "opacity-40")}>
                    <Written key={showing.key} blocks={blocks} overview={showing.overview} signedIn={false} />
                  </div>
                ) : (
                  <div aria-hidden>
                    {["w-full", "w-[94%]", "w-3/5"].map((width) => (
                      <div key={width} className="flex h-[1.5234rem] items-center">
                        <SkeletonBar className={width} />
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {/* A pill as tall as the lens pills above it, as for a signed-in person. */}
                <Button variant="ai" onClick={() => toSignIn("write")} className="h-9 rounded-full px-4">
                  {t("ask.write")}
                </Button>
                <span className="text-sm text-muted-foreground">{t("ask.signIn", { count: SIGNED_OUT_PER_ADDRESS })}</span>
              </div>
            )}
          </div>
        )}
      </AutoHeight>
    </section>
  );
}
