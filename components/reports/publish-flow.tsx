"use client";

// Publishing a work in Openscholar Reports (plans/publish-reports). Sign the agreement, which reserves the DOI;
// upload the PDF with the byline on it; correct the details read from it; the checks run; activate it, or wait for
// review. Everything shown is read live from Convex (convex/reports/flow.ts), so a reload, another tab, a reviewer's
// word or a changed setting all land on the page by themselves.

import { EASE } from "@/lib/motion";
import { waitUpTo } from "@/lib/wait-up-to";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition, type ReactNode, type RefObject, useSyncExternalStore } from "react";
import useSWR, { unstable_serialize } from "swr";
import { CURRENCY_MAIL as SUPPORT_MAIL } from "@/lib/billing/contact";
import { useRoomHeartbeat } from "@/lib/hooks/use-room-heartbeat";
import { useAction, useConvex, useMutation, useQueries, useQuery } from "convex/react";
import { createPortal } from "react-dom";
import type { FunctionReturnType } from "convex/server";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { parseAsArrayOf, parseAsBoolean, parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates, useQueryState } from "nuqs";
import { useFormatter, useTranslations, useLocale } from "next-intl";
import type { Locale } from "@/i18n/config";
import { copyText } from "@/components/copy-text";
import { toast } from "sonner";
import { ConvexError } from "convex/values";
import { RedirectToSignIn, useAuth, useClerk, useUser } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import Link from "@/components/workspace-link";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { ListLoading } from "@/components/evidence-libraries/list-controls";
import { BAR_ACTION, BAR_LABEL } from "@/components/evidence-libraries/configuration/panel-header";
import { Field } from "@/components/evidence-libraries/configuration/section-card";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { ListEmpty } from "@/components/evidence-libraries/list-controls";
import { MarkdownContent } from "@/components/markdown-content";
import { PaperCover } from "@/components/papers/paper-cover";
import { DetailsStep } from "@/components/reports/details-step";
import { NewPdf } from "@/components/reports/new-pdf";
import { FieldHelp, RegistrarsProvider, type HelpKey } from "@/components/reports/field-help";
import { LandingSection, offersLanding } from "@/components/reports/doi-landing";
import { RegistrationChips } from "@/components/reports/registration";
import { SHOWS, STATUS, StatusFilter, YourReports, stageShown, useStageChip } from "@/components/reports/your-reports";
import { Problem, useProblem } from "@/components/reports/problem";
import { useChangeLabel, useCheckWords } from "@/components/reports/words";
import { Working } from "@/components/settings/parts";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { AutoHeight } from "@/components/ui/auto-height";
import { SaveControl } from "@/components/library/save-control";
import { Button } from "@/components/ui/button";
import { NextButton } from "@/components/reports/next-button";
import { breakPoints, breakable } from "@/components/reports/breakable";
import { IntakeClock, IntakeClosedPage, IntakeMeeting, IntakeNotice, IntakeOpen, IntakeShut, MeetingBar, useIntakeShut, useNow } from "@/components/reports/intake-notice";
import { intakeAt, type IntakeState } from "@/lib/reports/intake";
import { forgetLinkedCode } from "@/lib/reports/linked-code";
import { FieldMessage, StepNav, useStepForm } from "@/components/reports/form";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { EDGE_FADE } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { TooltipHint } from "@/components/ui/tooltip";
import { UpgradeConfirmationDialog } from "@/components/billing/upgrade-confirmation-dialog";
import { AiIcon, ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, CircleCheck, CircleX, Copy, CreditCard, FileCheck2, FileText, FileUp, Hash, ListChecks, Lock, PenLine, Pencil, Plus, PublishIcon, ReviewQueueIcon, RotateCcw, ShieldCheck, Tag, Trash2, TriangleAlert, Wallet, X } from "@/components/icons";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { REPORT_COVER } from "@/lib/papers/cover";
import { choosesLicence, fillAgreement } from "@/lib/reports/agreement";
import { ANOTHER, LicenceChoice, licenceFields, type LicencePick } from "@/components/reports/licence-choice";
import { ArchiveChoice, OwnArchiveRefused } from "@/components/reports/archive-choice";
import { IdentifierChoice, firstPick, showsIdentifiers } from "@/components/reports/identifier-choice";
import { SERVICES, SERVICE_IDS, chosenOf, identifierName, pickProblem, routeAddOns, routeOf, type Identifiers, type ServiceId } from "@/lib/reports/identifiers";
import { useConnectZenodo, useZenodoAccount } from "@/lib/zenodo/account";
import { preloadZenodoMark } from "@/components/icons/zenodo-mark";
import { FileAccessChange, FileAccessChoice, embargoProblem, fileCanOpen } from "@/components/reports/file-access-choice";
import { refusalOr } from "@/lib/errors/refusal";
import { StripeIcon } from "@/components/icons/stripe-icon";
import { Bill, PaidBill, PayWithSwitch, billOf } from "@/components/reports/payment-choice";
import { WayOnButton, WorkspaceChoice, type WayOn } from "@/components/reports/workspace-choice";
import { useCurrentWorkspace, useWorkspaces, type WorkspaceRow } from "@/components/workspaces/parts";
import { inSentence, useMoney } from "@/lib/hooks/use-money";
import { drawCover } from "@/lib/reports/draw-cover";
import { reportPaper } from "@/lib/reports/report-paper";
import { NOTICE_SECONDS, landingPlaceOf, printedOf, CHECK_SAID, CHECK_SAID_BEFORE, CHECK_WHERE, sameStudySure, RUN_STUCK_MS, REVIEW_TEXT_MAX, SIGNER_NAME_MAX, DEFAULT_LICENCE, LICENCE_NAME_MAX, MORE_REPORT_CHOICES, OFFERED_TIERS, nothingCosts, listedStage, waitsOnSomeone, changesOf, costLines, fileAccessOf, licenceName, ownLicence, ownLicenceProblems, payment, pickedLicence, readOver, type FileAccess, stageOf, stepsOf, isAuthor, type PayWith, type Prices, type CheckResult, type Licence, type Metadata } from "@/lib/reports/report";
import { DOI_MAX, bylineOf, fixedOfDoi, issnOf, namedOf, pendingAddress, typedDoi, type DoiEdit, type DoiProblem } from "@/lib/reports/settings";
import { getErrorMessage, useAppToast } from "@/lib/toast/use-app-toast";
import { stepBack, withoutKeys } from "@/lib/url-state/step-back";
import { useWorkspaceSlug, workspaceHref } from "@/lib/workspaces/href";
import { inWorkspace, useWorkspace, useWorkspaceScope } from "@/lib/workspaces/url";
import { REPORT_PDF_BYTES, REPORT_PDF_MB } from "@/lib/files/limits";
import { useUpload } from "@/lib/files/upload";
import { embargoDate } from "@/lib/reports/file-dates";
import { useBytes } from "@/lib/files/use-bytes";
import { cn, finePointer } from "@/lib/utils";


type Basics = FunctionReturnType<typeof api.reports.settings.forAuthors>;
type Found = NonNullable<FunctionReturnType<typeof api.reports.flow.get>>;
export type Report = Extract<Found, { report: unknown }>["report"];
export type Starts = FunctionReturnType<typeof api.reports.flow.starts>;
export type Terms = NonNullable<FunctionReturnType<typeof api.reports.activation.terms>>;
/** What an activation costs with a promotion code, in US dollars, as Autumn quotes it. */
/** A promotion code applied, with the share of what a card pays that Autumn quoted it takes off, 0 to 1. */
export type Quote = { code: string; off: number };

/** How long a reading or a run may go on before the page offers the step again: either can die with its server. */
const STUCK_MS = RUN_STUCK_MS;

const STEPS: Array<{ id: "prepare" | "agreement" | "doi" | "upload" | "details" | "checks" | "live"; icon: typeof PenLine }> = [
  { id: "prepare", icon: ListChecks },
  { id: "agreement", icon: PenLine },
  { id: "doi", icon: Hash },
  { id: "upload", icon: FileUp },
  { id: "details", icon: FileText },
  { id: "checks", icon: ShieldCheck },
  { id: "live", icon: BadgeCheck },
];
type BackStep = "doi" | "upload" | "details";

/** The trail's last step, Live, and the one before it, the checks. */
const LIVE_AT = STEPS.length - 1;
const CHECKS_AT = STEPS.length - 2;

/** Where the trail stands: the step being done, or past the checks, the outcome. Before a report, preparing or the agreement. */
function placeOf(report: Report | null, preparing: boolean) {
  if (!report) return preparing ? 0 : 1;
  if (report.step === "done") return report.status === "live" ? LIVE_AT : CHECKS_AT;
  return STEPS.findIndex((s) => s.id === report.step);
}

/** A handler for a change that was refused or never arrived: its reason in a toast. */
const said = (otherwise: string) => (error: unknown) => void toast.error(getErrorMessage(error, otherwise));

/** Why a promotion code or a payment was refused, as the server names it, so the page says it in its own language. */
const refusalOf = (error: unknown) => (error instanceof ConvexError ? (error.data as { code?: string; reason?: string; currency?: string; doi?: string; chosen?: boolean } | undefined) : undefined);
const PROMO_REASONS = ["unknownCode", "nothingOff", "codeTooLong", "codeUsed"] as const;
const promoReason = (error: unknown) => PROMO_REASONS.find((reason) => reason === refusalOf(error)?.reason);
/**
 * The report's bill under its cover, from the moment it is signed: what its licence costs, and what that comes to with
 * the way of paying and the code kept with it, and once it is live, what it was paid with. Where the report is activated, the checks' own bar
 * draws it with what is chosen there. A report that costs nothing has no bill, before it is live or after: one whose
 * price a code or the balance covered still has its own.
 */
function KeptBill({ report, terms, humanReview, beside }: { report: Report; terms: Terms; humanReview: boolean; beside: HTMLDivElement }) {
  const t = useTranslations("publishReports.flow");
  const stage = stageOf(report, humanReview);
  const openReceipt = useReceipt(report.key);
  // Live, the bill is what was paid, with Stripe's receipt under it, for whoever may see it (its owner and the workspace's admins).
  if (stage === "live") return terms.paid && terms.paid.price > 0 ? createPortal(<PaidBill className="mt-5 border-t border-border-subtle pt-4" licence={licenceName(report.licence)} paid={terms.paid} onReceipt={openReceipt} />, beside) : null;
  // The checks' bar has it, where the report is activated.
  const atBar = report.step === "done" && stage === "ready" && terms.admin && !terms.pending;
  // Declined, nothing is due; a member who can't pay for it isn't shown what it comes to.
  if (terms.price === 0 || stage === "declined" || atBar || !(report.mine || terms.admin)) return null;
  return createPortal(<Bill className="mt-5 border-t border-border-subtle pt-4" licence={licenceName(report.licence)} {...billOf(terms)} funds={terms} owner={terms.organization} payWith={payWithOf(terms)} code={terms.voucher} note={t("payment.later")} />, beside);
}

/**
 * The row that holds the way to pay and the voucher's field, on the agreement and where a report is activated. As
 * tall as the voucher's place from the start (46px, 2px more than the way to pay beside it): picking the card brings
 * the voucher in, and what is under the row stays where it was.
 */
const PAY_ROW = "flex min-h-[2.875rem] flex-wrap items-center gap-x-3 gap-y-1";

/** What pays for a report: as kept with it, else the balance while it holds something, else a card. */
const payWithOf = (terms: Pick<Terms, "payWith" | "balance">): PayWith => (terms.balance === 0 ? "card" : (terms.payWith ?? "balance"));

/** A section's name inside a step: the step's own heading is above them all. */
export const SECTION = "mb-3 flex items-center gap-1 text-sm font-semibold";


/** Who puts the line on the PDF: its author, on the cover, or Openscholar, on a last page it adds. */
const BYLINE_BY = ["self", "added"] as const;
export type BylineBy = (typeof BYLINE_BY)[number];

/** A report's steps as the address names them, in order: the DOI is the address with no step. */
const TRAIL = ["doi", "upload", "details", "checks"] as const;

/** The step of `key`'s report that an address stands at; null for another report's address, or another page's. */
function stepIn(url: URL, key: string) {
  if (url.pathname !== window.location.pathname || url.searchParams.get("report") !== key) return null;
  return TRAIL.find((step) => step === url.searchParams.get("step")) ?? "doi";
}

/** Whether a report can be sent to a step from where it stands, as the server decides (convex/reports/flow.ts `goTo`). */
function opens(report: Report, step: BackStep, humanReview: boolean) {
  // A report whose author asked for a human review waits on that: stepping back to its details would take the
  // request back with it, which the browser's Back must never do. Its own buttons still can.
  if (!report.mine || report.run || (report.step === "done" && (stageOf(report, humanReview) !== "failed" || report.asked))) return false;
  return step !== "details" || (!!report.metadata && report.pdf?.pages !== undefined);
}

type HistoryEntry = { index: number; key: string; url: string | null };
type Navigation = EventTarget & { currentEntry: HistoryEntry | null; entries(): HistoryEntry[]; /** How this load of the page was come to. */ activation?: { navigationType: string | null; from: HistoryEntry | null; entry: HistoryEntry } | null };
/** The browser's history, where it can be asked what its entries are (the Navigation API). */
const historyOf = () => (window as { navigation?: Navigation }).navigation;

/**
 * Whether the browser says when its history moves, and where from (the Navigation API's `currententrychange`). One
 * engine has the API's object and never fires the event, so it is believed only once it has been heard: the page's
 * own first step, or the app's own upkeep of the entry it is on, is enough.
 */
let heard = false;
// What counts is hearing an entry the page itself made or replaced (the app does so soon after every load). One
// engine reports the person's Back and Forward but never those, so its list of entries is wrong and a step pushed
// there would have nothing to tell Back where it came from.
if (typeof window !== "undefined") {
  historyOf()?.addEventListener("currententrychange", (event) => {
    const type = (event as EntryChange).navigationType;
    if (type === "push" || type === "replace") heard = true;
  });
}
const hearsHistory = () => heard && historyOf()?.currentEntry?.url === window.location.href;

/** The browser's own name for the history entry the page is at, which changes as the history moves; none where it isn't said. */
const watchEntry = (wake: () => void) => {
  const navigation = historyOf();
  navigation?.addEventListener("currententrychange", wake);
  return () => navigation?.removeEventListener("currententrychange", wake);
};
const entryKey = () => historyOf()?.currentEntry?.key ?? "";

/** The history entries a signed report was started from, by the browser's key, kept with the tab: a reload doesn't forget them. */
/**
 * A report just signed for another workspace than the page's: its page is another one there, so that it was just
 * signed goes with it for a few seconds. Written as the page is left, read as the next one opens.
 */
let followed: { key: string; until: number } | null = null;
/** As many of the person's workspaces as the agreement offers and reads the day of: the first page, whatever the rail has loaded since. */
const OFFERED = 20;
/** The minute a page's reads of a workspace's day are asked for, so they aren't read again on every draw. */
const thisMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

const STARTED_FROM = "publish:started-from";
const startedFrom = () => {
  try {
    return window.sessionStorage.getItem(STARTED_FROM) ?? "";
  } catch {
    return "";
  }
};
const keepStartedFrom = (key: string) => {
  try {
    window.sessionStorage.setItem(STARTED_FROM, `${startedFrom()} ${key}`.trim());
  } catch {
    // Without the tab's storage the entry is forgotten on a reload, and shows Prepare again.
  }
};
/** Read as the page is drawn, and written only by a signing, which draws it again. */
const unwatched = () => () => undefined;
type EntryChange = Event & { navigationType: string | null; from: HistoryEntry };

/**
 * Back and Forward between a report's steps. Each step is an entry in the browser's history that names it, and where
 * a report stands is the report's own, so a step the browser goes to is one the report is sent to: Back from the
 * details is the details' own Back button. An entry for a step the report can't open again (it passed its checks),
 * or for the one it already shows, is gone past the way the person was going, so no press leaves the screen as it was.
 * After a reload the entries behind belong to the page's earlier load, and Back to one loads the page again: that
 * arrival is settled the same way, once, when the report is in.
 */
let arrived = false;
function useStepHistory(report: Report | null, humanReview: boolean, send: (step: BackStep | "checks") => void) {
  // The browser's history is the outside system: it says where a step came from only through the Navigation API.
  useEffect(() => {
    const navigation = historyOf();
    if (!report || !navigation) return;
    /** The browser came from the entry `from` to the one it is at. */
    const land = (from: HistoryEntry) => {
      const at = navigation.currentEntry;
      if (!from.url || !at) return;
      const was = stepIn(new URL(from.url), report.key);
      const to = stepIn(new URL(window.location.href), report.key);
      // Another report, another page, or the same step with something else opened over it: not a step between steps.
      if (!was || !to || was === to) return;
      // The step on the screen as the browser left it. Before its PDF is the report's, the DOI and the upload are two
      // screens of one state, which the address picks.
      const shown = report.step === "done" ? "checks" : report.step === "doi" && was !== "doi" ? "upload" : report.step;
      // What an entry's step comes to: shown by the address alone, one the report is sent to, or neither.
      const reach = (step: (typeof TRAIL)[number]) => (step === shown ? null : report.step === "doi" && (step === "doi" || step === "upload") ? "shown" : step === "checks" ? (report.reopened && report.step !== "details" ? "sent" : null) : opens(report, step, humanReview) ? "sent" : null);
      const here = reach(to);
      if (here === "shown") return;
      if (here === "sent") return send(to);
      // On past it, the way the person was going, to the first entry that is another screen: in one step, since
      // each entry of an earlier load of the page would load it again.
      const direction = Math.sign(at.index - from.index);
      if (!direction) return;
      const entries = navigation.entries();
      let next = at.index + direction;
      for (let url = entries[next]?.url; url; url = entries[next]?.url) {
        const step = stepIn(new URL(url), report.key);
        if (!step || reach(step)) break;
        next += direction;
      }
      window.history.go(next - at.index);
    };
    // This load of the page was itself a step of Back or Forward, and the page is still on the entry it loaded at.
    const arrival = navigation.activation;
    if (!arrived && arrival?.navigationType === "traverse" && arrival.from && arrival.entry.key === navigation.currentEntry?.key) land(arrival.from);
    arrived = true;
    const onChange = (event: Event) => {
      const { navigationType, from } = event as EntryChange;
      if (navigationType === "traverse") land(from);
    };
    navigation.addEventListener("currententrychange", onChange);
    return () => navigation.removeEventListener("currententrychange", onChange);
  }, [report, humanReview, send]);
}

/** Where the Publish page is, kept in its address so a link, a reload and the back button all land on it. */
const PLACE = {
  view: parseAsStringLiteral(["new", "reports"] as const).withDefault("new"),
  /** The report shown, by its key; "new" for one not started yet. */
  report: parseAsString,
  /** A live report's details open to be corrected. */
  correct: parseAsBoolean.withDefault(false),
  /** The step the address stands at: the agreement before a report has one, then the report's own (`useStepHistory`). */
  step: parseAsStringLiteral(["agreement", "upload", "details", "checks"] as const),
  show: parseAsStringLiteral(SHOWS).withDefault("all"),
  page: parseAsInteger.withDefault(1),
  /** Who adds the byline to the report shown, as chosen on the way to its upload. It is one report's choice: another report starts without one. */
  byline: parseAsStringLiteral(BYLINE_BY),
  /** The workspace a new report is for, by its ID, when it isn't the page's: picked on Prepare or on the agreement, and still picked after a reload. */
  for: parseAsString,
};

/**
 * A promotion code a link carries (`/publish?code=…`, handed out at an event): it starts typed in the code's field and
 * is applied to every report the person makes, wherever they go on the page. The browser keeps it too
 * (lib/reports/linked-code.ts), so signing in or a later visit brings it back. Only taking it off forgets it: signing,
 * sending for review and activating keep it for the next report.
 */
const useLinkedCode = () => {
  const [code, setCode] = useQueryState("code", parseAsString);
  /** The person took the link's code off: the address and the browser drop it. */
  const forget = () => {
    forgetLinkedCode();
    void setCode(null);
  };
  return [code, setCode, forget] as const;
};

/** What a report's screens call its identifier: a DOCiD where no registrar gives it a DOI (`identifierName`). */
export const IdName = createContext<ReturnType<typeof identifierName>>("doi");
const useIdName = () => useContext(IdName);
/** The identifiers picked for a new report, kept in the address (`?ids=`). */
const PICKED_IDS = parseAsArrayOf(parseAsStringLiteral(SERVICE_IDS));
/**
 * Those picks among the services the series still offers as optional, as signing keeps them: an address kept from
 * before a service was turned off never prices it or names it in the agreement. With none in the address, the first pick.
 */
const picksOf = (ids: Identifiers, picked: ServiceId[] | null) => (picked ?? firstPick(ids)).filter((id, i, all) => ids.services[id].mode === "optional" && all.indexOf(id) === i);

export function PublishFlow() {
  const { isLoaded, isSignedIn } = useAuth();
  const workspaceId = useWorkspace();
  const convex = useConvex();
  const router = useRouter();
  // The person's workspaces, which the agreement offers: read by the rail, and waited for so its choice is there as it opens.
  const workspaces = useWorkspaces();
  const t = useTranslations("publishReports.flow");
  // In an organisation's workspace every member sees its reports, so each row says who signed.
  const shared = useWorkspaceSlug() !== undefined;
  const [{ view, report: named, correct, step: at, show, page, for: pickedFor }, setPlace] = useQueryStates(PLACE);
  // The identifiers picked on the agreement, read here too: the step trail and the cover name what they give.
  const [pickedIds] = useQueryState("ids", PICKED_IDS);
  // An address cut off after "report=" names none: it is the page with no report named.
  const asked = named || null;
  // Moving to another report, view or page of the list is a step forward in the browser's history, so Back returns
  // to where the person was. It is another screen, so it opens at its top, as History's and the library's pages do;
  // the browser puts the place back on the way back.
  // What went wrong with something done on this page, said on the screen it was done on, until the page moves on.
  const trouble = useProblem(`${view}:${asked ?? ""}`);
  // `scroll` false for a move the page makes by itself, as when the PDF is read: the person stays where they were.
  const go = (next: Partial<{ [K in keyof typeof PLACE]: ReturnType<(typeof PLACE)[K]["parse"]> | null }>, scroll = true) => {
    trouble.say(null);
    void setPlace("report" in next ? { byline: null, for: null, ...next } : next, { history: "push", scroll });
  };
  // Leaving a screen with its own button is the step back when that step is there (lib/url-state/step-back.ts), so
  // Back afterwards never reopens it; what a link or a reload opened closes in place.
  const up = (...closed: Array<keyof typeof PLACE>) => {
    if (!stepBack(withoutKeys(closed))) void setPlace(Object.fromEntries(closed.map((key) => [key, null])));
  };

  // Asked once for the minute the page opened in, so the count isn't read again on every draw; a report started
  // here changes the count by itself.
  const [now] = useState(thisMinute);
  // The settings of the workspace the page is in: its own where Openscholar's admins gave it some, the series' for the rest.
  const basics = useQuery(api.reports.settings.forAuthors, useWorkspaceScope());
  // The workspace a new report is being signed for, when Prepare or the agreement picks another than the page's: the
  // cover names that one's series, as the agreement beside it does. Kept in the address, so a reload still has it: in
  // the page's memory alone, a reload put the page's own series and prices back under the agreement being read. An
  // address naming a workspace that isn't one of the person's picks none (`useOffered`).
  const into = pickedFor as Id<"workspaces"> | null;
  const setInto = (picked: Id<"workspaces">) => void setPlace({ for: picked === workspaceId ? null : picked }, { history: "replace", scroll: false });
  const { chosen: intoChosen } = useOffered(into, workspaceId);
  const theirs = useQuery(api.reports.settings.forAuthors, intoChosen ? { workspaceId: intoChosen.workspaceId } : "skip");
  const { data: counts } = useProtectedQuery(api.reports.flow.counts, inWorkspace(workspaceId, {}));
  // Reports ready in the person's other workspaces, read with the page so their notice is there when it opens.
  const { data: waiting } = useProtectedQuery(api.reports.flow.waitingElsewhere, inWorkspace(workspaceId, {}));
  const { data: starts } = useProtectedQuery(api.reports.flow.starts, inWorkspace(workspaceId, { now }));
  // With no report named the page opens the workspace's reports, and a new report only when it has none. Opened on
  // that new report, it stays on it while it is signed: its own first report must not turn the page into the list
  // before the address names it.
  const bare = asked === null && view !== "reports";
  const [began, setBegan] = useState<typeof workspaceId>(undefined);
  if (bare ? began !== workspaceId && counts?.all === 0 : began !== undefined) setBegan(bare ? workspaceId : undefined);
  // A report signed here took its agreement's place in the history, and the Prepare it was started from is still
  // the entry behind it. Back from its DOI lands there, on a report already started: that entry shows the list
  // from then on, never a second new report nobody asked for. Entries are told apart by the browser's own key.
  const used = useSyncExternalStore(unwatched, startedFrom, () => "");
  const entry = useSyncExternalStore(watchEntry, entryKey, () => "");
  const listed = view === "reports" || (bare && began !== workspaceId && (counts?.all ?? 0) > 0) || (entry !== "" && used.split(" ").includes(entry));
  const shownKey = listed ? null : (asked ?? "new");
  const { data: found } = useProtectedQuery(api.reports.flow.get, shownKey && shownKey !== "new" ? inWorkspace(workspaceId, { key: shownKey }) : "skip");
  // What the shown report costs and what pays for it, read with it so its screen opens with its bill in place.
  const { data: terms } = useProtectedQuery(api.reports.activation.terms, shownKey && shownKey !== "new" ? inWorkspace(workspaceId, { key: shownKey }) : "skip");
  // A charge left under way by an action that died stops holding the report once its time is up.
  const chargeOver = usePassed(terms?.paying?.until ?? undefined);
  // With no report named, the list is read along with the counts that decide it shows, so it lands with them instead of a
  // round trip later.
  const { data: list } = useProtectedQuery(api.reports.flow.page, listed || bare ? inWorkspace(workspaceId, { page, ...(stageShown(show) && { show: stageShown(show) }) }) : "skip");
  // A list page keeps showing while the next one is read, so paging never empties the card.
  const [lastList, setLastList] = useState(list);
  if (list && list !== lastList) setLastList(list);

  const discard = useMutation(api.reports.flow.discard);
  // Said at once, before the answer is back: the screen follows the press, and a second press of Back or Forward
  // right behind it starts from where the first one led.
  const goTo = useMutation(api.reports.flow.goTo).withOptimisticUpdate((store, { key, step }) => {
    for (const { args, value } of store.getAllQueries(api.reports.flow.get)) {
      if (!value || !("report" in value) || value.report.key !== key) continue;
      // Ready to activate, waiting for a reviewer, or failed with its author asking for one, it can go back to its checks
      // as they were (convex/reports/flow.ts `goTo`).
      const waiting = value.report.step === "done" && waitsOnSomeone(stageOf(value.report, basics?.humanReview ?? false), value.report.asked);
      store.setQuery(api.reports.flow.get, args, { ...value, report: { ...value.report, step, reopened: value.report.reopened || waiting } });
    }
  });
  const backToChecks = useMutation(api.reports.flow.backToChecks).withOptimisticUpdate((store, { key }) => {
    for (const { args, value } of store.getAllQueries(api.reports.flow.get)) {
      if (value && "report" in value && value.report.key === key) store.setQuery(api.reports.flow.get, args, { ...value, report: { ...value.report, step: "done", reopened: false } });
    }
  });
  const saved = found && "report" in found ? found.report : null;
  // The details form open now: an edit it still holds is saved before the report moves, so the move never leaves it behind.
  const form = useRef<{ flush: () => void }>(null);
  // The place under the cover, beside the steps on a wide page, where a step shows what it is working out: the element
  // itself, given by its ref, so the step draws into it.
  const [beside, setBeside] = useState<HTMLDivElement | null>(null);
  const send = (step: BackStep | "checks") => void (saved && workspaceId && (form.current?.flush(), step === "checks" ? backToChecks({ workspaceId, key: saved.key }) : goTo({ workspaceId, key: saved.key, step })).catch(trouble.failed(t("stepFailed"))));
  useStepHistory(saved, basics?.humanReview ?? false, send);
  // What just happened here and now, signing or activating: only then does its step play its moment. A step opened
  // any other way is already settled.
  const [fresh, setFresh] = useState<{ key: string; step: "doi" | "live" } | null>(() => (followed && followed.key === asked && Date.now() < followed.until ? { key: followed.key, step: "doi" } : null));
  if (listed && fresh) setFresh(null);
  // A report signed for another of the person's workspaces is that workspace's, and so is its page: they go with it,
  // as with anything moved to one. What its page reads first is read before leaving and held while the page changes,
  // so it opens on the report's DOI and not on the page's loading frame.
  const follow = async (to: WorkspaceRow, key: string) => {
    const at = { workspaceId: to.workspaceId };
    const reads = [
      to.slug ? convex.watchQuery(api.workspaces.queries.bySlug, { slug: to.slug }) : convex.watchQuery(api.workspaces.queries.personal, {}),
      convex.watchQuery(api.reports.settings.forAuthors, to.slug ? at : {}),
      convex.watchQuery(api.reports.flow.counts, at),
      convex.watchQuery(api.reports.flow.waitingElsewhere, at),
      convex.watchQuery(api.reports.flow.starts, { ...at, now: thisMinute() }),
      // The next page asks for the minute it opens in, which is the next one when the move crosses it.
      convex.watchQuery(api.reports.flow.starts, { ...at, now: thisMinute() + 60_000 }),
      convex.watchQuery(api.reports.flow.get, { ...at, key }),
      convex.watchQuery(api.reports.activation.terms, { ...at, key }),
    ];
    const read = (watch: (typeof reads)[number]) => {
      try {
        return watch.localQueryResult() !== undefined;
      } catch {
        // A read that fails is the next page's to say.
        return true;
      }
    };
    const all = Promise.all(
      reads.map(
        (watch) =>
          new Promise<void>((done) => {
            const stop = watch.onUpdate(() => void (read(watch) && done()));
            if (read(watch)) done();
            // Let go once the next page has had time to take the read up.
            setTimeout(stop, 15_000);
          }),
      ),
    );
    // ponytail: a read slower than four seconds is left to the next page, which then shows its loading frame.
    await waitUpTo(4_000, () => all, undefined);
    followed = { key, until: Date.now() + 15_000 };
    router.replace(`${workspaceHref(to.slug, "/publish")}?report=${key}`);
  };
  // Just signed, its report is still on its way: the agreement stays up until it is here, and the page never falls
  // back to its loading frame in between (that would start the screens anew, and the DOI's moment with them).
  const arriving = !listed && found === undefined && fresh?.step === "doi" && fresh.key === shownKey;
  // A report opened from the list: the list stays up, dimmed and inert, until the report is here. The loading frame
  // in between was a blank flash.
  const [fromList, setFromList] = useState(false);
  if (listed !== fromList && (listed || found !== undefined || shownKey === "new")) setFromList(listed);
  const opening = fromList && !listed && shownKey !== "new" && found === undefined && lastList !== undefined;
  /** The list is what shows: asked for, or still up while a report opens from it. */
  const listing = listed || opening;

  // Whether new reports are open now (lib/reports/intake.ts): the series' settings and limits, against the clock.
  const clock = useNow();
  const intake: IntakeState = basics ? intakeAt(basics.intake, basics.nths, clock) : { open: true };
  const intakeShut = useIntakeShut(intake, basics?.intake.timezone);
  const meeting = basics?.open ? (basics.intake.meeting ?? null) : null;
  const signedOut = isLoaded && !isSignedIn;
  // A link to a report or to the list is its workspace's to open: signing in comes back to it.
  // The agreement is signed by someone too. Prepare stays open to anyone, and its Start brings a signed-out visitor here.
  if (signedOut && (view === "reports" || (asked !== null && asked !== "new") || at === "agreement")) return <RedirectToSignIn />;
  const ready = basics !== undefined && isLoaded && (signedOut || (counts !== undefined && waiting !== undefined && starts !== undefined && workspaceId !== undefined && (workspaces.list !== undefined || shownKey !== "new") && (listed ? (list ?? lastList) !== undefined : shownKey === "new" || (found !== undefined && (!found || !("report" in found) || terms !== undefined)) || arriving || opening)));
  // The page's own shell while it loads, as the app's loading frame draws it: its bar is there from the first frame
  // and names nothing until the page knows whether its title sits beside a back arrow, so the title never moves
  // once it shows. The same shell stays mounted when the page arrives, so its card is already laid out and the
  // filters land where they belong at once (a new shell shows them in the card for a moment in Firefox).
  if (!ready || !basics) {
    return (
      <LibraryPageShell icon={null} title="">
        <ListLoading label={t("publish")} />
      </LibraryPageShell>
    );
  }

  // Before its PDF is read, a report's DOI and its upload are two screens of one state, so which shows is the
  // address's: opening the upload is a step forward, and Back from it returns to the DOI. Any other step an
  // address names is only a name: the report shows where it stands.
  // A report back at its DOI with a PDF already attached was sent back there: it shows the DOI.
  const report = saved?.step === "doi" && at === "upload" ? { ...saved, step: "upload" as const } : saved;
  // Every new report starts on Prepare, what publishing asks for, then the agreement: a step forward in the
  // browser's history, so Back from the agreement is Prepare. A signing on its way stays on the agreement.
  const canRevise = report?.canSignAgain && !(terms?.paying && !chargeOver);
  const revising = !!canRevise && at === "agreement";
  const preparing = !report && at !== "agreement" && !arriving;
  // On to a report's next step: a step forward in the browser's history. Asked for when the work that leads there
  // is done (a PDF sent, the checks run), which can be after the person has left for another report: then nothing.
  // `scroll` for a press that moves it on, which opens the next step at its top; the page's own moves leave it where it is.
  const stepOn = (step: Exclude<(typeof TRAIL)[number], "doi">, scroll = false) => {
    setFresh(null);
    const from = saved && stepIn(new URL(window.location.href), saved.key);
    if (!from || from === step) return;
    // The upload is the address's alone. The steps after it are the report's, and Back between them needs the
    // browser to say where a step came from: without that the upload's step is taken back as the report moves on,
    // so Back never lands on a step that shows the same screen again.
    if (step === "upload" || hearsHistory()) {
      // The entry being left is first named for the screen it showed, so Back from the next step returns to that
      // screen: a report opened from the list at its upload has an address that names no step.
      const shown = report ? (report.step === "done" ? "checks" : report.step) : from;
      const named = shown !== from && shown !== step && hearsHistory() ? setPlace({ step: shown === "doi" ? null : shown }) : Promise.resolve();
      void named.then(() => go({ step }, scroll));
    } else if (from !== "doi") up("step");
  };
  // To a step the trail or a screen's own button names. Back is the browser's own step back when the entry behind
  // is that step, and the history then sends the report there; a step opened by a link or a reload moves in place.
  const toStep = (step: BackStep | "checks") => {
    if (!saved || !report) return;
    setFresh(null);
    if (TRAIL.indexOf(step) > TRAIL.indexOf(report.step === "done" ? "checks" : report.step)) {
      send(step);
      return stepOn(step as "upload" | "details" | "checks", true);
    }
    // A step back the address alone makes, or one the history then sends the report to (useStepHistory).
    // Only where the history will send the report there itself (it won't for one a review was asked for, which Back
    // must leave alone): otherwise this button's own press sends it, in place.
    if (step === "checks") return;
    if ((saved.step === step || (hearsHistory() && opens(saved, step, basics.humanReview))) && stepBack((behind) => stepIn(behind, saved.key) === step, (between) => stepIn(between, saved.key) !== null)) return;
    if (saved.step !== step) send(step);
    void setPlace({ step: step === "doi" ? null : step }, { scroll: true });
  };
  const elsewhere = found && "elsewhere" in found ? found.elsewhere : null;
  const missing = !listing && shownKey !== "new" && !report && !arriving;
  const another = () => {
    setFresh(null);
    go({ view: null, report: "new", correct: null, step: null });
  };
  // A report not yet live, and never live before: the drafts that wait, whoever opens them (an organisation's admin activates a member's).
  const waits = !!report && report.status !== "live" && report.activatedAt === undefined && !intake.open;
  const hasReports = (counts?.all ?? 0) > 0;
  // Publishing switched off stops new reports. One already started keeps its address, and the list stays.
  const closed = (!basics.open || !intake.open) && !listing && !report && !missing;
  // The identifiers a new report would get: the picked workspace's, which the screens name before anything is signed.
  const offering = (theirs ?? basics).identifiers;

  return (
    <IntakeOpen.Provider value={intake}>
    <IntakeMeeting.Provider value={meeting}>
    <IntakeClock.Provider value={basics.intake.timezone}>
    <IdName.Provider value={identifierName(report ? report.registration : routeOf(offering, picksOf(offering, pickedIds), false))}>
    <LibraryPageShell
      icon={PublishIcon}
      title={listing || missing || closed ? t("publish") : report?.metadata?.title || report?.title || t("newReport")}
      titleAside={report ? <span className="font-mono text-xs text-muted-foreground">{report.key}</span> : undefined}
      // Back to the list, once there is one to go back to.
      backHref={!listing && hasReports ? "/publish?view=reports" : undefined}
      backLabel={t("yourReports")}
      // Back to the list it was opened from is the browser's own step back, so Back afterwards doesn't reopen the report.
      onBackClick={(event) => {
        if (stepBack((behind) => behind.pathname === new URL(event.currentTarget.href).pathname && behind.searchParams.get("view") === "reports")) event.preventDefault();
      }}
      // Another filter is another list: a step in history, opened at its first page.
      filters={listing && counts ? <StatusFilter counts={counts} show={show} onShow={(next) => go({ view: "reports", show: next, page: null })} /> : undefined}
      // Several reports can be under way at once: a new one starts here, and each counts against the day's limit.
      actions={
        listing && basics.open ? (
          intakeShut ? (
            <TooltipHint label={intakeShut}>
              <span tabIndex={0}>
                <Button size="sm" className={BAR_ACTION} disabled>
                  <Plus aria-hidden />
                  <span className={BAR_LABEL}>{t("newReport")}</span>
                </Button>
              </span>
            </TooltipHint>
          ) : (
            <Button size="sm" className={BAR_ACTION} onClick={another}>
            <Plus aria-hidden />
            <span className={BAR_LABEL}>{t("newReport")}</span>
          </Button>
          )
        ) : undefined
      }
      intro={
        !listing && !missing && !closed ? (
          <>
            <StepTrail revising={revising} onAgreement={canRevise ? () => {
              form.current?.flush();
              go({ step: "agreement" });
            } : undefined} report={report} preparing={preparing} onPrepare={() => up("step")} humanReview={basics.humanReview} paying={!!terms?.paying && !chargeOver} onStep={toStep} />
            {/* New reports closed: a draft says why its Next and Activate wait, and when the next period starts. Closing while
                the page is open (the last place taken) opens it by height, so nothing below jumps. */}
            <AutoHeight>{basics.open && waits ? <div className="px-4 pb-4 sm:px-6"><IntakeNotice /></div> : null}</AutoHeight>
            {/* The admin's call, while new reports are open: help at hand on every step. Opens by height as the hours start. */}
            <AutoHeight>{intake.open && meeting && report?.status !== "live" ? <div className="px-4 pb-4 sm:px-6"><MeetingBar /></div> : null}</AutoHeight>
            {/* Under the session's bar, as on the list: reports that wait elsewhere, before a new one is begun. */}
            {preparing ? <WaitingElsewhere waiting={waiting?.workspaces ?? []} className="px-4 pb-4 sm:px-6" /> : null}
          </>
        ) : undefined
      }
    >
      {listing ? (
        <div className={cn("transition-opacity", (!list || opening) && "opacity-60")} aria-busy={!list || opening || undefined} inert={opening || undefined}>
          <AutoHeight>{basics.open && !intake.open ? <div className="px-4 pt-4"><IntakeNotice /></div> : null}</AutoHeight>
          <AutoHeight>{intake.open && meeting ? <div className="px-4 pt-4"><MeetingBar /></div> : null}</AutoHeight>
          {/* Under the session's bar, as on a new report's first screen (`intro`). */}
          <WaitingElsewhere waiting={waiting?.workspaces ?? []} className="px-4 pt-4" />
          <Problem className="px-4 pt-4">{trouble.problem}</Problem>
          {/* Under the boxes above, the same room as over them, so a row's hover never touches one. It opens and
              closes with them. */}
          <AutoHeight>{waiting?.workspaces.length || (basics.open && (!intake.open || meeting)) ? <div aria-hidden className="h-4" /> : null}</AutoHeight>
          <YourReports
            list={(list ?? lastList)!}
            shared={shared}
            show={show}
            onPage={(next) => go({ view: "reports", page: next })}
            onOpen={(key) => go({ view: null, report: key, correct: null })}
            onShowAll={() => go({ view: "reports", show: null, page: null })}
            onActivate={(key) => {
              void backToChecks({ workspaceId: workspaceId!, key }).catch(trouble.failed(t("stepFailed")));
              go({ view: null, report: key, correct: null });
            }}
            // Changes already waiting open where they stand; otherwise the details open to be corrected.
            onCorrect={(key) => go({ view: null, report: key, correct: (list ?? lastList)?.rows.find((row) => row.key === key)?.changes ? null : true })}
            onDiscard={(key) => (trouble.say(null), discard({ workspaceId: workspaceId!, key }).then(() => undefined, trouble.failed(t("discardFailed"))))}
            onNew={basics?.open && intake.open ? another : undefined}
          />
        </div>
      ) : closed ? (
        basics.open ? (
          <IntakeClosedPage hasReports={hasReports} onReports={() => go({ view: "reports", report: null, correct: null })} />
        ) : (
        <ListEmpty
          icon={PublishIcon}
          description={t(hasReports ? "closedWithReports" : "closedNoReports")}
          action={
            hasReports ? (
              <Button size="sm" variant="outline" onClick={() => go({ view: "reports", report: null, correct: null })}>
                <FileText /> {t("yourReports")}
              </Button>
            ) : undefined
          }
        >
          {t("closedTitle")}
        </ListEmpty>
        )
      ) : missing ? (
        <ListEmpty
          icon={FileText}
          description={elsewhere ? t("elsewhereBody", { name: elsewhere.name }) : t("missingBody")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {elsewhere ? (
                <Button size="sm" asChild>
                  {/* A plain address: the report's own workspace, whichever this page is in. */}
                  <a href={`${elsewhere.slug ? `/o/${elsewhere.slug}` : ""}/publish?report=${shownKey}${correct ? "&correct=true" : ""}`}>
                    {t("openIn", { name: elsewhere.name })} <ArrowUpRight />
                  </a>
                </Button>
              ) : null}
              {hasReports ? (
                <Button size="sm" variant="outline" onClick={() => go({ view: "reports", report: null, correct: null })}>
                  <FileText /> {t("yourReports")}
                </Button>
              ) : null}
              {elsewhere || !basics.open || !intake.open ? null : (
                <Button size="sm" onClick={another}>
                  <Plus /> {t("newReport")}
                </Button>
              )}
            </div>
          }
        >
          {t(elsewhere ? "elsewhereTitle" : "missingTitle")}
        </ListEmpty>
      ) : (
        <div className="grid grid-cols-1 gap-8 p-4 sm:p-6 @3xl:grid-cols-[minmax(0,1fr)_13rem] @3xl:gap-10">
          {/* Switched off, publishing takes no new report. One already started says why its sidebar item is gone. */}
          {report?.mine && !basics.open && report.status !== "live" ? (
            <p role="status" className="col-span-full flex items-start gap-2.5 rounded-2xl bg-inset px-4 py-3 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 ink-warning" />
              {t("offNotice")}
            </p>
          ) : null}
          {/* One set of screens for every report: going from one to another, or to a new report's agreement, is a
              change of screen like any other, and what belongs to one report is put away inside (Screens). */}
          <IntakeShut.Provider value={waits ? intakeShut : null}>
          <Screens
            revising={revising}
            preparing={preparing}
            onPrepared={() => go({ step: "agreement" })}
            onUnprepare={() => revising ? void setPlace({ step: null }, { scroll: true }) : up("step")}
            signed={arriving ? fresh.key : null}
            into={into}
            onInto={setInto}
            basics={basics}
            report={report}
            starts={starts ?? null}
            terms={terms ?? null}
            workspaceId={workspaceId}
            fresh={fresh}
            setFresh={setFresh}
            onSigned={(key, into) => {
              if (revising) {
                void setPlace({ report: key, step: null, byline: null, for: null });
                return;
              }
              const navigation = hearsHistory() ? historyOf() : undefined;
              const behind = navigation?.entries()[(navigation.currentEntry?.index ?? 0) - 1];
              if (behind?.url && withoutKeys(["step"])(new URL(behind.url))) keepStartedFrom(behind.key);
              if (into) void follow(into, key);
              else void setPlace({ report: key, step: null, byline: null, for: null });
            }}
            onAnother={another}
            correcting={correct}
            onStep={toStep}
            onMoved={stepOn}
            form={form}
            beside={beside}
            trouble={trouble}
            onCorrect={() => {
              setFresh(null);
              go({ correct: true });
            }}
            onCorrected={() => up("correct")}
          />
          </IntakeShut.Provider>
          <ReportCover basics={report ? basics : (theirs ?? basics)} report={report} slot={setBeside} />
        </div>
      )}
    </LibraryPageShell>
    </IdName.Provider>
    </IntakeClock.Provider>
    </IntakeMeeting.Provider>
    </IntakeOpen.Provider>
  );
}

/**
 * Reports ready in the person's other workspaces, said where they are looking: each workspace's Publish lists only
 * its own. Every workspace that holds some has its line, so the lines add up to the count on Publish in the rail.
 */
export function WaitingElsewhere({ waiting, className }: { waiting: Array<{ name: string; slug: string | null; ready: number; unfinished: number; only?: string }>; className?: string }) {
  const t = useTranslations("publishReports.flow");
  if (!waiting.length) return null;
  return (
    <div className={cn("space-y-2", className)}>
      {/* A line for each workspace's ready reports, which wait on the person, and one for their own that aren't live yet,
          which they may have lost: each opens that workspace's reports, the ready ones for the first. */}
      {waiting.flatMap(({ name, slug, ready, unfinished, only }) => [
        ...(ready ? [{ id: `${slug ?? ""}-ready`, words: slug ? t("waitingIn", { count: ready, name }) : t("waitingOwn", { count: ready }), href: `${slug ? `/o/${slug}` : ""}/publish?view=reports&show=ready`, count: ready }] : []),
        ...(unfinished ? [{ id: `${slug ?? ""}-unfinished`, words: slug ? t("unfinishedIn", { count: unfinished, name }) : t("unfinishedOwn", { count: unfinished }), href: `${slug ? `/o/${slug}` : ""}/publish?${only ? `report=${only}` : "view=reports"}`, count: unfinished }] : []),
      ]).map(({ id, words, href, count }) => (
        <p key={id} role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-inset px-4 py-3 text-sm">
          <span className="flex min-w-0 items-start gap-2.5">
            <PublishIcon className="mt-0.5 size-4 shrink-0 text-primary" />
            {words}
          </span>
          <Button size="sm" variant="outline" asChild>
            <a href={href}>
              {t("waitingOpen", { count })} <ArrowRight />
            </a>
          </Button>
        </p>
      ))}
    </div>
  );
}

/** The one report's screen, chosen from where the report stands. */
function Screens({ revising, form, beside, preparing, onPrepared, onUnprepare, into, onInto, basics, report, starts, terms, workspaceId, fresh, setFresh, signed, onSigned, onAnother, correcting, onStep, onMoved, onCorrect, onCorrected, trouble }: { revising: boolean; /** Where the details form lets the page save an edit it still holds. */ form: RefObject<{ flush: () => void } | null>; /** The place under the cover, on a wide page. */ beside: HTMLDivElement | null; /** What went wrong on the screen shown, said at its top. */ trouble: ReturnType<typeof useProblem>; /** The page before the agreement is open. */ preparing: boolean; onPrepared: () => void; /** Back to Prepare from the agreement. */ onUnprepare: () => void; /** The workspace picked on the agreement for the report to belong to; null is the page's. */ into: Id<"workspaces"> | null; onInto: (workspaceId: Id<"workspaces">) => void; basics: Basics; report: Report | null; starts: Starts | null; /** What activating the report takes; null before it has one. */ terms: Terms | null; workspaceId: Id<"workspaces"> | undefined; fresh: { key: string; step: "doi" | "live" } | null; setFresh: (fresh: { key: string; step: "doi" | "live" } | null) => void; /** The report just signed here, while it is on its way. */ signed: string | null; /** `into` is the workspace it was signed for, when that isn't the page's. */ onSigned: (key: string, into?: WorkspaceRow) => void; onAnother: () => void; /** A live report's details are open to be corrected. */ correcting: boolean; /** To a step already done, on to the details already read, or back to the checks it left. */ onStep: (step: BackStep | "checks") => void; /** The report is on its way to its next step: from the DOI to the upload, to its details with its PDF sent, to its checks once they have run. */ onMoved: (step: "upload" | "details" | "checks") => void; onCorrect: () => void; /** The form of changes is left: sent, or given up. */ onCorrected: () => void }) {
  const t = useTranslations("publishReports.flow");
  const locale = useLocale() as Locale;
  const picked = usePicked(into, workspaceId);
  const [, changeDoi] = useChangingDoi();
  // A report open here keeps its person in its room, so a reading that finishes after they left emails whoever uploaded
  // its PDF. The page beats again as soon as it sees the reading finish, which tells the server they saw the details.
  const heartbeat = useMutation(api.presence.heartbeat);
  const leave = useMutation(api.presence.leave);
  const room = report && workspaceId ? { workspaceId, kind: "report" as const, id: report.key } : null;
  const read = report?.pdf ? `${report.pdf.at}:${report.pdf.pages !== undefined}` : "";
  useRoomHeartbeat(room && `${room.workspaceId}|report:${room.id}|${read}`, (sessionId) => heartbeat({ ...room!, sessionId }), (sessionToken) => leave({ sessionToken }));
  const readAgain = useMutation(api.reports.flow.readAgain);
  const saveDetails = useMutation(api.reports.flow.saveDetails);
  const requestReview = useMutation(api.reports.flow.requestReview);
  const activate = useAction(api.reports.activation.activate);
  const quoteCode = useAction(api.reports.activation.quoteCode);
  const cancelPayment = useAction(api.reports.activation.cancelPayment);
  // Said at once: the bill follows the press, before the server has kept the choice.
  const choosePayment = useMutation(api.reports.flow.choosePayment).withOptimisticUpdate((store, { key, payWith, voucher }) => {
    for (const { args, value } of store.getAllQueries(api.reports.activation.terms)) {
      if (value && args.key === key) store.setQuery(api.reports.activation.terms, args, { ...value, ...(payWith && { payWith }), ...(voucher !== undefined && { voucher }) });
    }
  });
  const runChecks = useAction(api.reports.checks.run);
  const requestChangesReview = useMutation(api.reports.flow.requestChangesReview);
  const discardChanges = useMutation(api.reports.flow.discardChanges);
  const typeChanges = useMutation(api.reports.flow.typeChanges).withOptimisticUpdate((store, { key, changes }) => {
    // Given up, what was typed is gone from this page at once: a form opened again before the answer is back starts
    // from the report, never from what was just cancelled.
    if (changes) return;
    for (const { args, value } of store.getAllQueries(api.reports.flow.get)) {
      if (!value || !("report" in value) || value.report.key !== key) continue;
      const { trying, ...report } = value.report;
      if (trying) store.setQuery(api.reports.flow.get, args, { ...value, report });
    }
  });
  // Changes to a live report as last sent to the checks, kept while they run so a run that breaks loses none of them:
  // with the version their form opened on, so sent again they are still held to it.
  const [attempt, setAttempt] = useState<{ metadata: Metadata; since: number } | null>(null);
  // A live report's new PDF (#1696), and the form drawn again once the details read from it are put in it.
  const startNextUpload = useMutation(api.reports.nextPdf.startNextUpload);
  const attachNextPdf = useMutation(api.reports.nextPdf.attachNextPdf);
  const dropNextPdf = useMutation(api.reports.nextPdf.dropNextPdfFor);
  const [drawn, setDrawn] = useState(0);
  // The form of changes holds something typed here and not sent yet. It then stays open whatever else happens to
  // the report, such as its checks running on changes sent from another tab: what was typed is never thrown away.
  const [typing, setTyping] = useState(false);
  // The checks were asked for here and the report hasn't said so yet: the page shows them running at once.
  const [starting, setStarting] = useState(false);
  // Another report is another form: what was typed, sent or started for one is never the next one's.
  const [of, setOf] = useState(report?.key);
  if (of !== report?.key) {
    setOf(report?.key);
    setAttempt(null);
    setTyping(false);
    setStarting(false);
  }
  const here = { workspaceId: workspaceId! };
  // A change of screen made from the foot of a long form opens the next screen at its top, at once, as a step to
  // another page does. Left to itself the page slid up over a quarter of a second while the tall form closed.
  const toTop = () => window.scrollTo({ top: 0 });
  // A run that has gone on too long is given up on here, so its author can run the checks again.
  const runStuck = usePassed(report?.run ? report.run.at + STUCK_MS : undefined);
  // A lookup of the references' DOIs is over once it says so, or at its deadline when its server stopped without a word.
  const lookupOver = usePassed(report?.lookup?.until);
  const running = !!report?.run && !runStuck;
  const live = report?.step === "done" && report.status === "live";
  // A first run reads a report at its details; a run on changes reads a live one, which stays live meanwhile.
  const busy = (report?.step === "details" || live) && (starting || (running && !(live && correcting && typing)));
  // A new screen replaces what had the focus, which then falls to the page: its heading takes it instead, so a
  // keyboard carries on from there and a screen reader says where it now is. Not on the page's first screen.
  const shown = useRef(false);
  const toHeading = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    if (!shown.current) {
      shown.current = true;
      return;
    }
    // A screen that changed without a press here (the PDF read, the checks done) leaves the page where it is: sending
    // it to the top each time took the person away from what they were reading. A press that changes it goes to the
    // top itself (`toTop`).
    const heading = node.querySelector("h2");
    // Only focus the old screen lost, which has fallen to the page: someone typing elsewhere, in the assistant say, keeps theirs.
    if (!heading || (document.activeElement && document.activeElement !== document.body)) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, []);
  const screen = revising ? "agreement" : !report ? (preparing ? "prepare" : "agreement") : !report.mine ? "watching" : busy ? "running" : report.step !== "done" ? report.step : !live ? "checks" : correcting ? "correct" : report.correction ? "changes" : "live";
  return (
    <AutoHeight>
      {/* The first screen comes in too: it follows the page's loading frame, and would otherwise pop in over it. */}
      <AnimatePresence mode="wait">
        {/* As tall as the window has to spare, or as the cover's column beside it if that is taller: a step's Back and
            Next sit at its foot, at the bottom of the card, never above a gap the column leaves (`StepNav`). */}
        <motion.div
          ref={(node: HTMLDivElement | null) => {
            toHeading(node);
            return fillsWindow(node);
          }}
          key={`${report?.key ?? "new"}:${screen}`}
          className="flex min-h-[max(var(--fill,0px),var(--cover-height,0px))] flex-col"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.25, ease: EASE }}
        >
          {/* Keep the bill with its step until the next step takes over the same space under the cover. */}
          {!revising && report && terms && beside ? <KeptBill report={report} terms={terms} humanReview={basics.humanReview} beside={beside} /> : null}
          <Problem className="pb-4">{trouble.problem}</Problem>
          {!report && preparing ? (
            <Prepare picked={picked} basics={basics} starts={starts} workspaceId={workspaceId} into={into} onInto={onInto} onStart={() => (toTop(), onPrepared())} />
          ) : !report || revising ? (
            <AgreementStep
              revision={report ?? undefined}
              picked={picked}
              onBack={() => (toTop(), onUnprepare())}
              beside={beside}
              into={revising ? null : into}
              onInto={onInto}
              basics={basics}
              starts={starts}
              workspaceId={workspaceId}
              signed={signed}
              onSigned={(key, into) => {
                // A report of another workspace opens on its own page there, which is told it was just signed.
                if (!into && !revising) setFresh({ key, step: "doi" });
                if (revising) toTop();
                // In place of the unsigned page, so going back never lands on an agreement that starts a second report.
                onSigned(key, into);
              }}
            />
          ) : !report.mine ? (
            <ReportSeen report={report} humanReview={basics.humanReview} />
          ) : busy ? (
            // The checks this run runs, as the server picked them for this report (convex/reports/settings.ts `checksOf`).
            // Until the run is there, a moment after Submit, the list is what the same rule says a run of it would run.
            <Checks rows={(report.run?.checks ?? report.checks).map((check) => ({ id: check.id, name: check.name, result: report.run?.results.find((result) => result.checkId === check.id) }))} report={null} humanReview={basics.humanReview} />
          ) : report.step === "doi" ? (
            <DoiStep report={report} landings={basics.landing} fresh={fresh?.key === report.key && fresh.step === "doi"} onNext={() => (toTop(), onMoved("upload"))} />
          ) : report.step === "upload" ? (
            <UploadStep report={report} workspaceId={workspaceId!} onAttached={() => onMoved("details")} onBack={() => onStep("doi")} onNext={report.pdf?.pages !== undefined && report.metadata ? () => onStep("details") : undefined} />
          ) : report.step === "details" && report.metadata && report.pdf ? (
            <>
              <PdfNotice trouble={report.pdf.trouble} lineAdded={report.pdf.bylineBy === "added" && !report.pdf.lacksByline} onUpload={() => onStep("upload")} />
              {report.pdf.kept ? <KeptNotice onReadAgain={() => readAgain({ ...here, key: report.key })} /> : null}
              <DetailsStep
                onBack={() => onStep("upload")}
                ref={form}
                onReturn={report.reopened ? () => onStep("checks") : undefined}
                writing={report.pdf?.trouble === "textless" ? undefined : { key: report.key, workspaceId: workspaceId! }}
                registrars={report.registration}
                supplements={{ key: report.key, saved: report.metadata?.supplements }}
                landing={{ landings: basics.landing, crossref: report.registration.crossref, doi: report.doi }}
                unread={report.pdf.trouble !== undefined}
                // The details of another PDF are another form.
                key={report.pdf.at}
                initial={report.metadata}
                lookup={report.lookup && { ...report.lookup, running: !lookupOver && report.lookup.checked < report.lookup.total }}
                onRun={async (metadata: Metadata) => {
                  toTop();
                  trouble.say(null);
                  setStarting(true);
                  try {
                    await runChecks({ ...here, key: report.key, metadata, from: { pdfAt: report.pdf!.at }, locale });
                    onMoved("checks");
                  } catch (error) {
                    // The form comes back at its top, which is where this is said.
                    trouble.failed(t("checksFailed"))(error);
                  } finally {
                    setStarting(false);
                  }
                }}
                onSave={(changes) => void saveDetails({ ...here, key: report.key, changes, pdfAt: report.pdf!.at }).catch(said(t("saveFailed")))}
              />
            </>
          ) : live && correcting && report.metadata ? (
            // Changes already waiting are carried on from; so are ones a broken run never finished checking.
            <>
            <NewPdf
              report={report}
              start={() => startNextUpload({ ...here, key: report.key })}
              attach={(upload) => attachNextPdf({ ...here, key: report.key, ...upload })}
              remove={() => dropNextPdf({ ...here, key: report.key })}
              held={!!report.correction}
              onUseDetails={(metadata) => {
                const since = attempt?.since ?? report.correction?.at ?? report.correctedAt ?? report.activatedAt;
                if (since === undefined) return;
                setAttempt(null);
                // Over what the form holds: what it typed is kept as it is typed (`trying`), and what the PDF didn't give stays.
                const form = attempt?.metadata ?? report.trying ?? report.correction?.metadata ?? report.metadata!;
                void typeChanges({ ...here, key: report.key, since, changes: readOver(form, metadata) })
                  .then(() => setDrawn((n) => n + 1))
                  .catch(said(t("saveFailed")));
              }}
            />
            <DetailsStep
              key={drawn}
              // An abstract is written from the PDF the changes go live with.
              writing={(report.nextPdf ?? report.pdf)?.trouble === "textless" ? undefined : { key: report.key, workspaceId: workspaceId! }}
              registrars={report.registration}
              // Those the live report carries are marked removed, not taken out.
              supplements={{ key: report.key, published: report.metadata.supplements, saved: [...(report.trying?.supplements ?? []), ...(report.correction?.metadata.supplements ?? []), ...(report.metadata.supplements ?? [])] }}
              // Changes a broken run never finished checking come first: the ones typed here, or after a reload the ones the run was given.
              initial={attempt?.metadata ?? report.trying ?? report.correction?.metadata ?? report.metadata}
              // A new PDF is a change of its own, with nothing typed.
              resend={!!attempt || !!report.trying || !!report.correction || !!report.nextPdf}
              // What the form shows: the changes that wait, else the report's details as they were last set.
              version={attempt?.since ?? report.correction?.at ?? report.correctedAt ?? report.activatedAt}
              // Review is on, or a reviewer approved this report over a check: its changes wait for one too.
              // As the server decides (convex/reports/checkRuns.ts `finish`): with review off, changes that pass every check go live.
              waits={basics.humanReview}
              // A live report keeps where its DOI leads now, even once its series no longer allows it.
              landing={{ landings: basics.landing, crossref: report.registration.crossref, from: landingPlaceOf(report.metadata), doi: report.doi }}
              onTouched={() => setTyping(true)}
              // Kept as they are typed, so Back, Forward or a reload brings them back. Typed over a report that has
              // changed since, they are not kept, and sending them is refused in words.
              onSave={(changes, since) => void typeChanges({ ...here, key: report.key, since: since!, changes }).catch(said(t("saveFailed")))}
              onRun={async (metadata: Metadata, since) => {
                toTop();
                setAttempt({ metadata, since: since! });
                setTyping(false);
                trouble.say(null);
                setStarting(true);
                try {
                  await runChecks({ ...here, key: report.key, metadata, from: { changesSince: since! }, locale });
                  // Live or kept for a reviewer, the changes are with the report now: the form closes on where they
                  // stand, which the page then says.
                  setAttempt(null);
                  onCorrected();
                } catch (error) {
                  trouble.failed(t("checksFailed"))(error);
                } finally {
                  setStarting(false);
                }
              }}
              onCancel={(since) => {
                toTop();
                setAttempt(null);
                setTyping(false);
                // Cancelling gives up what was typed, here and wherever it was kept: a save sent a moment ago may not
                // have come back yet, and this one runs after it. It names the version this form opened on, so what
                // another tab typed over a later one is never the one given up.
                if (typing || report.trying) void typeChanges({ ...here, key: report.key, since: since!, changes: null }).catch(() => undefined);
                onCorrected();
              }}
            />
            </>
          ) : live && report.correction ? (
            <ChangesWaiting
              report={report}
              correction={report.correction}
              onEdit={onCorrect}
              // Each names the changes on this screen, so ones sent since from another tab are never the ones touched.
              onDiscard={() => discardChanges({ ...here, key: report.key, seenAt: report.correction!.at }).then(() => undefined)}
              onRequestReview={(comment) => requestChangesReview({ ...here, key: report.key, seenAt: report.correction!.at, comment }).then(() => undefined)}
            />
          ) : live ? (
            <LiveReport report={report} series={report.series} fresh={fresh?.key === report.key && fresh.step === "live"} />
          ) : (
            <Checks
              beside={beside}
              rows={(report.results ?? []).map((result) => ({ id: result.checkId, name: result.name, result }))}
              report={report}
              humanReview={basics.humanReview}
              // Said before the report answers: it turns live ahead of this call's own answer, and the live screen
              // plays its moment only if it opens knowing the report was activated here.
              terms={terms}
              onActivate={(payWith, code, price, expect, otherCard) => {
                setFresh({ key: report.key, step: "live" });
                return activate({ ...here, key: report.key, payWith, ...(code && { code }), price, expect, locale, card: terms?.card?.last4 ?? null, ...(otherCard && { otherCard }) }).then(
                  (done) => {
                    // The payment is made on Stripe's page, or confirmed at the bank: both come back here.
                    if ("url" in done) {
                      setFresh(null);
                      window.location.assign(done.url);
                    }
                  },
                  (error: unknown) => {
                    setFresh(null);
                    throw error;
                  },
                );
              }}
              onChoose={(choice) => choosePayment({ ...here, key: report.key, ...choice }).then(() => true, (error: unknown) => { said(t("saveFailed"))(error); return false; })}
              onQuote={(code, amount) => quoteCode({ ...here, code, amount }).then(({ off }) => ({ code: code.trim(), off }))}
              onCancelPayment={() => cancelPayment({ ...here, key: report.key }).then(() => undefined)}
              onFix={() => onStep("upload")}
              onDetails={() => onStep("details")}
              onChangeDoi={() => (void changeDoi(true), onStep("doi"))}
              onRequestReview={(comment) => requestReview({ ...here, key: report.key, comment }).then(() => undefined)}
              onAnother={basics.open ? onAnother : undefined}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </AutoHeight>
  );
}

/** True once `at` has passed. A timer wakes the page then, so what waits on a deadline doesn't wait for another change to be drawn again. */
function usePassed(at: number | undefined) {
  const [, wake] = useState(0);
  // The clock is the outside system: one timer per deadline, cleared when the deadline changes or the screen goes.
  useEffect(() => {
    if (at === undefined || at <= Date.now()) return;
    const timer = setTimeout(() => wake((n) => n + 1), at - Date.now() + 50);
    return () => clearTimeout(timer);
  }, [at]);
  return at !== undefined && Date.now() >= at;
}

/**
 * The six steps as one track that fills as the report moves on. Steps already done can be gone back to until the
 * report is live, as the server allows (convex/reports/flow.ts `goTo`), and one taken back from its checks with
 * nothing changed can return to them. A step that can't be opened is locked and faded, and says why.
 */
function StepTrail({ revising, onAgreement, report, preparing, onPrepare, humanReview, paying, onStep }: { revising: boolean; onAgreement?: (() => void) | undefined; report: Report | null; /** The page before the agreement is open. */ preparing: boolean; /** Back to it from the agreement. */ onPrepare: () => void; humanReview: boolean; /** Its payment is going through. */ paying: boolean; /** To a step already done, on to the details already read, or back to the checks it left. */ onStep: (step: BackStep | "checks") => void }) {
  const t = useTranslations("publishReports.flow");
  const called = useIdName();
  const running = report?.step === "details" && !!report.run;
  const place = revising ? 1 : running ? CHECKS_AT : placeOf(report, preparing);
  // As the list files it: one that failed a check and whose author asked for a review waits on that reviewer, here as
  // in its row and in the Checks step's own heading.
  const stage = report?.step === "done" ? listedStage(stageOf(report, humanReview), report.asked) : null;
  const failed = stage === "failed" || stage === "declined";
  const waiting = stage === "review";
  // Why the steps already done stay shut, said on each of them.
  const shut = !report
    ? null
    : !report.mine
      ? t("steps.notYours")
      : running
        ? t("steps.running")
        : paying
          ? t("steps.paying")
          : stage === "live"
            ? t("steps.liveNow")
            : stage === "declined" && report.activatedAt !== undefined
              ? t("steps.closed")
              : null;
  const canGoBack = !!report && !shut;
  // Not from the details: the form keeps an edit a moment before saving it, and its own button returns once nothing is typed.
  const returns = !!report && !shut && report.reopened && report.step !== "done" && report.step !== "details";
  return (
    <Trail
      failed={failed}
      filled={(place + (place === LIVE_AT ? 1 : 0.5)) / STEPS.length}
      steps={STEPS.map((s, i) => {
        const done = i < place || (i === place && place === LIVE_AT);
        const current = i === place && place !== LIVE_AT;
        const agreement = done && s.id === "agreement" && !!onAgreement && !shut;
        const sealed = done && ((s.id === "agreement" && !agreement) || s.id === "prepare") && !!report;
        // A step done that can't be opened, and why: signed for good, or one that could be gone back to (the DOI, the
        // PDF, the details) while something shuts it. Every one of them looks the same, locked and faded, with its
        // reason on it: a lock that only a hover told apart from an open step read as a broken link.
        const blocked = sealed ? t("steps.sealed") : shut && done && i > 1 && i < CHECKS_AT ? shut : null;
        // Every step done before the checks can be gone back to, as each step's Back button goes: the DOI, the PDF and
        // the details. Back at the upload, the details already read are still a step away.
        // Before a report, Prepare is a step back from the agreement.
        const back = !report && s.id === "prepare" && !preparing;
        const clickable = agreement || back || (!revising && returns && i === CHECKS_AT) || (!revising && canGoBack && i > 1 && i < CHECKS_AT && (done || (s.id === "details" && report.step === "upload" && report.pdf?.pages !== undefined && !!report.metadata)));
        return {
          id: s.id,
          label: t(`steps.${s.id}`, { id: called }),
          icon: blocked ? Lock : done ? CircleCheck : current && failed ? CircleX : current && waiting ? ReviewQueueIcon : s.icon,
          done,
          current,
          blocked,
          onClick: clickable ? () => (agreement ? onAgreement() : back ? onPrepare() : onStep(s.id as BackStep | "checks")) : undefined,
        };
      })}
    />
  );
}

/** One step of the track: its sign and name, how far the report is with it, why it is shut, and where pressing it goes. */
export type TrailStep = { id: string; label: string; icon: typeof PenLine; done: boolean; current: boolean; blocked?: string | null; onClick?: (() => void) | undefined };

/** The track itself: every step's sign and name over a bar filled as far as the report has come. */
export function Trail({ steps, filled, failed = false }: { steps: TrailStep[]; /** How much of the bar is filled, 0 to 1. */ filled: number; failed?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="px-4 pb-4 pt-5 sm:px-6">
      <ol className="grid gap-1 max-sm:flex max-sm:justify-between" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map(({ id, label, icon: Icon, done, current, blocked, onClick }) => {
          const body = (
            <>
              <Icon className={cn("size-4 shrink-0", blocked ? "text-muted-foreground" : done ? "text-primary" : current ? (failed ? "text-destructive" : "text-primary") : "text-muted-foreground/60")} />
              {/* On a phone only the current step keeps its name; the others are their icons. */}
              <span className={cn("truncate text-xs font-medium", done || current ? "text-foreground" : "text-muted-foreground", !current && "max-sm:sr-only")}>{label}</span>
            </>
          );
          return (
            <li key={id} className={cn("min-w-0", current && "max-sm:flex-1")}>
              {onClick ? (
                <button type="button" onClick={onClick} className="flex w-full min-w-0 items-center gap-1.5 rounded-md py-1 text-start transition-colors hover:text-primary">
                  {body}
                </button>
              ) : blocked ? (
                <TooltipHint label={blocked}>
                  <div tabIndex={0} className="flex min-w-0 cursor-default items-center gap-1.5 rounded-md py-1 opacity-50">
                    {body}
                  </div>
                </TooltipHint>
              ) : (
                <div aria-current={current ? "step" : undefined} className="flex min-w-0 items-center gap-1.5 py-1">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-inset">
        <motion.div className={cn("h-full rounded-full", failed ? "bg-destructive" : "bg-primary")} initial={false} animate={{ width: `${filled * 100}%` }} transition={reduce ? { duration: 0 } : { duration: 0.5, ease: EASE }} />
      </div>
    </div>
  );
}

export function StepHead({ title, aside, help, children }: { title: string; aside?: ReactNode; /** The "?" beside the title, for a step whose words people may not know. */ help?: HelpKey; children?: ReactNode }) {
  return (
    <div className="mb-5 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-1 text-lg font-semibold tracking-tight">
          {title}
          {help ? <FieldHelp field={help} /> : null}
        </h2>
        {aside}
      </div>
      {children ? <p className="max-w-xl text-sm text-muted-foreground">{children}</p> : null}
    </div>
  );
}

/**
 * The agreement's confirmation as last ticked in this tab, for the agreement as it then read. Its own key: a tick
 * saved under the old one agreed for the signer alone, and must never count for their co-authors.
 */
const TICKS = "publish:agreement-tick";
type Ticks = { version: number; agreed: boolean; licence: string };
function keptTicks(version: number): Ticks | null {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(TICKS) ?? "null") as Ticks | null;
    return kept && kept.version === version && typeof kept.agreed === "boolean" && typeof kept.licence === "string" ? kept : null;
  } catch {
    return null;
  }
}
function keepTicks(ticks: Ticks | null) {
  try {
    if (ticks) window.sessionStorage.setItem(TICKS, JSON.stringify(ticks));
    else window.sessionStorage.removeItem(TICKS);
  } catch {
    // Without the tab's storage the ticks are made again after signing in.
  }
}

/**
 * The workspaces a new report can belong to, and the one it would: the page's, until another of the person's is picked
 * on Prepare or on the agreement. The first page of them, with the page's own, which someone in more than a page of
 * them may be past. One picked and then left, as when a membership is taken away meanwhile, is picked no longer.
 */
export function useOffered(into: Id<"workspaces"> | null, pageWorkspace: Id<"workspaces"> | undefined) {
  const first = useWorkspaces().list?.slice(0, OFFERED);
  const current = useCurrentWorkspace();
  const list = first && current && !first.some((workspace) => workspace.workspaceId === current.workspaceId) ? [...first, current] : first;
  const chosen = into !== null && into !== pageWorkspace ? list?.find((workspace) => workspace.workspaceId === into) : undefined;
  return { list, current, chosen, workspaceId: chosen ? chosen.workspaceId : pageWorkspace };
}

/**
 * The settings and the day of the workspace picked for a new report, read once for Prepare and the agreement both, by
 * the screen that holds them: the agreement opens on what Prepare showed. Read by each, the agreement began its own
 * read as it opened and showed the page's own terms meanwhile, another series' agreement and prices under the name
 * of the workspace picked. `now` is the minute both ask a workspace's day at, kept while the page is open.
 */
export function usePicked(into: Id<"workspaces"> | null, pageWorkspace: Id<"workspaces"> | undefined) {
  const { chosen } = useOffered(into, pageWorkspace);
  const [now] = useState(thisMinute);
  const theirs = useQuery(api.reports.settings.forAuthors, chosen ? { workspaceId: chosen.workspaceId } : "skip");
  const there = useQuery(api.reports.flow.starts, chosen ? { workspaceId: chosen.workspaceId, now } : "skip");
  return { now, theirs, there };
}
type Picked = ReturnType<typeof usePicked>;

/**
 * Why the workspace a new report would belong to can't start one now, for beside the picker. Prepare and the agreement
 * both ask here, so neither lets someone read on and sign only to be refused, and both say the same of the same
 * workspace. Either publishing is switched off there or its new reports are closed (`theirs`, given for a workspace
 * picked: the page says so itself of its own), or its plan has used up its new reports for the day or has none
 * (`day`). Prepare still lets an author continue an existing reservation when the daily limit is reached.
 * `shut` is a few words that never wrap, `blocked` the same as a sentence, `way` where to go about it: the plans, and
 * nowhere for a workspace that is closed, which its admins or Openscholar's open. Null while a report can start.
 */
export function useStartShut({ theirs, day, plans }: { theirs: Basics | null; day: Starts | null; /** The picked workspace's plans page. */ plans: string }): { shut: string; blocked: string; way?: WayOn } | null {
  const t = useTranslations("publishReports.flow");
  // The ticking clock, as the page reads its own workspace: one that opens or closes while the page is up says so.
  const now = useNow();
  const intakeShut = useIntakeShut(theirs ? intakeAt(theirs.intake, theirs.nths, now) : { open: true }, theirs?.intake.timezone);
  const there = !theirs ? null : theirs.open ? intakeShut : t("closedTitle");
  if (there) return { shut: there, blocked: there };
  if (!day || day.perDay === null || day.left !== 0) return null;
  return {
    shut: t(`shut.${day.perDay > 0 ? "used" : day.kind === "personal" ? "ownClosed" : "closed"}`),
    blocked: t(`limit.${day.kind === "personal" ? "personal" : "workspace"}${day.perDay === 0 ? "Closed" : ""}`, { count: day.perDay }),
    way: { label: t("seePlans"), href: plans },
  };
}

/**
 * Prepare, for the workspace the report would belong to. Someone in more than one picks it here first: the series, what
 * each licence costs and whether a line goes in the PDF are that workspace's, and two walkers out of three read their
 * own workspace's prices before publishing for their organization. The agreement opens on the same pick.
 */
function Prepare({ basics: ours, starts: here, workspaceId: pageWorkspace, into, onInto, onStart, picked: { theirs, there } }: { /** What the workspace picked publishes under and what its day holds (`usePicked`). */ picked: Picked; basics: Basics; starts: Starts | null; workspaceId: Id<"workspaces"> | undefined; into: Id<"workspaces"> | null; onInto: (workspaceId: Id<"workspaces">) => void; onStart: () => void }) {
  const { list, chosen, workspaceId } = useOffered(into, pageWorkspace);
  // Until the picked workspace's settings and balance are read, the page's stay up, dimmed.
  const settling = !!chosen && (theirs === undefined || there === undefined);
  const basics = chosen && !settling ? theirs! : ours;
  const starts = chosen && !settling ? there! : here;
  const slug = useWorkspaceSlug();
  const startShut = useStartShut({ theirs: chosen && !settling ? theirs! : null, day: settling || starts?.untouched ? null : starts, plans: workspaceHref(chosen ? chosen.slug : slug, "/pricing") });
  return (
    <Overview
      series={namedOf(basics.series)}
      bylineOff={basics.series.bylineOff}
      doiEdit={basics.series.doiEdit}
      reviewed={basics.humanReview}
      prices={basics.prices}
      identifiers={basics.identifiers}
      balance={starts ? starts.balance : 0}
      settling={settling}
      onStart={onStart}
      signedOut={here === null}
      workspace={here && workspaceId && list && list.length > 1 ? { list, value: workspaceId, onChange: onInto, blocked: startShut ? { why: startShut.shut, way: startShut.way } : null } : null}
    />
  );
}

function AgreementStep({ revision, basics: ours, starts: here, workspaceId: pageWorkspace, into, onInto: setInto, signed, onSigned, onBack, beside, picked: read }: { revision?: Report | undefined; /** What the workspace picked publishes under and what its day holds, as Prepare read them (`usePicked`). */ picked: Picked; /** The place under the cover, on a wide page: the bill goes there. */ beside: HTMLDivElement | null; /** Back to Prepare. */ onBack?: () => void; /** The workspace picked here for the report to belong to, kept by the page, whose cover names its series; null is the page's. */ into: Id<"workspaces"> | null; onInto: (workspaceId: Id<"workspaces">) => void; basics: Basics; /** The page's workspace's day; null signed out. */ starts: Starts | null; workspaceId: Id<"workspaces"> | undefined; /** The report this signing just made, until its screen opens: the step waits for it as it waited for the signing. */ signed: string | null; /** `into` is the workspace it was signed for, when that isn't the page's. */ onSigned: (key: string, into?: WorkspaceRow) => void }) {
  const { user } = useUser();
  const t = useTranslations("publishReports.flow");
  const { problem, say, failed } = useProblem();
  const sign = useMutation(api.reports.flow.sign);
  const locale = useLocale();
  // The workspace the report is to belong to: the page's, until another of the person's is picked here. What the
  // others' days and balances hold is read with the step, so picking one changes the payment at once.
  // The first page of them, with the page's own, which someone in more than a page of them may be past.
  const { list, current, chosen, workspaceId } = useOffered(into, pageWorkspace);
  const slug = useWorkspaceSlug();
  const away = chosen !== undefined;
  // Whose Stripe credit the bill names: the organisation that would pay, or null for the person's own.
  const paying = chosen ?? current;
  const payer = paying?.kind === "organization" ? paying.name : null;
  // Credit a missing card leaves unused: whoever manages the paying workspace's cards saves one on Stripe's page, which
  // comes back here, to the workspace's own Publish page, marked so the card is read again.
  const openPortal = useAction(api.billing.actions.openPortal);
  const appToast = useAppToast();
  const saveCard =
    paying && (paying.kind === "personal" || paying.role === "admin")
      ? () => {
          const back = `${workspaceHref(paying.kind === "organization" ? paying.slug : undefined, "/publish")}?report=new&step=agreement&back=${crypto.randomUUID()}`;
          void openPortal({ ...(paying.kind === "organization" && { workspaceId: paying.workspaceId }), back }).then((url) => window.location.assign(url), appToast.billing.portalFailed);
        }
      : undefined;
  const { now } = read;
  const others = here && pageWorkspace ? (list ?? []).filter((workspace) => workspace.workspaceId !== pageWorkspace).map((workspace) => workspace.workspaceId) : [];
  const asked = others.join(" ");
  const elsewhere = useQueries(useMemo(() => Object.fromEntries(asked.split(" ").filter(Boolean).map((id) => [id, { query: api.reports.flow.starts, args: { workspaceId: id as Id<"workspaces">, now } }])), [asked, now]));
  // Each workspace publishes under its own settings where Openscholar's admins gave it some: its agreement, prices,
  // identifiers and byline rule are read with its day, so the one picked signs what it reads.
  const theirSettings = useQueries(useMemo(() => Object.fromEntries(asked.split(" ").filter(Boolean).map((id) => [id, { query: api.reports.settings.forAuthors, args: { workspaceId: id as Id<"workspaces"> } }])), [asked]));
  // The one picked is already read (`read`): its own read here, begun as the step opens, isn't waited for.
  const there = chosen ? ((elsewhere[chosen.workspaceId] as Starts | Error | undefined) ?? read.there) : undefined;
  const theirs = chosen ? ((theirSettings[chosen.workspaceId] as Basics | Error | undefined) ?? read.theirs) : undefined;
  // Until the picked workspace's day and settings are read, the page's stay up, and nothing in it can be pressed.
  const settling = away && (there === undefined || there instanceof Error || theirs === undefined || theirs instanceof Error);
  const starts = away && !settling ? (there as Starts) : here;
  const basics = away && !settling ? (theirs as Basics) : ours;
  // What is said of the workspace's day (a DOI reserved there, a day used up) waits for that read: until then the
  // day on screen is the page's own, and its reserved DOI is not the picked workspace's to continue.
  const day = settling || revision ? null : starts;
  // Signed for another workspace, the step waits for that workspace's page as it waited for the signing.
  const [leaving, setLeaving] = useState(false);
  const signedFor = (key: string) => {
    if (chosen) setLeaving(true);
    onSigned(key, chosen);
  };
  // Today, kept for as long as the step is open, so the text doesn't change under the reader at midnight.
  const [today] = useState(() => new Date());
  // The name they are known by, until they type another.
  const [typed, setTyped] = useState<string | null>(null);
  const name = typed ?? revision?.signer ?? user?.fullName ?? "";
  const [busy, start] = useTransition();
  // The report this step just signed, which the day then counts as reserved and untouched.
  const [made, setMade] = useState<string | null>(null);
  const { agreement } = basics;
  const { bylineOff, publisher } = basics.series;
  // A revision always opens on its signed licence. A new report starts on this author’s recent choice here.
  const [pick, setPick] = useState<LicencePick>(revision?.licence ?? starts?.lastLicence ?? DEFAULT_LICENCE);
  // A signature belongs to the draft the author opened, even if another tab updates it.
  const [opened] = useState(() => revision && { key: revision.key, updatedAt: revision.updatedAt });
  // Who gets its PDF, as the licence allows: anyone, unless the author picks otherwise.
  const [access, setAccess] = useState<FileAccess | null>(revision?.fileAccess ?? null);
  // A promotion code, quoted here and kept with the report when it is signed, for what a card pays to activate it.
  const [quoted, setQuoted] = useState<(Quote & { for?: Id<"workspaces"> }) | null>(null);
  // A code is quoted for one workspace's customer, so it counts only for the workspace it was asked for: with another
  // picked it is asked again, and an answer that comes back after the pick is not the new workspace's either.
  const voucher: Quote | null = revision ? revision.voucher ?? null : quoted && quoted.for === workspaceId ? { code: quoted.code, off: quoted.off } : null;
  const [linkedCode] = useLinkedCode();
  const [typedCode, setTypedCode] = useState(() => linkedCode ?? "");
  const quoteCode = useAction(api.reports.activation.quoteCode);
  // How the report is to be paid: from the balance while it holds something, unless the author picks the card. Kept
  // with the report when it is signed, and open to change until it is activated. A link's code starts on the card,
  // which the code lowers and the balance never does; the balance is still one click away.
  const [picked, setPicked] = useState<PayWith | null>(() => (linkedCode ? "card" : null));
  const payWith: PayWith = starts?.balance === 0 ? "card" : (revision?.payWith ?? picked ?? "balance");
  // Where the report's permanent copy is kept (#1237): Openscholar's Zenodo account, or the author's own. Kept in
  // the address, so it is still picked after connecting Zenodo in the page itself.
  const [archivePicked, setArchive] = useQueryState("archive", parseAsStringLiteral(["openscholar", "own"] as const).withDefault("openscholar"));
  // The identifiers it gets (plans/identifier-services): the series' own and those picked here, kept in the address
  // with the archive. Each that costs more is a line of the bill.
  const ids = basics.identifiers;
  const [pickedIds, setPickedIds] = useQueryState("ids", PICKED_IDS);
  const picks = picksOf(ids, pickedIds);
  // An own Zenodo account keeps a copy under the report's Crossref DOI (#1237): offered only while it gets one.
  const crossrefChosen = routeOf(ids, picks, false).crossref;
  // Their own account is held back for now (MORE_REPORT_CHOICES): every report's copy goes to Openscholar's.
  const archive = crossrefChosen && MORE_REPORT_CHOICES ? archivePicked : "openscholar";
  const zenodo = useZenodoAccount();
  const connectZenodo = useConnectZenodo();
  const [connecting, setConnecting] = useState(false);
  // Zenodo's mark, in the archive choice and its "?", is fetched with the step.
  preloadZenodoMark();
  // Their own account picked, with none connected (or one Zenodo stopped accepting): it can't be signed until it is.
  const zenodoNeeded = !revision && archive === "own" && (!zenodo || zenodo.broken);
  const choosing = choosesLicence(agreement.text);
  // An own licence counts once it is named, has its address, and says whether it lets anyone share the report.
  const licence: Licence | null = !choosing ? DEFAULT_LICENCE : pick === ANOTHER ? null : typeof pick === "string" ? pick : pick.open === undefined ? null : ownLicence(pick.name, pick.url, pick.open);
  // The licence as far as it is picked: the price, the file's choices, the bill and the agreement all read it.
  // "Another licence" with none chosen yet is priced and offered files as another licence is, until one is.
  const named: Licence = choosing ? pickedLicence(pick === ANOTHER ? { name: "", url: "" } : pick) : DEFAULT_LICENCE;
  // The bill names an own licence not yet named as such, never "…".
  const billed = pick === ANOTHER && choosing ? t("licence.other") : typeof pick !== "string" && choosing && !pick.name.trim() ? t("licence.own") : licenceName(named);
  // What is picked costs, in dollars and by part, as the server prices it once it is signed (`costLines`): the
  // licence, and what each identifier picked adds, a line of the bill each.
  const route = revision?.registration ?? routeOf(ids, picks, archive === "own");
  const lines = costLines({ licence: named, registration: route }, { prices: basics.prices, identifiers: ids });
  // What signing reserves, as the texts call it: a DOCiD where the identifiers picked give no DOI.
  const called = identifierName(route);
  const licencePrice = lines.licence;
  const extras = lines.addOns.map((line) => ({ label: SERVICES[line.id].name, price: line.price }));
  const priceNow = licencePrice + extras.reduce((sum, line) => sum + line.price, 0);
  const sum = starts ? payment({ price: priceNow, balance: starts.balance, payWith, off: voucher?.off ?? 0, credit: starts.credit, cardSaved: starts.cardSaved }) : null;
  const bought = sum?.bought ?? 0;
  const costless = nothingCosts({ prices: basics.prices, identifiers: ids });
  // What is wrong with the code, under the whole payment row, while its field is there.
  const [codeWrong, setCodeWrong] = useState<string | null>(null);
  const codeMessageId = useId();
  const codeMessage = bought > 0 ? codeWrong : null;
  // One tick agrees for the signer and any co-authors, as the agreement has one author sign for all: the authors
  // aren't known until the PDF is read, so a tick only some signers needed let reports with several go unconfirmed.
  // It is for the agreement as it read when it was made. One changed since, while the page was open, is read and
  // ticked again before it can be signed.
  // Kept with the tab until the report is signed: someone who ticks it signed out, then signs up, finds it as they
  // left it and not cleared without a word. The step is drawn only in the browser, once the page has its data.
  const signingLicence = JSON.stringify({ licence, route, workspaceId });
  const [ticks, setTicks] = useState(() => (!revision && keptTicks(agreement.version)) || { version: agreement.version, agreed: false, licence: signingLicence });
  const changed = ticks.version !== agreement.version && ticks.agreed;
  const agreed = ticks.version === agreement.version && ticks.licence === signingLicence && ticks.agreed;
  const tick = (now: boolean) => {
    const next = { version: agreement.version, agreed: now, licence: signingLicence };
    setTicks(next);
    if (!revision) keepTicks(next);
  };
  // The workspace can't start a report now: closed, or its plan's day used up, as Prepare says of it too.
  const startShut = useStartShut({ theirs: away && !settling ? (theirs as Basics) : null, day, plans: workspaceHref(away ? chosen?.slug : slug, "/pricing") });
  // A workspace whose Stripe account is in another currency can't pay a card's part in dollars: it is said before
  // signing, where the workspace is picked, so nobody signs for a report it can't make live. The way on there is an
  // email to us about its Stripe account.
  const foreign = starts?.currency && (sum?.bought ?? 0) > 0 ? starts.currency : null;
  const shut = startShut?.shut ?? (foreign ? t("shut.currency", { currency: foreign }) : null);
  const blocked = startShut?.blocked ?? (foreign ? t("payment.currency", { currency: foreign }) : null);
  const way: WayOn | undefined = startShut ? startShut.way : { label: t("emailUs"), href: SUPPORT_MAIL };
  // A form: what is missing or wrong is said at its field once Sign was pressed, and Sign takes the person to the
  // first of them (components/reports/form.tsx). Each is worked out from the form as it stands, so a field put right
  // says nothing more.
  const form = useId();
  const { tried, go } = useStepForm();
  const fields = { ...licenceFields(`${form}-licence`), until: `${form}-until`, archive: `${form}-archive`, identifiers: `${form}-identifiers`, signer: `${form}-signer`, agree: `${form}-agree`, blocked: `${form}-blocked` };
  const own = choosing && typeof pick !== "string" ? pick : null;
  const ownWrong = own ? ownLicenceProblems(own.name, own.url) : {};
  const untilWrong = embargoProblem(fileAccessOf(named, access));
  const wrong = {
    which: choosing && pick === ANOTHER ? t("licence.whichMissing") : undefined,
    name: ownWrong.name && t(`licence.ownName_${ownWrong.name}`, { max: LICENCE_NAME_MAX }),
    url: ownWrong.url && t(`licence.ownUrl_${ownWrong.url}`),
    open: own && own.open === undefined ? t("licence.ownOpenMissing") : undefined,
    until: untilWrong ? fields.until : undefined,
    archive: zenodoNeeded,
    identifiers: !revision && showsIdentifiers(ids) && !!pickProblem(ids, picks),
    signer: !name.trim() ? t("signedByMissing") : undefined,
    agree: !agreed ? t("agreeMissing") : undefined,
    blocked: !!blocked,
  };
  const firstWrong = ([["which", fields.which], ["name", fields.name], ["url", fields.url], ["open", fields.open], ["until", fields.until], ["archive", fields.archive], ["identifiers", fields.identifiers], ["blocked", fields.blocked], ["signer", fields.signer], ["agree", fields.agree]] as const).filter(([key]) => wrong[key]).map(([, field]) => field);
  const shown: Partial<typeof wrong> = tried ? wrong : {};
  return (
    <div className="flex flex-1 flex-col">
      <StepHead title={t("agreementTitle", { series: namedOf(basics.series) })} help="agreement" aside={<StatusChip tone="neutral">{t("version", { version: agreement.version })}</StatusChip>}>
        {revision ? t("signAgainIntro", { key: revision.key }) : t("agreementIntro", { id: called })}
        {/* Said before it is read: the agreement's text is the same for everyone, whatever language the page is in. */}
        {locale.startsWith("en") ? null : ` ${t("agreementInEnglish")}`}
      </StepHead>
      {/* Whose the report will be, for someone in more than one workspace, asked first: the workspace picked decides
          the series, what each licence costs, the identifiers on offer and the agreement, so everything under it is
          that workspace's. Someone with one workspace has nothing to pick and is shown none of it. */}
      {!revision && here && workspaceId && list && list.length > 1 ? (
        <section className="mb-7" inert={busy || !!signed || leaving || undefined}>
          <WorkspaceChoice heading={SECTION} workspaces={list} value={workspaceId} onChange={setInto} blocked={shut ? { why: shut, way } : null} free={priceNow === 0} />
        </section>
      ) : null}
      {/* Then three things in turn, each under its own name: the licence, how it is paid, and the agreement to sign.
          What the first two come to is a bill beside them, under the cover, so the steps themselves stay short. */}
      {choosing ? (
        <section className="mb-7">
          {/* Its "?" names who is sent the licence, by the route picked below. */}
          <RegistrarsProvider value={route}>
            <LicenceChoice id={`${form}-licence`} value={pick} onChange={(next) => { setPick(next); tick(false); }} disabled={busy || !!signed} prices={basics.prices} errors={{ which: shown.which, name: shown.name || undefined, url: shown.url || undefined, open: shown.open }} />
          </RegistrarsProvider>
        </section>
      ) : null}
      <section className="mb-7">
        <FileAccessChoice licence={named} registers={route} value={access} onChange={setAccess} disabled={busy || !!signed} dateId={fields.until} />
      </section>
      {/* Where the permanent copy goes, said before the agreement that promises one: a copy kept under its Crossref DOI,
          so only while it gets one. */}
      {!revision && crossrefChosen && MORE_REPORT_CHOICES ? (
      <section className="mb-7" inert={busy || !!signed || leaving || undefined}>
        <ArchiveChoice
          value={archive}
          onChange={(chosen) => void setArchive(chosen === "openscholar" ? null : chosen)}
          account={zenodo ?? null}
          connecting={connecting}
          connectId={fields.archive}
          invalid={!!shown.archive}
          onConnect={() => {
            // A window of its own, so everything picked on this step stays as it is while Zenodo is connected.
            setConnecting(true);
            void connectZenodo(window.location.pathname + window.location.search, { window: true })
              .catch((error: unknown) => say(error instanceof Error ? error.message : String(error)))
              .finally(() => setConnecting(false));
          }}
        />
      </section>
      ) : null}
      {/* Which identifiers it gets, where the series offers a choice, charges for one, or registers a DOCiD. */}
      {!revision && showsIdentifiers(ids) ? (
        <section className="mb-7" inert={busy || !!signed || leaving || undefined}>
          <IdentifierChoice ids={ids} picked={picks} onChange={(next) => void setPickedIds(next)} id={fields.identifiers} invalid={!!shown.identifiers} bylineOff={bylineOff} costless={costless} />
        </section>
      ) : null}
      {/* For the workspace that would pay: signed out, the licences show their prices and no more. A pick that costs
          nothing has no way of paying, no code and no bill. One with a price keeps them all, even where a code or the
          balance covers that price. The section opens and closes as the pick starts or stops costing, with the space
          under it inside it. */}
      <AutoHeight>
      {!revision && starts && workspaceId && priceNow > 0 ? (
        <section className="pb-7" inert={busy || !!signed || leaving || settling || undefined}>
          {/* With nothing in the balance a card pays: no choice to show, so the section is the voucher's, its field open. */}
          <h3 className={SECTION}>{t(starts.balance === 0 ? "payment.voucher" : "payment.title")}</h3>
          <div className={PAY_ROW}>
            {starts.balance === 0 ? null : <PayWithSwitch funds={starts} payWith={payWith} onPayWith={(next) => { setPicked(next); setCodeWrong(null); }} />}
            {/* A code lowers what the card pays: with nothing for a card to pay, its field is put away. A code applied
                is kept, and is back when a card pays again. */}
            {/* Another workspace's balance changes how wide the way to pay is: the field slides to its new place. */}
            <motion.div layout="position" transition={{ duration: 0.3, ease: EASE }} className="min-w-0 flex-1 basis-64 sm:max-w-sm">
              <AutoHeight>
                {bought > 0 ? (
                  <div className={cn("py-1", starts.balance !== 0 && "px-3")}>
                    <PromoCode message={codeMessage} messageId={codeMessageId} onWrong={setCodeWrong} linked={linkedCode && workspaceId ? { code: linkedCode, key: `${workspaceId}:${bought}` } : null} fixed={starts.balance === 0} applied={voucher} onApply={setQuoted} onQuote={(code) => quoteCode({ workspaceId, code, amount: bought }).then(({ off }) => ({ code: code.trim(), off, for: workspaceId }))} typed={typedCode} onTyped={setTypedCode} />
                  </div>
                ) : null}
              </AutoHeight>
            </motion.div>
          </div>
          <CodeMessage id={codeMessageId} message={codeMessage} />
          {/* The bill: under the cover on a wide page, here on a narrow one, where the cover is under the steps. */}
          <Bill boxed className="mt-4 @3xl:hidden" licence={billed} price={licencePrice} extras={extras} funds={starts} owner={payer} payWith={payWith} code={voucher} note={t("payment.later")} onSaveCard={saveCard} />
        </section>
      ) : null}
      </AutoHeight>
      {revision && starts && priceNow > 0 ? <Bill boxed className="mb-5 @3xl:hidden" licence={billed} price={licencePrice} extras={extras} funds={starts} owner={payer} payWith={payWith} code={voucher} note={t("payment.later")} /> : null}
      {starts && workspaceId && beside ? createPortal(<AutoHeight>{priceNow > 0 ? <Bill className="mt-5 hidden border-t border-border-subtle pt-4 @3xl:block" licence={billed} price={licencePrice} extras={extras} funds={starts} owner={payer} payWith={payWith} code={voucher} note={t("payment.later")} onSaveCard={saveCard} /> : null}</AutoHeight>, beside) : null}
      <h3 className={SECTION}>{t("payment.sign")}</h3>
      {/* In the page, not a box of its own: scrolling down to sign caught in it, and people looked for the signature inside. */}
      <div lang="en" dir="ltr" className="rounded-2xl border border-border-subtle bg-inset/40 px-5" style={{ paddingBlock: EDGE_FADE }}>
        {/* The agreement leaves out its fee section where nothing is paid, and names the services picked: it takes its new height as a slide. */}
        <AutoHeight>
          <MarkdownContent content={fillAgreement(agreement.text, { bylineOff, feeOff: priceNow === 0, series: basics.series.name, publisher, name, date: today, byline: bylineOf(basics.series, (revision && printedOf(revision)?.url) || pendingAddress(ids, picks), named), licence: named, services: chosenOf(route), ownArchive: revision ? revision.archiveIn !== "openscholar" : archive === "own" })} className="text-sm sm:text-sm [&_h1]:mb-3 [&_h1]:text-lg [&_h1]:leading-snug [&_h2]:text-base" />
        </AutoHeight>
      </div>
      <div className="mt-5 grid gap-4 sm:max-w-md">
        <div>
          <label htmlFor={fields.signer} className="mb-1.5 block text-xs font-medium text-muted-foreground">{t("signedBy")}</label>
          <Input id={fields.signer} value={name} maxLength={SIGNER_NAME_MAX} onChange={(e) => setTyped(e.target.value)} autoComplete="name" aria-invalid={shown.signer ? true : undefined} aria-describedby={shown.signer ? `${fields.signer}-error` : undefined} />
          {shown.signer ? <FieldMessage id={`${fields.signer}-error`}>{shown.signer}</FieldMessage> : null}
        </div>
        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <Checkbox id={fields.agree} checked={agreed} onCheckedChange={(v) => tick(v === true)} className="mt-0.5" aria-invalid={shown.agree ? true : undefined} aria-describedby={shown.agree ? `${fields.agree}-error` : undefined} />
            <span className="text-pretty">{t("agree")}</span>
          </label>
          {shown.agree ? <FieldMessage id={`${fields.agree}-error`} className="ps-[1.625rem]">{shown.agree}</FieldMessage> : null}
        </div>
      </div>
      {/* Notices run the step's full width, as every other step's do: only the form's fields keep a narrow column. */}
      {/* Not while signing, nor for the report signed here: the day reads it as reserved the moment it is, before the page moves on to it. */}
      {day?.untouched && day.untouched !== signed && day.untouched !== made && !busy ? (
        // Continuing opens the original reservation without signing or changing it.
        <p role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-inset px-4 py-3 text-sm">
          <span className="min-w-0 flex-1 basis-56">
            {t.rich("untouched", { id: day.untouchedId ?? called, key: day.untouched, mono: (chunks) => <span className="font-mono">{chunks}</span> })}
          </span>
          <Button size="sm" variant="outline" disabled={leaving} onClick={() => signedFor(day.untouched!)}>
            {t("continueWith")} <ArrowUpRight />
          </Button>
        </p>
      ) : null}
      {changed ? (
        <p role="status" className="mt-4 flex items-start gap-2 text-sm text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 ink-warning" />
          {t("agreementChanged")}
        </p>
      ) : null}
      <Problem className="pt-4">{problem}</Problem>
      {/* What keeps the workspace from starting a report (its day used, its Stripe account's currency): not a field's,
          said above the way on, with what to do about it. Sign takes the person here. */}
      {blocked ? (
        <div id={fields.blocked} tabIndex={-1} role="status" className={cn("mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border bg-inset px-4 py-3 text-sm outline-none", shown.blocked ? "border-destructive" : "border-transparent")}>
          <p className="min-w-0 flex-1 basis-56">{blocked}</p>
          {way ? <WayOnButton way={way} /> : null}
        </div>
      ) : null}
      <StepNav
        onBack={onBack}
        next={
          <NextButton
            busy={busy || !!signed || !!made || leaving}
            disabled={busy || !!signed || leaving || settling || !workspaceId}
            onClick={() =>
              go(firstWrong, () => start(async () => {
                say(null);
                try {
                  // Bind the signature to the report and terms displayed. A stale tab cannot sign over a newer draft.
                  const key = await sign({ workspaceId: workspaceId!, name, onBehalfOfAll: true, version: agreement.version, licence: licence!, fileAccess: fileAccessOf(licence!, access), ...(opened ? { revise: opened } : { newAfter: day?.untouched ?? null, archive, payWith, services: picks, ...(voucher && { voucher }) }) });
                  setMade(key);
                  // Signed, the tick has done its work: the next report's agreement starts unticked.
                  keepTicks(null);
                  signedFor(key);
                } catch (error) {
                  failed(t("signFailed"))(error);
                }
              }))
            }
          >
            {revision ? t("signAgain") : day?.untouched ? t("signNew") : t("sign")}
          </NextButton>
        }
      />
    </div>
  );
}

/**
 * The DOI, and nothing else: its mark, then the DOI itself set large and arriving letter by letter, with one sweep of
 * light across it. Plays only right after signing; opened any other way it is already settled.
 */
function DoiStep({ report, fresh, onNext, landings }: { report: Report; fresh: boolean; onNext: () => void; /** The places the report's series allows its DOI to lead. */ landings: Basics["landing"] }) {
  // A report signed where no byline is asked for has no line to make and no choice of who adds it.
  const { bylineOff } = report;
  // The choice made here, or the one a PDF already attached was uploaded with.
  const [chosen, setBy] = useBylineBy();
  const by = chosen ?? report.pdf?.bylineBy ?? null;
  const reduce = useReducedMotion();
  const t = useTranslations("publishReports.flow");
  // Where the DOI leads, picked here where the DOI is first shown: kept as it is picked, a moment after the last change,
  // as the report's until its details are read, then as theirs (convex/reports/flow.ts `chooseLanding`).
  const tLead = useTranslations("publishReports.lead");
  const chooseLanding = useMutation(api.reports.flow.chooseLanding);
  // Once the details are read they hold it, and none there is the report's page: the pick kept on the report is only
  // for before then.
  const [landing, setLanding] = useState(report.metadata ? report.metadata.landing : report.landing);
  const keeping = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null);
  const keepNow = () => {
    if (!keeping.current) return;
    clearTimeout(keeping.current.timer);
    keeping.current.send();
    keeping.current = null;
  };
  const pickLanding = (next: NonNullable<typeof landing>) => {
    setLanding(next);
    if (keeping.current) clearTimeout(keeping.current.timer);
    const send = () => {
      if (workspaceId) void chooseLanding({ workspaceId, key: report.key, landing: next }).catch((error: unknown) => void toast.error(getErrorMessage(error, t("saveFailed"))));
    };
    keeping.current = { send, timer: setTimeout(() => ((keeping.current = null), send()), 400) };
  };
  // The page closing or reloading: a pick still waiting to be kept is sent first, as the details form does.
  useEffect(() => {
    const leave = () => {
      if (!keeping.current) return;
      clearTimeout(keeping.current.timer);
      keeping.current.send();
      keeping.current = null;
    };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);
  // Next, pressed with the line's choice not made, says so at the choice and goes there.
  const choice = useId();
  const { tried, go } = useStepForm();
  // The identifier the report prints (plans/identifier-services): its DOI, or its DOCiD, which DOCiD may still be minting.
  // A DOI numbered on from Crossref is reserved a moment after signing (`doiWaits`).
  const numbering = report.doiWaits;
  const printed = numbering ? null : printedOf(report);
  const shown = printed?.value ?? "";
  const minting = useId();
  const mintAgain = useMutation(api.reports.flow.mintAgain);
  const workspaceId = useWorkspace();
  // What its series lets its author change of its DOI (convex/reports/ownDoi.ts), and the DOI it was reserved where they chose another.
  const edit = printed?.kind === "DOI" ? report.doiEdit : "none";
  const ownDoi = report.reservedDoi;
  const [editing, setEditing] = useChangingDoi();
  const changeDoi = useAction(api.reports.ownDoi.change);
  const [reverting, startReverting] = useTransition();
  // Going back is refused like a typed DOI when doi.org has the reserved one registered since, or doesn't answer: said under the DOI.
  const refusal = useDoiRefusal();
  const [backRefused, setBackRefused] = useState<ReactNode>(null);
  const revert = () =>
    startReverting(async () => {
      if (!workspaceId) return;
      setBackRefused(null);
      const refused = await changeDoi({ workspaceId, key: report.key, rest: null }).catch((error: unknown) => (setBackRefused(getErrorMessage(error, t("doiChangeFailed"))), null));
      if (refused) setBackRefused(refusal(refused));
    });
  // A DOI typed and not used is the editor's to say: Next goes there and the editor says so, as for a byline not chosen.
  const editor = useId();
  const [nudged, setNudged] = useState(0);
  const next = () => {
    // A place picked a moment ago is kept before the step moves on.
    keepNow();
    if (edit !== "none" && editing) setNudged((n) => n + 1);
    go([!printed && minting, edit !== "none" && editing && editor, !bylineOff && !by && bylineField(choice)], onNext);
  };
  const play = fresh && !reduce;
  const rise = (delay: number) => (play ? { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.4, ease: EASE } } : {});
  // A narrow screen breaks the identifier only after a "/" or a ".", never inside a name or a number.
  const parts = breakPoints(shown);
  const startOf = (group: number) => parts.slice(0, group).reduce((at, part) => at + part.length, 0);
  const LETTERS_AT = 0.55;
  const LETTER = 0.03;
  return (
    <div className="flex flex-1 flex-col">
    {/* The DOI itself, centred and held to a readable width; what to do with it runs the page's full width below. With no
        byline asked for, nothing does, and the DOI takes the page down to Next. */}
    <div className={cn("flex flex-col items-center pb-2 pt-3 text-center", bylineOff && "flex-1 justify-center")}>
      <div className="relative size-20">
        {play ? <motion.span aria-hidden className="absolute inset-0 rounded-[1.75rem] border-2 border-primary" initial={{ opacity: 0.6, scale: 1 }} animate={{ opacity: 0, scale: 1.6 }} transition={{ delay: 0.3, duration: 0.7, ease: "easeOut" }} /> : null}
        <motion.span
          className="relative flex size-20 items-center justify-center rounded-[1.75rem] bg-primary text-primary-foreground shadow-[0_10px_30px_-10px_var(--primary)]"
          initial={play ? { scale: 0.5, opacity: 0, rotate: -12 } : false}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 16 }}
        >
          <Hash className="size-9" />
        </motion.span>
      </div>
      <motion.h2
        // Just reserved, the signing screen it replaced took the focus with it: the heading takes it, as each step's does,
        // so a keyboard carries on from here and a screen reader says the DOI is reserved.
        ref={(heading) => {
          if (!heading || !fresh || (document.activeElement && document.activeElement !== document.body)) return;
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        }}
        className="mt-5 flex items-center gap-1 text-2xl font-semibold tracking-tight"
        {...rise(0.3)}
      >
        {t(numbering ? "doiReserving" : ownDoi ? "doiOwnTitle" : printed?.kind === "DOI" ? "doiReserved" : "docidReserved")}
        <FieldHelp field={ownDoi ? "ownDoi" : "doi"} />
      </motion.h2>
      <motion.p className="mt-1.5 max-w-md text-sm text-muted-foreground" {...rise(0.4)}>
        {t(numbering ? "doiReservingBody" : ownDoi ? "doiOwnBody" : printed?.kind === "DOI" ? "doiReservedBody" : "docidReservedBody")}
      </motion.p>
      <motion.div className="relative mt-7 w-full max-w-2xl overflow-hidden rounded-2xl border border-primary/20 bg-primary/[0.06] px-5 py-6" {...rise(0.45)}>
        {/* A DOCiD minted at signing arrives a moment later: until then, and if DOCiD refused, the box says so in its place. */}
        {printed ? null : (
          <div id={minting} tabIndex={-1} className="flex flex-col items-center gap-3 outline-none">
            {(numbering?.refused ?? report.mintRefused) ? (
              <>
                <p className={cn("max-w-md text-sm text-pretty", tried ? "text-destructive" : "text-muted-foreground")}>{numbering ? t("doiRefused", { said: numbering.refused! }) : t("docidRefused", { said: report.mintRefused! })}</p>
                <Button size="sm" variant="outline" onClick={() => workspaceId && void mintAgain({ workspaceId, key: report.key })}>
                  {t(numbering ? "doiAgain" : "docidAgain")}
                </Button>
              </>
            ) : (
              <p className={cn("flex items-center gap-2 text-sm", tried ? "text-destructive" : "text-muted-foreground")}>
                <Spinner className="size-4" />
                {t(numbering ? "doiNumbering" : "docidMinting")}
              </p>
            )}
          </div>
        )}
        <AutoHeight>
        {edit !== "none" && editing ? (
          <DoiEditor id={editor} nudged={nudged} reportKey={report.key} doi={shown} reserved={ownDoi ?? shown} edit={edit} onDone={() => void setEditing(null)} />
        ) : (
        <>
        <p className="sr-only">{shown}</p>
        <p aria-hidden dir="ltr" className="flex flex-wrap justify-center font-mono text-xl font-semibold tracking-tight sm:text-[1.625rem]">
          {parts.map((part, group) => (
            // A piece kept whole only while it fits a phone's box (about 20 of these letters): a longer one, as a suffix
            // with no dots can be, breaks where it must rather than run out of the box.
            <span key={group} className={part.length <= 20 ? "whitespace-nowrap" : undefined}>
              {[...part].map((letter, i) => (
                <motion.span key={i} className="inline-block" initial={play ? { opacity: 0, y: 14, filter: "blur(6px)" } : false} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ delay: LETTERS_AT + (startOf(group) + i) * LETTER, duration: 0.35, ease: EASE }}>
                  {letter}
                </motion.span>
              ))}
            </span>
          ))}
        </p>
        {/* The reserved DOI it replaces, struck through under it. */}
        {ownDoi ? (
          <p dir="ltr" className="mt-1.5 text-center font-mono text-sm text-muted-foreground [overflow-wrap:break-word]">
            <span className="sr-only">{t("doiReplaces", { reserved: ownDoi })}</span>
            <s aria-hidden className="decoration-muted-foreground/60">{breakable(ownDoi)}</s>
          </p>
        ) : null}
        {play ? (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/70 to-transparent dark:via-white/15"
            initial={{ x: "-130%" }}
            animate={{ x: "430%" }}
            transition={{ delay: LETTERS_AT + shown.length * LETTER + 0.1, duration: 0.9, ease: "easeInOut" }}
          />
        ) : null}
        {/* Nothing is reserved until its number is, or DOCiD has minted it. */}
        {printed ? (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {ownDoi ? (
              <StatusChip tone="neutral" icon={FileText}>
                {t("doiChanged")}
              </StatusChip>
            ) : (
              <StatusChip tone="neutral" icon={Hash}>
                {t(printed.kind === "DOCiD" ? "reservedDocid" : report.registration.crossref ? "reservedCrossref" : "reservedZenodo")}
              </StatusChip>
            )}
            {/* Change it, or go back to the one reserved. */}
            {edit !== "none" ? (
              <Button size="sm" variant="outline" className="h-7 rounded-full" onClick={() => (setBackRefused(null), void setEditing(true))}>
                <Pencil /> {t("changeDoi")}
              </Button>
            ) : null}
            {/* Going back stays open whatever the series allows now (convex/reports/flow.ts `doiBackOf`). */}
            {report.doiBack ? (
              <Button size="sm" variant="outline" className="h-7 rounded-full" disabled={reverting} onClick={revert}>
                {reverting ? <Spinner className="size-4" /> : <RotateCcw />} {t("reservedAgain")}
              </Button>
            ) : null}
          </div>
        ) : null}
        {backRefused && ownDoi ? (
          <p className="mx-auto mt-3 max-w-md text-sm text-pretty text-destructive" aria-live="polite">
            {backRefused}
          </p>
        ) : null}
        </>
        )}
        </AutoHeight>
      </motion.div>
    </div>
      {/* Where the DOI leads, chosen where the DOI is first shown, so the box under the place picked can give it to copy.
          Without an address yet the report's page can stay, and the place changes later. */}
      {offersLanding({ landings, crossref: report.registration.crossref, doi: report.doi }, landing) ? (
        <motion.div className="mt-8 border-t border-border-subtle pt-6" {...rise(LETTERS_AT + shown.length * LETTER)}>
          <StepHead title={tLead("title")} help="doiLeads">{tLead(landings.page ? "doiStepIntro" : "doiStepIntroNeeded")}</StepHead>
          <LandingSection value={landing} options={{ landings, crossref: report.registration.crossref, doi: report.doi }} id={`${choice}-landing`} invalid={false} onChange={pickLanding} />
        </motion.div>
      ) : null}
      {/* What the DOI is for, said where the author first meets it: the line their PDF needs, before they make it. Laid
          out as the upload's page is, which comes next. */}
      {bylineOff ? (
        <StepNav next={<NextButton onClick={next}>{t("nextUpload")}</NextButton>} />
      ) : (
        <motion.div className="mt-8 flex flex-1 flex-col border-t border-border-subtle pt-6" {...rise(LETTERS_AT + shown.length * LETTER)}>
          <StepHead title={t("bylineFirst")} help="byline">{t("bylineFirstBody")}</StepHead>
          <BylineChoice id={choice} byline={report.byline} by={by} error={tried && !by ? t("bylineBy.choose") : null} onPick={(picked) => void setBy(picked)} />
          <StepNav next={<NextButton onClick={next}>{t("nextUpload")}</NextButton>} />
        </motion.div>
      )}
    </div>
  );
}

/**
 * The DOI typed over the one reserved, in the DOI's own box (convex/reports/ownDoi.ts). Only the part the series lets
 * the author change is a field: the end after the namespace, or all after the prefix. Use checks it is free, here and on
 * doi.org, before the report takes it, and says why at the field when it isn't.
 */
export function DoiEditor({ id, nudged, reportKey, doi, reserved, edit, onDone, check }: { /** Answers whether the DOI typed can be the report's, in place of the server: null when it can, and the report then has it. */ check?: (rest: string, doi: string) => Promise<DoiRefusal | null>; /** Next goes here while a typed DOI isn't used (`useStepForm`), and counts each time it did. */ id: string; nudged: number; reportKey: string; doi: string; reserved: string; edit: "number" | "suffix"; onDone: () => void }) {
  const t = useTranslations("publishReports.flow");
  const workspaceId = useWorkspace();
  const change = useAction(api.reports.ownDoi.change);
  const fixed = fixedOfDoi(reserved, edit);
  const [typed, setTyped] = useState(doi.startsWith(fixed) ? doi.slice(fixed.length) : reserved.slice(fixed.length));
  const [problem, setProblem] = useState<ReactNode>(null);
  const [checking, setChecking] = useState(false);
  const said = useDoiRefusal();
  // Next pressed while it is open: said here, in place of what was said before.
  const [seen, setSeen] = useState(nudged);
  if (seen !== nudged) {
    setSeen(nudged);
    setProblem(t("doiUseFirst"));
  }
  const use = async () => {
    // What is typed wrong is said at once; the rest is the server's to say.
    const asked = typedDoi(reserved, edit, typed);
    if ("problem" in asked) return setProblem(said(asked));
    if (asked.doi === doi || (!workspaceId && !check)) return onDone();
    setChecking(true);
    setProblem(null);
    try {
      const refused = check ? await check(typed, asked.doi) : await change({ workspaceId: workspaceId!, key: reportKey, rest: typed });
      if (refused) setProblem(said(refused));
      else onDone();
    } catch (error) {
      setProblem(getErrorMessage(error, t("doiChangeFailed")));
    } finally {
      setChecking(false);
    }
  };
  return (
    <form
      className="flex flex-col items-center gap-3"
      onSubmit={(event) => (event.preventDefault(), void use())}
      onKeyDown={(event) => event.key === "Escape" && !checking && (event.stopPropagation(), onDone())}
    >
      <label dir="ltr" className="flex max-w-full flex-wrap items-baseline justify-center font-mono text-xl font-semibold tracking-tight sm:text-[1.625rem]">
        <span className="whitespace-nowrap text-muted-foreground">{fixed}</span>
        <span className="sr-only">{t(edit === "number" ? "doiEnd" : "doiSuffix")}</span>
        <input
          id={id}
          autoFocus
          value={typed}
          maxLength={DOI_MAX}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          readOnly={checking}
          placeholder={edit === "number" ? "1234" : "namespace.1234"}
          aria-invalid={!!problem}
          onChange={(event) => (setTyped(event.target.value), setProblem(null))}
          className={cn(
            "field-sizing-content min-w-[8ch] max-w-full rounded-lg border border-dashed placeholder:text-muted-foreground/50 bg-background px-1.5 text-foreground outline-none transition-colors focus-visible:border-solid focus-visible:ring-[3px]",
            problem ? "border-destructive focus-visible:ring-destructive/20" : "border-primary/60 focus-visible:border-primary focus-visible:ring-primary/20",
          )}
        />
      </label>
      <AutoHeight className="w-full">
        {/* Two lines kept for what is said, so a refusal shorter or longer than the hint doesn't move the page. */}
        <p className={cn("mx-auto min-h-[2lh] max-w-md text-sm text-pretty", problem ? "text-destructive" : "text-muted-foreground")} aria-live="polite">
          {problem ?? t("changeDoiBody", { prefix: fixed.replace(/[/.]$/, "") })}
        </p>
      </AutoHeight>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="submit" size="sm" disabled={checking}>
          {checking ? <Spinner className="size-4" /> : null} {t(checking ? "checkingDoi" : "useDoi")}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={checking} onClick={onDone}>
          {t("cancelDoi")}
        </Button>
      </div>
    </form>
  );
}

/** Why a DOI wasn't taken, in words, at the field or under the DOI it would have replaced. */
function useDoiRefusal() {
  const t = useTranslations("publishReports.flow");
  return (refused: DoiRefusal): ReactNode => {
    switch (refused.problem) {
      case "empty":
        return t("doiEmpty");
      case "number":
        return t("doiNumberBad");
      case "suffix":
        return t.rich("doiSuffixBad", { signs: () => <DoiSigns /> });
      case "long":
        return t("doiLong", { max: DOI_MAX });
      case "key":
        return t("doiKey");
      case "held":
        return refused.key ? t("doiHeld", { key: refused.key }) : t("doiHeldElsewhere");
      case "unchecked":
        return t("doiUnchecked");
      case "changed":
        return t("doiPolicyChanged");
      case "registered":
        return refused.url
          ? t.rich("doiTaken", {
              url: hostOf(refused.url),
              link: (chunks) => (
                <a href={refused.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 [overflow-wrap:anywhere]">
                  {chunks}
                </a>
              ),
            })
          : t("doiTakenNoUrl");
    }
  };
}

/** The site an address is on, which a refusal names in place of the whole address. */
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** The signs a DOI may hold besides letters and digits (lib/reports/settings.ts `typedDoi`), each set apart to be read. */
function DoiSigns() {
  return (
    <span dir="ltr" className="inline-flex flex-wrap gap-1 align-middle">
      {["-", ".", "_", ";", "(", ")", "/", ":"].map((sign) => (
        <kbd key={sign} className="rounded border border-current/25 px-1 font-mono text-xs leading-4">
          {sign}
        </kbd>
      ))}
    </span>
  );
}

/** Why a typed DOI wasn't taken: as typed (lib/reports/settings.ts `typedDoi`), or as the server found (convex/reports/ownDoi.ts). */
export type DoiRefusal = { problem: DoiProblem } | NonNullable<FunctionReturnType<typeof api.reports.ownDoi.change>>;

/** The line a report's PDF carries on its cover, to copy. Its DOI is one long word: it breaks anywhere, so on a phone it wraps inside the box and the copy button stays in reach. */
function BylineBox({ byline, className }: { byline: string; className?: string }) {
  const t = useTranslations("publishReports.flow");
  const tToast = useTranslations("toast");
  return (
    <div className={cn("flex items-start gap-2 rounded-xl border border-border-subtle bg-inset px-3.5 py-3", className)}>
      <span className="min-w-0 flex-1 text-sm [overflow-wrap:break-word]">{breakable(byline)}</span>
      <TooltipHint label={t("copyByline")}>
        <Button type="button" variant="ghost" size="icon-xs" aria-label={t("copyByline")} className="-me-1 text-muted-foreground" onClick={() => void copyText(byline, { copied: t("bylineCopied"), failed: tToast("couldntCopy"), select: tToast("copyFailedDescription") })}>
          <Copy />
        </Button>
      </TooltipHint>
    </div>
  );
}

/** Back and on, at the foot of a step: back to the step before, and on to the next one where it is open. */
// Held in the page's address from the DOI's page to the upload, where it is saved with the PDF.
const useBylineBy = () => useQueryState("byline", PLACE.byline);
// The DOI step opens with its DOI being changed, as Checks' Change the DOI asks.
const useChangingDoi = () => useQueryState("changeDoi", parseAsBoolean.withDefault(false));

/**
 * The line, and the choice of who adds it. Neither is chosen for the author: the DOI's page and the upload's both
 * wait for one, so nobody uploads a PDF before knowing the line has to be in it.
 */
/** The ids a step takes the person to when the line's choice is missing: its first option. */
const bylineField = (id: string) => `${id}-self`;

export function BylineChoice({ id, byline, by, onPick, error, disabled = false }: { /** From `useId`, so the step can take the person here (`bylineField`). */ id: string; byline: string; by: BylineBy | null; onPick: (by: BylineBy) => void; /** What is wrong, once Next was pressed. */ error?: string | null; disabled?: boolean }) {
  const t = useTranslations("publishReports.flow.bylineBy");
  return (
    <div className="mb-5">
      <BylineBox byline={byline} />
      <RadioGroup aria-label={t("label")} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} value={by ?? ""} disabled={disabled} onValueChange={(picked) => onPick(picked as BylineBy)} className="mt-3 gap-3 sm:grid-cols-2">
        {([["self", PenLine], ["added", FileCheck2]] as const).map(([value, Icon]) => (
          <label key={value} htmlFor={`${id}-${value}`} className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors", disabled ? "opacity-60" : "cursor-pointer", by === value ? "border-primary bg-primary/[0.06]" : cn(error ? "border-destructive" : "border-border", !disabled && "hover:border-foreground/25 hover:bg-muted/50"))}>
            <RadioGroupItem id={`${id}-${value}`} value={value} aria-invalid={error ? true : undefined} className="mt-0.5" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-medium">
                {t(`${value}.title`)}
                <Icon className="ms-auto size-4 shrink-0 text-muted-foreground" />
              </span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{t(`${value}.body`)}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {error ? <FieldMessage id={`${id}-error`}>{error}</FieldMessage> : null}
    </div>
  );
}


/**
 * What publishing a report costs and who puts it live, in a sentence or two, said before anything is signed so it is no
 * surprise at the last step. Each kind of licence that costs something, with its price: the licence's own and what the
 * identifiers every report gets add to it (`added`). One that costs nothing isn't priced, and with none that does
 * nothing is said of paying. One price for every licence is said once, never as the same amount under each kind.
 */
export function useCostWords() {
  const t = useTranslations("publishReports.flow.overview");
  const money = useMoney();
  return ({ prices, added, spendable, payer }: { prices: Prices; /** What the identifiers every report gets add to each price, in US dollars. */ added: number; /** The balance has something to pay with. */ spendable: boolean; /** The workspace the report would belong to, for someone in more than one. */ payer?: Pick<WorkspaceRow, "kind" | "role" | "name"> | undefined }) => {
    const priced = OFFERED_TIERS.filter((tier) => prices[tier] + added > 0);
    const same = priced.length === OFFERED_TIERS.length && priced.every((tier) => prices[tier] === prices[priced[0]!]);
    const costs = same ? [t("activate.every", { price: money(prices[priced[0]!] + added) })] : priced.map((tier) => t(`activate.${tier}`, { price: money(prices[tier] + added) }));
    const activation = costs.length ? t(`activate.${spendable ? "paid" : "paidByCard"}`, { prices: t("activate.list", { count: costs.length, a: costs[0] ?? "", b: costs[1] ?? "", c: costs[2] ?? "" }) }) : t("activate.free");
    // A member of the organization picked doesn't do the last step: its admins activate, since a published DOI can't be
    // undone. Said here, before anything is signed: a member learned it only once their checks had passed.
    return { free: !costs.length, words: payer?.kind === "organization" && payer.role !== "admin" ? `${t("activate.byAdmin", { organization: payer.name })} ${activation}` : activation };
  };
}

/** What publishing a report takes, before anything is signed: the steps, and what the author brings to them. */
function Overview({ series, bylineOff, doiEdit, reviewed, prices, identifiers, balance, onStart, workspace, settling, signedOut }: { /** Start then signs the visitor in, and brings them back to the agreement. */ signedOut: boolean; /** The workspaces to pick the report's from, for someone in more than one. */ workspace: { list: WorkspaceRow[]; value: Id<"workspaces">; onChange: (workspaceId: Id<"workspaces">) => void; /** Why the one picked can't start a report now, and where to go about it. */ blocked: { why: string; way?: WayOn | undefined } | null } | null; /** The picked workspace's settings are still being read: the steps wait, dimmed. */ settling: boolean; /** What its identifiers add to every licence's price: said with it, so the step never calls a report free that the next one bills. */ identifiers: Identifiers; series: string; /** No byline is asked for: the PDF goes up as it is, and no check looks for a line in it. */ bylineOff: boolean; /** What of its DOI the series lets an author change (convex/reports/ownDoi.ts): with anything, a DOI already printed on the PDF can be used. */ doiEdit: DoiEdit; /** What a report costs under each kind of licence, in US dollars, said here so it is no surprise at the last step. */ prices: Prices; /** What the workspace's publication balance holds, which pays for the last step before a card does; null for no limit, 0 signed out. */ balance: number | null; /** A reviewer approves each report before it can go live, which takes longer than the steps do. */ reviewed: boolean; onStart: () => void }) {
  const t = useTranslations("publishReports.flow.overview");
  const flow = useTranslations("publishReports.flow");
  const { redirectToSignIn } = useClerk();
  // Signed out, Start signs the visitor in and brings them back on the new report's agreement, after signing up too: an
  // address that names no report opens the list for someone who has reports already.
  const signIn = () => {
    const back = new URL(window.location.href);
    back.searchParams.set("report", "new");
    back.searchParams.set("step", "agreement");
    const agreement = back.pathname + back.search;
    void redirectToSignIn({ signInForceRedirectUrl: agreement, signUpForceRedirectUrl: agreement });
  };
  // A DOI already printed on the PDF can be used where the series lets its author change the one reserved, which only a
  // Crossref DOI can be: said before signing, since the DOI is reserved the moment they sign.
  const bodyOf = (id: "agreement" | "doi" | "pdf" | "details" | "checks") => (bylineOff && id === "pdf" ? t("pdf.bodyAsIs") : bylineOff && id === "checks" ? t("checks.bodyAsIs") : id === "doi" && doiEdit !== "none" && route.crossref ? t("doi.bodyPrinted") : t(`${id}.body`, { id: called }));
  /** The balance has something to pay the last step with. */
  const spendable = balance !== 0;
  const route = routeOf(identifiers, firstPick(identifiers), false);
  const added = routeAddOns(identifiers, route);
  // What its texts call the identifier a report gets here: a DOCiD where the workspace gives no DOI.
  const called = identifierName(route);
  const picked = workspace?.list.find((listed) => listed.workspaceId === workspace.value);
  const cost = useCostWords()({ prices, added, spendable, payer: picked });
  const items = [
    { id: "agreement", icon: PenLine },
    { id: "doi", icon: Hash },
    { id: "pdf", icon: FileUp },
    { id: "details", icon: FileText },
    { id: "checks", icon: ShieldCheck },
    { id: "activate", icon: spendable || cost.free ? BadgeCheck : CreditCard },
  ] as const;
  const activating = cost.words;
  return (
    <div className="flex flex-1 flex-col">
      <StepHead title={t("title", { series })}>{reviewed ? `${t("introReviewed")} ${flow("reviewTakes")}` : t("intro")}</StepHead>
      {workspace ? (
        <section className="mb-6">
          {/* Its "?" speaks of what pays unless nothing here can cost anything: an identifier an author may add counts,
              though this screen prices only what every report gets. */}
          <WorkspaceChoice heading={SECTION} workspaces={workspace.list} value={workspace.value} onChange={workspace.onChange} blocked={workspace.blocked} free={nothingCosts({ prices, identifiers })} />
        </section>
      ) : null}
      {/* Another workspace's steps can read a line longer or shorter: the list takes its new height as a slide. */}
      <AutoHeight>
      <ol className={cn("relative space-y-1 transition-opacity", settling && "opacity-60")} aria-busy={settling || undefined}>
        {items.map(({ id, icon: Icon }, at) => (
          <li key={id} className="relative flex items-start gap-4 py-2">
            {/* One line through the icons, the steps as one road: from each icon to the next, so it ends at the last
                icon however many lines that step's words take. */}
            {at < items.length - 1 ? <span aria-hidden className="absolute -bottom-3 start-[1.1875rem] top-2 w-px bg-border" /> : null}
            <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-primary">
              <Icon className="size-4" />
            </span>
            <span className="min-w-0 pt-1">
              <span className="block text-sm font-medium">{t(`${id}.title`, { id: called })}</span>
              <span className="block text-sm text-muted-foreground">{id === "activate" ? activating : bodyOf(id)}</span>
            </span>
          </li>
        ))}
      </ol>
      </AutoHeight>
      {/* It waits for the picked workspace's settings, as the steps above do: pressed while they were being read, it
          opened the agreement on the page's own terms. */}
      <StepNav next={<NextButton disabled={settling} onClick={signedOut ? signIn : onStart}>{signedOut ? flow("signIn") : t("start")}</NextButton>} />
    </div>
  );
}

/**
 * Said over details kept from the PDF this one replaced: they may be the wrong file's, and the author can have them
 * read from this PDF instead, which replaces them.
 */
export function KeptNotice({ onReadAgain }: { onReadAgain: () => Promise<null> }) {
  const t = useTranslations("publishReports.flow");
  const [reading, read] = useTransition();
  // Asked first: the details shown go, with whatever was typed into them.
  const [asking, setAsking] = useState(false);
  const { problem, say, failed } = useProblem();
  return (
    <div className="mb-5">
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl bg-inset px-4 py-3 text-sm">
      <p className="flex min-w-0 flex-1 basis-72 items-start gap-2.5">
        <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0">{t("keptDetails")}</span>
      </p>
      <Button size="sm" variant="outline" className="relative ms-auto" disabled={reading} onClick={() => setAsking(true)}>
        <Working busy={reading}>
          <span className="flex items-center gap-2">
            <RotateCcw /> {t("readAgain")}
          </span>
        </Working>
      </Button>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("readAgainTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("readAgainBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("readAgainKeep")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => (say(null), read(() => onReadAgain().then(() => {}, failed(t("readAgainFailed")))))}>{t("readAgain")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    <Problem className="ps-1 pt-2">{problem}</Problem>
    </div>
  );
}

/** What a PDF's reading fell short of, said where the author fills in what it left. */
export function PdfNotice({ trouble, lineAdded, onUpload }: { trouble: NonNullable<Report["pdf"]>["trouble"]; /** Openscholar added the byline's page, so a scan has the line all the same. */ lineAdded: boolean; onUpload: () => void }) {
  const t = useTranslations("publishReports.flow");
  if (trouble !== "textless" && trouble !== "unread") return null;
  return (
    <div role="status" className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl bg-inset px-4 py-3 text-sm">
      <p className="flex min-w-0 flex-1 basis-72 items-start gap-2.5">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 ink-warning" />
        <span className="min-w-0">
          {t(trouble === "textless" ? (lineAdded ? "textlessAdded" : "textless") : "unreadPdf")}
        </span>
      </p>
      {trouble === "textless" ? (
        <Button size="sm" variant="outline" className="ms-auto" onClick={onUpload}>
          <FileUp /> {t("uploadAnother")}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Sets `--fill` on a screen: the height that brings the page's foot to the window's, so the screen reaches the bottom of
 * the window and the page doesn't scroll for empty space. Read from the layout (offsets), not the screen, so a screen
 * still rising in is measured where it will stand; again when the window is resized. What lies below it is the grid it
 * stands in (the one the cover sets `--cover-height` on) and its page: their bottom padding, borders and margins, and
 * anything laid out after them, such as a footer.
 */
export function fillsWindow(element: HTMLDivElement | null) {
  const grid = element?.closest<HTMLElement>(".grid");
  if (!element || !grid) return;
  const fit = () => {
    let top = 0;
    for (let at: HTMLElement | null = element; at; at = at.offsetParent as HTMLElement | null) top += at.offsetTop;
    let below = 0;
    for (let at: HTMLElement | null = grid; at && at !== document.body; at = at.parentElement) {
      const style = getComputedStyle(at);
      below += Number.parseFloat(style.paddingBottom) + Number.parseFloat(style.borderBottomWidth) + Number.parseFloat(style.marginBottom);
      // Only what takes room on the page: a banner or toast fixed over it, say the cookie notice, takes none.
      for (let next = at.nextElementSibling; next; next = next.nextElementSibling)
        if (next instanceof HTMLElement && !["fixed", "absolute"].includes(getComputedStyle(next).position)) below += next.offsetHeight;
    }
    element.style.setProperty("--fill", `${Math.max(0, window.innerHeight - top - below)}px`);
  };
  fit();
  addEventListener("resize", fit);
  return () => removeEventListener("resize", fit);
}

function UploadStep({ report, workspaceId, onAttached, onBack, onNext }: { report: Report; workspaceId: Id<"workspaces">; /** The PDF is the report's: from here the report itself says where it stands. */ onAttached: () => void; /** Back to the DOI. */ onBack: () => void; /** On to the details already read from this PDF, when there are some. */ onNext?: () => void }) {
  const t = useTranslations("publishReports.flow");
  const bytes = useBytes();
  const startUpload = useMutation(api.reports.flow.startUpload);
  const attachPdf = useMutation(api.reports.flow.attachPdf);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  // The file on its way up. Once it's the report's, the report itself says it is being read.
  const [sending, setSending] = useState<File | null>(null);
  const addByline = useMutation(api.reports.flow.addByline);
  // The choice made on the way here, or the one the PDF already attached was uploaded with. Without the byline asked
  // for, the PDF goes up as it is: the author's own, with nothing to add.
  const { bylineOff } = report;
  const [chosen, setBy] = useBylineBy();
  const by = bylineOff ? "self" : (chosen ?? report.pdf?.bylineBy ?? null);
  // Next or the drop area, pressed with something missing, says what at its field and goes there: the line's choice
  // first, then the PDF.
  const choice = useId();
  const drop = useId();
  const { tried, go } = useStepForm();
  const here = { workspaceId, key: report.key };
  // A PDF already here without the line gets its page as soon as its author asks for it, by the choice or the notice.
  // What went wrong with the last file or choice, said under the drop area until the next one.
  const { problem, say, failed } = useProblem();
  const pick = (picked: BylineBy) => {
    say(null);
    void setBy(picked);
    if (picked === "added" && report.pdf?.lacksByline && report.pdf.bylineBy !== "added") void addByline(here).catch(failed(t("bylineBy.addFailed")));
  };
  const upload = useUpload();
  // Straight to R2 (lib/files/upload.ts), once the report has said it takes a PDF now.
  const put = (file: Blob, purpose: "report-pdf" | "report-cover", name: string) => upload(file, purpose, { name });
  // A PDF is being read from the moment it's the report's until its pages are known. A reading that has gone on too
  // long is given up on here, so the PDF can be sent again. One already read, as when the author comes back to
  // replace it, is neither.
  const unread = !sending && !!report.pdf && !report.pdf.trouble && report.pdf.pages === undefined;
  const stuck = usePassed(unread ? report.pdf!.at + STUCK_MS : undefined);
  const reading = unread && !stuck;
  const busy = !!sending || reading;
  const send = async (picked: File | undefined) => {
    if (!picked || busy || !by) return;
    say(null);
    if (!/\.pdf$/i.test(picked.name)) return say(t("notPdf", { name: picked.name }));
    if (picked.size === 0) return say(t("emptyFile"));
    if (picked.size > REPORT_PDF_BYTES) return say(t("tooBig", { max: REPORT_PDF_MB }));
    setSending(picked);
    // Whether the file got as far as Openscholar: a failure says which half went wrong.
    let arrived = false;
    try {
      // The PDF goes up while its first page is drawn here: a cover that can't be drawn leaves the title page.
      await startUpload(here);
      const [file, cover] = await Promise.all([
        put(new Blob([picked], { type: "application/pdf" }), "report-pdf", picked.name),
        drawCover(picked).then(async (drawn) => (drawn ? { id: await put(new Blob([drawn.picture], { type: "image/jpeg" }), "report-cover", `${report.key}-page-1.jpg`), shape: drawn.shape } : undefined)).catch(() => undefined),
      ]);
      arrived = true;
      const refused = await attachPdf({ ...here, file, name: picked.name, bylineBy: by, ...(cover && { cover: cover.id, coverShape: cover.shape }) });
      if (refused) return say(refused);
      onAttached();
    } catch (error) {
      // A browser's own words for a request that never left ("Load failed") tell an author nothing: the file wasn't
      // kept, and the connection is what to look at.
      if (error instanceof TypeError) say(t("offline"));
      else failed(t(arrived ? "uploadFailed" : "notSent"))(error);
    } finally {
      setSending(null);
      if (input.current) input.current.value = "";
    }
  };
  return (
    // The drop area takes the height the step has to spare (`Screens`), so Back and Next sit at its foot.
    <div className="flex flex-1 flex-col">
      {/* With the line added for them, the PDF needn't carry it: said so, as people read "must carry" and went to edit theirs. */}
      {bylineOff ? (
        <StepHead title={t("uploadPdf")}>{t("uploadIntroAsIs")}</StepHead>
      ) : (
        <>
          <StepHead title={t("uploadPdf")} help="byline">{t(by === "added" ? "uploadIntroAdded" : "uploadIntro")}</StepHead>
          <BylineChoice id={choice} byline={report.byline} by={by} disabled={busy} error={tried && !by ? t("bylineBy.choose") : null} onPick={pick} />
        </>
      )}
      <button
        id={drop}
        type="button"
        aria-describedby={tried && by && !onNext && !busy ? `${drop}-error` : undefined}
        onClick={() => go([!by && bylineField(choice)], () => input.current?.click())}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files[0];
          go([!by && bylineField(choice)], () => void send(file));
        }}
        disabled={busy}
        className={cn("flex min-h-44 w-full flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed text-center transition-colors", tried && by && !onNext && !busy ? "border-destructive" : !by ? "border-border" : over ? "border-primary bg-primary/5" : "border-border hover:border-primary/60 hover:bg-muted/50")}
      >
        {sending ? (
          <>
            <Spinner className="size-6 text-primary" />
            <span className="max-w-full truncate px-6 text-sm font-medium">{t("uploading", { name: sending.name })}</span>
            <span className="text-xs text-muted-foreground">{bytes(sending.size)}</span>
          </>
        ) : reading ? (
          <>
            <AiIcon working className="size-6 text-primary" />
            <span className="text-sm font-medium">{t("reading")}</span>
            <span className="text-xs text-muted-foreground">{t("readingHint")}</span>
          </>
        ) : (
          <>
            <FileUp className="size-6 text-primary" />
            <span className="text-sm font-medium">{t(by ? "drop" : "bylineBy.chooseFirst")}</span>
            <span className="text-xs text-muted-foreground">{t("dropHint", { max: REPORT_PDF_MB })}</span>
          </>
        )}
      </button>
      <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void send(e.target.files?.[0])} />
      {tried && by && !onNext && !busy ? <FieldMessage id={`${drop}-error`}>{t("uploadFirst")}</FieldMessage> : null}
      <Problem className="ps-1 pt-3">{problem}</Problem>
      {report.pdf?.trouble === "unopened" && !busy ? (
        <p role="alert" className="mt-3 flex items-start gap-2 ps-1 text-sm text-destructive">
          <CircleX className="mt-0.5 size-4 shrink-0" />
          {t("unopenedPdf", { name: report.pdf.name })}
        </p>
      ) : report.pdf?.lacksByline && !busy && !bylineOff ? (
        // Said here, where the PDF is replaced, not after the checks: the line is shown above, with its copy button,
        // and so is the way out for an author who can't edit their PDF. A page that couldn't be added says why.
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 ps-1 text-sm text-destructive">
          <p className="flex min-w-0 flex-1 basis-72 items-start gap-2">
            <CircleX className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{report.pdf.mismatch ? t("bylineMismatch", report.pdf.mismatch) : t(report.pdf.bylineBy !== "added" ? "lacksByline" : report.pdf.bylineTrouble === "protected" ? "bylineBy.failedProtected" : report.pdf.bylineTrouble === "damaged" ? "bylineBy.failedDamaged" : "bylineBy.failed", { name: report.pdf.name })}</span>
          </p>
          {report.pdf.bylineBy === "added" ? null : (
            <Button
              size="sm"
              variant="outline"
              className="ms-auto text-foreground"
              onClick={() => pick("added")}
            >
              <FileCheck2 /> {t("bylineBy.added.title")}
            </Button>
          )}
        </div>
      ) : stuck ? (
        <p role="alert" className="mt-3 flex items-start gap-2 ps-1 text-sm text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 ink-warning" />
          {t("stuck", { name: report.pdf!.name })}
        </p>
      ) : report.pdf && !busy ? (
        <p className="mt-3 flex items-center gap-2 ps-1 text-xs text-muted-foreground">
          <FileText className="size-3.5" />
          {t("replaces", { name: report.pdf.name })}
        </p>
      ) : null}
      {/* Always both: Back waits while the PDF goes up; Next goes on once its details are read, and says what is missing before. */}
      <StepNav
        onBack={onBack}
        backDisabled={busy}
        next={
          <NextButton busy={busy} onClick={() => go([!by && bylineField(choice), !onNext && drop], () => onNext?.())}>
            {t("nextDetails")}
          </NextButton>
        }
      />
    </div>
  );
}

/**
 * One check: running, then its answer. A check that finds something or doesn't says what; a scored one shows its score
 * against its line, the failing side tinted. What arrives after the row is drawn fades in and opens its place.
 */
/** What Already published said when it found nothing, before it searched Openscholar Reports too: said as it was. */
const BEFORE_OWN_REPORTS = "Not in OpenAlex, Openscholar's index or our communities.";

export function CheckRow({ name, result, advice = true, overruled = false }: { name: string; result?: CheckResult; /** Whether to say what the author can do about a failed check: only where they still can. */ advice?: boolean; /** A reviewer approved the report over this check's answer. */ overruled?: boolean }) {
  const reduce = useReducedMotion();
  const t = useTranslations("publishReports.flow");
  /** What a check says, in the page's language when it's one of the fixed things a check says. */
  const inWords = (words: string | undefined) => {
    // A result saved before Openscholar Reports itself was searched (2026-11-12) says what was searched then.
    if (words === BEFORE_OWN_REPORTS) return t("check.said.notPublishedElsewhere");
    const sure = sameStudySure(words);
    if (sure !== undefined) return t("check.said.sameStudy", { percent: format.number(sure / 100, { style: "percent" }) });
    const key = (Object.keys(CHECK_SAID) as Array<keyof typeof CHECK_SAID>).find((said) => CHECK_SAID[said] === words) ?? (words === undefined ? undefined : CHECK_SAID_BEFORE[words]);
    return key ? t(`check.said.${key}`) : words;
  };
  /** Where it was found, said whole for the places that aren't a community's or series' name: languages join "in" to what follows. */
  const foundIn = (where: string) => {
    const key = (Object.keys(CHECK_WHERE) as Array<keyof typeof CHECK_WHERE>).find((said) => CHECK_WHERE[said] === where);
    return key ? t(`check.foundAt.${key}`) : t("check.foundIn", { where });
  };
  const checkWords = useCheckWords();
  const shownName = checkWords.name(name);
  const format = useFormatter();
  const tone = result ? (result.pass ? "success" : result.blocking ? "danger" : "warning") : null;
  const asked = result?.confidence !== undefined && result.threshold !== undefined;
  const sure = Math.round((result?.confidence ?? 0) * 100);
  const need = Math.round((result?.threshold ?? 0) * 100);
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.2 } };
  return (
    <li className="@container/check px-4 py-3.5">
      {/* A phone at large text leaves the name a column of 0 to 60px beside the mark and the chip, one letter a line. Under
          12rem (150% text or more; 13.75rem at normal text on a 320px phone) the chip joins the mark and the name takes the
          whole line under them. */}
      <div className="flex items-center gap-3 max-sm:@max-[12rem]/check:flex-wrap max-sm:@max-[12rem]/check:gap-y-1.5">
        <span className="relative flex size-5 shrink-0 items-center justify-center">
          <AnimatePresence initial={false} mode="popLayout">
            {result ? (
              <motion.span key="done" initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={reduce ? { duration: 0.15 } : { type: "spring", stiffness: 500, damping: 26 }}>
                {result.pass ? <CircleCheck className="size-5 ink-success" /> : result.blocking ? <CircleX className="size-5 text-destructive" /> : <TriangleAlert className="size-5 ink-warning" />}
              </motion.span>
            ) : (
              <motion.span key="running" {...fade}>
                <Spinner className="size-4 text-primary" />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        <span className="min-w-0 flex-1 max-sm:@max-[12rem]/check:order-last max-sm:@max-[12rem]/check:basis-full">
          {/* A check's name wraps rather than being cut: "Rights match the license" lost its last word on a 360px phone. */}
          <span className="block break-words text-sm font-medium">{shownName}</span>
        </span>
        {/* The chip's place is held while the check runs, so the row doesn't shift when it lands: its width beside the name, its height on the line above it. */}
        <span className="flex min-w-[4.75rem] justify-end max-sm:@max-[12rem]/check:ms-auto max-sm:@max-[12rem]/check:min-h-[1.5625rem] max-sm:@max-[12rem]/check:min-w-0">
          <AnimatePresence initial={false}>
            {result && tone ? (
              <motion.span key="chip" {...fade}>
                <StatusChip tone={overruled ? "neutral" : tone}>{t(`check.${overruled ? "overruled" : result.pass ? "passed" : result.errored ? "errored" : result.blocking ? "failed" : "flagged"}`)}</StatusChip>
              </motion.span>
            ) : null}
          </AnimatePresence>
        </span>
      </div>
      <AutoHeight>
        <AnimatePresence initial={false}>
          {result ? (
            <motion.div key="body" {...fade}>
              {/* A question's answer: how sure the model is of yes, which passes, against the line it has to clear, the side
                  short of it tinted. An author never reads the question, so the words say "passes", not "yes". */}
              {asked ? (
                <div className="ms-8 mt-2.5 flex items-center gap-3">
                  <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-inset">
                    <span aria-hidden className={cn("absolute inset-y-0 start-0", result.blocking ? "bg-destructive/15" : "bg-warning/20")} style={{ width: `${need}%` }} />
                    <motion.div className={cn("absolute inset-y-0 start-0 rounded-full", result.pass ? "bg-success" : result.blocking ? "bg-destructive" : "bg-warning")} initial={{ width: "0%" }} animate={{ width: `${Math.max(sure, 2)}%` }} transition={reduce ? { duration: 0 } : { duration: 0.5, ease: EASE }} />
                    <span aria-hidden className="absolute inset-y-0 w-0.5 bg-foreground/50" style={{ insetInlineStart: `${need}%` }} />
                  </div>
                  {/* What the number is, on hover or focus: walkers read 99% as progress or a grade. */}
                  <TooltipHint label={t(result.answer === "unclear" ? "check.unclearWhy" : "check.sureWhy", { need: format.number(need / 100, { style: "percent" }) })}>
                    <span tabIndex={0} className="min-w-16 shrink-0 cursor-help rounded-sm text-end text-xs tabular-nums outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">
                      <span className="font-medium text-foreground/80">{result.answer === "unclear" ? t("check.unclear") : t("check.sure", { percent: format.number(sure / 100, { style: "percent" }) })}</span>
                    </span>
                  </TooltipHint>
                </div>
              ) : result.evidence ? null : (
                <p className="ms-8 mt-1.5 text-xs/5 text-muted-foreground">{inWords(result.detail)}</p>
              )}
              {asked && result.detail ? <p className="ms-8 mt-1.5 text-xs/5 text-muted-foreground">{inWords(result.detail)}</p> : null}
              {result.evidence ? (
                <a href={result.evidence.url} target="_blank" rel="noopener noreferrer" className="ms-8 mt-2 flex min-w-0 items-center gap-1.5 text-xs/5 text-muted-foreground underline-offset-4 hover:text-primary hover:underline">
                  <span className="shrink-0">{result.evidence.where ? foundIn(result.evidence.where) : t("check.foundAs")}</span>
                  <span className="truncate font-medium text-foreground/80">{result.evidence.title}</span>
                  <ArrowUpRight className="size-3 shrink-0" />
                </a>
              ) : null}
              {result.mismatch || result.reasoning ? <p className="ms-8 mt-2 text-xs/5 text-muted-foreground">{result.mismatch ? t("bylineMismatch", result.mismatch) : inWords(result.reasoning)}</p> : null}
              {!result.pass && result.fix && advice ? (
                <p className="ms-8 mt-2 flex items-start gap-2 rounded-xl bg-inset px-3 py-2 text-xs/5">
                  <RotateCcw className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  <span className="min-w-0 break-words">{checkWords.fix(result.fix)}</span>
                </p>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </AutoHeight>
    </li>
  );
}

/** The checks, running or answered, under a head that says where the report stands, and what to do next. */
export function Checks({ beside = null, rows, report, humanReview, terms, onActivate, onChoose, onQuote, onCancelPayment, onFix, onDetails, onBack, onChangeDoi, onRequestReview, onAnother }: { /** Back, where the step before the checks isn't the details; it is `onDetails` otherwise. */ onBack?: () => void; /** To the DOI step with its DOI being changed, when the one its author chose was registered elsewhere since. */ onChangeDoi?: () => void; /** The place under the cover, on a wide page: the bill stays there until the report is live. */ beside?: HTMLDivElement | null; rows: Array<{ id: string; name: string; result?: CheckResult }>; /** None while the checks run. */ report: Report | null; humanReview: boolean; /** What the report costs and what pays for it; null where there is nothing to activate. */ terms?: Terms | null; /** Activates it, paid as chosen, with the code applied to a card's part, and the price and what is due as they were shown, in US dollars. */ onActivate?: (payWith: PayWith, code: string | undefined, price: number, expect: number, /** Paid this once on Stripe's page, with a card other than the saved one. */ otherCard?: boolean) => Promise<void>; /** Keeps with the report what pays, or the code applied (null takes it off). Whether it was kept. */ onChoose?: (choice: { payWith?: PayWith; voucher?: Quote | null }) => Promise<boolean>; /** The share a code takes off `amount` dollars a card would buy. */ onQuote?: (code: string, amount: number) => Promise<Quote>; /** Gives up a payment still to be made. */ onCancelPayment?: () => Promise<void>; onFix?: () => void; onDetails?: () => void; onRequestReview?: (comment: string) => Promise<void>; onAnother?: () => void }) {
  const [asking, setAsking] = useAsking();
  const t = useTranslations("publishReports.flow");
  const called = useIdName();
  const dollars = useDollars();
  const answered = rows.filter((r) => r.result).length;
  const stage = report ? stageOf(report, humanReview) : null;
  /** A report a reviewer declined before it ever went live: its author changes it and runs the checks again. */
  const reopens = stage === "declined" && !!report && !report.withdrawn && report.activatedAt === undefined;
  const [pressed, start] = useTransition();
  // Activating here, or being put live by a reviewer's approval with nothing to pay (activation.ts `activateApproved`).
  const activating = pressed || !!report?.publishing;
  // Only the workspace's admins activate (#1261). The report costs its licence's price. What pays is the person's to
  // choose until it is live: the workspace's publication balance, which pays what it can and leaves a card the rest, or
  // a card alone. A code lowers what the card pays. Nothing due activates at once; a charge is confirmed in a dialog
  // first, and with no saved card it is paid on Stripe's page.
  const organization = terms?.organization ?? null;
  const admin = terms?.admin ?? true;
  const card = terms?.card ?? null;
  const pending = terms?.pending ?? null;
  // A payment going through, started here or in another tab: the report can't change until it ends (flow.ts `goTo`).
  const chargeOver = usePassed(terms?.paying?.until ?? undefined);
  const charging = !!terms?.paying && !chargeOver;
  /** In US dollars. */
  const price = terms?.price ?? 0;
  const bill = billOf({ price, addOns: terms?.addOns ?? [] });
  const [paying, setPaying] = useState(false);
  // Stripe's portal, where the workspace's cards are added, removed and made the default: the person's own, or the organisation's.
  const openPortal = useAction(api.billing.actions.openPortal);
  const workspaceId = useWorkspace();
  // It comes back to this report, not to Plan and credits.
  const appToast = useAppToast();
  // The card is read again as the dialog opens: one changed in Stripe's portal a moment ago shows, and is the one charged.
  const refreshMine = useAction(api.billing.accounts.refreshMine);
  const askToPay = () => {
    void refreshMine(organization && workspaceId ? { workspaceId } : {}).catch(() => {});
    setPaying(true);
  };
  // It comes back marked as back from Stripe (`back`), so the page reads the card again: one saved there counts at once.
  const manageBilling = () => {
    const here = new URL(window.location.href);
    here.searchParams.set("back", crypto.randomUUID());
    void openPortal({ ...(organization && workspaceId ? { workspaceId } : {}), back: `${here.pathname}${here.search}` }).then((url) => window.location.assign(url), appToast.billing.portalFailed);
  };
  // What pays and the code are kept with the report, so the bill reads the same on every step and after a reload.
  // A link's code starts on the card, which the code lowers, until the person picks what pays; applying it keeps
  // the card with the report.
  const [linkedCode] = useLinkedCode();
  const [cardFirst, setCardFirst] = useState(() => linkedCode !== null);
  // Read when a code's check comes back: a choice made while it was being checked is the one kept.
  const picked = useRef(false);
  // A report kept on the balance stays there: the code is kept for every report, and would otherwise move each one
  // back to the card on every visit.
  const payWith: PayWith = !terms || (cardFirst && terms.payWith !== "balance") ? "card" : payWithOf(terms);
  const choosePayWith = (next: PayWith) => {
    setCardFirst(false);
    picked.current = true;
    setCodeWrong(null);
    void onChoose?.({ payWith: next });
  };
  const code = terms?.voucher ?? null;
  // What the report's price comes to: what the balance pays, what a card buys, and what the code takes off that.
  const sum = payment({ price, balance: terms ? terms.balance : 0, payWith, off: code?.off ?? 0, credit: terms?.credit ?? 0, cardSaved: terms?.cardSaved ?? true });
  /** Where a code can be used: while a card pays something and no payment is waiting. It lowers what the card pays. */
  const vouchers = !!terms && sum.bought > 0 && !pending && !!onQuote;
  // What is typed in the code's field, kept here so paying sees it. A code a link carried starts there.
  const [typed, setTyped] = useState(() => linkedCode ?? "");
  // A code typed and not applied: nothing is charged past it, or the price without the code would be. With a code
  // applied the field isn't there, so what a link put in it waits for nothing.
  const unapplied = vouchers && !code && typed.trim() !== "";
  // What is wrong with the code, under the whole payment row, while its field is there.
  const [codeWrong, setCodeWrong] = useState<string | null>(null);
  const codeMessageId = useId();
  // The charge's dialog closes when the person stops being an admin while it's open: they can't pay for it any more.
  // It never stays open over a code still to be applied either, nor over a report whose price was set to nothing meanwhile.
  if (paying && (!admin || unapplied || price === 0)) setPaying(false);
  // What went wrong with activating or paying, said above the payment bar.
  const { problem, say, failed } = useProblem();
  const fromCredit = Math.round(sum.fromCredit * 100);
  /** What a card is charged, in cents: nothing when the balance, a code or the Stripe credit covers it all. */
  const due = Math.round(sum.due * 100);
  // Paid on Stripe's page this once (another card): what the button is doing is opening it, not activating yet.
  const [toStripe, setToStripe] = useState(false);
  const activateNow = (otherCard = false) => {
    // Set before the transition: inside it, React would hold it back until the activation is over.
    setToStripe(otherCard);
    start(async () => {
      say(null);
      try {
        // The code goes with it only where a card buys something for it to lower.
        await onActivate?.(payWith, sum.bought > 0 ? code?.code : undefined, price, due / 100, otherCard);
      } catch (error) {
        const reason = promoReason(error);
        if (refusalOf(error)?.code === "BILLING_PAYMENT_DECLINED") say(t("activation.declined"));
        else if (refusalOf(error)?.reason === "changed") say(t("activation.changed"));
        else if (refusalOf(error)?.reason === "paused") say(t("activation.paused"));
        else if (refusalOf(error)?.reason === "currency") say(t("payment.currency", { currency: refusalOf(error)?.currency ?? "" }));
        // Registered elsewhere since the page last asked: it asks again, and Activate gives way to changing it.
        // Its DOI, refused by doi.org (convex/reports/activation.ts): kept on the report, whose page then shows why and
        // what to do (`takenSince`, `shut`). doi.org not answering is tried again, and a DOI changed in another tab is checked.
        else if (refusalOf(error)?.reason === "doiTaken") say(null);
        else if (refusalOf(error)?.reason === "doiUnchecked") say(t("doiUnchecked"));
        else if (refusalOf(error)?.reason === "doiChanged") say(t("doiChangedSince"));
        else if (reason) say(t(`activation.promo.${reason}`, { code: code?.code ?? "" }));
        else failed(t("activateFailed"))(error);
      }
    });
  };
  const [cancelling, cancel] = useTransition();
  /** Why the report can't be paid for now, said on its button; null when it can. */
  // New reports closed: Activate waits for the next period, and says so.
  const intakeShut = useIntakeShut();
  // Its DOI is asked of doi.org once the report is ready, where its author could change it (convex/reports/ownDoi.ts
  // `recheck`): one registered elsewhere since is kept on the report (`doiTaken`), as an activation that finds it is.
  // Activate then gives way to changing it, or, where it can't be changed, is shut with why.
  const recheckDoi = useAction(api.reports.ownDoi.recheck);
  const changesDoi = !!report && (report.doiEdit !== "none" || report.doiBack);
  useSWR(report && changesDoi && stage === "ready" && !report.doiTaken && workspaceId ? ["doi-recheck", report.key, report.doi] : null, () => recheckDoi({ workspaceId: workspaceId!, key: report!.key }), { revalidateOnFocus: false });
  const takenSince = report?.doiTaken ? t(report.reservedDoi ? "doiTakenSince" : "doiTakenElsewhere", { doi: report.doi }) : null;
  const shut = (report?.doiTaken && !changesDoi ? t("doiTakenGiven", { doi: report.doi }) : null) ?? intakeShut ?? (terms?.paused ? t("activation.paused") : due > 0 && !terms?.sells ? t("activation.notForSale") : sum.bought > 0 && terms?.currency ? t("payment.currency", { currency: terms.currency }) : null);
  // A code typed and not applied is the code field's to say: Activate takes the person there (`useStepForm`).
  const codeField = useId();
  const { tried, go } = useStepForm();
  const codeMessage = vouchers ? (codeWrong ?? (tried && unapplied ? t("activation.promo.applyFirst") : null)) : null;

  const head = !report ? (
    <StepHead key="running" title={t("running")} help="checks" aside={<StatusChip tone="running" icon="tone">{t("ofTotal", { done: answered, total: rows.length })}</StatusChip>}>
      {t("runningHint")}
    </StepHead>
  ) : stage === "ready" && report.doiTaken ? (
    // Its DOI was registered elsewhere (convex/reports/ownDoi.ts): what stands in the way is said here, not "Ready".
    <StepHead key="doiTaken" title={t(changesDoi ? "doiTakenTitle" : "doiTakenStuck")}>
      {changesDoi ? takenSince : t("doiTakenGiven", { doi: report.doi })}
    </StepHead>
  ) : stage === "ready" && !admin ? (
    <StepHead key="admin" title={t("activation.waitingAdmin")} aside={<StatusChip tone="success" icon={CircleCheck}>{t(report.approved ? "approved" : "passed")}</StatusChip>}>
      {t(report.approved ? "activation.waitingAdminApproved" : "activation.waitingAdminPassed", { organization: organization ?? "" })}
    </StepHead>
  ) : stage === "ready" ? (
    <StepHead key="ready" title={t("ready")} aside={<StatusChip tone="success" icon={CircleCheck}>{t(report.approved ? "approved" : "passed")}</StatusChip>}>
      {t(report.approved ? "readyApproved" : "readyPassed")}
    </StepHead>
  ) : stage === "review" ? (
    <StepHead key="review" title={t("waiting")} help="checks" aside={<StatusChip tone="running" icon={ReviewQueueIcon}>{t("inReview")}</StatusChip>}>
      {t(rows.some((r) => r.result && !r.result.pass) ? "waitingFlagged" : "waitingPassed")} {t("reviewTakes")}
    </StepHead>
  ) : stage === "declined" ? (
    <StepHead key="declined" title={t(report.withdrawn ? "withdrawn" : "notPublished")} aside={<StatusChip tone={STATUS.declined.tone} icon={STATUS.declined.icon}>{t(report.withdrawn ? "withdrawn" : "declined")}</StatusChip>}>
      {t(report.withdrawn ? "withdrawnBody" : "declinedBody")}
      {reopens ? ` ${t("declinedFix")}` : null}
    </StepHead>
  ) : (
    // Asked of a reviewer, it reads as waiting on them, with how long that takes: "A check failed" alone left people
    // unsure their request had gone anywhere.
    <StepHead key="failed" title={t("notYet")} help="checks" aside={report.asked ? <StatusChip tone="running" icon={ReviewQueueIcon}>{t("inReview")}</StatusChip> : <StatusChip tone="danger" icon={CircleX}>{t("aCheckFailed")}</StatusChip>}>
      {t(report.asked ? "failedAsked" : "failedFix", { id: called })}
      {report.asked ? ` ${t("reviewTakes")}` : null}
    </StepHead>
  );
  return (
    <div className="flex flex-1 flex-col">
      <AutoHeight>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={stage === "ready" && report?.doiTaken ? "doiTaken" : stage === "ready" && !admin ? "admin" : (stage ?? "running")} className="flow-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            {head}
          </motion.div>
        </AnimatePresence>
      </AutoHeight>
      {report?.reviewRequest && (stage === "failed" || stage === "review") ? <Said label={t(stage === "review" ? "yourNote" : "yourRequest")}>{report.reviewRequest.comment || t("noComment")}</Said> : null}
      {report?.note && stage === "declined" ? <Said label={t("reviewerNote")}>{report.note}</Said> : null}
      {terms?.kept && stage !== "live" ? (
        <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
          <BadgeCheck className="size-4 shrink-0" />
          {organization ? t("activation.keptOrg", { organization }) : t("activation.kept")}
        </p>
      ) : null}
      <ul className="divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border-subtle">
        {rows.map((r) => (
          // What to do about a failed check shows while it can still be done: failed, or waiting for a reviewer, when the
          // author can still go back and send another PDF. Once a reviewer has approved the report, its checks say so.
          <CheckRow key={r.id} name={r.name} result={r.result} advice={stage === "failed" || stage === "review"} overruled={!!report?.approved && stage !== "declined" && r.result?.pass === false} />
        ))}
      </ul>
      <AutoHeight>
        <AnimatePresence initial={false}>
          {report ? (
            <motion.div key="actions" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="mt-6">
              <Problem className="pb-3 ps-1">{problem}</Problem>
              {stage === "ready" && admin && terms && !pending && price > 0 ? (
                // How the report is paid, laid out as where its licence was chosen: what pays and a code under a
                // heading, with the bill under the cover. Activate is with the step's other buttons, where Next is on
                // every step before it. Only the licence, which set the price, is fixed. A report that costs nothing
                // has none of it, and only Activate.
                <section className="mb-7" inert={activating || undefined}>
                  {/* With nothing in the balance a card pays: no choice to show, so the section is the voucher's, its field
                      open, and with no code to take either, it has no heading at all. */}
                  {terms.balance !== 0 || vouchers ? <h3 className={SECTION}>{t(terms.balance === 0 ? "payment.voucher" : "payment.title")}</h3> : null}
                  {/* With neither a way to pay to pick nor a code to take, the row holds nothing and takes no room. */}
                  <div className={terms.balance !== 0 || vouchers ? PAY_ROW : undefined}>
                    {terms.balance === 0 ? null : <PayWithSwitch funds={terms} payWith={payWith} onPayWith={choosePayWith} />}
                    {/* A code lowers what the card pays: with nothing for a card to pay, its field is put away. A code
                        applied is kept, and is back when a card pays again. */}
                    <AutoHeight className="min-w-0 flex-1 basis-64 sm:max-w-sm">
                      {vouchers ? (
                        <div className={cn("py-1", terms.balance !== 0 && "px-3")}>
                          <PromoCode id={codeField} message={codeMessage} messageId={codeMessageId} onWrong={setCodeWrong} linked={linkedCode ? { code: linkedCode, key: `${report.key}:${sum.bought}` } : null} fixed={terms.balance === 0} applied={code} onApply={(quote) => void onChoose?.({ voucher: quote, ...(cardFirst && !picked.current && { payWith: "card" as const }) })} onQuote={(typedCode) => onQuote(typedCode, sum.bought)} typed={typed} onTyped={setTyped} />
                        </div>
                      ) : null}
                    </AutoHeight>
                  </div>
                  <CodeMessage id={codeMessageId} message={codeMessage} />
                  {/* The bill: under the cover on a wide page, where it has been since the report was signed, and here on a narrow one. */}
                  <Bill now boxed className="mt-4 @3xl:hidden" licence={licenceName(report.licence)} {...bill} funds={terms} owner={organization} payWith={payWith} code={code} onSaveCard={admin ? manageBilling : undefined} />
                  {beside ? createPortal(<Bill now className="mt-5 hidden border-t border-border-subtle pt-4 @3xl:block" licence={licenceName(report.licence)} {...bill} funds={terms} owner={organization} payWith={payWith} code={code} onSaveCard={admin ? manageBilling : undefined} />, beside) : null}
                  {terms.refused ? <p className="mt-2 ps-1 text-xs text-muted-foreground">{t("activation.card.refused")}</p> : null}
                </section>
              ) : admin && pending && stage !== "live" ? (
                // A payment still to be made, on Stripe's page or at the bank: the way back to it, and the way out of it.
                // Wherever the report stands: declined meanwhile, the payment still holds it and the workspace's others.
                <PendingPayment
                  pending={pending}
                  goesLive={stage === "ready"}
                  cancelling={cancelling}
                  onCancel={
                    onCancelPayment
                      ? () =>
                          cancel(async () => {
                            say(null);
                            await onCancelPayment().catch(failed(t("activation.card.cancelFailed")));
                          })
                      : undefined
                  }
                />
              ) : null}
              {/* Activate turns to a spinner while it works: said in words too, so nobody wonders whether to press again.
                  With something to pay and no saved card, what it is doing is opening Stripe's page: nothing is activated yet. */}
              <AutoHeight>{activating ? <p role="status" className="pb-3 text-end text-xs text-muted-foreground">{t(due > 0 && (!card || toStripe) ? "activation.onStripe" : "activatingNow")}</p> : null}</AutoHeight>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </AutoHeight>
      {report ? (
          // Back to the details, as every other step has a way back to the one before it: wherever the server lets a
          // checked report change (flow.ts `goTo`). Its ways on, at the foot of the step as every step's are.
          <StepNav
            onBack={stage === "failed" || stage === "ready" || stage === "review" || reopens ? (onBack ?? onDetails) : undefined}
            backDisabled={activating || charging}
            between={
              stage === "failed" ? (
                <>
                  {/* Asked for a review, it waits for a reviewer: Publish another is the way on, and a new PDF one more way. */}
                  {!report.asked ? (
                    <Button variant="outline" onClick={() => setAsking(true)}>
                      <ReviewQueueIcon /> {t("requestReview")}
                    </Button>
                  ) : onAnother ? (
                    <Button variant="outline" onClick={onFix}>
                      <RotateCcw /> {t("uploadNew")}
                    </Button>
                  ) : null}
                  <Button variant="outline" onClick={onDetails}>
                    <PenLine /> {t("changeDetails")}
                  </Button>
                </>
              ) : reopens ? (
                // Declined before it ever went live, it can be changed and sent round again: the reviewer's note is a reason to, not the end of it.
                <Button variant="outline" onClick={onFix}>
                  <RotateCcw /> {t("uploadNew")}
                </Button>
              ) : stage === "review" && onRequestReview && !report.reviewRequest ? (
                // What a check flagged may need words it can't have (published before, say): said to the reviewer here.
                <Button variant="outline" onClick={() => setAsking(true)}>
                  <ReviewQueueIcon /> {t("noteForReviewer")}
                </Button>
              ) : null
            }
            next={
              stage === "failed" && !(onAnother && report.asked) ? (
                <Button onClick={onFix}>
                  <RotateCcw /> {t("uploadNew")}
                </Button>
              ) : reopens ? (
                <Button onClick={onDetails}>
                  <PenLine /> {t("changeDetails")}
                </Button>
              ) : stage === "ready" && takenSince && changesDoi && onChangeDoi && !pending ? (
                // Its DOI was registered elsewhere since: Activate gives way to changing it; the step's heading says why.
                <Button size="lg" className="h-11 shrink-0 rounded-xl text-[15px] font-semibold" onClick={onChangeDoi}>
                  {report.doiEdit !== "none" ? <Pencil /> : <RotateCcw />} {t(report.doiEdit !== "none" ? "changeDoi" : "reservedAgain")}
                </Button>
              ) : onAnother && (stage === "declined" || stage === "review" || (stage === "failed" && report.asked) || (stage === "ready" && !admin)) ? (
                // Where nothing more is the author's to do with this report: declined for good, waiting for a
                // reviewer, or waiting for an admin of its organization to activate it, which the step's heading
                // says. Beside Pay, or beside the buttons that change the report, it read as one more thing to do
                // with this report.
                <Button onClick={onAnother}>
                  <Plus /> {t("publishAnother")}
                </Button>
              ) : stage === "ready" && admin && terms && !pending ? (
                // What pressing it does, in a "?" beside it: people asked what Activate would do before they pressed.
                <FieldHelp field="activation" free={price === 0} side="top" around="flex min-w-0 max-w-full items-center justify-end gap-1.5">
                  {shut ? (
                    // Shut, with why, for what the person can't change here: paused, nothing on sale to pay with, or
                    // its Stripe account's currency. A code typed and not applied is a field's: Activate goes there.
                    <TooltipHint label={shut}>
                      <span tabIndex={0}>
                        <ActivateButton label={t(due === 0 ? "activateFree" : "activate")} amount={null} busy={false} disabled onClick={() => {}} />
                      </span>
                    </TooltipHint>
                  ) : (
                    // With nothing due there is nothing to pay: the button activates, and no dialog asks. With
                    // something due, it pays, and says how much.
                    <ActivateButton label={t(due === 0 ? "activateFree" : "activate")} amount={due > 0 ? dollars(due) : null} busy={activating} disabled={false} onClick={() => go([unapplied && codeField], due === 0 ? () => activateNow() : askToPay)} />
                  )}
                </FieldHelp>
              ) : stage === "review" ? (
                <TooltipHint label={t("needsApproval")}>
                  <span tabIndex={0}>
                    <Button disabled>
                      <BadgeCheck /> {t("activateFree")}
                    </Button>
                  </span>
                </TooltipHint>
              ) : null
            }
          />
      ) : null}
      {onRequestReview ? <ReviewRequestDialog open={asking} note={stage === "review"} onClose={() => setAsking(false)} onSend={onRequestReview} /> : null}
      {report && terms ? (
        // Asks before the charge: a saved card is charged as soon as it's confirmed, with no page of Stripe's in
        // between. With none saved, confirming goes on to Stripe's page, and the dialog says so.
        <UpgradeConfirmationDialog
          // New reports closed while it was open (the last place taken): nothing is left to confirm.
          open={paying && !intakeShut}
          onOpenChange={setPaying}
          title={t("activation.payTitle")}
          // Who pays and where, in a few words: an organisation's card, or Stripe's page with no card saved.
          description={!card ? t("activation.onStripe") : organization ? t("activation.orgCardCharged", { organization }) : undefined}
          confirmLabel={t(card ? "activate" : "activation.toStripe")}
          totalLabel={t("activation.dueNow")}
          purchase={
            <div className="space-y-1">
              <p dir="auto" className="text-sm font-medium">{report.metadata?.title}</p>
              <p className="text-xs text-muted-foreground"><bdi>{report.key}</bdi></p>
            </div>
          }
          isConfirming={false}
          onConfirm={() => {
            setPaying(false);
            activateNow();
          }}
          cardBrand={card?.brand}
          cardLast4={card?.last4}
          onManageBilling={manageBilling}
          // This once on Stripe's page, which offers the saved cards and takes a new one: the saved card is left as it is.
          onOtherCard={
            // Not while Stripe credit pays part: Stripe's page takes a payment whole and wouldn't draw on it.
            card && fromCredit === 0
              ? () => {
                  setPaying(false);
                  activateNow(true);
                }
              : undefined
          }
          preview={{
            currency: "USD",
            immediateChargeCents: due,
            currentPlan: "",
            targetPlan: "",
            targetPlanCreditsPerMonth: 0,
            lineItems: [
              ...(bill.price > 0 ? [{ description: t("payment.fee"), amountCents: Math.round(bill.price * 100), currency: "USD" }] : []),
              ...bill.extras.map((extra) => ({ description: extra.label, amountCents: Math.round(extra.price * 100), currency: "USD" })),
              ...(sum.fromBalance > 0 ? [{ description: t("activation.balanceLine"), amountCents: -Math.round(sum.fromBalance * 100), currency: "USD" }] : []),
              ...(code && sum.discount > 0 ? [{ description: t("activation.codeLine", { code: code.code }), amountCents: -Math.round(sum.discount * 100), currency: "USD" }] : []),
              ...(fromCredit > 0 ? [{ description: t("payment.credit"), amountCents: -fromCredit, currency: "USD" }] : []),
            ],
          }}
        />
      ) : null}
    </div>
  );
}

/** Activate, in the payment bar: taller than the buttons around it, its badge in a ring, and what it takes from the card in a segment of its own. */
export function ActivateButton({ label, amount, busy, disabled, onClick }: { label: string; amount: string | null; busy: boolean; disabled: boolean; onClick: () => void }) {
  return (
    // On a phone it never outgrows what holds it: its words wrap, and it grows taller.
    <Button size="lg" disabled={disabled || busy} onClick={onClick} className="relative h-11 shrink-0 gap-0 overflow-hidden rounded-xl p-0 text-[15px] font-semibold shadow-sm has-[>svg]:px-0 max-sm:h-auto max-sm:min-h-11 max-sm:max-w-full max-sm:shrink max-sm:whitespace-normal">
      <Working busy={busy}>
        <span className="flex h-11 items-center max-sm:h-auto max-sm:min-h-11">
          <span className="flex items-center gap-2.5 ps-2 pe-4 max-sm:py-1.5 max-sm:text-start">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/25">
              <BadgeCheck className="size-4" />
            </span>
            {label}
          </span>
          {amount === null ? null : (
            <span className="flex h-full items-center self-stretch border-s border-primary-foreground/25 bg-black/10 px-4 tabular-nums">
              <bdi dir="ltr">{amount}</bdi>
            </span>
          )}
        </span>
      </Working>
    </Button>
  );
}

/** Cents as US dollars in the reader's own format, without cents when there are none: $5, $2.50. */
function useDollars() {
  const format = useFormatter();
  return (cents: number) => format.number(cents / 100, { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });
}

/**
 * A promotion code for an activation that's paid for, in the payment bar: a link until it's wanted, then a field.
 * Autumn quotes the activation with the code, and says when it doesn't know the code or it has been used up.
 */
/** What is wrong with a code, under the whole payment row: what pays and the code's field side by side. */
function CodeMessage({ id, message }: { id: string; message: string | null }) {
  return <AutoHeight>{message ? <FieldMessage id={id}>{message}</FieldMessage> : null}</AutoHeight>;
}

function PromoCode({ id, message, messageId, onWrong, applied, onApply, onQuote, typed, onTyped, linked = null, fixed = false }: { /** The code a link carried (`useLinkedCode`), and what its check depends on besides the code: checked as the field shows it, and applied as Apply would. */ linked?: { code: string; key: string } | null; /** The code's box, for the step's way on to take the person to. */ id?: string; /** What is wrong with the code, which its owner shows under the whole payment row (`CodeMessage`). */ message: string | null; messageId: string; /** Says what is wrong with the code typed, or that nothing is. */ onWrong: (wrong: string | null) => void; /** The field is all the section holds (a card is the only way to pay): it stays open, with no way to shut it. */ fixed?: boolean; applied: Quote | null; onApply: (quote: Quote | null) => void; /** Quotes a code typed: the share it takes off what a card would pay. */ onQuote?: (code: string) => Promise<Quote>; /** What is typed in the field, which its owner holds: nothing is charged while a code waits there. */ typed: string; onTyped: (typed: string) => void }) {
  // A code already typed (a link carried it in the address) opens the field with it.
  const [opened, setOpen] = useState(typed !== "");
  const open = fixed || opened;
  const [checking, check] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const t = useTranslations("publishReports.flow.activation.promo");
  const [, , forgetLink] = useLinkedCode();
  const close = useTranslations("common");
  const said = (error: unknown) => {
    const reason = promoReason(error);
    return reason ? t(reason, { code: typed.trim() }) : getErrorMessage(error, t("failed"));
  };
  const take = (quote: Quote) => {
    onApply(quote);
    onWrong(null);
    onTyped("");
  };
  // A link's code is checked as soon as the field shows it, and applied without a press. Typed over, it waits for Apply.
  // Each time the field shows it is a check of its own, never an answer kept from an earlier visit, which would apply nothing.
  const [visit] = useState(() => crypto.randomUUID());
  // Typed by the person, even the link's own code is theirs: Apply checks it and says what is wrong.
  const [edited, setEdited] = useState(false);
  const auto = linked && onQuote && !applied && !edited && typed.trim() !== "" && typed.trim() === linked.code.trim() ? ["linked-code", visit, linked.key, typed.trim()] : null;
  // An answer counts only for the code still in the field: one typed over while it was checked gets nothing from it.
  const current = (key: string) => auto !== null && key === unstable_serialize(auto);
  const linkedCheck = useSWR(auto, () => onQuote!(typed), {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
    onSuccess: (quote, key) => current(key) && take(quote),
    // The person didn't type it, so a refusal is no mistake of theirs to be told about: the field is emptied, so nothing
    // waits on it, and the code stays kept for the next report.
    onError: (_error: unknown, key) => current(key) && onTyped(""),
  });
  const apply = () =>
    check(async () => {
      try {
        if (!onQuote) return;
        take(await onQuote(typed));
      } catch (error) {
        onWrong(said(error));
        // Apply was disabled while the code was checked, which took the keyboard's place: it goes back to the field.
        field.current?.focus();
      }
    });
  const off = applied ? Math.round(applied.off * 100) : 0;
  return (
    // Room around it for the buttons' focus rings, which its height animation would clip (WebKit has no clip margin).
    <AutoHeight className="-mx-3 -my-1">
      <div className="@container/code px-3 py-1">
        {applied ? (
          // Too narrow for one line (a phone at large text), what it takes off and the way to remove it go under the code.
          <div className="flex min-h-[calc(2.25rem+2px)] items-center gap-2 text-sm @max-[11rem]/code:flex-wrap">
            <Tag className="size-4 shrink-0 text-muted-foreground" />
            <span className="font-mono font-medium">{applied.code}</span>
            <StatusChip tone="success">{t("off", { percent: off })}</StatusChip>
            <Button variant="ghost" size="icon-sm" className="ms-auto text-muted-foreground" aria-label={t("remove", { code: applied.code })} onClick={() => { forgetLink(); onTyped(""); onApply(null); }}>
              <X />
            </Button>
          </div>
        ) : open ? (
          <form
            className="space-y-1.5 p-px"
            onSubmit={(e) => {
              e.preventDefault();
              // Apply is never shut for an empty box (components/reports/form.tsx): pressed, it says what to do.
              if (typed.trim()) apply();
              else {
                onWrong(t("typeFirst"));
                field.current?.focus();
              }
            }}
          >
            <div className="flex gap-2">
              <Input
                id={id}
                // Opened by a press, it takes the keyboard; there from the start, it leaves the page where it is.
                autoFocus={!fixed && finePointer()}
                value={typed}
                maxLength={100}
                onChange={(e) => {
                  setEdited(true);
                  onTyped(e.target.value);
                  onWrong(null);
                }}
                placeholder={t("label")}
                ref={field}
                aria-label={t("label")}
                aria-invalid={!!message}
                aria-describedby={message ? messageId : undefined}
                className="font-mono placeholder:font-sans"
              />
              {/* A code typed and not yet applied: Apply stands out as what to press next, in place of a line saying so. */}
              <Button type="submit" variant={typed.trim() ? "default" : "outline"} className="shrink-0" disabled={checking || linkedCheck.isLoading}>
                {t("apply")}
              </Button>
              {/* The way out for someone with no code: the field shuts, and what was typed in it goes. */}
              {fixed ? null : (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 text-muted-foreground"
                aria-label={close("close")}
                onClick={() => {
                  onTyped("");
                  onWrong(null);
                  setOpen(false);
                }}
              >
                <X />
              </Button>
              )}
            </div>
          </form>
        ) : (
          // As tall as the field it opens into and the code it ends as, so neither moves what is under or beside it.
          <div className="flex min-h-[calc(2.25rem+2px)] items-center">
            <Button variant="ghost" size="sm" className="-ms-1.5 text-muted-foreground max-sm:h-auto max-sm:min-h-8 max-sm:max-w-full max-sm:whitespace-normal max-sm:text-start" onClick={() => setOpen(true)}>
              <Tag /> {t("add")}
            </Button>
          </div>
        )}
      </div>
    </AutoHeight>
  );
}

/** The return from Stripe's pages already brought into view: a page opens at its top, and on a phone the bar is below it. */
let returnedTo: string | null = null;
/**
 * Back from Stripe's page, or the bank's, the bar the person left from is brought into view, once per return: the
 * page opens at its top, which on a phone leaves the bar out of sight.
 */
function inViewOnReturn(node: HTMLDivElement | null) {
  if (!node) return;
  const mark = new URLSearchParams(window.location.search).get("back");
  if (!mark || mark === returnedTo) return;
  returnedTo = mark;
  node.scrollIntoView({ block: "center" });
}

/**
 * A payment for the report that is still to be made: on Stripe's page, where a workspace with no saved card pays, or
 * at the bank, which asked to confirm it. The way back to that page, and the way out: giving the payment up opens the
 * report's steps and its other ways of paying again. A report that can't go live any more, declined while its payment
 * waited, has only the way out: paying it now would publish nothing.
 */
function PendingPayment({ pending, goesLive, cancelling, onCancel }: { pending: NonNullable<Terms["pending"]>; /** Whether making the payment still puts the report live. */ goesLive: boolean; cancelling: boolean; onCancel?: () => void }) {
  const t = useTranslations("publishReports.flow.activation.card");
  return (
    <div ref={inViewOnReturn} className="mb-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl bg-inset/60 p-3">
      <CreditCard className="size-4 shrink-0 self-start text-muted-foreground max-sm:hidden sm:mt-0.5" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-sm font-medium">{t(pending.checkout ? "unfinished" : "bankAsked")}</p>
        {goesLive ? <p className="mt-0.5 text-xs text-muted-foreground">{t("goesLive")}</p> : null}
      </div>
      {/* Side by side while they fit; on a narrow or enlarged phone they stack and their words wrap. */}
      <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:[&>*]:h-auto max-sm:[&>*]:min-h-8 max-sm:[&>*]:max-w-full max-sm:[&>*]:whitespace-normal max-sm:[&>*]:py-1.5">
        {onCancel ? (
          <Button variant="ghost" size="sm" className="relative text-muted-foreground" disabled={cancelling} onClick={onCancel}>
            <Working busy={cancelling}>{t("cancel")}</Working>
          </Button>
        ) : null}
        {pending.url && goesLive ? (
          <Button variant="outline" asChild>
            <a href={pending.url}>
              {t(pending.checkout ? "toPayment" : "confirm")} <ArrowUpRight />
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A workspace's report as a member who can't change it sees it: where it stands, what the checks said of it, and
 * who can change it. Nothing here acts on the report.
 */
function ReportSeen({ report, humanReview }: { report: Report; humanReview: boolean }) {
  const t = useTranslations("publishReports.flow");
  const stageChip = useStageChip();
  const stage = stageOf(report, humanReview);
  // As the list files and names it for someone who can't activate it, which nobody who only sees a report can: ready,
  // it waits for an admin, and says who that is as its owner's own page does.
  const status = stageChip(listedStage(stage, report.asked), { withdrawn: report.withdrawn, activates: false, publishing: report.publishing });
  const here = useCurrentWorkspace();
  const organization = here?.kind === "organization" ? here.name : undefined;
  return (
    <div>
      <StepHead title={report.title ?? t("untitled")} aside={<StatusChip tone={status.tone} icon={status.icon}>{status.label}</StatusChip>}>
        {report.signer ? t("startedBy", { name: report.signer }) : t("startedBySomeone")}
        {stage === "ready" && organization ? ` ${t(report.approved ? "activation.waitingAdminApproved" : "activation.waitingAdminPassed", { organization })}` : null}
      </StepHead>
      {report.results?.length ? (
        <ul className="divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border-subtle">
          {report.results.map((r) => (
            <CheckRow key={r.checkId} name={r.name} result={r} advice={false} overruled={!!report.approved && stage !== "declined" && !r.pass} />
          ))}
        </ul>
      ) : null}
      {report.status === "live" ? (
        <>
          <div className="mt-6 flex justify-end">
            <Button asChild>
              <Link href={`/papers/${report.key}`}>
                {t("openPage")} <ArrowUpRight />
              </Link>
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Words someone wrote about the report, under whose they are: the author's request, or a reviewer's note. */
function Said({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-4 flex items-start gap-3 rounded-2xl bg-inset px-4 py-3">
      <ReviewQueueIcon className="mt-0.5 size-4 shrink-0 text-primary" />
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{children}</p>
      </div>
    </div>
  );
}

/** Asks a person to look at a report its checks failed, with what the author thinks they got wrong. */
/**
 * Whether the request for a human review is open. It is in the address, so opening it is a step Back closes, Forward
 * reopens, and a reload keeps; closing it with its own buttons is that step taken back.
 */
function useAsking() {
  const [ask, setAsk] = useQueryState("ask", parseAsStringLiteral(["review"] as const));
  const set = (open: boolean) => {
    if (open) void setAsk("review", { history: "push", scroll: false });
    else if (!stepBack(withoutKeys(["ask"]))) void setAsk(null);
  };
  return [ask === "review", set] as const;
}

function ReviewRequestDialog({ open, onClose, onSend, note = false }: { open: boolean; onClose: () => void; onSend: (comment: string) => Promise<void>; /** A note for the reviewer of a report already waiting for one, rather than asking for one. */ note?: boolean }) {
  const t = useTranslations("publishReports.flow");
  const [comment, setComment] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const [sending, start] = useTransition();
  const { problem, say, failed } = useProblem();
  // Closed, it forgets what went wrong: opened again, it starts clean.
  const close = () => {
    say(null);
    onClose();
  };
  const send = () =>
    start(async () => {
      say(null);
      try {
        await onSend(comment);
        onClose();
      } catch (error) {
        failed(t("requestFailed"))(error);
      }
    });
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !sending && close()}>
      <DialogContent
        className="sm:max-w-lg"
        // Typing starts in the box. The dialog puts the focus there itself, so closing it gives the focus back to the
        // button that opened it: a box that took the focus by itself would be what the dialog remembered instead.
        // With a mouse or trackpad only: on touch the dialog keeps the focus, so no keyboard rises as it opens.
        onOpenAutoFocus={(event) => {
          if (!finePointer()) return;
          event.preventDefault();
          box.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t(note ? "noteForReviewer" : "requestReview")}</DialogTitle>
          <DialogDescription>{t(note ? "noteIntro" : "reviewIntro")}</DialogDescription>
        </DialogHeader>
        <Field label={t(note ? "noteQuestion" : "reviewQuestion")} counter={`${comment.length} / ${REVIEW_TEXT_MAX}`}>
          {(id) => <Textarea ref={box} id={id} value={comment} onChange={(e) => setComment(e.target.value)} rows={4} maxLength={REVIEW_TEXT_MAX} />}
        </Field>
        <Problem>{problem}</Problem>
        <DialogFooter>
          <Button variant="outline" disabled={sending} onClick={close}>
            {t("cancel")}
          </Button>
          <Button className="relative max-sm:h-auto max-sm:min-h-9 max-sm:shrink max-sm:py-1 max-sm:whitespace-normal" disabled={sending} onClick={send}>
            <Working busy={sending}>
              <span className="flex items-center gap-2">
                <ReviewQueueIcon /> {t(note ? "sendNote" : "sendForReview")}
              </span>
            </Working>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/** The live seal: a ring and a check that draw themselves, a ripple and one burst of rays. Drawn and still when not fresh. */
export function Seal({ play }: { play: boolean }) {
  const draw = (delay: number) => (play ? { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { delay, duration: 0.45, ease: EASE } } : {});
  return (
    <div className="relative size-20">
      {play ? (
        <>
          <motion.span aria-hidden className="absolute inset-0 rounded-full border-2 border-success" initial={{ opacity: 0.6, scale: 1 }} animate={{ opacity: 0, scale: 1.7 }} transition={{ delay: 0.55, duration: 0.7, ease: "easeOut" }} />
          {RAYS.map((angle) => (
            <span key={angle} aria-hidden className="absolute inset-0 flex items-center justify-center" style={{ transform: `rotate(${angle}deg)` }}>
              <motion.span className="h-[3px] w-2.5 rounded-full bg-success" initial={{ x: 30, opacity: 0 }} animate={{ x: [30, 50], opacity: [0, 1, 0] }} transition={{ delay: 0.55, duration: 0.6, ease: "easeOut" }} />
            </span>
          ))}
        </>
      ) : null}
      <motion.svg viewBox="0 0 80 80" aria-hidden className="relative size-20" initial={play ? { scale: 0.6, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}>
        <circle cx="40" cy="40" r="34" className="fill-success/10" />
        <motion.circle cx="40" cy="40" r="34" fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-success" style={{ rotate: -90 }} {...draw(0.05)} />
        <motion.path d="M26 41 L36 51 L55 31" fill="none" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className="stroke-success" {...draw(0.35)} />
      </motion.svg>
    </div>
  );
}

/** Opens Stripe's receipt for what a live report was paid with, read on the press: a tab opens at once, before Stripe answers, so the browser doesn't take it for a pop-up and block it. */
function useReceipt(reportKey: string) {
  const t = useTranslations("publishReports.flow");
  const workspaceId = useWorkspace();
  const receiptOf = useAction(api.reports.activation.receipt);
  return () => {
    if (!workspaceId) return;
    const tab = window.open("", "_blank");
    void receiptOf({ workspaceId, key: reportKey }).then(
      (url) => {
        if (url && tab) tab.location.href = url;
        else tab?.close();
      },
      (error: unknown) => {
        tab?.close();
        said(t("paid.receiptFailed"))(error);
      },
    );
  };
}

/** The report once it's live: its seal, its DOI and where to go next. Plays its moment only right after Activate. */
/** The live report's file access, saved as it is picked; a refusal is said and the row shows what is saved. */
function LiveFileAccess({ report }: { report: Report }) {
  const workspaceId = useWorkspace();
  const setFileAccess = useMutation(api.reports.flow.setFileAccess);
  const t = useTranslations("publishReports.flow");
  return (
    <FileAccessChange
      licence={report.licence}
      registers={report.registration}
      saved={report.fileAccess}
      live
      disabled={!workspaceId}
      onSave={(fileAccess) => setFileAccess({ workspaceId: workspaceId!, key: report.key, fileAccess }).catch((error: unknown) => void toast.error(refusalOr(error, t("saveFailed"))))}
    />
  );
}

function LiveReport({ report, series, fresh }: { report: Report; /** The series it is published in, which its saved copy names. */ series: Parameters<typeof reportPaper>[2]; fresh: boolean }) {
  // The report as the app's papers are, for saving it: the same as its own page saves.
  const paper = report.metadata ? reportPaper({ key: report.key, doi: report.doi, pdfUrl: `/papers/${report.key}/report.pdf`, updatedAt: report.updatedAt }, report.metadata, series) : null;
  const reduce = useReducedMotion();
  const t = useTranslations("publishReports.flow");
  const called = useIdName();
  const tToast = useTranslations("toast");
  const format = useFormatter();
  const play = fresh && !reduce;
  // Each part rises in after the seal has drawn, in reading order.
  const rise = (delay: number) => (play ? { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.4, ease: EASE } } : {});
  const printed = printedOf(report);
  const url = printed?.url ?? `https://doi.org/${report.doi}`;
  const passed = report.results?.filter((r) => r.pass).length ?? 0;
  // The DOI works once Crossref has it: an archive copy still on its way doesn't hold it back.
  const registering = stepsOf(report).some((step) => step.provider === "crossref" && (step.state === "working" || step.state === "waiting"));
  // Shown while the page is open, its place stays once the registrations are done and the words fade: closing it moved
  // "Open its page" up under the pointer of someone about to press it. A page opened afterwards never has it.
  const [noted] = useState(registering);
  return (
    // As tall as the cover's column beside it (`ReportCover`'s `--cover-height`): the seal takes the height it has to
    // spare, centred, and the DOI, the buttons and the way to take it down end level with the column's foot.
    <div className="flex flex-col @3xl:min-h-[var(--cover-height,0px)]">
      <div className="flex flex-col items-center justify-center pb-7 pt-3 text-center @3xl:flex-1 @3xl:pb-12 @3xl:pt-10">
        <Seal play={play} />
        <motion.h2 className="mt-5 text-2xl font-semibold tracking-tight" {...rise(0.45)}>
          {t("liveTitle")}
        </motion.h2>
        <motion.p className="mt-1.5 max-w-md text-sm text-muted-foreground" {...rise(0.55)}>
          {t("liveBody", { id: called })}
        </motion.p>
      </div>
      <motion.div className="rounded-2xl border border-border-subtle bg-inset/60 p-4" {...rise(0.7)}>
        <div className="flex min-w-0 items-center gap-3">
          <Hash className="size-4 shrink-0 text-primary" />
          <a href={url} target="_blank" rel="noopener noreferrer" dir="ltr" className="min-w-0 flex-1 truncate font-mono text-[0.9375rem] font-medium underline-offset-4 hover:underline">
            {printed?.short ?? `doi.org/${report.doi}`}
          </a>
          <TooltipHint label={t(printed?.kind === "DOCiD" ? "copyDocid" : "copyDoi")}>
            <Button variant="ghost" size="icon-sm" aria-label={t(printed?.kind === "DOCiD" ? "copyDocid" : "copyDoi")} className="text-muted-foreground" onClick={() => void copyText(url, { copied: t(printed?.kind === "DOCiD" ? "docidCopied" : "doiCopied"), failed: tToast("couldntCopy"), select: tToast("copyFailedDescription") })}>
              <Copy />
            </Button>
          </TooltipHint>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <RegistrationChips report={report} own={report.archiveIn === "openscholar" ? undefined : report.archiveIn} />
          {/* Green only when every check passed: a report a reviewer approved over one says how many did, plainly. */}
          <StatusChip tone={passed === (report.results?.length ?? 0) ? "success" : "neutral"} icon={ShieldCheck}>
            {t("checksPassed", { passed, total: report.results?.length ?? 0 })}
          </StatusChip>
          {report.correctedAt ? (
            <StatusChip tone="neutral" icon={PenLine}>
              {t("corrected", { date: format.dateTime(report.correctedAt, { day: "numeric", month: "short" }) })}
            </StatusChip>
          ) : null}
        </div>
        {/* "Live" beside "Sending to Crossref" left people unsure whether to wait: the page is open now, the DOI follows. */}
        <AutoHeight>
          {registering || noted ? (
            <p aria-hidden={!registering || undefined} className={cn("pt-3 text-xs text-muted-foreground transition-opacity duration-300 motion-reduce:transition-none", !registering && "opacity-0")}>
              {t("registering", { id: called })}
            </p>
          ) : null}
        </AutoHeight>
        {/* Its copy refused in the author's own Zenodo account: "Zenodo refused it" alone left them with nothing to do. */}
        <AutoHeight>{report.archiveIn === "mine" && report.archive === "failed" ? <OwnArchiveRefused /> : null}</AutoHeight>
      </motion.div>
      {/* Who gets its PDF, which those who may change the report change here as on its agreement: its registrars take it again. */}
      {report.mayChange && fileCanOpen(report.licence, report.fileAccess) ? (
        <motion.div className="mt-6" {...rise(0.75)}>
          <LiveFileAccess report={report} />
        </motion.div>
      ) : null}
      {/* On a phone the three are even rows, in place of a ragged wrap; at large text, one column. A label wider than its button wraps and the button grows. */}
      <motion.div className="mt-6 flex flex-wrap justify-end gap-2 max-sm:grid max-sm:grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] max-sm:[&>*]:h-auto max-sm:[&>*]:min-h-9 max-sm:[&>*]:w-full max-sm:[&>*]:whitespace-normal" {...rise(0.8)}>
        {/* The app's own three, as on the report's page: save to the library, add to a collection, add to a community. */}
        {paper ? <SaveControl paper={paper} named /> : null}
        <Button asChild size="sm">
          <Link href={`/papers/${report.key}`}>
            {t("openPage")} <ArrowUpRight />
          </Link>
        </Button>
      </motion.div>
    </div>
  );
}

/**
 * Changes to a live report's details that haven't gone live: where they stand, what they change, what the checks said
 * of them, and what their author can do. The report itself stays live as it was all the while.
 */
export function ChangesWaiting({ report, correction, onEdit, onDiscard, onRequestReview, pageHref }: { /** The report's page, where that isn't this site's own. */ pageHref?: string; report: Report; correction: NonNullable<Report["correction"]>; onEdit: () => void; onDiscard: () => Promise<void>; onRequestReview: (comment: string) => Promise<void> }) {
  const t = useTranslations("publishReports.flow");
  const { problem, say, failed } = useProblem();
  const changeLabel = useChangeLabel();
  const stage = report.changes ?? "review";
  const [asking, setAsking] = useAsking();
  const [discarding, setDiscarding] = useState(false);
  const changed = report.metadata ? changesOf(report.metadata, correction.metadata) : [];
  const note = stage === "declined" ? correction.declined?.note : stage === "review" ? correction.request?.comment : undefined;
  // Checks the report itself failed, which a reviewer approved it over: only a reviewer answers those, and a live
  // report takes no new PDF, so what to do about them is never shown.
  const overruled = new Set((report.results ?? []).filter((r) => !r.pass).map((r) => r.checkId));
  const again = correction.results.some((r) => !r.pass && overruled.has(r.checkId));
  return (
    <div>
      {stage === "review" ? (
        <StepHead title={t("changesInReview")} aside={<StatusChip tone="running" icon={ReviewQueueIcon}>{t("inReview")}</StatusChip>}>
          {t(correction.request ? "changesAsked" : again ? "changesAgain" : "changesWait")}
        </StepHead>
      ) : stage === "declined" ? (
        <StepHead title={t("changesDeclined")} aside={<StatusChip tone="danger" icon={CircleX}>{t("declined")}</StatusChip>}>
          {t("changesDeclinedBody")}
        </StepHead>
      ) : (
        <StepHead title={t("changesNotPublished")} aside={<StatusChip tone="danger" icon={CircleX}>{t("aCheckFailed")}</StatusChip>}>
          {t("changesFailedBody")}
        </StepHead>
      )}
      {note ? <Said label={t(stage === "declined" ? "reviewerNote" : "yourRequest")}>{note}</Said> : null}
      {changed.length || report.nextPdf ? (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="me-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <PenLine className="size-3.5" /> {t("youChanged")}
          </span>
          {changed.map((c) => (
            <StatusChip key={c.label} tone="neutral">
              {changeLabel(c.label)}
            </StatusChip>
          ))}
          {report.nextPdf ? (
            <StatusChip tone="neutral" icon={FileText}>
              {t("newPdf.chip")}
            </StatusChip>
          ) : null}
        </div>
      ) : null}
      <ul className="divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border-subtle">
        {correction.results.map((r) => (
          <CheckRow key={r.checkId} name={r.name} result={r} advice={(stage === "failed" || stage === "review") && !overruled.has(r.checkId)} />
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="outline" asChild>
          <Link href={pageHref ?? `/papers/${report.key}`} {...(pageHref && { target: "_blank", rel: "noopener noreferrer" })}>
            {t("openPage")} <ArrowUpRight />
          </Link>
        </Button>
        <Button variant="outline" onClick={() => setDiscarding(true)}>
          <Trash2 /> {t("discardChanges")}
        </Button>
        {stage === "failed" ? (
          <Button variant="outline" onClick={() => setAsking(true)}>
            <ReviewQueueIcon /> {t("requestReview")}
          </Button>
        ) : null}
        <Button variant={stage === "review" ? "outline" : "default"} onClick={onEdit}>
          <PenLine /> {t("editChanges")}
        </Button>
      </div>
      <Problem className="pt-3">{problem}</Problem>
      {/* Only where a review can be asked for: an address that still names the dialog opens nothing anywhere else. */}
      <ReviewRequestDialog open={asking && stage === "failed"} onClose={() => setAsking(false)} onSend={onRequestReview} />
      <AlertDialog open={discarding} onOpenChange={setDiscarding}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discardBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("keepThem")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => (say(null), void onDiscard().then(() => undefined, failed(t("changesDiscardFailed"))))}>{t("discard")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * The report as it will stand: the cover its page wears, which opens the PDF once there is one, with its DOI and
 * what's on its record under it.
 */
function ReportCover({ basics, report, slot }: { basics: Basics; report: Report | null; /** Given the element under the cover, on a wide page, where a step shows what it is working out. */ slot?: (element: HTMLDivElement | null) => void }) {
  const t = useTranslations("publishReports.flow");
  const called = useIdName();
  const format = useFormatter();
  const m = report?.metadata;
  const live = report?.step === "done" && report.status === "live";
  const tLead = useTranslations("publishReports.lead");
  // Where its DOI leads, once its details lead it past its page: the official page, after the banner's wait or at once.
  const landing = report?.registration.crossref && m && landingPlaceOf(m) !== "page" && m.landing!.url.trim() ? m.landing! : null;
  const landingHost = (() => {
    try {
      return landing ? new URL(landing.url.trim()).hostname.replace(/^www\./, "") : null;
    } catch {
      return null;
    }
  })();
  // A report wears the series it was signed in, whatever its workspace's series is now. A new one has the series it would be signed in.
  const series = report?.series ?? basics.series;
  // The report's facts, as rows of a label and its value, as the bill under them reads.
  const facts: CoverFact[] = [
    ...(live ? [{ id: "status", label: t("status"), value: <span className="inline-flex items-center gap-1 font-medium ink-success"><BadgeCheck className="size-3.5" />{t("live")}</span> }] : []),
    ...(landing && landingHost ? [{ id: "landing", label: tLead("leadsTo"), value: landing.place === "notice" ? tLead("leadsToAfter", { host: landingHost, seconds: NOTICE_SECONDS }) : landingHost, href: landing.url.trim() }] : []),
    ...(report?.pdf?.pages !== undefined ? [{ id: "pdf", label: t("steps.upload"), value: t("pages", { count: report.pdf.pages }) }] : []),
    ...(report ? [{ id: "agreement", label: t("steps.agreement"), value: t("version", { version: report.agreementVersion }), href: `/publish/agreements/${report.key}`, why: t("agreementVersionWhy") }] : []),
    ...(report?.checksVersion ? [{ id: "checks", label: t("steps.checks"), value: t("version", { version: report.checksVersion }), why: t("checksVersionWhy") }] : []),
    // What was chosen when it was signed, kept in sight on the steps after, where the choices are locked. Live, the
    // screen shows both itself: the archive's chip, and who gets the file while that can still open further.
    ...(report && !(live && report.mayChange && fileCanOpen(report.licence, report.fileAccess)) ? [{ id: "file", label: t("fileAccess.short"), value: report.fileAccess.mode === "embargo" ? t("fileAccess.until", { date: embargoDate(format, report.fileAccess.until, "medium") }) : t(`fileAccess.${report.fileAccess.mode}`) }] : []),
    ...(report?.registration.zenodo && !live ? [{ id: "archive", label: t("archive.label"), value: t(report.archiveIn === "openscholar" ? "archive.openscholar" : report.archiveIn === "mine" ? "archive.own" : "archive.signers") }] : []),
  ];
  return (
    <CoverColumn
      cover={
        <PaperCover
          className={COVER_SIZE}
          {...REPORT_COVER}
          title={m?.title || t("yourTitle")}
          authors={m?.authors.filter(isAuthor).map((a) => a.name).filter(Boolean) ?? []}
          source={namedOf(series)}
          year={m?.date ? Number(m.date.slice(0, 4)) : null}
          type="report"
          // The picture of the PDF's first page takes the title page's place once it's made.
          image={report?.coverUrl ?? null}
          shape={report?.coverShape ?? null}
          href={report?.pdf?.url ?? null}
          pdf={!!report?.pdf?.url}
        />
      }
      // Whole, wrapping at its seams: the part an author typed in is the end of it.
      line={<p dir="ltr" className={cn("font-mono text-xs [overflow-wrap:break-word]", report && printedOf(report) ? "text-foreground" : "text-muted-foreground")}>{(report && printedOf(report)?.short && breakable(printedOf(report)!.short)) || t("noDoi", { id: called })}</p>}
      issn={issnOf(series)}
      facts={facts}
      slot={slot}
    />
  );
}

/** The cover's width in its column: small beside its caption on a narrow card, the column's own on a wide one. */
export const COVER_SIZE = "w-28 shrink-0 @3xl:w-full";

/** A fact under the cover: a label and its value, which may lead somewhere or say what it means on hover or focus. */
export type CoverFact = { id: string; label: string; value: ReactNode; href?: string; /** What the value means, on hover or focus. */ why?: string };

/** The column beside the steps: the cover, what the report is cited by, its series' ISSN, its facts, and a place for a step's own (the bill). */
export function CoverColumn({ cover, line, issn, facts, slot, children }: { /** A `PaperCover` of `COVER_SIZE`. */ cover: ReactNode; /** What the report is cited by, under the cover. */ line?: ReactNode; issn: string; facts: CoverFact[]; /** Given the element under the facts, on a wide page, where a step shows what it is working out. */ slot?: ((element: HTMLDivElement | null) => void) | undefined; /** Under the facts, after the slot. */ children?: ReactNode }) {
  const t = useTranslations("publishReports.flow");
  // Its height on the grid it stands in (`--cover-height`), which a screen beside it fills to stand level with it. A
  // ResizeObserver, as the cover, its facts and its bill grow.
  const aside = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = aside.current;
    const grid = element?.parentElement;
    if (!element || !grid) return;
    const set = () => grid.style.setProperty("--cover-height", `${element.offsetHeight}px`);
    set();
    const observer = new ResizeObserver(set);
    observer.observe(element);
    return () => {
      observer.disconnect();
      grid.style.removeProperty("--cover-height");
    };
  }, []);
  return (
    // Beside the steps on a wide card; under them on a narrow one, the cover small with its caption next to it, or above
    // it on a phone at large text, where the cover would leave the caption and the bill no room. The query reads the
    // page, which is under 18rem on a phone only from 125% text: at 150% on a 390px phone the caption beside the cover
    // was 100px. Once the page is under 22rem, from 112.5% text on a 390px phone, a fact or a bill line too long for its
    // row puts its value under its label, and a label too long for the caption wraps instead of being cut, nested ones
    // such as the Stripe credit's included: at 112.5% and 125% the cover is still beside a caption of 118 to 172px, where
    // "Agreement" was cut to "A…". At normal text (22.5rem on a 360px phone) every row stays as it was. As the page
    // scrolls it stays under the page's bar, as far from it as it is from the card's edge.
    <aside ref={aside} className="flex items-start gap-4 max-sm:@max-[18rem]:flex-col @3xl:sticky @3xl:top-[calc(var(--app-navbar-height)+var(--page-header-height,4rem)+1.5rem)] @3xl:block @3xl:self-start">
      {cover}
      <div className="min-w-0 flex-1 max-sm:@max-[18rem]:w-full max-sm:@max-[22rem]:[&_dl>div]:flex-wrap max-sm:@max-[22rem]:[&_dt]:whitespace-normal max-sm:@max-[22rem]:[&_dt_.truncate]:whitespace-normal @3xl:mt-4">
        {line}
        {issn ? (
          <p className="mt-0.5 flex items-center gap-0.5 text-xs text-muted-foreground">
            {t("issn", { issn: issn })}
            <FieldHelp field="issn" />
          </p>
        ) : null}
        {facts.length > 0 ? (
          <dl className="mt-4 space-y-1.5 border-t border-border-subtle pt-3 text-sm">
            {facts.map((fact) => (
              <div key={fact.id} className="fade-enter flex items-baseline justify-between gap-3">
                {/* The labels are a word each and keep it; a long value ("Embargoed until Nov 20, 2027") wraps instead. */}
                <dt className="shrink-0 text-muted-foreground">{fact.label}</dt>
                <dd className="min-w-0 text-end tabular-nums">
                  {fact.why && !fact.href ? (
                    <TooltipHint label={fact.why}>
                      <span tabIndex={0} className="cursor-help rounded-sm underline decoration-border decoration-dotted underline-offset-4 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">{fact.value}</span>
                    </TooltipHint>
                  ) : fact.href ? (
                    // The agreement as signed, in a tab of its own to read, save or print.
                    <TooltipHint label={fact.why}>
                      <Link href={fact.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded-sm underline-offset-2 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                        {fact.value} <ArrowUpRight className="size-3" />
                      </Link>
                    </TooltipHint>
                  ) : (
                    fact.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {/* Where a step shows what it is working out, on a wide page: the agreement's bill. */}
        <div ref={slot} />
        {children}
      </div>
    </aside>
  );
}
