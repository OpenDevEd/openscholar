"use client";

// A workspace's reports, where each got to, and a way back into it, listed as History and Bookmarks list their
// entries (components/command-center). The list is read a page at a time (convex/reports/flow.ts `page`).

import { useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { LIST_FILTER, ListEmpty } from "@/components/evidence-libraries/list-controls";
import { CommandCenterPagination } from "@/components/command-center/command-center-pagination";
import { ENTRY_OPEN, Entry, EntryAction } from "@/components/command-center/entry";
import { PaperCover } from "@/components/papers/paper-cover";
import { GRID_CLASSES } from "@/lib/constants/view-modes";
import { REPORT_COVER } from "@/lib/papers/cover";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { TooltipHint } from "@/components/ui/tooltip";
import Link from "@/components/workspace-link";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowRight, ArrowUpRight, BadgeCheck, CircleCheck, CircleX, FileText, Hash, Hourglass, PenLine, Plus, ReviewQueueIcon, RotateCcw, Trash2, TriangleAlert, type AppIcon } from "@/components/icons";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { standingOf, useStepWords } from "@/components/reports/registration";
import { identifierName } from "@/lib/reports/identifiers";
import { REPORTS_PER_PAGE, STAGES, canDiscard, listedStage, type Stage } from "@/lib/reports/report";
import { namedOf } from "@/lib/reports/settings";
import { cn } from "@/lib/utils";

type Listed = FunctionReturnType<typeof api.reports.flow.page>;
export type ReportRow = Listed["rows"][number];
export type Counts = FunctionReturnType<typeof api.reports.flow.counts>;
/** A row's height with its divider: its cover and the entry's padding. */
const ROW = 81;
export const STATUS: Record<Stage, { tone: "neutral" | "running" | "success" | "danger" | "warning"; icon: typeof PenLine }> = {
  draft: { tone: "neutral", icon: PenLine },
  review: { tone: "running", icon: ReviewQueueIcon },
  ready: { tone: "success", icon: CircleCheck },
  live: { tone: "success", icon: BadgeCheck },
  failed: { tone: "danger", icon: CircleX },
  declined: { tone: "neutral", icon: CircleX },
};

/** A stage's name; a declined report that was live is named withdrawn. */
export function useStageLabel() {
  const t = useTranslations("publishReports.stages");
  return (stage: Stage | "publishing", withdrawn = false) => t(stage === "declined" && withdrawn ? "withdrawn" : stage);
}

/**
 * A report's status for the person looking at it, as a list's row and a report's own page both draw it: its stage,
 * except that one ready to activate reads "Waiting for an admin" to someone who can't activate it (an organization's
 * member, whose admins do), drawn as anything that waits on someone else is. One a reviewer's approval is putting live
 * reads "Publishing" until it is.
 */
export function useStageChip() {
  const stageLabel = useStageLabel();
  const flow = useTranslations("publishReports.flow");
  return (stage: Stage, { withdrawn, activates, publishing = false }: { withdrawn?: boolean | undefined; /** The person can activate it. */ activates: boolean; /** Being put live after an approval (activation.ts `activateApproved`). */ publishing?: boolean | undefined }): { tone: (typeof STATUS)[Stage]["tone"]; icon: AppIcon | "tone"; label: string } =>
    stage === "ready" && publishing
      ? { tone: "running", icon: "tone", label: stageLabel("publishing") }
      : stage === "ready" && !activates
        ? { tone: STATUS.review.tone, icon: Hourglass, label: flow("activation.waitingAdmin") }
        : { ...STATUS[stage], label: stageLabel(stage, withdrawn) };
}

export const SHOWS = ["all", "draft", "review", "ready", "live", "failed", "declined"] as const satisfies ReadonlyArray<"all" | Stage>;
export type Show = (typeof SHOWS)[number];
/** The stage a filter keeps, as the list's query takes it: none for every status. */
export const stageShown = (show: Show) => (show === "all" ? undefined : STAGES.find((stage) => stage === show));

/** The status filter, which sits in the page's header bar beside the tabs. */
export function StatusFilter({ counts, show, onShow }: { counts: Counts; show: Show; onShow: (show: Show) => void }) {
  const t = useTranslations("publishReports.list");
  return (
    <Select value={show} onValueChange={(value) => onShow(value as Show)}>
      {/* Wide enough for its longest status. The menu is as wide as it, with each count at the end as the field shows it. */}
      <SelectTrigger size="sm" aria-label={t("status")} className={cn("w-60 max-w-full", LIST_FILTER)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="end" className="w-(--radix-select-trigger-width)">
        {SHOWS.map((id) => (
          <SelectItem key={id} value={id} className="*:[span]:last:min-w-0 *:[span]:last:flex-1">
            <span className="flex w-full min-w-0 items-center justify-between gap-3">
              <span className="truncate">{t(`show.${id}`)}</span>
              <span className="tabular-nums text-muted-foreground">{counts[id]}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function YourReports({ list, shared, show, onPage, onOpen, onActivate, onShowAll, onNew, onDiscard, onCorrect }: { list: Listed; /** An organisation's list: each row says who signed. */ shared: boolean; show: Show; onPage: (page: number) => void; onOpen: (key: string) => void; /** The way in of a report the person may activate that its author stepped back from with nothing changed: it opens at its checks, where it is activated. */ onActivate: (key: string) => void; /** Out of a status that holds no reports, to every status. */ onShowAll: () => void; /** None while publishing is off: nothing offers to start a report. */ onNew?: () => void; onDiscard: (key: string) => Promise<void>; onCorrect: (key: string) => void }) {
  // The report being discarded, asked about once before it goes.
  const [discarding, setDiscarding] = useState<ReportRow | null>(null);
  // The button that asked, so the keyboard is back on it when the question closes: the dialog has no trigger of its own.
  const asker = useRef<HTMLElement | null>(null);
  const { rows: shown, page: at, pages, total } = list;
  const t = useTranslations("publishReports.list");

  return (
    // The rows run edge to edge in the page's card with a line between them, and the pager closes the card: the
    // layout History, Bookmarks and Extract list with.
    <section aria-label={t("yourReports")}>
      {shown.length ? (
        // A list of several pages keeps a full page's height, so its last page doesn't pull the pager up. A short one
        // keeps the height of the loading frame it replaces (list-controls' LIST_STATE), so the card doesn't shrink under it.
        <div className={cn(GRID_CLASSES["list-detail"], "min-h-52")} style={pages > 1 ? { minHeight: REPORTS_PER_PAGE * ROW } : undefined}>
          {shown.map((r) => (
            <Row key={r.key} report={r} shared={shared} stage={r.stage} onOpen={() => (r.stage === "ready" && r.activates && r.step !== "done" ? onActivate : onOpen)(r.key)} onDiscard={
                canDiscard(r) && r.mine
                  ? () => {
                      asker.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                      setDiscarding(r);
                    }
                  : undefined
              } onCorrect={r.status === "live" && r.mine ? () => onCorrect(r.key) : undefined} />
          ))}
        </div>
      ) : (
        <ListEmpty
          icon={FileText}
          description={show === "all" ? t("emptyHint") : undefined}
          action={
            show !== "all" ? (
              // One status with nothing in it read as no reports at all: the others are a press away.
              <Button size="sm" variant="outline" onClick={onShowAll}>
                {t("showAll")}
              </Button>
            ) : onNew ? (
              <Button size="sm" onClick={onNew}>
                <Plus /> {t("publishReport")}
              </Button>
            ) : undefined
          }
        >
          {t(`empty.${show}`)}
        </ListEmpty>
      )}
      {pages > 1 ? <CommandCenterPagination className="border-t border-border-subtle p-4" currentPage={at} totalPages={pages} onPageChange={onPage} totalItems={total} itemsPerPage={REPORTS_PER_PAGE} itemLabel={t("pagerItems")} /> : null}
      <AlertDialog open={!!discarding} onOpenChange={(open) => !open && setDiscarding(null)}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            // Kept, the row is still there to go back to; discarded, it isn't, and focus goes where the browser puts it.
            if (!asker.current?.isConnected) return;
            event.preventDefault();
            asker.current.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discardBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("keep")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (discarding) void onDiscard(discarding.key);
              }}
            >
              {t("discard")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/**
 * One report, as an entry of the app's lists (components/command-center/entry.tsx): its cover, its title, which
 * opens it, its key, date and where it stands, its status, and its actions: discard, correct, and the way in.
 */
function Row({ report: r, shared, stage, onOpen, onDiscard, onCorrect }: { report: ReportRow; shared: boolean; stage: Stage; onOpen: () => void; onDiscard?: () => void; onCorrect?: () => void }) {
  const t = useTranslations("publishReports.list");
  const flow = useTranslations("publishReports.flow");
  const format = useFormatter();
  const stepWords = useStepWords();
  const stageChip = useStageChip();
  const status = stageChip(listedStage(stage, r.asked), { withdrawn: r.withdrawn, activates: !!r.activates, publishing: r.publishing });
  /** A live report one of whose registrations was refused, and what it was isn't said by its changes instead. */
  const refused = r.status === "live" && !r.changes && !r.withdrawn && standingOf(r).state === "failed";
  const title = r.title ?? t("untitled");
  /** The person sees this report and can't change it: its way in only opens it. */
  const watching = !r.mine;
  // The row's way in, named for what the report needs next.
  const action =
    r.status === "live"
      ? { label: t("action.openPage"), icon: ArrowUpRight }
      : watching
        ? { label: t("action.open"), icon: FileText }
      : stage === "ready" && r.activates
        // One that costs nothing is activated, as its step's own button says: there is nothing to pay. A member who
        // can't activate it, which is its organization's admins' to do, opens it.
        ? { label: r.free ? flow("activateFree", { id: identifierName(r.registration) }) : t("action.activate"), icon: ArrowRight }
        : stage === "draft"
          ? { label: t("action.carryOn"), icon: ArrowRight }
          : stage === "failed"
            ? { label: t("action.seeFailed"), icon: RotateCcw }
            : { label: t("action.open"), icon: FileText };
  return (
    <Entry viewMode="list-detail" className="items-center">
      {/* The cover its page wears: the PDF's first page once there is one, until then the title page of the series it was signed in. */}
      <PaperCover className="w-9 shrink-0 self-start" {...REPORT_COVER} title={title} authors={[]} source={namedOf(r.series)} year={null} type="report" image={r.coverUrl} href={null} pdf={false} />
      <div className="min-w-0 flex-1 space-y-1">
        {/* A live report's title opens its page, as a published paper's does everywhere else; the steps are behind its own button. */}
        {/* A title cut for room is read whole under the pointer. */}
        <TooltipHint label={title} onlyWhenClipped>
          {r.status === "live" ? (
            <Link href={`/papers/${r.key}`} className={cn(ENTRY_OPEN, "block w-full")}>
              <span className="block truncate">{title}</span>
            </Link>
          ) : (
            <button type="button" onClick={onOpen} className={cn(ENTRY_OPEN, "block w-full")}>
              <span className="block truncate">{title}</span>
            </button>
          )}
        </TooltipHint>
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0 font-mono">{r.key}</span>
          {/* Whose name this is: the person who started it, who need not be one of its authors. */}
          {shared && r.signer ? <span className="shrink-0">{t("startedBy", { name: r.signer })}</span> : null}
          <span className="shrink-0 tabular-nums">{format.dateTime(r.updatedAt, { day: "numeric", month: "short", year: "numeric" })}</span>
          {r.status === "declined" && r.note ? (
            <span className="truncate">{r.note}</span>
          ) : r.status === "live" && r.changes ? (
            // Changes that haven't gone live say where they stand, in place of the registrations.
            <span className="flex min-w-0 items-center gap-1">
              <PenLine className="size-3 shrink-0" />
              <span className="truncate">{t(`changes.${r.changes}`)}</span>
            </span>
          ) : r.status === "live" ? (
            // A registration refused says so as a warning: "Live" beside grey words read as all done.
            <span className={cn("flex min-w-0 items-center gap-1", refused && "ink-warning")}>
              {refused ? <TriangleAlert className="size-3 shrink-0" /> : <Hash className="size-3 shrink-0" />}
              <span className="truncate">{stepWords(standingOf(r))}</span>
            </span>
          ) : null}
        </div>
      </div>
      {/* Beside the title; on a narrow screen, a line of their own under the text. Every row's actions are there to
          press, each above the row's own hit area: none waits for a pointer. */}
      <div className="flex shrink-0 items-center gap-3 max-sm:basis-full max-sm:justify-between max-sm:ps-12">
        <StatusChip tone={status.tone} icon={status.icon} className="shrink-0">
          {status.label}
        </StatusChip>
        {/* Room for the two buttons a row can have, so every row's status ends on the same line. */}
        <div className="relative z-10 flex min-w-[4.25rem] items-center justify-end gap-1">
          {onDiscard ? <EntryAction label={t("discard")} icon={Trash2} danger className="size-8" onClick={onDiscard} /> : null}
          {onCorrect ? <EntryAction label={t(r.changes ? "seeChanges" : "correct")} icon={PenLine} className={cn("size-8", r.changes && "text-primary")} onClick={onCorrect} /> : null}
          {r.status === "live" ? (
            // Where a refused registration is put right: marked, as a correction waiting is.
            <EntryAction label={t(refused ? "action.seeFailed" : "action.manage")} icon={refused ? TriangleAlert : FileText} className={cn("size-8", refused && "ink-warning")} onClick={onOpen} />
          ) : (
            <EntryAction label={action.label} icon={action.icon} className="size-8" onClick={onOpen} />
          )}
        </div>
      </div>
    </Entry>
  );
}
