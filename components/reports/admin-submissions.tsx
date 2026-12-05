"use client";

// Settings > Admin > Publishing, Submissions (plans/publish-reports): every report whose checks have run, with a
// dialog per report where a reviewer approves, declines, withdraws or reinstates it, decides on changes to a live
// one, and opens its details to edit.

import { useState, useTransition, type ReactNode, useRef } from "react";
import { ConvexError } from "convex/values";
import { useAction, useMutation } from "convex/react";
import useSWR from "swr";
import type { FunctionReturnType } from "convex/server";
import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useFormatter, useTranslations } from "next-intl";
import { FileAccessChange } from "@/components/reports/file-access-choice";
// MOCK (mock/doi-landing): the official page and where the DOI leads, as facts and as changes.
import { useLeadChanges } from "@/components/reports/doi-lead";
import { decidePendingLead, needsUrl, shortUrl, useReportLead } from "@/components/reports/doi-lead-mock";
import { api } from "@/convex/_generated/api";
import { ENTRY_OPEN, Entry } from "@/components/command-center/entry";
import { Field } from "@/components/evidence-libraries/configuration/section-card";
import { StatusChip, StatusIcon } from "@/components/evidence-libraries/configuration/status-chip";
import { FunderName } from "@/components/papers/paper-entities";
import { CheckRow } from "@/components/reports/publish-flow";
import { Bill, PaidBill, billOf } from "@/components/reports/payment-choice";
import { FieldMessage } from "@/components/reports/form";
import { AutoHeight } from "@/components/ui/auto-height";
import { Spinner } from "@/components/ui/spinner";
import { useMoney } from "@/lib/hooks/use-money";
import { getErrorMessage } from "@/lib/toast/use-app-toast";
import { PROVIDER_NAME, RegistrationChips, standingOf, stepTone, useStepWords } from "@/components/reports/registration";
import { useChangeLabel, useFailed } from "@/components/reports/words";
import { STATUS, useStageLabel } from "@/components/reports/your-reports";
import { Enter, LIST, Paged, Segmented, Working, pagerOf } from "@/components/settings/parts";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { usePlaceName } from "@/components/reports/report-extras";
import { CountryFlag } from "@/components/ui/country-flag";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { TooltipHint } from "@/components/ui/tooltip";
import Link from "@/components/workspace-link";
import { ArrowUpRight, BadgeCheck, Building2, Check, CircleCheck, CircleX, FileText, Globe, Hash, Layers, Mail, PenLine, RefreshCw, ReviewQueueIcon, RotateCcw, Search, SearchX, ShieldCheck, CreditCard, Tag as VoucherIcon } from "@/components/icons";
import { CONTACT_EMAIL } from "@/lib/billing/contact";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useVocabulary } from "@/lib/openalex/use-vocabulary";
import { REVIEW_TEXT_MAX, changesOf, licenceName, type Metadata, type Stage } from "@/lib/reports/report";
import { cn, finePointer } from "@/lib/utils";
import { WorkspaceFilter, type Chosen } from "@/components/reports/workspace-filter";

type Page = FunctionReturnType<typeof api.reports.review.page>;
type Row = Page["rows"][number];
type Report = NonNullable<FunctionReturnType<typeof api.reports.review.get>>;

export const SHOWS = ["all", "review", "ready", "live", "failed", "declined"] as const;
type Show = (typeof SHOWS)[number];
const SORTS = ["newest", "oldest", "title"] as const;
type Sort = (typeof SORTS)[number];
/** A pause in typing this long ends one search: what is typed next is another. */
const SEARCH_PAUSE_MS = 1000;
const PER_PAGE = 8;
/** A row with its divider: an entry's padding and its two lines. */
const ROW = 73;

const CHANGES = { review: { tone: "running" }, failed: { tone: "danger" }, declined: { tone: "neutral" } } as const;
/** What a reviewer is asked before saying no, each with room for a note to the author. */
const ASKS = ["decline", "withdraw", "decline-changes"] as const;
/** The dialog's buttons, at its foot under what scrolls, however long the report above them is. */
// Its buttons wrap when there are more than fit: a live report with changes waiting has four.
const FOOT = "border-t border-border-subtle px-6 py-4 sm:flex-wrap";

const DAY = { day: "numeric", month: "short" } as const;
/** A decision's day and time: several are often made on a report in one day. */
const MOMENT = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } as const;

/** The list as it's searched, filtered, sorted and paged, in the address, so a reload or a link comes back to the same place. */
export const LIST_PLACE = {
  q: parseAsString.withDefault(""),
  show: parseAsStringLiteral(SHOWS).withDefault("all"),
  sort: parseAsStringLiteral(SORTS).withDefault("newest"),
  page: parseAsInteger.withDefault(1),
  /** The workspace whose reports it shows; none is every one. */
  workspace: parseAsString,
};

export function Submissions({ open, onOpen, onEdit }: { /** The report the address names. */ open: string | null; onOpen: (key: string | null) => void; onEdit: () => void }) {
  const [{ q: query, show, sort, page, workspace }, setList] = useQueryStates(LIST_PLACE);
  // The workspace whose reports are listed, by the ID in the address. One just picked is named by the row it was
  // picked from until the server has named it.
  const { data: named } = useProtectedQuery(api.reports.settings.workspace, workspace ? { id: workspace } : "skip");
  const [picked, setPicked] = useState<Chosen | null>(null);
  const chosen = !workspace ? null : (named ?? (picked?._id === workspace ? picked : null));
  const { data: list } = useProtectedQuery(api.reports.review.page, { page, show, sort, ...(query.trim() && { q: query.trim() }), ...(workspace && { workspace }) });
  const { data: opened } = useProtectedQuery(api.reports.review.get, open ? { key: open } : "skip");
  // The last page read stays up, dimmed, while a search, a filter or the next page is read.
  const [shown, setShown] = useState(list);
  if (list && list !== shown) setShown(list);
  // The report in the dialog stays as it was while it closes, so the fade-out shows what was there.
  const [last, setLast] = useState(opened);
  if (opened && opened !== last) setLast(opened);
  const decide = useMutation(api.reports.review.decide);
  const retry = useMutation(api.reports.registration.retry);
  // When the search box was last typed in, which tells typing on from starting another search.
  const typed = useRef(0);
  const t = useTranslations("publishReports.review");
  const failed = useFailed();
  const admin = useTranslations("publishReports.admin");
  // The filter is drawn with its workspace named: a link to one workspace's reports opens with its name in place.
  if (!shown || (workspace && named === undefined && !chosen)) return <Enter ready={false}>{null}</Enter>;
  const { rows } = shown;
  // Another filter or order is another list, and a step Back returns from; typing in the box changes the address in place.
  const step = (next: Parameters<typeof setList>[0]) => void setList(next, { history: "push", scroll: false });
  const pager = pagerOf(shown.total, PER_PAGE, shown.page, (next) => void setList({ page: next }, { history: "push", scroll: true }));
  return (
    // Named for a screen reader only: the tab above it already reads "Submissions".
    <section aria-label={admin("submissions")}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            {/* Each search is a step Back returns from: one starts with the first letter typed, or the first after a
                pause, and the letters typed on from there change it in place. */}
            <Input
              value={query}
              onChange={(e) => {
                const now = Date.now();
                const another = !query || now - typed.current > SEARCH_PAUSE_MS;
                typed.current = now;
                void setList({ q: e.target.value, page: null }, { history: another ? "push" : "replace", scroll: false });
              }}
              placeholder={t("search")}
              aria-label={t("searchLabel")}
              className="h-9 ps-9"
            />
          </div>
          <WorkspaceFilter
            value={chosen}
            onChange={(next) => {
              setPicked(next);
              step({ workspace: next?._id ?? null, page: null });
            }}
          />
          <Select value={sort} onValueChange={(v) => step({ sort: v as Sort, page: null })}>
            <SelectTrigger size="sm" className="w-32" aria-label={t("sort")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="newest">{t("sorts.newest")}</SelectItem>
              <SelectItem value="oldest">{t("sorts.oldest")}</SelectItem>
              <SelectItem value="title">{t("sorts.title")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Segmented label={t("which")} value={show} fill="labels" onChange={(next) => step({ show: next, page: null })} options={SHOWS.map((id) => ({ id, label: t(`show.${id}`), detail: <span className="tabular-nums opacity-70">{shown.counts[id]}</span> }))} />
        {/* The last list stays up while the next is read, dimmed and out of reach: its rows' Approve isn't this search's. */}
        <div className={cn("transition-opacity", !list && "opacity-60")} aria-busy={!list || undefined} inert={!list}>
          <Paged pager={pager} rowHeight={ROW} label={t("pagerItems")}>
            {rows.length ? (
              <ul className={LIST}>
                {rows.map((row) => (
                  <SubmissionRow
                    key={row.key}
                    row={row}
                    stage={row.stage}
                    onOpen={() => onOpen(row.key)}
                    onApprove={() => decide({ key: row.key, decision: "approve", seenAt: row.updatedAt, ...(row.pdfAt !== undefined && { seenPdfAt: row.pdfAt }) }).then(() => undefined, failed)}
                    // Sent again, its row says so: the registration goes back to waiting.
                    onRetry={() => retry({ key: row.key }).then(() => undefined, failed)}
                  />
                ))}
              </ul>
            ) : (
              <div className="flex min-h-52 flex-col items-center justify-center gap-2 rounded-2xl border border-border-subtle text-center">
                <SearchX className="size-5 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{chosen ? t("workspaceFilter.noneFrom", { name: chosen.name }) : t(query || show !== "all" ? "noMatch" : "noReports")}</p>
              </div>
            )}
          </Paged>
        </div>
      </div>
      <SubmissionDialog report={open ? (opened ?? null) : null} last={last ?? null} onClose={() => onOpen(null)} onEdit={onEdit} />
      {/* A link to a report that is no longer there says so, in place of a page that shows nothing. */}
      <Dialog open={!!open && opened === null} onOpenChange={(next) => !next && onOpen(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("missingTitle")}</DialogTitle>
            <DialogDescription>
              {t.rich("missingBody", { key: open ?? "", mono: (chunks) => <span className="font-mono">{chunks}</span> })}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** What a submission wants of a reviewer: changes to a live report to look at, or a review its author asked for after a check failed. */
const wantsOf = (report: Pick<Row, "changes" | "asked">, stage: Stage) => (report.changes === "review" ? ("changes.review" as const) : stage === "failed" && report.asked ? ("reviewAsked" as const) : null);

/**
 * A submission's status, as its row and its dialog both draw it: where the report stands, or, for one that wants a
 * reviewer, what for, in the place of that. A row that read "Review asked" opened a dialog that read "Failed checks".
 */
function SubmissionStatus({ report, stage }: { report: Pick<Row, "changes" | "asked" | "withdrawn" | "publishing">; stage: Exclude<Stage, "draft"> }) {
  const t = useTranslations("publishReports.review");
  const stageLabel = useStageLabel();
  const wants = wantsOf(report, stage);
  // Approved with nothing to pay, it is being put live: said so, never "Ready to activate" in the moment before it is live.
  if (stage === "ready" && report.publishing) return <StatusChip tone="running" icon="tone" className="shrink-0">{stageLabel("publishing")}</StatusChip>;
  return (
    <StatusChip tone={wants ? "running" : STATUS[stage].tone} icon={wants ? ReviewQueueIcon : STATUS[stage].icon} className="shrink-0">
      {wants ? t(wants) : stageLabel(stage, report.withdrawn)}
    </StatusChip>
  );
}

function SubmissionRow({ row, stage, onOpen, onApprove, onRetry }: { row: Row; stage: Stage; onOpen: () => void; onApprove: () => Promise<void>; onRetry: () => Promise<void> }) {
  const [busy, start] = useTransition();
  const t = useTranslations("publishReports.review");
  const format = useFormatter();
  const money = useMoney();
  const stepWords = useStepWords();
  // A live report's registrations: the one refused, else the one under way, else the last one done.
  const standing = row.status === "live" || row.withdrawn ? standingOf(row) : null;
  const wants = wantsOf(row, stage);
  const title = row.title ?? t("untitled");
  return (
    // An entry of the app's lists: the whole row opens the report, and on a phone its status and actions take a
    // line of their own under the title, which keeps its width.
    <li>
      <Entry viewMode="list-detail" className="items-center">
        <div className="min-w-0 flex-1 space-y-0.5">
          {/* A title cut for room is read whole under the pointer. */}
          <TooltipHint label={title} onlyWhenClipped>
            <button type="button" onClick={onOpen} className={cn(ENTRY_OPEN, "block w-full")}>
              <span className="block truncate">{title}</span>
            </button>
          </TooltipHint>
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            {row.first?.country ? <CountryFlag countryCode={row.first.country} /> : null}
            <span className="truncate">{row.first?.name ?? row.signer}</span>
            <span className="shrink-0 font-mono">{row.key}</span>
            {row.code ? (
              <span className="flex shrink-0 items-center gap-1 font-mono">
                <VoucherIcon className="size-3.5" aria-label={t("voucher")} />
                {row.code}
              </span>
            ) : null}
            {/* What its author would still pay, so a reviewer finds a report sent without its voucher from the list. */}
            {row.due ? (
              <span className="flex shrink-0 items-center gap-1 tabular-nums">
                <CreditCard className="size-3.5" />
                {t("due", { amount: money(row.due) })}
              </span>
            ) : null}
            <span className="shrink-0 tabular-nums">{format.dateTime(row.updatedAt, DAY)}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3 max-sm:basis-full max-sm:justify-between">
          <span className="flex items-center gap-2">
            {standing ? (
              standing.state === "failed" ? (
                // A refused registration is sent again from its row.
                <TooltipHint label={t("sendAgain", { provider: PROVIDER_NAME[standing.provider] })}>
                  <Button variant="ghost" size="icon-sm" aria-label={t("sendAgainLabel", { key: row.key, provider: PROVIDER_NAME[standing.provider] })} className="relative z-10 ink-warning" disabled={busy} onClick={() => start(onRetry)}>
                    <Working busy={busy}>
                      <RefreshCw />
                    </Working>
                  </Button>
                </TooltipHint>
              ) : (
                <StatusIcon className="relative z-10" tone={row.withdrawn ? "neutral" : stepTone(standing)} label={stepWords(standing, row.withdrawn)} icon={standing.state === "done" ? Hash : undefined} />
              )
            ) : null}
            {row.changes && !wants ? <StatusIcon className="relative z-10" tone={CHANGES[row.changes].tone} label={t(`changes.${row.changes}`)} icon={PenLine} /> : null}
            {stage !== "draft" ? <SubmissionStatus report={row} stage={stage} /> : null}
          </span>
          {/* Room for the two quick actions a row can have, so every row's status ends on the same line. */}
          <span className="relative z-10 flex min-w-[4.25rem] shrink-0 justify-end gap-1">
            {stage === "review" ? (
              <>
                <TooltipHint label={t("declineHint")}>
                  <Button variant="ghost" size="icon-sm" aria-label={t("declineLabel", { key: row.key })} className="text-muted-foreground hover:text-destructive" onClick={onOpen}>
                    <CircleX />
                  </Button>
                </TooltipHint>
                <TooltipHint label={t(row.free ? "approvePublish" : "approve")}>
                  <Button variant="ghost" size="icon-sm" aria-label={t(row.free ? "approvePublishLabel" : "approveLabel", { key: row.key })} className="relative text-primary" disabled={busy} onClick={() => start(onApprove)}>
                    <Working busy={busy}>
                      <Check />
                    </Working>
                  </Button>
                </TooltipHint>
              </>
            ) : row.status === "live" ? (
              <TooltipHint label={t("openPage")}>
                <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground">
                  <Link href={`/papers/${row.key}`} aria-label={t("openPageLabel", { key: row.key })}>
                    <ArrowUpRight />
                  </Link>
                </Button>
              </TooltipHint>
            ) : null}
          </span>
        </div>
      </Entry>
    </li>
  );
}

function SubmissionDialog({ report, last, onClose, onEdit }: { /** The report open now; null when none is. */ report: Report | null; /** The one last open, shown while the dialog closes. */ last: Report | null; onClose: () => void; /** Opens the report's details in the form. */ onEdit: () => void }) {
  const decideReport = useMutation(api.reports.review.decide);
  // The vouchers a report's picker offers, read with the page so none arrive while it is open.
  const listCodes = useAction(api.reports.activation.codes);
  useSWR(VOUCHER_CODES, () => listCodes({}), VOUCHER_READ);
  const decideItsChanges = useMutation(api.reports.review.decideChanges);
  const setFileAccess = useMutation(api.reports.review.setFileAccess);
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const t = useTranslations("publishReports.review");
  const settings = useTranslations("publishReports.settings");
  const newPdf = useTranslations("publishReports.flow.newPdf");
  const format = useFormatter();
  const failed = useFailed();
  const changeLabel = useChangeLabel();
  const s = report ?? last;
  /** Sends a reviewer's word. A refusal, when the report moved on since it was opened, is said and the dialog stays. */
  const send = (run: () => Promise<unknown>) =>
    start(async () => {
      try {
        await run();
        setNote("");
        onClose();
      } catch (error) {
        failed(error);
      }
    });
  // Saying no asks first, with room for a note to the author: declining a report, withdrawing a live one, which
  // takes its page down for everyone, or declining changes to it. It belongs to the report it was opened on:
  // another report opened meanwhile, as by Back, never inherits it.
  // It is also for the PDF and the changes that were open when it was asked: ones that replaced them while the
  // question stood are never what the answer is given on.
  const [asked, setAsked] = useState<{ report: string; what: (typeof ASKS)[number]; at: number; pdfAt?: number; changesAt?: number } | null>(null);
  const asking = asked && asked.report === s?.key ? asked.what : null;
  const setAsking = (what: (typeof ASKS)[number] | null) => setAsked(what && s ? { report: s.key, what, at: s.updatedAt, pdfAt: s.pdf?.at, changesAt: s.status === "live" ? s.correction?.at : undefined } : null);
  const decide = (decision: "approve" | "reinstate" | "withdraw" | "decline") => {
    const seenPdfAt = asking ? asked!.pdfAt : s?.pdf?.at;
    // The report as it was when the question was asked, or as it is shown now.
    const seenAt = asking ? asked!.at : s?.updatedAt;
    return s && send(() => decideReport({ key: s.key, decision, ...(seenPdfAt !== undefined && { seenPdfAt }), ...(seenAt !== undefined && { seenAt }), ...(note.trim() && { note: note.trim() }) }));
  };
  const correction = s?.status === "live" ? s.correction : undefined;
  const changes = s && correction ? { correction, stage: s.changes ?? "review" } : null;
  /** The reviewer's word on changes to a live report: the ones open here, by when they were checked. */
  const decideChanges = (decision: "approve" | "decline") =>
    // MOCK (mock/doi-landing): the build decides the official page with the rest of the changes.
    s && changes && (decidePendingLead(s.key, decision === "approve"), send(() => decideItsChanges({ key: s.key, decision, seenAt: (asking ? asked!.changesAt : undefined) ?? changes.correction.at, ...(note.trim() && { note: note.trim() }) })));
  const tLead = useTranslations("publishReports.lead");
  const official = useReportLead(s?.key);
  const leadChanged = useLeadChanges(s?.key);
  const changed = s?.metadata && changes ? [...changesOf(s.metadata, changes.correction.metadata), ...leadChanged] : [];
  // Why the changes stand where they do, for a reviewer who arrives from an email.
  const approvedOver = new Set((s?.results ?? []).filter((r) => !r.pass).map((r) => r.checkId));
  const short = changes?.correction.results.filter((r) => !r.pass) ?? [];
  const again = short.filter((r) => approvedOver.has(r.checkId)).map((r) => r.name);
  const why = !changes
    ? ""
    : changes.stage === "declined"
      ? t("why.declined")
      : changes.stage === "failed"
        ? t("why.failed")
        : changes.correction.request
          ? t("why.asked")
          : again.length
            ? t("why.again", { checks: format.list(again, { type: "conjunction" }), count: again.length })
            : short.length
              ? t("why.flagged")
              : t("why.humanReview");
  // Where it stands, as the server files it and as its row says: worked out here again, a report its author only
  // looked at again read "In review" in its row and "With its author" in here.
  const stage = s?.stage;
  // Why the report itself stands where it does, and what approving it does: a reviewer who arrives from an email reads
  // it before the buttons. Changes waiting say their own, above.
  const flagged = (s?.results ?? []).some((r) => !r.pass);
  // In an organisation it's one of its admins who activates it, not its author (#1261).
  // With nothing to pay for it, approving is what makes it live: said, so nobody approves one expecting its author to press again.
  const approving = s?.free ? t("approvingFree") : s?.workspace ? t("approvingOrg", { organization: s.workspace }) : t("approving");
  const standing =
    !s || changes
      ? ""
      : stage === "failed"
        ? t(s.reviewRequest ? "standing.failedAsked" : "standing.failed", { approving })
        : stage === "review"
          ? t(flagged ? "standing.reviewFlagged" : "standing.reviewOn", { approving })
          : stage === "ready" && s.workspace
            ? // In an organisation it's one of its admins who activates it, not its author (#1261).
              t(s.approved ? "standing.readyApprovedOrg" : "standing.readyPassedOrg", { organization: s.workspace })
            : stage === "ready"
              ? t(s.approved ? "standing.readyApproved" : "standing.readyPassed")
              : "";
  // What the author wrote when asking for a person leads the dialog while it is what the reviewer decides on. Once
  // the report is decided it is part of what happened, and sits with the decisions.
  const deciding = stage === "failed" || stage === "review";
  const request = s?.reviewRequest ? (
    <div className="space-y-2 rounded-xl bg-inset p-3">
      <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <ReviewQueueIcon className="size-3.5 text-primary" /> {t("authorAsked")}
        <span className="tabular-nums">{format.dateTime(s.reviewRequest.at, DAY)}</span>
      </span>
      <p className="whitespace-pre-wrap break-words text-sm">{s.reviewRequest.comment || t("noComment")}</p>
    </div>
  ) : null;
  // A reviewer's own edit of the details, at the start of the dialog's buttons and apart from the decisions. Not
  // while the author's changes are with the report, waiting or declined: neither set is written over the other. The
  // button then shows switched off, and the line above the changes says why: a hint on it would take the dialog's
  // first Escape.
  const edits =
    s?.metadata && s.step === "done" && s.correction ? (
      <Button variant="outline" className="sm:me-auto" disabled>
        <PenLine /> {t("editDetails")}
      </Button>
    ) : s?.metadata && s.step === "done" ? (
      <Button variant="outline" className="sm:me-auto" disabled={busy} onClick={onEdit}>
        <PenLine /> {t("editDetails")}
      </Button>
    ) : (
      <span className="sm:me-auto" />
    );
  return (
    <Dialog open={!!report} onOpenChange={(open) => !open && onClose()}>
      {/* What it says of the report scrolls, in the app's scroll area: a shade where more is below and a bar over the
          content. Its buttons stay under it. */}
      <DialogContent className="flex max-h-[85vh] flex-col gap-0 p-0 sm:max-w-2xl">
        {s ? (
          <>
            <ScrollArea shades className="min-h-0 flex-1">
            {/* One column no wider than the dialog: a long title or link wraps or is cut, and never widens it. */}
            <div className="grid grid-cols-1 gap-4 p-6">
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{s.key}</span>
                {stage && stage !== "draft" ? <SubmissionStatus report={s} stage={stage} /> : <StatusChip tone="neutral" icon={PenLine}>{t("withAuthor")}</StatusChip>}
                {s.status === "live" ? (
                  <Link href={`/papers/${s.key}`} className="flex items-center gap-1 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                    {t("openPage")} <ArrowUpRight className="size-3" />
                  </Link>
                ) : null}
              </div>
              <DialogTitle className="line-clamp-4 break-words text-lg leading-snug">{s.metadata?.title || s.title || t("untitled")}</DialogTitle>
              <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {s.metadata?.authors.map((a, i) => (
                  <span key={`${a.name}:${i}`} className="inline-flex items-center gap-1.5">
                    {a.affiliations[0]?.country ? <CountryFlag countryCode={a.affiliations[0].country} /> : null}
                    {a.name}
                  </span>
                ))}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-5">
              {standing ? <p className="text-sm text-muted-foreground">{standing}</p> : null}
              {changes ? (
                // Changes to a live report that haven't gone live: what they are, what the checks said, and the author's words.
                <div className="space-y-3 rounded-xl bg-inset p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                      <PenLine className="size-3.5 text-primary" /> {t("authorChanged")}
                      <span className="tabular-nums">{format.dateTime(changes.correction.at, DAY)}</span>
                    </span>
                    <StatusChip tone={CHANGES[changes.stage].tone}>{t(`changes.${changes.stage}`)}</StatusChip>
                  </div>
                  <p className="text-sm text-muted-foreground">{why} {t("cantEdit")}</p>
                  {[
                    { label: t("authorSays"), words: changes.correction.request ? changes.correction.request.comment || t("noComment") : "" },
                    { label: t("reviewerNote"), words: changes.correction.declined?.note ?? "" },
                  ].map(({ label, words }) =>
                    words ? (
                      <div key={label} className="space-y-1">
                        <p className="text-xs font-medium text-muted-foreground">{label}</p>
                        <p className="whitespace-pre-wrap break-words text-sm">{words}</p>
                      </div>
                    ) : null,
                  )}
                  <dl className="space-y-3">
                    {changed.map((c) => (
                      <div key={c.label} className="space-y-1">
                        <dt className="text-xs font-medium text-muted-foreground">{changeLabel(c.label)}</dt>
                        <dd className="grid gap-1 text-sm sm:grid-cols-2 sm:gap-3">
                          {/* Struck through is what doesn't stand: the live words while changes wait to replace them, the changes once declined. */}
                          <span className={cn("whitespace-pre-wrap break-words", changes.stage === "declined" || "text-muted-foreground line-through decoration-muted-foreground/40")}>{c.from || t("empty")}</span>
                          <span className={cn("whitespace-pre-wrap break-words", changes.stage === "declined" && "text-muted-foreground line-through decoration-muted-foreground/40")}>{c.to || t("empty")}</span>
                        </dd>
                      </div>
                    ))}
                    {/* A new PDF sent with them, which replaces the report's once they go live: opened here to be read first. */}
                    {s.nextPdf ? (
                      <div className="space-y-1">
                        <dt className="text-xs font-medium text-muted-foreground">{newPdf("chip")}</dt>
                        <dd className="text-sm">
                          <a href={s.nextPdf.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1 font-medium underline decoration-border underline-offset-4 hover:decoration-foreground">
                            <span className="truncate">{s.nextPdf.pages === undefined ? s.nextPdf.name : t("openPdfPages", { pages: s.nextPdf.pages })}</span>
                            <ArrowUpRight className="size-3 shrink-0" />
                          </a>
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                  <ul className={cn(LIST, "bg-background")}>
                    {changes.correction.results.map((r) => (
                      // What the author is told to do about a check is theirs to read, and a live report takes no new PDF.
                      <CheckRow key={r.checkId} name={r.name} result={r} advice={false} />
                    ))}
                  </ul>
                </div>
              ) : null}
              {deciding ? request : null}
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <Fact icon={Hash} label={t("doi")} wide>
                  <span className="font-mono text-xs">{s.doi}</span>
                </Fact>
                {s.docid ? (
                  <Fact icon={Hash} label="DOCiD" wide>
                    <span className="font-mono text-xs">{s.docid}</span>
                  </Fact>
                ) : null}
                {/* MOCK (mock/doi-landing): its official page, and where its DOI leads, which the reviewer approves with the rest. */}
                {official.url && needsUrl(official.lead) ? (
                  <Fact icon={Globe} label={tLead("officialShort")} wide>
                    <a href={official.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="flex min-w-0 items-center gap-1 font-medium underline decoration-border underline-offset-4 hover:decoration-foreground">
                      <span className="truncate">{shortUrl(official.url)}</span>
                      <ArrowUpRight className="size-3 shrink-0" />
                    </a>
                    {s.registration.crossref ? <Tag>{tLead(`short_${official.lead}`)}</Tag> : null}
                  </Fact>
                ) : null}
                <Fact icon={FileText} label={t("pdf")} wide>
                  {s.pdf?.url ? (
                    <a href={s.pdf.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1 font-medium underline decoration-border underline-offset-4 hover:decoration-foreground">
                      <span className="truncate">{s.pdf.pages === undefined ? t("openPdf") : t("openPdfPages", { pages: s.pdf.pages })}</span>
                      <ArrowUpRight className="size-3 shrink-0" />
                    </a>
                  ) : (
                    t("none")
                  )}
                </Fact>
                <Fact icon={Building2} label={t("owner")} wide>
                  <TooltipHint label={[s.workspace, s.owner.name, s.owner.email].filter(Boolean).join(", ")} onlyWhenClipped>
                    <span className="min-w-0 truncate">{[s.workspace, s.owner.name, s.owner.email].filter(Boolean).join(", ")}</span>
                  </TooltipHint>
                </Fact>
                {/* What it goes out under: the series it was signed in, or its publisher alone where it has none. */}
                <Fact icon={Layers} label={settings(s.series.name ? "series" : "publisher")} wide>
                  <TooltipHint label={[s.series.name, s.series.publisher].filter(Boolean).join(", ")} onlyWhenClipped>
                    <span className="min-w-0 truncate">{[s.series.name, s.series.publisher].filter(Boolean).join(", ")}</span>
                  </TooltipHint>
                </Fact>
                <Fact icon={PenLine} label={t("signed")}>
                  <Link href={`/publish/agreements/${s.key}`} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1 underline decoration-border underline-offset-4 hover:decoration-foreground">
                    <span className="truncate">{s.signer}</span>
                    <ArrowUpRight className="size-3 shrink-0" />
                  </Link>{" "}
                  <Tag>v{s.agreementVersion}</Tag>
                </Fact>
                <Fact icon={ShieldCheck} label={t("checks")}>
                  {t("passed", { passed: s.results?.filter((r) => r.pass).length ?? 0, total: s.results?.length ?? 0 })} {s.checksVersion ? <Tag>v{s.checksVersion}</Tag> : null}
                </Fact>
              </div>
              {/* What it costs and its voucher, under the facts: what approving it leads to depends on them, and below
                  who gets the file they were found only after Approve. */}
              <ReportBill report={s} />
              {/* Who gets its PDF, under the licence it was signed under: a reviewer may change it as its author may. Not
                  for a withdrawn report, whose file nobody gets: "Anyone can read and download the PDF" was untrue of it. */}
              {s.withdrawn ? null : <FileAccessChange licence={s.licence} registers={s.registration} saved={s.fileAccess} live={s.activatedAt !== undefined} disabled={busy} onSave={(fileAccess) => setFileAccess({ key: s.key, fileAccess }).catch(failed)} />}
              {/* What the checks said comes straight after the facts: it is what a reviewer decides on. With changes
                  open, their checks above are the ones to read, and the report's own would say most of it twice. */}
              {s.results?.length && !changes ? (
                <ul className={LIST}>
                  {s.results.map((r) => (
                    // A check a reviewer approved the report over says so, as it does to its author. What the author is
                    // told to do about a check is theirs to read: here it would speak to the wrong person.
                    <CheckRow key={r.checkId} name={r.name} result={r} advice={false} overruled={!!s.approved && stage !== "declined" && !r.pass} />
                  ))}
                </ul>
              ) : null}
              {s.status === "live" || s.withdrawn ? (
                <div className="flex flex-wrap items-center gap-2">
                  <RegistrationChips report={s} withdrawn={s.withdrawn} />
                  {s.registrationError ? <p className="basis-full break-words text-xs text-muted-foreground">{s.registrationError}</p> : null}
                  {s.correctedAt ? <StatusChip tone="neutral" icon={PenLine}>{t("corrected", { date: format.dateTime(s.correctedAt, DAY) })}</StatusChip> : null}
                </div>
              ) : null}
              {deciding ? null : request}
              {s.reviews.length ? (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {s.reviews.map((r) => (
                    <li key={`${r.at}:${r.decision}`} className="flex flex-wrap items-center gap-x-1.5">
                      <ReviewQueueIcon className="size-3.5 shrink-0" />
                      <span>{t.rich("decidedBy", { decision: t(`reviewed.${r.decision}`), name: r.by, b: (chunks) => <span className="font-medium text-foreground/80">{chunks}</span> })}</span>
                      <span className="tabular-nums">{format.dateTime(r.at, MOMENT)}</span>
                      {/* An edit names what it changed; a decision's note is what the author was told, read again when the report comes back. */}
                      {r.note ? r.decision === "edit" ? <span className="truncate">{r.note}</span> : <span className="min-w-0 basis-full whitespace-pre-wrap break-words ps-5 text-foreground/80">{r.note}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {/* What the team's inbox, the author and the organisation's admins were emailed about it, in order. */}
              {(["team", "author", "admins"] as const).map((audience) => {
                const told = s.emails.filter((email) => email.audience === audience);
                return told.length ? (
                  <div key={audience} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Mail className="size-3.5" /> {audience === "team" ? t("emailedTeam", { email: CONTACT_EMAIL }) : t(audience === "author" ? "emailedAuthor" : "emailedAdmins")}
                    </span>
                    {told.map((email) => (
                      // One that didn't go says so in words: struck through alone, it read as cancelled.
                      <span key={`${email.at}:${email.event}`} className={cn("font-medium text-foreground/80", email.failed && "text-destructive")}>
                        {email.event}
                        {email.failed ? t("notSent") : null}
                      </span>
                    ))}
                  </div>
                ) : null;
              })}
              {/* All of it: a reviewer decides on this text, and five lines of it with no way to the rest hid most of it. */}
              {s.metadata?.abstract ? <p className="text-sm/6 text-muted-foreground">{s.metadata.abstract}</p> : null}
              {s.metadata ? <Subjects m={s.metadata} /> : null}
              {s.status === "declined" && s.note ? (
                // Labelled as the note on declined changes is: unlabelled, it read as an instruction to the reviewer.
                <div className="space-y-1 rounded-xl bg-inset p-3">
                  <p className="text-xs font-medium text-muted-foreground">{t("reviewerNote")}</p>
                  <p className="whitespace-pre-wrap break-words text-sm">{s.note}</p>
                </div>
              ) : null}
            </div>
            </div>
            </ScrollArea>
            {/* A reviewer acts on any report, whatever its checks said: approve one not yet cleared, decline it, withdraw a live one, or reinstate a withdrawn one. */}
            {stage === "declined" && s.withdrawn ? (
              <DialogFooter className={FOOT}>
                {edits}
                <Button className="relative" disabled={busy} onClick={() => decide("reinstate")}>
                  <Working busy={busy}>
                    <span className="flex items-center gap-2">
                      <RotateCcw /> {t("reinstate")}
                    </span>
                  </Working>
                </Button>
              </DialogFooter>
            ) : stage && stage !== "declined" && stage !== "draft" ? (
              <DialogFooter className={FOOT}>
                {stage === "live" ? (
                  // What a reviewer does to the report itself sits at the start, apart from the buttons about
                  // changes; withdrawing asks before it happens.
                  <>
                    <Button variant="outline" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => setAsking("withdraw")}>
                      <CircleX /> {t("withdrawReport")}
                    </Button>
                    {edits}
                  </>
                ) : (
                  <>
                    {edits}
                    <Button variant="outline" disabled={busy} onClick={() => setAsking("decline")}>
                      <CircleX /> {t("decline")}
                    </Button>
                  </>
                )}
                {/* Changes waiting have their own word: the report stays live either way. */}
                {changes && changes.stage !== "declined" ? (
                  <>
                    <Button variant="outline" disabled={busy} onClick={() => setAsking("decline-changes")}>
                      <CircleX /> {t("declineChanges")}
                    </Button>
                    <Button className="relative" disabled={busy} onClick={() => decideChanges("approve")}>
                      <Working busy={busy}>
                        <span className="flex items-center gap-2">
                          <Check /> {t("approveChanges")}
                        </span>
                      </Working>
                    </Button>
                  </>
                ) : null}
                {stage === "failed" || stage === "review" ? (
                  <Button className="relative" disabled={busy} onClick={() => decide("approve")}>
                    <Working busy={busy}>
                      <span className="flex items-center gap-2">
                        <Check /> {t(s.free ? "approvePublish" : "approve")}
                      </span>
                    </Working>
                  </Button>
                ) : null}
              </DialogFooter>
            ) : stage === "declined" && s.metadata ? (
              // A declined report has no decision left to take, and its details can still be put right.
              <DialogFooter className={FOOT}>{edits}</DialogFooter>
            ) : null}
            <AlertDialog
              open={!!asking}
              onOpenChange={(open) => {
                if (open) return;
                setAsking(null);
                setNote("");
              }}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{asking ? t(`ask.${asking}.title`) : ""}</AlertDialogTitle>
                  <AlertDialogDescription>{asking ? t(`ask.${asking}.says`) : ""}</AlertDialogDescription>
                </AlertDialogHeader>
                {/* A DOCiD can't be deleted: taking the report down leaves it showing a retired page. */}
                {s?.docid && asking !== "decline-changes" ? (
                  <p className="flex items-start gap-2 rounded-xl bg-inset px-3 py-2.5 text-xs text-pretty text-muted-foreground">
                    <img src="/brands/docid.png" alt="DOCiD" className="mt-px h-3.5 w-auto shrink-0" />
                    {t(asking === "withdraw" ? "docidStays" : "docidStaysReserved")}
                  </p>
                ) : null}
                <Field label={t("noteLabel")} counter={`${note.length} / ${REVIEW_TEXT_MAX}`}>
                  {(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={REVIEW_TEXT_MAX} placeholder={t("notePlaceholder")} autoFocus={finePointer()} />}
                </Field>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t(asking === "withdraw" ? "keepLive" : "cancel")}</AlertDialogCancel>
                  <AlertDialogAction onClick={() => (asking === "decline-changes" ? decideChanges("decline") : asking ? decide(asking) : undefined)}>{asking ? t(`ask.${asking}.action`) : ""}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** What the report is about and who paid for it, as chips: topics, goals, places and funders. */
function Subjects({ m }: { m: Metadata }) {
  const placeName = usePlaceName();
  const { sdgs } = useVocabulary();
  const t = useTranslations("publishReports.review.subjects");
  const groups: Array<{ label: string; chips: ReactNode[] }> = [
    { label: t("topics"), chips: m.topics.map((t) => <Chip key={t.id}>{t.name}</Chip>) },
    { label: t("goals"), chips: m.sdgs.map((g) => <Chip key={g}>{sdgs.find((x) => x.id === g)?.name ?? g}</Chip>) },
    { label: t("places"), chips: m.countries.map((c) => <Chip key={c}>{c.length === 2 ? <CountryFlag countryCode={c} /> : null}{placeName(c)}</Chip>) },
    { label: t("funders"), chips: m.funding.map((f) => <Chip key={f.funder.name}><FunderName id={f.funder.id} name={f.funder.name} /></Chip>) },
  ].filter((g) => g.chips.length);
  return (
    <div className="space-y-2">
      {groups.map((g) => (
        <div key={g.label} className="flex items-start gap-3">
          <span className="w-16 shrink-0 pt-0.5 text-xs text-muted-foreground">{g.label}</span>
          <span className="flex min-w-0 flex-wrap gap-1.5">{g.chips}</span>
        </div>
      ))}
    </div>
  );
}

const Chip = ({ children }: { children: ReactNode }) => <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-inset px-2 text-xs">{children}</span>;
const Tag = ({ children }: { children: ReactNode }) => <span className="shrink-0 rounded bg-background px-1.5 text-2xs tabular-nums text-muted-foreground">{children}</span>;

type Voucher = FunctionReturnType<typeof api.reports.activation.codes>[number];

/** What a voucher takes off, as its chip says it: a share, or so many dollars. */
function VoucherOff({ off }: { off: Voucher["off"] }) {
  const t = useTranslations("publishReports.review");
  const promo = useTranslations("publishReports.flow.activation.promo");
  const money = useMoney();
  return <StatusChip tone="success">{"share" in off ? promo("off", { percent: Math.round(off.share * 100) }) : t("voucherAmountOff", { amount: money(off.dollars) })}</StatusChip>;
}

/**
 * What a report costs and what pays it, as its author's bill reads, with the voucher it is paid with. Until it is
 * live a reviewer picks that voucher from the codes Autumn has: one taking it all off leaves nothing to pay, and
 * approving it then puts it live. Once live, what it was paid with. A report that costs nothing has no bill.
 */
function ReportBill({ report }: { report: Report }) {
  const t = useTranslations("publishReports.review");
  const promo = useTranslations("publishReports.flow.activation.promo");
  const setCode = useAction(api.reports.activation.setCode);
  const listCodes = useAction(api.reports.activation.codes);
  const [saving, save] = useTransition();
  const [wrong, setWrong] = useState<string | null>(null);
  const live = report.status === "live" || report.withdrawn;
  const { bill } = report;
  // Read with the page (`SubmissionDialog`), so it is in before a picker opens; the picker shows the report's own voucher regardless.
  const codes = useSWR(VOUCHER_CODES, () => listCodes({}), VOUCHER_READ);
  if (live ? !bill.paid || bill.paid.price === 0 : bill.price === 0) return null;
  const applied = bill.voucher?.code ?? null;
  // The voucher kept with the report stays a choice even when Autumn no longer lists it.
  const listed = codes.data ?? [];
  const choices = applied && !listed.some((code) => code.code === applied) ? [{ code: applied, name: "", off: { share: bill.voucher!.off }, once: false }, ...listed] : listed;
  const choose = (next: string) =>
    save(async () => {
      setWrong(null);
      try {
        await setCode({ key: report.key, code: next === NO_VOUCHER ? null : next });
      } catch (error) {
        const refused = error instanceof ConvexError ? (error.data as { reason?: string } | undefined)?.reason : undefined;
        setWrong(refused === "codeUsed" ? t("voucherUsed", { code: next }) : refused === "paying" ? t("voucherPaying") : refused === "unknownCode" || refused === "nothingOff" ? promo(refused, { code: next }) : t("voucherFailed"));
      }
    });
  const paid = bill.paid;
  return (
    <div className="space-y-2">
      {live ? null : (
        <div className="space-y-1.5">
          <div className="flex min-w-0 items-center gap-2.5 rounded-xl bg-inset px-3 py-1.5">
            <VoucherIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="w-14 shrink-0 text-xs text-muted-foreground">{t("voucher")}</span>
            <Select value={applied ?? NO_VOUCHER} onValueChange={choose} disabled={saving}>
              <SelectTrigger size="sm" className="relative min-w-0 flex-1 bg-background" aria-label={t("voucher")} aria-invalid={!!wrong} aria-describedby={wrong ? `voucher-${report.key}` : undefined}>
                {/* The report's own voucher, drawn from the report: it shows before Autumn's list is in. */}
                <SelectValue>
                  <Working busy={saving}>
                    {applied ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="font-mono font-medium">{applied}</span>
                        <VoucherOff off={{ share: bill.voucher!.off }} />
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{t("noVoucher")}</span>
                    )}
                  </Working>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_VOUCHER}>{t("noVoucher")}</SelectItem>
                {choices.map((code) => (
                  <SelectItem key={code.code} value={code.code}>
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="font-mono font-medium">{code.code}</span>
                      <VoucherOff off={code.off} />
                      {code.once ? <StatusChip tone="neutral">{t("voucherOnce")}</StatusChip> : null}
                      {code.name ? <span className="truncate text-muted-foreground">{code.name}</span> : null}
                    </span>
                  </SelectItem>
                ))}
                {codes.isLoading ? (
                  <div className="flex justify-center py-2">
                    <Spinner />
                  </div>
                ) : null}
              </SelectContent>
            </Select>
          </div>
          <AutoHeight>{wrong ? <FieldMessage id={`voucher-${report.key}`}>{wrong}</FieldMessage> : null}</AutoHeight>
        </div>
      )}
      {paid ? (
        // Stripe's receipt is its payer's, on their own report's page.
        <PaidBill boxed licence={licenceName(report.licence)} paid={{ ...paid, receipt: false }} onReceipt={() => undefined} />
      ) : (
        <Bill boxed licence={licenceName(report.licence)} {...billOf(bill)} funds={bill} owner={report.workspace} payWith={bill.balance === 0 ? "card" : (bill.payWith ?? "balance")} code={bill.voucher} />
      )}
    </div>
  );
}

/** The picker's choice for a report paid with no voucher. */
const NO_VOUCHER = "none";
/** Autumn's codes, read once for every report a reviewer opens. */
const VOUCHER_CODES = "report-voucher-codes";
const VOUCHER_READ = { revalidateOnFocus: false, revalidateIfStale: false } as const;

function Fact({ icon: Icon, label, wide = false, children }: { icon: typeof Hash; label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 rounded-xl bg-inset px-3 py-2", wide && "sm:col-span-2")}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="w-14 shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5 truncate">{children}</span>
    </div>
  );
}
