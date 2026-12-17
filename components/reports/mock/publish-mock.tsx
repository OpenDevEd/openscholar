"use client";

// A mock of publishing a report with its PDF first (mock/publish-choices). Today the agreement asks for the licence,
// who gets the file, the identifiers and the payment before anything is uploaded, and the DOI has a step of its own
// so it can be printed in the PDF. Here the PDF comes first, every choice starts made and is said in plain words, and
// the identifiers are a list of their own in the page, where one can be added after the report is live.
//
// Nothing of the report is saved. The series, its prices, its agreement and the workspace's balance are read for real;
// the report is one of two real ones (samples.ts). The details, the checks, paying, a PDF sent again and changes to a
// live report are the flow's own components, drawn for a report made up from what is chosen here (fake.ts); what can
// go another way at each step is picked in the mock's bar (situations.ts).

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "convex/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { parseAsBoolean, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useFormatter, useTranslations } from "next-intl";
import { useUser } from "@clerk/nextjs";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { ListLoading } from "@/components/evidence-libraries/list-controls";
import { BadgeCheck, CircleCheck, CircleX, FileText, FileUp, FlaskConical, PenLine, PublishIcon, ReviewQueueIcon, RotateCcw, Settings2, Share2, ShieldCheck } from "@/components/icons";
import { PaperCover } from "@/components/papers/paper-cover";
import { DetailsStep } from "@/components/reports/details-step";
import { fileCanOpen } from "@/components/reports/file-access-choice";
import { IntakeClosedPage, IntakeNotice, IntakeOpen, IntakeShut, useIntakeShut } from "@/components/reports/intake-notice";
import { ANOTHER, type LicencePick } from "@/components/reports/licence-choice";
import { NewPdf } from "@/components/reports/new-pdf";
import { Bill, PaidBill, type Funds, type Paid } from "@/components/reports/payment-choice";
import { COVER_SIZE, ChangesWaiting, Checks, CoverColumn, IdName, KeptNotice, PdfNotice, Trail, WaitingElsewhere, fillsWindow, useCostWords, useOffered, usePicked, useStartShut, type CoverFact, type Quote, type Report, type Starts } from "@/components/reports/publish-flow";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { EASE } from "@/lib/motion";
import { REPORT_COVER } from "@/lib/papers/cover";
import { fillAgreement } from "@/lib/reports/agreement";
import { embargoDate } from "@/lib/reports/file-dates";
import { identifierName } from "@/lib/reports/identifiers";
import type { IntakeState } from "@/lib/reports/intake";
import { reportPaper } from "@/lib/reports/report-paper";
import { DEFAULT_LICENCE, NOTICE_SECONDS, blankDetails, fileAccessOf, fullTitle, isAuthor, landingPlaceOf, licenceName, payment, pickedLicence, priceOf, readOver, withFoundDois, type CheckResult, type ChangeStage, type FileAccess, type Licence, type Metadata, type PayWith } from "@/lib/reports/report";
import { bylineOf, issnOf, namedOf } from "@/lib/reports/settings";
import { cn } from "@/lib/utils";
import { useWorkspaceSlug, workspaceHref } from "@/lib/workspaces/href";
import { inWorkspace, useWorkspace, useWorkspaceScope } from "@/lib/workspaces/url";
import { useCurrentWorkspace, useWorkspaces } from "@/components/workspaces/parts";
import { TooltipHint } from "@/components/ui/tooltip";
import { UploadsElsewhere } from "@/lib/files/upload";
import { checksOf, declined, holdUploads, outcomeOf, pause, pdfOf, quoteOf, reportOf, resultsOf, termsOf, type Told } from "./fake";
import { OFFER, landingsOf, type Offer } from "./place";
import { SAMPLES, SAMPLE_IDS, type Sample, type SampleId } from "./samples";
import { SITUATION, SITUATIONS, type SituationId, type Situations } from "./situations";
import { signedKey, type SignedCopy } from "./signed-mock";
import { Agreement, Live, Sharing, Upload, firstPicks, getsOf, standingOf, type Basics, type LinkId, type Picks, type Standing } from "./steps";

const STEPS = [
  { id: "upload", icon: FileUp },
  { id: "details", icon: FileText },
  { id: "sharing", icon: Share2 },
  { id: "agreement", icon: PenLine },
  { id: "checks", icon: ShieldCheck },
  { id: "live", icon: BadgeCheck },
] as const;
type StepId = (typeof STEPS)[number]["id"];
const STEP_IDS = STEPS.map((step) => step.id);
const at = (step: StepId) => STEP_IDS.indexOf(step);

/** Where the mock is, in the page's address: a reload, a link and the browser's Back all land on the same screen. */
const PLACE = {
  step: parseAsStringLiteral(STEP_IDS).withDefault("upload"),
  report: parseAsStringLiteral(SAMPLE_IDS).withDefault("heritage"),
  /** A reviewer approves every report, and every identifier asked for after it is live. */
  review: parseAsBoolean.withDefault(false),
  /** A service Openscholar didn't offer when the report was published is offered now. */
  later: parseAsBoolean.withDefault(false),
  ...OFFER,
  ...SITUATION,
};
type Place = { step: StepId; report: SampleId; review: boolean; later: boolean } & Offer & Situations;

/** A workspace with nothing in its publication balance and a card saved, for someone signed out. */
const NO_FUNDS: Funds = { balance: 0, parts: [], credit: 0, cardSaved: true, currency: null };
const DAY_MS = 24 * 60 * 60 * 1000;
/** How long after it goes live a report's PDF can be replaced: Zenodo's window. */
const PDF_DAYS = 30;
/** References the lookup of their DOIs goes through at a time. */
const LOOKED_AT_ONCE = 6;

/** The details with the DOIs a lookup found for these references, by their words. */
const withDois = (m: Metadata, found: Map<string, string>): Metadata => {
  if (!m.citations || !found.size) return m;
  const citations = m.citations.map((reference) => (!reference.doi && found.has(reference.text) ? { ...reference, doi: found.get(reference.text)! } : reference));
  return { ...m, citations, references: [...new Set(citations.flatMap((reference) => reference.doi ?? []))] };
};

export function PublishMock() {
  const basics = useQuery(api.reports.settings.forAuthors, useWorkspaceScope());
  const [place, setPlace] = useQueryStates(PLACE, { history: "push" });
  const t = useTranslations("publishReports.flow");
  // All a first screen shows is read before it is shown, as the flow's own page waits: the workspaces someone may
  // publish for and what their balance pays, so neither arrives in a screen already up.
  const { isLoaded, isSignedIn } = useUser();
  const workspaceId = useWorkspace();
  const [now] = useState(() => Math.floor(Date.now() / 60_000) * 60_000);
  const { data: starts } = useProtectedQuery(api.reports.flow.starts, inWorkspace(workspaceId, { now }));
  const workspaces = useWorkspaces();
  const current = useCurrentWorkspace();
  if (!basics || !isLoaded || (isSignedIn && (starts === undefined || workspaces.list === undefined || current === undefined))) {
    return (
      <LibraryPageShell icon={null} title="">
        <ListLoading label={t("publish")} />
      </LibraryPageShell>
    );
  }
  // Another report is another walk: everything chosen for the last one goes.
  return <Flow key={place.report} basics={basics} starts={starts ?? null} place={place} setPlace={(next) => void setPlace(next)} />;
}

function Flow({ basics: ours, starts, place, setPlace }: { basics: Basics; starts: Starts | null; place: Place; setPlace: (next: Partial<Place>) => void }) {
  const { step, report: sampleId, review, later, start: starting, pdf: pdfGoes, checks: checksGo, pay, registers: registering, ...offer } = place;
  const t = useTranslations("publishReports.flow");
  const tLead = useTranslations("publishReports.lead");
  const format = useFormatter();
  const reduce = useReducedMotion();
  const { user } = useUser();
  const sample: Sample = SAMPLES[sampleId];
  const eligible = sample.heritage !== null;
  const workspaceId = useWorkspace();
  const slug = useWorkspaceSlug();
  // The day the agreement is dated, and a live report opened by its address went live three days before.
  const [now] = useState(Date.now);

  // The workspace the report would belong to, for someone in more than one: its series, prices, agreement and balance
  // are read as it is picked (`usePicked`), the last ones staying up, dimmed, meanwhile.
  const [into, setInto] = useState<Id<"workspaces"> | null>(null);
  const offered = useOffered(into, workspaceId);
  const picked = usePicked(into, workspaceId);
  const settled = offered.chosen ? (picked.theirs && picked.there ? { basics: picked.theirs, day: picked.there as Starts | null } : null) : { basics: ours, day: starts };
  const [last, setLast] = useState(settled ?? { basics: ours, day: starts });
  if (settled && (settled.basics !== last.basics || settled.day !== last.day)) setLast(settled);
  const { basics, day } = settled ?? last;
  const settling = !settled;
  const funds: Funds = day ?? NO_FUNDS;
  const payer = offered.list?.find((listed) => listed.workspaceId === offered.workspaceId);

  // The PDF: a screen opened by its address past the upload has it already, with its references' DOIs looked up.
  const [pdf, setPdf] = useState<"none" | "sending" | "reading" | "read">(step === "upload" ? "none" : "read");
  // What became of the last PDF sent, where it wasn't read.
  const [after, setAfter] = useState<"offline" | "unopened" | "stuck" | null>(null);
  // A scan, which gives no details; and details kept from the PDF this one replaced.
  const [textless, setTextless] = useState(false);
  const [kept, setKept] = useState(false);
  // The form drawn anew, when its details are read again.
  const [drawn, setDrawn] = useState(0);
  // Files sent here (supplements, a PDF that replaces the live one) stay in the browser.
  const uploads = useMemo(holdUploads, []);
  useEffect(() => () => uploads.release(), [uploads]);
  const unprinted = useMemo(() => (sample.metadata.citations ?? []).filter((reference) => !reference.doi).map((reference) => reference.text), [sample]);
  const allFound = useMemo(() => new Map(sample.lookup.map((found) => [found.text, found.doi])), [sample]);
  const [m, setM] = useState<Metadata>(() => (step === "upload" ? sample.metadata : withDois(sample.metadata, allFound)));
  // How far the lookup of its references' DOIs has got, which goes on while the details are checked.
  const [looked, setLooked] = useState<number | null>(step !== "upload" && unprinted.length ? unprinted.length : null);

  // What is chosen for it, each starting on the most open choice.
  const [licence, setLicence] = useState<LicencePick>(DEFAULT_LICENCE);
  const [access, setAccess] = useState<FileAccess | null>(null);
  const [picks, setPicks] = useState<Picks>(() => firstPicks(offer, eligible));
  // The DOI held for it, which its author changes where the series lets them.
  const [doi, setDoi] = useState(sample.doi);
  // The author thinks the reader was wrong about what the report is, and asks a reviewer for a DOCiD.
  const [asked, setAsked] = useState(false);
  const [by, setBy] = useState<"added" | "self">("added");
  // The PDF sent again with the line in it, by an author who adds it themselves.
  const [again, setAgain] = useState<"no" | "sending" | "yes">("no");
  const [name, setName] = useState(user?.fullName ?? "");

  const chosen: Licence | null = licence === ANOTHER ? null : pickedLicence(licence);
  const named = chosen ?? DEFAULT_LICENCE;
  const price = chosen ? priceOf(chosen, basics.prices) : basics.prices.other;
  const gets = getsOf(offer, picks, eligible);
  const registers = { crossref: gets.crossref, zenodo: gets.zenodo };
  const fileAccess = fileAccessOf(named, access);
  const bylineOff = basics.series.bylineOff;
  const own = picks.own?.trim() || null;
  // What the line cites the report by: the DOI it has or gets, or its DOCiD, or nothing, where it has neither.
  const address = own ? `https://doi.org/${own}` : gets.crossref ? `https://doi.org/${doi}` : gets.zenodo ? `https://doi.org/10.5281/zenodo.${sample.zenodo}` : gets.docid ? `https://hdl.handle.net/${sample.docid}` : null;
  const byline = address ? bylineOf(basics.series, address, named) : bylineOf({ ...basics.series, byline: basics.series.byline.replace(/,?\s*\{doi\}/, "") }, "", named);
  const authors = m.authors.filter(isAuthor).map((a) => a.name).filter(Boolean);

  // The agreement's tick is for the agreement as it reads: with another licence, other links, another workspace or
  // another DOI it reads otherwise, and asks again. Signed, it is signed for the same.
  const choices = JSON.stringify([licence, access, picks, bylineOff ? null : by, doi, offered.workspaceId ?? null]);
  const [ticked, setTicked] = useState<string | null>(at(step) > at("agreement") ? choices : null);
  const [signedFor, setSignedFor] = useState<string | null>(at(step) > at("agreement") ? choices : null);
  const signed = signedFor === choices;

  // The checks: answering one after another, then what they said, and what a reviewer made of it.
  const [run, setRun] = useState<{ of: "report" | "changes"; answered: number } | null>(step === "checks" ? { of: "report", answered: 0 } : null);
  const [verdict, setVerdict] = useState<{ approved?: boolean; declined?: string; asked?: boolean; request?: { comment: string; at: number } }>({});
  // What pays and the code applied, kept with the report; a payment begun on Stripe's page and not made.
  const [paying, setPaying] = useState<{ payWith: PayWith | null; voucher: Quote | null }>({ payWith: null, voucher: null });
  const [pending, setPending] = useState<string | null>(null);
  const [paid, setPaid] = useState<Paid | null>(null);
  // Only right after Publish does the live screen play its moment and register its links.
  const [fresh, setFresh] = useState(false);
  const [activatedAt, setActivatedAt] = useState(() => now - 3 * DAY_MS);
  const [standing, setStanding] = useState<Record<LinkId, Standing>>(() => standingOf(getsOf(offer, firstPicks(offer, eligible), eligible), "registered"));
  const [liveAccess, setLiveAccess] = useState<FileAccess | null>(null);
  // Changes to the live report: the form open, what is typed in it, the changes sent and where they stand, and a new PDF.
  const [correcting, setCorrecting] = useState(false);
  const [trying, setTrying] = useState<Metadata | null>(null);
  const [attempt, setAttempt] = useState<Metadata | null>(null);
  const [correction, setCorrection] = useState<{ metadata: Metadata; results: CheckResult[]; at: number; request?: { comment: string; at: number }; declined?: { at: number; note?: string } } | null>(null);
  const [changes, setChanges] = useState<ChangeStage | null>(null);
  const [correctedAt, setCorrectedAt] = useState<number | null>(null);
  const [nextPdf, setNextPdf] = useState<NonNullable<Report["nextPdf"]> | null>(null);
  const [nextRead, setNextRead] = useState<Metadata | null>(null);

  const live = step === "live";
  const uploaded = pdf === "read";
  const told: Told = {
    sample,
    series: { name: basics.series.name, issn: basics.series.issn, publisher: basics.series.publisher },
    metadata: m,
    licence: named,
    fileAccess: live ? (liveAccess ?? fileAccess) : fileAccess,
    gets,
    doi: own ?? (gets.crossref ? doi : gets.zenodo ? `10.5281/zenodo.${sample.zenodo}` : ""),
    byline,
    bylineOff,
    bylineBy: by,
    signer: name,
    signedAt: now,
    agreementVersion: basics.agreement.version,
    humanReview: review,
  };
  const results = useMemo(() => resultsOf(checksGo, { bylineOff, byline, doi: told.doi, licence: named, sample }), [checksGo, bylineOff, byline, told.doi, named, sample]);
  // Changes to a live report are checked without Already published: it is published already (settings.ts `checksOf`).
  const changeResults = useMemo(() => results.filter((result) => result.checkId !== "published"), [results]);
  const outcome = outcomeOf(results);
  const report = reportOf(told, {
    status: verdict.declined !== undefined ? "declined" : outcome.status,
    ...(verdict.approved && { approved: true }),
    ...(outcome.flagged && { flagged: true }),
    asked: !!verdict.asked,
    ...(verdict.request && { reviewRequest: verdict.request }),
    ...(verdict.declined !== undefined && { note: verdict.declined }),
    results,
  });
  const terms = termsOf({ funds, price, pay, organization: payer?.kind === "organization" ? payer.name : null, chosen: paying, pending });
  /** What the report's price comes to as it would be paid now. */
  const sumOf = (payWith: PayWith, off: number) => payment({ price, balance: funds.balance, payWith: funds.balance === 0 ? "card" : payWith, off, credit: funds.credit, cardSaved: terms.cardSaved });
  const paidAs = (payWith: PayWith, code: string | undefined): Paid => {
    const sum = sumOf(payWith, code ? (paying.voucher?.off ?? 0) : 0);
    return { price, addOns: [], fromBalance: sum.fromBalance, kept: sum.spare, byCredit: sum.fromCredit, byCard: sum.due, code: code ?? null, receipt: sum.due > 0 };
  };

  const go = (next: StepId) => {
    setPlace({ step: next });
    window.scrollTo({ top: 0 });
  };
  /** Every other choice made in the bar and in the publisher's settings is kept: only the walk starts over. */
  const search = useSearchParams();
  const restart = () => {
    const keptChoices = new URLSearchParams(search);
    keptChoices.delete("step");
    window.location.assign(`${window.location.pathname}?${keptChoices}`);
  };
  const runChecks = () => {
    setVerdict({});
    setPending(null);
    setRun({ of: "report", answered: 0 });
    go("checks");
  };
  // Another answer picked in the bar while the checks' step is up runs them again.
  const [ranAs, setRanAs] = useState(checksGo);
  if (ranAs !== checksGo) {
    setRanAs(checksGo);
    if (step === "checks") {
      setVerdict({});
      setRun({ of: "report", answered: 0 });
    }
  }
  const publish = (as: Paid) => {
    setPaid(as);
    setFresh(true);
    setLiveAccess(null);
    setActivatedAt(Date.now());
    setStanding({ ...standingOf(gets, "registering"), ...(!gets.docid && asked && review && { docid: "waiting" as const }) });
    go("live");
  };

  // The upload, then the reading: each takes a moment, as the real ones do, and ends as the bar says it does.
  useEffect(() => {
    if (pdf !== "sending" && pdf !== "reading") return;
    const timer = setTimeout(
      () => {
        if (pdf === "sending") {
          if (pdfGoes !== "offline") return setPdf("reading");
          setPdf(kept ? "read" : "none");
          return setAfter("offline");
        }
        if (pdfGoes === "unopened" || pdfGoes === "stuck") {
          setPdf("none");
          return setAfter(pdfGoes);
        }
        setPdf("read");
        setTextless(pdfGoes === "textless");
        // A PDF sent in place of one already read keeps the details there were (`KeptNotice`); a first one gives its own.
        if (!kept) {
          setM(pdfGoes === "textless" ? blankDetails(sample.file, new Date().toISOString().slice(0, 10)) : sample.metadata);
          setLooked(pdfGoes === "textless" || !unprinted.length ? null : 0);
        }
        setDrawn((n) => n + 1);
        setPlace({ step: "details" });
      },
      pdf === "sending" ? 1100 : pdfGoes === "stuck" ? 4200 : 2400,
    );
    return () => clearTimeout(timer);
    // Only the PDF's own steps: what the bar says is read when each ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf]);
  // The lookup of its references' DOIs, a few at a time, each found one put in the details as it is found.
  useEffect(() => {
    if (looked === null || looked >= unprinted.length) return;
    const timer = setTimeout(() => {
      const chunk = unprinted.slice(looked, looked + LOOKED_AT_ONCE);
      const found = new Map(chunk.flatMap((text) => (allFound.has(text) ? [[text, allFound.get(text)!] as const] : [])));
      if (found.size) setM((was) => withDois(was, found));
      setLooked(looked + chunk.length);
    }, 450);
    return () => clearTimeout(timer);
  }, [looked, unprinted, allFound]);
  useEffect(() => {
    if (again !== "sending") return;
    const timer = setTimeout(() => setAgain("yes"), 1400);
    return () => clearTimeout(timer);
  }, [again]);
  // The checks answer one after another. A report's then says where it stands; changes go live, or wait.
  useEffect(() => {
    if (!run) return;
    const total = run.of === "report" ? results.length : changeResults.length;
    const timer = setTimeout(
      () => {
        if (run.answered < total) return setRun({ ...run, answered: run.answered + 1 });
        setRun(null);
        if (run.of === "report" || !attempt) return;
        const said = outcomeOf(changeResults);
        setCorrecting(false);
        setTrying(null);
        if (said.status === "passed" && !said.flagged && !review) {
          // With every check passed and no reviewer to wait for, the changes are the report's at once.
          setM(attempt);
          setCorrectedAt(Date.now());
          setCorrection(null);
          setChanges(null);
          setNextPdf(null);
          setNextRead(null);
        } else {
          setCorrection({ metadata: attempt, results: changeResults, at: Date.now() });
          setChanges(said.status === "failed" ? "failed" : "review");
        }
        setAttempt(null);
      },
      run.answered < total ? 650 : 400,
    );
    return () => clearTimeout(timer);
    // The run alone: what it is checking is the same until it ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  const awaited = (Object.keys(standing) as LinkId[]).filter((id) => standing[id] === "registering").join(" ");
  useEffect(() => {
    if (!awaited) return;
    const timer = setTimeout(() => setStanding((was) => Object.fromEntries((Object.keys(was) as LinkId[]).map((id) => [id, was[id] === "registering" ? "registered" : was[id]])) as Record<LinkId, Standing>), 2600);
    return () => clearTimeout(timer);
  }, [awaited]);
  // The agreement as signed, kept in this browser for the page the cover's Agreement leads to (signed-mock.tsx).
  const signedCopy: SignedCopy = { text: basics.agreement.text, version: basics.agreement.version, bylineOff, feeOff: price === 0, series: basics.series.name, publisher: basics.series.publisher, signer: name, signedAt: now, byline, licence: named, services: (["crossref", "zenodo", "docid"] as const).filter((id) => gets[id]), ownArchive: false, doi: told.doi, title: fullTitle(m), authors, pages: sample.pages, onBehalfOfAll: true };
  const keepSigned = () => {
    try {
      window.localStorage.setItem(signedKey(sample.key), JSON.stringify({ ...signedCopy, signedAt: Date.now() }));
    } catch {
      // A browser that keeps nothing shows the agreement's page without it.
    }
  };
  useEffect(() => {
    // A screen opened by its address past the agreement was signed before: its copy is the choices as they stand.
    if (at(step) > at("agreement") && !window.localStorage.getItem(signedKey(sample.key))) keepSigned();
    // Once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // New reports closed, the day's limit used up, or reports waiting elsewhere, as the bar says.
  const intake: IntakeState = useMemo(() => (starting === "closed" ? { open: false, why: "full", reopensAt: Math.ceil((now + 1) / DAY_MS) * DAY_MS + 9 * 60 * 60 * 1000 } : { open: true }), [starting, now]);
  const intakeShut = useIntakeShut(intake);
  const startShut = useStartShut({ theirs: null, day: starting === "limit" ? { ...(day ?? { ...NO_FUNDS, kind: "personal" as const }), perDay: 2, left: 0 } : null, plans: workspaceHref(offered.chosen ? offered.chosen.slug : slug, "/pricing") });
  const elsewhere = offered.list?.find((listed) => listed.kind === "organization" && listed.workspaceId !== offered.workspaceId);
  const waitingElsewhere = starting === "waiting" ? [{ name: elsewhere?.name ?? "Open Development & Education", slug: elsewhere?.slug ?? "opendeved", ready: 2, unfinished: 0 }, { name: "", slug: null, ready: 0, unfinished: 1, only: "R100031" }] : [];
  const cost = useCostWords()({ prices: basics.prices, added: 0, spendable: funds.balance !== 0, payer: offered.list && offered.list.length > 1 ? payer : undefined });

  const waiting = (Object.keys(standing) as LinkId[]).filter((id) => standing[id] === "waiting");
  // A registrar that refuses, as the bar says, refuses the DOI: the rest is taken.
  const shownStanding = registering === "refused" && standing.doi === "registered" ? { ...standing, doi: "refused" as const } : standing;
  const shownAccess = live ? (liveAccess ?? fileAccess) : fileAccess;
  const landing = gets.crossref && landingPlaceOf(m) !== "page" && m.landing?.url.trim() ? m.landing : null;
  const landingHost = (() => {
    try {
      return landing ? new URL(landing.url.trim()).hostname.replace(/^www\./, "") : null;
    } catch {
      return null;
    }
  })();
  const facts: CoverFact[] = [
    ...(live ? [{ id: "status", label: t("status"), value: <span className="inline-flex items-center gap-1 font-medium ink-success"><BadgeCheck className="size-3.5" />{t("live")}</span> }] : []),
    ...(landing && landingHost && at(step) > at("sharing") ? [{ id: "landing", label: tLead("leadsTo"), value: landing.place === "notice" ? tLead("leadsToAfter", { host: landingHost, seconds: NOTICE_SECONDS }) : landingHost, href: landing.url.trim() }] : []),
    ...(uploaded ? [{ id: "pdf", label: t("steps.upload"), value: t("pages", { count: sample.pages }) }] : []),
    // The agreement as signed, in a tab of its own to read, save or print.
    ...(at(step) > at("agreement") ? [{ id: "agreement", label: t("steps.agreement"), value: t("version", { version: basics.agreement.version }), href: `/publish/mock/agreement?report=${sample.key}`, why: t("agreementVersionWhy") }] : []),
    ...(at(step) > at("sharing") && !(live && fileCanOpen(named, liveAccess ?? fileAccess)) ? [{ id: "file", label: t("fileAccess.short"), value: shownAccess.mode === "embargo" ? t("fileAccess.until", { date: embargoDate(format, shownAccess.until, "medium") }) : t(`fileAccess.${shownAccess.mode}`) }] : []),
  ];
  // The checks' step draws the bill itself, under the cover, once the report is ready to be paid for (`Checks`).
  const billByChecks = step === "checks" && !run && report.stage === "ready" && terms.admin && !pending;
  const bill = (className: string, boxed: boolean) => (price > 0 ? <Bill boxed={boxed} className={className} licence={chosen ? licenceName(chosen) : t("licence.other")} price={price} funds={funds} owner={terms.organization} payWith={paying.payWith ?? "balance"} code={paying.voucher} note={t("payment.later")} /> : null);
  const [beside, setBeside] = useState<HTMLDivElement | null>(null);

  // What a reviewer, or an admin of the organization, has to decide now.
  const decides = step === "checks" && !run ? (report.stage === "review" || (report.stage === "failed" && report.asked) ? ("report" as const) : report.stage === "ready" && !terms.admin ? ("activation" as const) : null) : live && !run && !correcting && correction && (changes === "review" || (changes === "failed" && correction.request)) ? ("changes" as const) : live && waiting.length ? ("links" as const) : null;
  // The screen shown, for the page's change from one to the next.
  // The report's checks answer on the screen that then says what they came to, as the flow's do: one screen, so the
  // bill under the cover passes from the page to the checks' own bar without a gap.
  const screen = step === "checks" ? "checks" : live ? (run ? "running" : correcting ? "correct" : correction ? "changes" : "live") : step;
  // The checks as they answer, for the report or for changes to it.
  const answering = run ? checksOf(bylineOff).filter((check) => run.of === "report" || check.id !== "published").map((check, i) => ({ id: check.id, name: check.name, result: i < run.answered ? (run.of === "report" ? results : changeResults)[i] : undefined })) : [];
  // A first screen that can't start a report is the closed page, as the flow's own is.
  const closed = !intake.open && step === "upload" && !uploaded;
  // The registrars its details are filled in for: before they are picked, every one the report could have.
  const registrars = signed ? { crossref: gets.crossref, zenodo: gets.zenodo, docid: gets.docid } : { crossref: offer.crossref !== "off", zenodo: offer.zenodo === "with" ? offer.crossref !== "off" : offer.zenodo !== "off", docid: eligible && offer.docid !== "off" };
  const writing = textless ? undefined : { write: async () => (await pause(2200), sample.written) };

  return (
    <UploadsElsewhere.Provider value={uploads}>
    <IntakeOpen.Provider value={intake}>
      <IdName.Provider value={identifierName(report.registration)}>
        <LibraryPageShell
          icon={PublishIcon}
          title={closed ? t("publish") : uploaded ? fullTitle(m) : t("newReport")}
          titleAside={uploaded ? <span className="font-mono text-xs text-muted-foreground">{sample.key}</span> : undefined}
          backHref="/publish?view=reports"
          backLabel={t("yourReports")}
          intro={
            closed ? undefined : (
              <>
                <Trail
                  failed={step === "checks" && !run && (report.stage === "failed" || report.stage === "declined")}
                  filled={(at(step) + (live ? 1 : 0.5)) / STEPS.length}
                  steps={STEPS.map((s, i) => {
                    const done = i < at(step) || (live && i === at(step));
                    // Every step done can be gone back to until the report is live, as the flow's own can.
                    const back = done && !live && !run && pdf === "read";
                    return { id: s.id, label: s.id === "sharing" ? "Sharing" : t(`steps.${s.id}`, { id: "doi" }), icon: done ? CircleCheck : s.id === "checks" && step === "checks" && !run && report.stage === "review" ? ReviewQueueIcon : s.icon, done, current: i === at(step) && !live, onClick: back ? () => go(s.id) : undefined };
                  })}
                />
                {/* New reports closed: a report already begun says why its Next and Publish wait, and when they open. */}
                <AutoHeight>{!intake.open && !live ? <div className="px-4 pb-4 sm:px-6"><IntakeNotice /></div> : null}</AutoHeight>
                {/* Reports that wait elsewhere, before a new one is begun. */}
                {step === "upload" ? <WaitingElsewhere waiting={waitingElsewhere} className="px-4 pb-4 sm:px-6" /> : null}
              </>
            )
          }
        >
          {closed ? (
            <IntakeClosedPage hasReports onReports={() => window.location.assign("/publish?view=reports")} />
          ) : (
            <div className="grid grid-cols-1 gap-8 p-4 sm:p-6 @3xl:grid-cols-[minmax(0,1fr)_13rem] @3xl:gap-10">
              <IntakeShut.Provider value={live ? null : intakeShut}>
                <AutoHeight>
                  <AnimatePresence mode="wait">
                    <motion.div key={screen} ref={fillsWindow} className="flex min-h-[max(var(--fill,0px),var(--cover-height,0px))] flex-col" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={reduce ? { duration: 0 } : { duration: 0.25, ease: EASE }}>
                      {step === "upload" ? (
                        <Upload
                          sample={sample}
                          pdf={pdf}
                          situation={pdfGoes}
                          after={after}
                          cost={`${cost.words}${cost.free ? "" : " Nothing is charged until the report goes live."}`}
                          review={basics.humanReview || review}
                          workspace={offered.list && offered.list.length > 1 && offered.workspaceId ? { list: offered.list, value: offered.workspaceId, onChange: setInto, free: cost.free } : null}
                          shut={startShut}
                          settling={settling}
                          onSend={() => {
                            setAfter(null);
                            // Sent in place of one already read, its details are kept as they were.
                            setKept(pdf === "read");
                            setPdf("sending");
                          }}
                          onNext={() => go("details")}
                        />
                      ) : step === "details" ? (
                        <>
                          {/* Who adds the line is chosen a step on, so nothing has been added to it yet. */}
                          <PdfNotice trouble={textless ? "textless" : undefined} lineAdded={false} onUpload={() => go("upload")} />
                          {kept ? (
                            <KeptNotice
                              onReadAgain={async () => {
                                await pause(1800);
                                setM(sample.metadata);
                                setLooked(unprinted.length ? 0 : null);
                                setKept(false);
                                setDrawn((n) => n + 1);
                                return null;
                              }}
                            />
                          ) : null}
                          <DetailsStep
                            // The details of another PDF are another form.
                            key={drawn}
                            initial={m}
                            licenceLater
                            unread={textless}
                            registrars={registrars}
                            words={{ title: "Check the details", intro: textless ? "Openscholar couldn't read these from your PDF. Fill them in by hand. The report's page shows all of it." : "Filled in from your PDF. Correct anything that's wrong and add what's missing. The report's page shows all of it." }}
                            // Signed already, with nothing it names changed since: the checks are next.
                            {...(signed ? {} : { onward: "Choose how it's shared" })}
                            writing={writing}
                            lookup={looked === null ? undefined : { total: unprinted.length, checked: looked, found: unprinted.slice(0, looked).filter((text) => allFound.has(text)).length, checking: unprinted.slice(looked, looked + LOOKED_AT_ONCE), running: looked < unprinted.length }}
                            // The files that go with the report, as the flow's own form has them.
                            supplements={{ key: sample.key, saved: m.supplements }}
                            onBack={() => go("upload")}
                            // Kept as it is typed, so Back and the trail lose nothing.
                            onSave={(typed) => setM((was) => withFoundDois({ ...was, ...typed }, was))}
                            onRun={async (next) => {
                              setM(next);
                              if (signed) runChecks();
                              else go("sharing");
                            }}
                          />
                        </>
                      ) : step === "sharing" ? (
                        <Sharing
                          basics={basics}
                          sample={sample}
                          review={review}
                          licence={licence}
                          onLicence={setLicence}
                          named={named}
                          access={access}
                          onAccess={setAccess}
                          registers={registers}
                          offer={offer}
                          gets={gets}
                          picks={picks}
                          onPicks={setPicks}
                          asked={asked}
                          onAsk={setAsked}
                          doi={doi}
                          onDoi={setDoi}
                          landing={m.landing}
                          onLanding={(next) => setM((was) => ({ ...was, landing: next }))}
                          byline={byline}
                          by={bylineOff ? null : by}
                          onBy={(next) => {
                            setBy(next);
                            setAgain("no");
                          }}
                          again={again}
                          onAgain={() => setAgain("sending")}
                          bill={bill("mt-6 @3xl:hidden", true)}
                          onBack={() => go("details")}
                          onNext={() => go("agreement")}
                        />
                      ) : step === "agreement" ? (
                        <Agreement
                          text={fillAgreement(basics.agreement.text, { name, date: new Date(now), byline, licence: named, services: signedCopy.services, ownArchive: false, title: fullTitle(m), authors, pages: sample.pages, series: basics.series.name, publisher: basics.series.publisher, bylineOff, feeOff: price === 0 })}
                          series={namedOf(basics.series)}
                          version={basics.agreement.version}
                          publisher={basics.series.publisher}
                          name={name}
                          onName={setName}
                          agreed={ticked === choices}
                          dropped={ticked !== null && ticked !== choices}
                          onAgreed={(on) => setTicked(on ? choices : null)}
                          onBack={() => go("sharing")}
                          onSign={() => {
                            setSignedFor(choices);
                            keepSigned();
                            runChecks();
                          }}
                        />
                      ) : run && step !== "checks" ? (
                        // The checks of changes to a live report as they answer: the flow's own screen.
                        <Checks rows={answering} report={null} humanReview={review} />
                      ) : step === "checks" ? (
                        <>
                          {!run && asked && report.stage === "review" ? (
                            <p role="status" className="mb-4 flex items-start gap-2.5 rounded-2xl bg-inset px-4 py-3 text-sm">
                              <ReviewQueueIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                              The reviewer also decides on the DOCiD you asked for.
                            </p>
                          ) : null}
                          <Checks
                            beside={beside}
                            // As they answer, then what they said.
                            rows={run ? answering : results.map((result) => ({ id: result.checkId, name: result.name, result }))}
                            report={run ? null : report}
                            humanReview={review}
                            terms={terms}
                            onActivate={async (payWith, code, _price, expect, otherCard) => {
                              await pause(1400);
                              if (pay === "declined" && expect > 0) throw declined();
                              // With no saved card, or another card this once, it is paid on Stripe's page: the mock
                              // stops where someone comes back from that page without having paid.
                              if (expect > 0 && (pay === "nocard" || otherCard)) {
                                const paidUrl = new URLSearchParams(search);
                                paidUrl.set("step", "live");
                                return setPending(`${window.location.pathname}?${paidUrl}`);
                              }
                              publish(paidAs(payWith, code));
                            }}
                            onChoose={async (choice) => {
                              setPaying((was) => ({ payWith: choice.payWith ?? was.payWith, voucher: choice.voucher !== undefined ? choice.voucher : was.voucher }));
                              return true;
                            }}
                            onQuote={(code) => quoteOf(code)}
                            onCancelPayment={async () => {
                              await pause(600);
                              setPending(null);
                            }}
                            onFix={() => go("upload")}
                            onDetails={() => go("details")}
                            onBack={() => go("agreement")}
                            onRequestReview={async (comment) => {
                              await pause(500);
                              setVerdict((was) => ({ ...was, ...(report.stage === "failed" && { asked: true }), request: { comment, at: Date.now() } }));
                            }}
                            onAnother={restart}
                          />
                        </>
                      ) : correcting ? (
                        // Changes to the live report: its PDF, for 30 days, and its details, as the flow has them.
                        <>
                          <NewPdf
                            report={{ key: sample.key, byline, bylineOff, pdfUntil: activatedAt + PDF_DAYS * DAY_MS, ...(nextPdf && { nextPdf }), ...(nextRead && { nextRead }) }}
                            start={async () => null}
                            // The file stays in the browser (`holdUploads`); the mock then reads its own report from it.
                            attach={async (sent) => {
                              setNextRead(null);
                              setNextPdf({ name: sent.name, bytes: sample.bytes, at: Date.now(), url: uploads.addressOf(sent.file) ?? pdfOf(sample), ...(sent.bylineBy && { bylineBy: sent.bylineBy }) });
                              setTimeout(() => {
                                setNextPdf((was) => was && { ...was, pages: sample.pages });
                                setNextRead(sample.metadata);
                              }, 2400);
                              return null;
                            }}
                            remove={async () => {
                              setNextPdf(null);
                              setNextRead(null);
                            }}
                            held={!!correction}
                            onUseDetails={(read) => {
                              setTrying(readOver(trying ?? correction?.metadata ?? m, read));
                              setDrawn((n) => n + 1);
                            }}
                          />
                          <DetailsStep
                            key={`changes-${drawn}`}
                            writing={writing}
                            registrars={{ crossref: gets.crossref, zenodo: gets.zenodo, docid: gets.docid }}
                            // Those the live report carries are marked removed, not taken out.
                            supplements={{ key: sample.key, published: m.supplements, saved: [...(trying?.supplements ?? []), ...(correction?.metadata.supplements ?? []), ...(m.supplements ?? [])] }}
                            initial={trying ?? correction?.metadata ?? m}
                            // A new PDF is a change of its own, with nothing typed.
                            resend={!!trying || !!correction || !!nextPdf}
                            version={correction?.at ?? correctedAt ?? activatedAt}
                            waits={review}
                            // A live report keeps where its DOI leads now, even once its series no longer allows it.
                            landing={{ landings: landingsOf(offer), crossref: gets.crossref, from: landingPlaceOf(m), doi: told.doi }}
                            onSave={(typed) => setTrying((was) => ({ ...(was ?? correction?.metadata ?? m), ...typed }))}
                            onRun={async (next) => {
                              window.scrollTo({ top: 0 });
                              setAttempt(next);
                              setRun({ of: "changes", answered: 0 });
                            }}
                            onCancel={() => {
                              window.scrollTo({ top: 0 });
                              setTrying(null);
                              setCorrecting(false);
                            }}
                          />
                        </>
                      ) : correction ? (
                        <ChangesWaiting
                          report={reportOf(told, { status: "live", activatedAt, results, ...(changes && { changes }), ...(nextPdf && { nextPdf }) })}
                          correction={correction}
                          pageHref={`https://openscholar.ai/papers/${sample.key}`}
                          onEdit={() => setCorrecting(true)}
                          onDiscard={async () => {
                            setCorrection(null);
                            setChanges(null);
                            setNextPdf(null);
                            setNextRead(null);
                          }}
                          onRequestReview={async (comment) => {
                            await pause(500);
                            setCorrection((was) => was && { ...was, request: { comment, at: Date.now() } });
                          }}
                        />
                      ) : (
                        <Live
                          sample={sample}
                          review={review}
                          later={later}
                          offer={offer}
                          fresh={fresh}
                          standing={shownStanding}
                          onStanding={(id, next) => setStanding((was) => ({ ...was, [id]: next }))}
                          own={own}
                          doi={doi}
                          results={results}
                          correctedAt={correctedAt}
                          licence={named}
                          registers={registers}
                          access={liveAccess ?? fileAccess}
                          onAccess={setLiveAccess}
                          paper={reportPaper({ key: sample.key, doi: told.doi, pdfUrl: pdfOf(sample), updatedAt: correctedAt ?? activatedAt }, m, told.series)}
                          onCorrect={() => {
                            window.scrollTo({ top: 0 });
                            setCorrecting(true);
                          }}
                        />
                      )}
                    </motion.div>
                  </AnimatePresence>
                </AutoHeight>
              </IntakeShut.Provider>
              <CoverColumn
                // The cover its page wears, which opens the PDF once there is one.
                cover={<PaperCover className={COVER_SIZE} {...REPORT_COVER} title={uploaded ? m.title : t("yourTitle")} authors={uploaded ? authors : []} source={namedOf(basics.series)} year={uploaded && m.date ? Number(m.date.slice(0, 4)) : null} type="report" image={uploaded ? sample.cover : null} shape={uploaded ? 0.707 : null} href={uploaded ? pdfOf(sample) : null} pdf={uploaded} />}
                issn={issnOf(basics.series)}
                facts={facts}
                slot={setBeside}
              >
                {/* The bill, from the step that sets the price until the report is paid for. */}
                <AutoHeight>
                  {live && price > 0 ? (
                    <PaidBill className="mt-5 hidden border-t border-border-subtle pt-4 @3xl:block" licence={licenceName(named)} paid={paid ?? paidAs(paying.payWith ?? "balance", undefined)} onReceipt={() => void toast.info("This opens Stripe's receipt for the payment. The mock made no payment.")} />
                  ) : at(step) >= at("sharing") && !live && !billByChecks ? (
                    bill("mt-5 hidden border-t border-border-subtle pt-4 @3xl:block", false)
                  ) : null}
                </AutoHeight>
              </CoverColumn>
            </div>
          )}
          <MockBar
            place={place}
            screen={screen}
            decides={decides}
            onApprove={() => {
              if (decides === "report") {
                setVerdict((was) => ({ ...was, approved: true }));
                if (asked) setPicks((was) => ({ ...was, docid: true }));
              } else if (decides === "activation") publish(paidAs(paying.payWith ?? "balance", paying.voucher?.code));
              else if (decides === "changes" && correction) {
                setM(correction.metadata);
                setCorrectedAt(Date.now());
                setCorrection(null);
                setChanges(null);
                setNextPdf(null);
                setNextRead(null);
              } else setStanding((was) => Object.fromEntries((Object.keys(was) as LinkId[]).map((id) => [id, was[id] === "waiting" ? "registering" : was[id]])) as Record<LinkId, Standing>);
            }}
            onDecline={() => {
              if (decides === "report") setVerdict((was) => ({ ...was, declined: "This reads as a brochure for a product, not research. Take out the sales pages and send it again, or say in a note what we missed." }));
              else if (decides === "changes") {
                setChanges("declined");
                setCorrection((was) => was && { ...was, declined: { at: Date.now(), note: "The new funder isn't named anywhere in the PDF. Replace the PDF with one that names it, then send the changes again." } });
              }
            }}
            onPlace={setPlace}
            onRestart={restart}
          />
        </LibraryPageShell>
      </IdName.Provider>
    </IntakeOpen.Provider>
    </UploadsElsewhere.Provider>
  );
}

const SAMPLE_NAME: Record<SampleId, string> = { heritage: "A report on storytelling", other: "A report on technology in schools" };

/** The mock's own bar, at the foot of the window: what it holds isn't part of the product. */
export function MockPill({ children, raised = false, wide = false }: { children: ReactNode; /** Stands above the site's footer, on a page that has one. */ raised?: boolean; /** Keeps one width whatever it holds, so what stays in it from step to step stays where it is. */ wide?: boolean }) {
  // Drawn on the page itself: inside the card it would ride the card's rise at load, then jump to the window's foot.
  if (typeof document === "undefined") return null;
  return createPortal(
    // In the page's own margin under the card, so a step's Back and Next keep the card's foot.
    <div className={cn("pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4", raised ? "bottom-14" : "bottom-1")}>
      <div className={cn("pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[1.375rem] border border-border bg-popover py-1.5 ps-4 pe-1.5 text-sm shadow-lg", wide ? "w-[80rem]" : "justify-center")}>
        <span className="flex shrink-0 items-center gap-1.5 font-medium">
          <FlaskConical className="size-4 text-primary" /> Mock
        </span>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** What can go another way on each step, picked in the bar. */
const GOES: Record<StepId, SituationId[]> = { upload: ["start", "pdf"], details: [], sharing: [], agreement: [], checks: ["checks", "pay"], live: ["registers", "checks"] };

/** One thing that can go another way: how it goes now, and the other ways it can. */
function Goes<K extends SituationId>({ id, value, onChange }: { id: K; value: Situations[K]; onChange: (next: Situations[K]) => void }) {
  const { label, options } = SITUATIONS[id];
  return (
    <Select value={value as string} onValueChange={(next) => onChange(next as Situations[K])}>
      <SelectTrigger size="sm" aria-label={label} className="shrink-0 rounded-full">
        <span className="text-muted-foreground">{label}</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(options).map(([option, says]) => (
          <SelectItem key={option} value={option}>
            {says}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * What isn't the author's to do, done from here: which report is walked, whether a reviewer approves, how each step
 * goes, the reviewer's and the admin's own decisions, and the way to the publisher's settings.
 */
function MockBar({ place, screen, decides, onApprove, onDecline, onPlace, onRestart }: { place: Place; /** The screen drawn, which on the live step is the links, a correction or changes that wait. */ screen: string; /** What waits on someone other than the author. */ decides: "report" | "changes" | "links" | "activation" | null; onApprove: () => void; onDecline: () => void; onPlace: (next: Partial<Place>) => void; onRestart: () => void }) {
  const search = useSearchParams();
  // The links and a service that came later are the live screen's own: a correction shows neither.
  const links = screen === "live";
  const goes = GOES[place.step].filter((id) => id !== "registers" || links);
  return (
    <MockPill wide>
      <Select value={place.report} onValueChange={(next) => onPlace({ report: next as SampleId, step: "upload" })}>
        <SelectTrigger size="sm" aria-label="The report walked" className="shrink-0 rounded-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SAMPLE_IDS.map((id) => (
            <SelectItem key={id} value={id}>
              {SAMPLE_NAME[id]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <label className="flex shrink-0 cursor-pointer items-center gap-2">
        <Checkbox checked={place.review} onCheckedChange={(on) => onPlace({ review: on === true })} /> A reviewer approves
      </label>
      {goes.map((id) => (
        <Goes key={id} id={id} value={place[id]} onChange={(next) => onPlace({ [id]: next })} />
      ))}
      {/* Only a live report shows a service that came after it. */}
      {links ? (
        <label className="flex shrink-0 cursor-pointer items-center gap-2">
          <Checkbox checked={place.later} onCheckedChange={(on) => onPlace({ later: on === true })} /> A new service
        </label>
      ) : null}
      <AnimatePresence initial={false}>
        {decides ? (
          <motion.span key="decide" className="flex shrink-0 items-center gap-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <span className="text-muted-foreground">{decides === "activation" ? "Admin" : "Reviewer"}</span>
            <Button size="sm" className="rounded-full" onClick={onApprove}>
              {decides === "activation" ? <BadgeCheck /> : <ReviewQueueIcon />} {decides === "activation" ? "Publish" : "Approve"}
            </Button>
            {decides === "report" || decides === "changes" ? (
              <Button size="sm" variant="outline" className="rounded-full" onClick={onDecline}>
                <CircleX /> Decline
              </Button>
            ) : null}
          </motion.span>
        ) : null}
      </AnimatePresence>
      {/* At the bar's far end, whatever the step puts before them. */}
      <span className="ms-auto flex shrink-0 items-center gap-1.5">
        <Button asChild size="sm" variant="outline" className="rounded-full">
          <NextLink href={`/settings/admin/publishing/mock?${search}`}>
            <Settings2 /> Publisher&apos;s settings
          </NextLink>
        </Button>
        <TooltipHint label="Start again">
          <Button size="icon-sm" variant="ghost" aria-label="Start again" className="rounded-full text-muted-foreground" onClick={onRestart}>
            <RotateCcw />
          </Button>
        </TooltipHint>
      </span>
    </MockPill>
  );
}
