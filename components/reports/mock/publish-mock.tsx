"use client";

// A mock of publishing a report with its PDF first (mock/publish-choices). Today the agreement asks for the licence,
// who gets the file, the identifiers and the payment before anything is uploaded, and the DOI has a step of its own
// so it can be printed in the PDF. Here the PDF comes first, every choice starts made and is said in plain words, and
// the identifiers are a list of their own in the page, where one can be added after the report is live.
//
// Nothing is saved. The series, its prices, its agreement and the workspace's balance are read for real; the report
// is one of two real ones (samples.ts). Every screen is drawn with the flow's own parts.

import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { parseAsBoolean, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useFormatter, useTranslations } from "next-intl";
import { useUser } from "@clerk/nextjs";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { copyText } from "@/components/copy-text";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { ListLoading } from "@/components/evidence-libraries/list-controls";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { AiIcon, ArrowUpRight, BadgeCheck, ChevronDown, Settings2, CircleCheck, Copy, FileCheck2, FileText, FileUp, FlaskConical, Globe, Library, Link2, PenLine, Plus, PublishIcon, ReviewQueueIcon, RotateCcw, Scale, Share2, ShieldCheck } from "@/components/icons";
import { MarkdownContent } from "@/components/markdown-content";
import { PaperCover } from "@/components/papers/paper-cover";
import { breakable } from "@/components/reports/breakable";
import { DetailsStep } from "@/components/reports/details-step";
import { FileAccessChange, FileAccessChoice, embargoProblem, fileCanOpen } from "@/components/reports/file-access-choice";
import { FieldMessage, StepNav } from "@/components/reports/form";
import { ServiceMark } from "@/components/reports/identifier-settings";
import { ANOTHER, LicenceChoice, licenceFields, type LicencePick } from "@/components/reports/licence-choice";
import { NextButton } from "@/components/reports/next-button";
import { Bill, PaidBill, PayWithSwitch, type Funds } from "@/components/reports/payment-choice";
import { ActivateButton, BylineChoice, COVER_SIZE, CheckRow, CoverColumn, SECTION, Seal, StepHead, Trail, fillsWindow, useOffered, type CoverFact } from "@/components/reports/publish-flow";
import { WorkspaceChoice } from "@/components/reports/workspace-choice";
import { Locked } from "@/components/settings/parts";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { EDGE_FADE } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { TooltipHint } from "@/components/ui/tooltip";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useBytes } from "@/lib/files/use-bytes";
import { REPORT_PDF_MB } from "@/lib/files/limits";
import { useMoney } from "@/lib/hooks/use-money";
import { EASE } from "@/lib/motion";
import { REPORT_COVER } from "@/lib/papers/cover";
import { fillAgreement } from "@/lib/reports/agreement";
import { embargoDate } from "@/lib/reports/file-dates";
import { CHECK_SAID, DEFAULT_LICENCE, SIGNER_NAME_MAX, fileAccessOf, fullTitle, isAuthor, licenceName, payment, pickedLicence, priceOf, type CheckResult, type FileAccess, type Licence, type Metadata, type PayWith } from "@/lib/reports/report";
import { bylineOf, issnOf, namedOf } from "@/lib/reports/settings";
import { cn } from "@/lib/utils";
import { inWorkspace, useWorkspace, useWorkspaceScope } from "@/lib/workspaces/url";
import { useCurrentWorkspace, useWorkspaces } from "@/components/workspaces/parts";
import { OFFER, type Mode, type Offer } from "./place";
import { SAMPLES, SAMPLE_IDS, type Sample, type SampleId } from "./samples";

type Basics = FunctionReturnType<typeof api.reports.settings.forAuthors>;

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
};
type Place = { step: StepId; report: SampleId; review: boolean; later: boolean } & Offer;

/** The permanent links a report can have. Each says what it is in plain words, who gives it and whether this report can have it. */
type LinkId = "doi" | "zenodo" | "docid" | "ark";
/** Where a link stands once the report is live. */
type Standing = "none" | "waiting" | "registering" | "registered";
type Picks = { doi: boolean; zenodo: boolean; docid: boolean; /** A DOI the report already has, which is then kept: nothing new is registered. */ own: string | null };
/** What a report registers with: what its publisher gives every report, and what its author picked of the rest. */
type Gets = { crossref: boolean; zenodo: boolean; docid: boolean; /** Zenodo's copy goes with the Crossref DOI and under it: not a link of its own. */ paired: boolean };
function getsOf(offer: Offer, picks: Picks, eligible: boolean): Gets {
  const takes = (mode: Mode, picked: boolean) => picks.own === null && (mode === "required" || (mode === "optional" && picked));
  const crossref = takes(offer.crossref, picks.doi);
  return { crossref, zenodo: offer.zenodo === "with" ? crossref : takes(offer.zenodo, picks.zenodo), docid: eligible && takes(offer.docid, picks.docid), paired: offer.zenodo === "with" };
}
/** Where each link stands for a report that registers so: `as` right after Publish, registered on one opened later. */
const standingOf = (gets: Gets, as: Standing): Record<LinkId, Standing> => ({ doi: gets.crossref ? as : "none", zenodo: gets.zenodo && !gets.paired ? as : "none", docid: gets.docid ? as : "none", ark: "none" });

/** A workspace with nothing in its publication balance and a card saved, for someone signed out. */
const NO_FUNDS: Funds = { balance: 0, parts: [], credit: 0, cardSaved: true, currency: null };

const TAG = "shrink-0 rounded bg-inset px-1.5 text-2xs font-normal text-muted-foreground";
const LIST = "divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border-subtle";
const TILE = "flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-primary";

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
  return <Flow key={place.report} basics={basics} funds={starts ?? NO_FUNDS} place={place} setPlace={(next) => void setPlace(next)} />;
}

function Flow({ basics, funds, place: { step, report: sampleId, review, later, ...offer }, setPlace }: { basics: Basics; funds: Funds; place: Place; setPlace: (next: Partial<Place>) => void }) {
  const t = useTranslations("publishReports.flow");
  const format = useFormatter();
  const reduce = useReducedMotion();
  const { user } = useUser();
  const sample: Sample = SAMPLES[sampleId];
  const workspaceId = useWorkspace();
  // The day the agreement is dated.
  const [now] = useState(Date.now);
  const [into, setInto] = useState<Id<"workspaces"> | null>(null);
  const offered = useOffered(into, workspaceId);

  // The PDF: a screen opened by its address past the upload has it already.
  const [pdf, setPdf] = useState<"none" | "sending" | "reading" | "read">(step === "upload" ? "none" : "read");
  const [m, setM] = useState<Metadata>(sample.metadata);
  // What is chosen for it, each starting on the most open choice.
  const [licence, setLicence] = useState<LicencePick>(DEFAULT_LICENCE);
  const [access, setAccess] = useState<FileAccess | null>(null);
  const [picks, setPicks] = useState<Picks>({ doi: true, zenodo: true, docid: sample.heritage !== null, own: null });
  // The author thinks the reader was wrong about what the report is, and asks a reviewer for a DOCiD.
  const [asked, setAsked] = useState(false);
  const [by, setBy] = useState<"added" | "self">("added");
  // The PDF sent again with the line in it, by an author who adds it themselves.
  const [again, setAgain] = useState<"no" | "sending" | "yes">("no");
  const [name, setName] = useState(user?.fullName ?? "");
  const [agreed, setAgreed] = useState(at(step) > at("agreement"));
  const [stage, setStage] = useState<"running" | "review" | "ready">(step === "live" ? "ready" : "running");
  const [approved, setApproved] = useState(false);
  const [answered, setAnswered] = useState(step === "live" ? 99 : 0);
  const [payWith, setPayWith] = useState<PayWith>("balance");
  const [activating, setActivating] = useState(false);
  // Only right after Publish does the live screen play its moment and register its links.
  const [fresh, setFresh] = useState(false);
  const [standing, setStanding] = useState<Record<LinkId, Standing>>(() => standingOf(getsOf(offer, { doi: true, zenodo: true, docid: true, own: null }, sample.heritage !== null), "registered"));
  const [liveAccess, setLiveAccess] = useState<FileAccess | null>(null);

  const chosen: Licence | null = licence === ANOTHER ? null : pickedLicence(licence);
  const named = chosen ?? DEFAULT_LICENCE;
  const price = chosen ? priceOf(chosen, basics.prices) : basics.prices.other;
  const gets = getsOf(offer, picks, sample.heritage !== null);
  const registers = { crossref: gets.crossref, zenodo: gets.zenodo };
  const fileAccess = fileAccessOf(named, access);
  const bylineOff = basics.series.bylineOff;
  // What the line cites the report by: the DOI it has or gets, or its DOCiD, or nothing, where it has neither.
  const address = picks.own?.trim() ? `https://doi.org/${picks.own.trim()}` : gets.crossref ? `https://doi.org/${sample.doi}` : gets.zenodo ? `https://doi.org/10.5281/zenodo.${sample.zenodo}` : gets.docid ? `https://hdl.handle.net/${sample.docid}` : null;
  const byline = address ? bylineOf(basics.series, address, named) : bylineOf({ ...basics.series, byline: basics.series.byline.replace(/,?\s*\{doi\}/, "") }, "", named);
  const authors = m.authors.filter(isAuthor).map((a) => a.name).filter(Boolean);
  const sum = payment({ price, balance: funds.balance, payWith: funds.balance === 0 ? "card" : payWith, off: 0, credit: funds.credit, cardSaved: funds.cardSaved });

  const checks: CheckResult[] = [
    ...(by === "self" && !bylineOff ? [{ checkId: "byline", name: "Byline and DOI in the PDF", pass: true, blocking: true, detail: CHECK_SAID.bylineFound }] : []),
    { checkId: "published", name: "Not published before", pass: true, blocking: false, detail: CHECK_SAID.notPublished },
    { checkId: "harm", name: "No hate speech or harassment", pass: true, blocking: true, answer: "yes", confidence: 0.99, threshold: 0.7 },
    { checkId: "rights", name: "Rights match the licence", pass: true, blocking: false, answer: "yes", confidence: 0.96, threshold: 0.7 },
    { checkId: "research", name: "Research, not advertising", pass: true, blocking: true, answer: "yes", confidence: 0.98, threshold: 0.7 },
  ];

  const go = (next: StepId) => {
    setPlace({ step: next });
    window.scrollTo({ top: 0 });
  };

  // The upload, then the reading: each takes a moment, as the real ones do.
  useEffect(() => {
    if (pdf !== "sending" && pdf !== "reading") return;
    const timer = setTimeout(() => (pdf === "sending" ? setPdf("reading") : (setPdf("read"), setPlace({ step: "details" }))), pdf === "sending" ? 1100 : 2400);
    return () => clearTimeout(timer);
  }, [pdf, setPlace]);
  useEffect(() => {
    if (again !== "sending") return;
    const timer = setTimeout(() => setAgain("yes"), 1400);
    return () => clearTimeout(timer);
  }, [again]);
  // The checks answer one after another; then the report is ready, or waits for its reviewer.
  const total = checks.length;
  useEffect(() => {
    if (step !== "checks" || stage !== "running") return;
    const timer = setTimeout(() => (answered < total ? setAnswered(answered + 1) : setStage(review && !approved ? "review" : "ready")), answered < total ? 650 : 400);
    return () => clearTimeout(timer);
  }, [step, stage, answered, total, review, approved]);
  // Published: the page opens at once, and each link starts working a moment later.
  useEffect(() => {
    if (!activating) return;
    const timer = setTimeout(() => {
      setActivating(false);
      setFresh(true);
      setLiveAccess(null);
      setStanding({ ...standingOf(gets, "registering"), ...(!gets.docid && asked && review && { docid: "waiting" as const }) });
      go("live");
    }, 1400);
    return () => clearTimeout(timer);
    // `go` is the page's own step, made anew each draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activating]);
  const registering = (Object.keys(standing) as LinkId[]).filter((id) => standing[id] === "registering").join(" ");
  useEffect(() => {
    if (!registering) return;
    const timer = setTimeout(() => setStanding((was) => Object.fromEntries((Object.keys(was) as LinkId[]).map((id) => [id, was[id] === "registering" ? "registered" : was[id]])) as Record<LinkId, Standing>), 2600);
    return () => clearTimeout(timer);
  }, [registering]);

  const uploaded = pdf === "read";
  const live = step === "live";
  const waiting = (Object.keys(standing) as LinkId[]).filter((id) => standing[id] === "waiting");
  const shownAccess = live ? (liveAccess ?? fileAccess) : fileAccess;
  const facts: CoverFact[] = [
    ...(live ? [{ id: "status", label: t("status"), value: <span className="inline-flex items-center gap-1 font-medium ink-success"><BadgeCheck className="size-3.5" />{t("live")}</span> }] : []),
    ...(uploaded ? [{ id: "pdf", label: t("steps.upload"), value: t("pages", { count: sample.pages }) }] : []),
    ...(at(step) > at("agreement") ? [{ id: "agreement", label: t("steps.agreement"), value: t("version", { version: basics.agreement.version }), why: t("agreementVersionWhy") }] : []),
    ...(at(step) > at("sharing") && !(live && fileCanOpen(named, liveAccess ?? fileAccess)) ? [{ id: "file", label: t("fileAccess.short"), value: shownAccess.mode === "embargo" ? t("fileAccess.until", { date: embargoDate(format, shownAccess.until, "medium") }) : t(`fileAccess.${shownAccess.mode}`) }] : []),
  ];
  const bill = (className: string, boxed: boolean) => (price > 0 ? <Bill now={step === "checks"} boxed={boxed} className={className} licence={chosen ? licenceName(chosen) : t("licence.other")} price={price} funds={funds} owner={null} payWith={payWith} code={null} {...(step !== "checks" && { note: t("payment.later") })} /> : null);

  return (
    <LibraryPageShell
      icon={PublishIcon}
      title={uploaded ? fullTitle(m) : t("newReport")}
      titleAside={uploaded ? <span className="font-mono text-xs text-muted-foreground">{sample.key}</span> : undefined}
      backHref="/publish?view=reports"
      backLabel={t("yourReports")}
      intro={
        <Trail
          filled={(at(step) + (live ? 1 : 0.5)) / STEPS.length}
          steps={STEPS.map((s, i) => {
            const done = i < at(step) || (live && i === at(step));
            // Every step done can be gone back to until the report is live, as the flow's own can.
            const back = done && !live && !activating && pdf === "read";
            return { id: s.id, label: s.id === "sharing" ? "Sharing" : t(`steps.${s.id}`, { id: "doi" }), icon: done ? CircleCheck : s.id === "checks" && step === "checks" && stage === "review" ? ReviewQueueIcon : s.icon, done, current: i === at(step) && !live, onClick: back ? () => go(s.id) : undefined };
          })}
        />
      }
    >
      <div className="grid grid-cols-1 gap-8 p-4 sm:p-6 @3xl:grid-cols-[minmax(0,1fr)_13rem] @3xl:gap-10">
        <AutoHeight>
          <AnimatePresence mode="wait">
            <motion.div key={step} ref={fillsWindow} className="flex min-h-[max(var(--fill,0px),var(--cover-height,0px))] flex-col" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={reduce ? { duration: 0 } : { duration: 0.25, ease: EASE }}>
              {step === "upload" ? (
                <Upload
                  sample={sample}
                  pdf={pdf}
                  price={basics.prices.standard}
                  workspace={offered.list && offered.list.length > 1 && offered.workspaceId ? { list: offered.list, value: offered.workspaceId, onChange: setInto } : null}
                  onSend={() => setPdf("sending")}
                  onNext={() => go("details")}
                />
              ) : step === "details" ? (
                <DetailsStep
                  initial={m}
                  registrars={{ crossref: true, zenodo: true, docid: sample.heritage !== null }}
                  words={{ title: "Check the details", intro: "Filled in from your PDF. Correct anything that's wrong and add what's missing. The report's page shows all of it." }}
                  onward="Choose how it's shared"
                  // The files that go with the report, as the flow's own form has them.
                  supplements={{ key: sample.key }}
                  onBack={() => go("upload")}
                  onRun={async (next) => {
                    setM(next);
                    go("sharing");
                  }}
                />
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
                  text={fillAgreement(basics.agreement.text, { name, date: new Date(now), byline, licence: named, services: (["crossref", "zenodo", "docid"] as const).filter((id) => gets[id]), ownArchive: false, title: fullTitle(m), authors, pages: sample.pages, series: basics.series.name, publisher: basics.series.publisher, bylineOff, feeOff: price === 0 })}
                  publisher={basics.series.publisher}
                  name={name}
                  onName={setName}
                  agreed={agreed}
                  onAgreed={setAgreed}
                  onBack={() => go("sharing")}
                  onSign={() => {
                    setStage("running");
                    setAnswered(0);
                    go("checks");
                  }}
                />
              ) : step === "checks" ? (
                <div className="flex flex-1 flex-col">
                  <AutoHeight>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div key={stage} className="flow-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                        <StepHead title={t(stage === "running" ? "running" : stage === "review" ? "inReview" : "ready")}>{t(stage === "running" ? "runningHint" : stage === "review" ? "reviewTakes" : approved ? "readyApproved" : "readyPassed")}</StepHead>
                      </motion.div>
                    </AnimatePresence>
                  </AutoHeight>
                  {asked && stage === "review" ? (
                    <p role="status" className="mb-4 flex items-start gap-2.5 rounded-2xl bg-inset px-4 py-3 text-sm">
                      <ReviewQueueIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                      The reviewer also decides on the DOCiD you asked for.
                    </p>
                  ) : null}
                  <ul className={LIST}>
                    {checks.map((check, i) => (
                      <CheckRow key={check.checkId} name={check.name} {...(i < answered && { result: check })} advice={false} />
                    ))}
                  </ul>
                  <AutoHeight>
                    {stage === "ready" && price > 0 ? (
                      <section className="pt-6" inert={activating || undefined}>
                        {funds.balance !== 0 ? (
                          <>
                            <h3 className={SECTION}>{t("payment.title")}</h3>
                            <PayWithSwitch funds={funds} payWith={payWith} onPayWith={setPayWith} />
                          </>
                        ) : null}
                        {bill("mt-4 @3xl:hidden", true)}
                      </section>
                    ) : null}
                  </AutoHeight>
                  <AutoHeight>{activating ? <p role="status" className="pt-4 text-end text-xs text-muted-foreground">{t("activatingNow")}</p> : null}</AutoHeight>
                  <StepNav
                    onBack={stage === "running" ? undefined : () => go("agreement")}
                    backDisabled={activating}
                    next={stage === "ready" ? <ActivateButton label={t(sum.due === 0 ? "activateFree" : "activate")} amount={sum.due > 0 ? money(format, sum.due) : null} busy={activating} disabled={false} onClick={() => setActivating(true)} /> : null}
                  />
                </div>
              ) : (
                <Live
                  sample={sample}
                  review={review}
                  later={later}
                  offer={offer}
                  fresh={fresh}
                  standing={standing}
                  onStanding={(id, next) => setStanding((was) => ({ ...was, [id]: next }))}
                  own={picks.own?.trim() || null}
                  passed={checks.length}
                  licence={named}
                  registers={registers}
                  access={liveAccess ?? fileAccess}
                  onAccess={setLiveAccess}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </AutoHeight>
        <CoverColumn
          cover={<PaperCover className={COVER_SIZE} {...REPORT_COVER} title={uploaded ? m.title : t("yourTitle")} authors={uploaded ? authors : []} source={namedOf(basics.series)} year={uploaded && m.date ? Number(m.date.slice(0, 4)) : null} type="report" image={uploaded ? sample.cover : null} shape={uploaded ? 0.707 : null} href={null} pdf={false} />}
          issn={issnOf(basics.series)}
          facts={facts}
        >
          {/* The bill, from the step that sets the price until the report is paid for. */}
          <AutoHeight>
            {live && price > 0 ? (
              <PaidBill className="mt-5 hidden border-t border-border-subtle pt-4 @3xl:block" licence={licenceName(named)} paid={{ price, addOns: [], fromBalance: sum.fromBalance, kept: sum.spare, byCredit: sum.fromCredit, byCard: sum.due, code: null, receipt: false }} onReceipt={() => {}} />
            ) : at(step) >= at("sharing") && !live ? (
              bill("mt-5 hidden border-t border-border-subtle pt-4 @3xl:block", false)
            ) : null}
          </AutoHeight>
        </CoverColumn>
      </div>
      <MockBar
        sampleId={sampleId}
        review={review}
        later={later}
        live={live}
        // What a reviewer has to decide now: the report itself, or a link asked for since it went live.
        approves={step === "checks" && stage === "review" ? "report" : live && waiting.length ? "links" : null}
        onApprove={() => {
          if (step === "checks") {
            setApproved(true);
            setStage("ready");
            if (asked) setPicks((was) => ({ ...was, docid: true }));
          } else setStanding((was) => Object.fromEntries((Object.keys(was) as LinkId[]).map((id) => [id, was[id] === "waiting" ? "registering" : was[id]])) as Record<LinkId, Standing>);
        }}
        onPlace={setPlace}
      />
    </LibraryPageShell>
  );
}

const money = (format: ReturnType<typeof useFormatter>, amount: number) => format.number(amount, { style: "currency", currency: "USD", minimumFractionDigits: amount % 1 ? 2 : 0 });

/** The PDF, and nothing asked before it: no agreement, no licence and no DOI to copy into it first. */
function Upload({ sample, pdf, price, workspace, onSend, onNext }: { sample: Sample; pdf: "none" | "sending" | "reading" | "read"; /** What publishing costs under an open licence, in dollars. */ price: number; workspace: { list: Parameters<typeof WorkspaceChoice>[0]["workspaces"]; value: Id<"workspaces">; onChange: (workspaceId: Id<"workspaces">) => void } | null; onSend: () => void; onNext: () => void }) {
  const t = useTranslations("publishReports.flow");
  const bytes = useBytes();
  const format = useFormatter();
  const drop = useId();
  const [over, setOver] = useState(false);
  const [tried, setTried] = useState(false);
  const busy = pdf === "sending" || pdf === "reading";
  const missing = tried && pdf === "none";
  return (
    <div className="flex flex-1 flex-col">
      <StepHead title="Upload your report">Start with the PDF, just as it is. Openscholar reads the title, the authors and the summary from it, so you only check them.</StepHead>
      {workspace ? (
        <section className="mb-6">
          <WorkspaceChoice heading={SECTION} workspaces={workspace.list} value={workspace.value} onChange={workspace.onChange} blocked={null} free={price === 0} />
        </section>
      ) : null}
      <button
        id={drop}
        type="button"
        aria-describedby={missing ? `${drop}-error` : undefined}
        // The mock sends its own report whatever is dropped: nothing of the person's leaves their computer.
        onClick={onSend}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onSend();
        }}
        disabled={busy}
        className={cn("flex min-h-56 w-full flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed text-center transition-colors", missing ? "border-destructive" : over ? "border-primary bg-primary/5" : "border-border hover:border-primary/60 hover:bg-muted/50")}
      >
        {pdf === "sending" ? (
          <>
            <Spinner className="size-6 text-primary" />
            <span className="max-w-full truncate px-6 text-sm font-medium">{t("uploading", { name: sample.file })}</span>
            <span className="text-xs text-muted-foreground">{bytes(sample.bytes)}</span>
          </>
        ) : pdf === "reading" ? (
          <>
            <AiIcon working className="size-6 text-primary" />
            <span className="text-sm font-medium">{t("reading")}</span>
            <span className="text-xs text-muted-foreground">{t("readingHint")}</span>
          </>
        ) : (
          <>
            <FileUp className="size-6 text-primary" />
            <span className="text-sm font-medium">{t("drop")}</span>
            <span className="text-xs text-muted-foreground">{t("dropHint", { max: REPORT_PDF_MB })}</span>
          </>
        )}
      </button>
      {missing ? <FieldMessage id={`${drop}-error`}>{t("uploadFirst")}</FieldMessage> : null}
      {pdf === "read" ? (
        <p className="mt-3 flex items-center gap-2 ps-1 text-xs text-muted-foreground">
          <FileText className="size-3.5" />
          {t("replaces", { name: sample.file })}
        </p>
      ) : (
        // What it costs, said before anything is sent: today the agreement's licences say it.
        <p className="mt-3 ps-1 text-xs text-muted-foreground">{price > 0 ? `Publishing a report costs ${money(format, price)}. Nothing is charged until it goes live.` : "Publishing a report costs nothing here."}</p>
      )}
      <StepNav
        next={
          <NextButton busy={busy} onClick={() => (pdf === "read" ? onNext() : setTried(true))}>
            {t("nextDetails")}
          </NextButton>
        }
      />
    </div>
  );
}

/** What others may do with it, in the words of someone who has never read a licence. */
function licenceSays(licence: Licence | null): { title: string; why: string } {
  if (licence === null) return { title: "Choose a licence", why: "Pick one below to go on." };
  if (typeof licence !== "string") return licence.open === false ? { title: "No one may reuse it without asking you", why: "Your own licence says what readers may do." } : { title: "Others follow your own licence", why: "Your own licence says what readers may do." };
  const title = {
    "CC BY 4.0": "Others may share and adapt it if they credit you",
    "CC BY-SA 4.0": "Others may adapt it if they keep the same licence",
    "CC BY-NC 4.0": "Others may share and adapt it but not for commercial use",
    "CC BY-ND 4.0": "Others may share it but not change it",
    "CC BY-NC-SA 4.0": "Others may adapt it non-commercially under the same licence",
    "CC BY-NC-ND 4.0": "Others may share it unchanged and non-commercially",
  }[licence];
  return { title, why: `A licence tells readers what they may do with a report. This one is ${licence}.` };
}

type RowId = "access" | "licence" | "links" | "page";

/**
 * How the report is shared: four things said as they stand, each already on the most open choice. Someone who knows
 * none of the words reads four sentences and goes on; someone who does opens the one they want to change, and finds
 * the flow's own choice inside it.
 */
function Sharing({ basics, sample, review, licence, onLicence, named, access, onAccess, registers, offer, gets, picks, onPicks, asked, onAsk, byline, by, onBy, again, onAgain, bill, onBack, onNext }: {
  basics: Basics;
  sample: Sample;
  review: boolean;
  licence: LicencePick;
  onLicence: (pick: LicencePick) => void;
  named: Licence;
  access: FileAccess | null;
  onAccess: (access: FileAccess) => void;
  registers: { crossref: boolean; zenodo: boolean };
  offer: Offer;
  gets: Gets;
  picks: Picks;
  onPicks: (picks: Picks) => void;
  asked: boolean;
  onAsk: (asked: boolean) => void;
  byline: string;
  /** Who adds the line; null where the series asks for none. */
  by: "added" | "self" | null;
  onBy: (by: "added" | "self") => void;
  again: "no" | "sending" | "yes";
  onAgain: () => void;
  /** The bill, on a narrow page, where the cover's column is under the step. */
  bill: ReactNode;
  onBack: () => void;
  onNext: () => void;
}) {
  const t = useTranslations("publishReports.flow");
  const format = useFormatter();
  const id = useId();
  const fields = { ...licenceFields(`${id}-licence`), until: `${id}-until`, own: `${id}-own-doi`, page: `${id}-page` };
  const [opened, setOpened] = useState<RowId | null>(null);
  const [tried, setTried] = useState(false);
  const toggle = (row: RowId) => setOpened(opened === row ? null : row);
  const chosen = licence === ANOTHER ? null : pickedLicence(licence);
  const fileAccess = fileAccessOf(named, access);
  const said = licenceSays(licence === ANOTHER ? null : typeof licence === "string" ? licence : licence);
  // What stops the step, each at its own field, in the row that holds it.
  const wrong = {
    which: licence === ANOTHER ? "Choose a licence to go on." : undefined,
    name: typeof licence !== "string" && !licence.name.trim() ? "Give your licence's name." : undefined,
    url: typeof licence !== "string" && licence.name.trim() && !/^https?:\/\/\S+\.\S+/.test(licence.url.trim()) ? "Give the web address of its text, starting with https://." : undefined,
    open: typeof licence !== "string" && licence.open === undefined ? "Say whether it lets anyone share the report." : undefined,
    until: embargoProblem(fileAccess) ? "Choose a day from tomorrow on." : undefined,
    own: picks.own !== null && !/^10\.\d{4,9}\/\S+$/.test(picks.own.trim()) ? "A DOI starts with 10. and has a slash, like 10.1234/abcd." : undefined,
    page: by === "self" && again !== "yes" ? "Upload the PDF with the line in it, or let us add the page." : undefined,
  };
  const rowOf = (): RowId | null => (wrong.which || wrong.name || wrong.url || wrong.open ? "licence" : wrong.until ? "access" : wrong.own ? "links" : wrong.page ? "page" : null);
  const shown: Partial<typeof wrong> = tried ? wrong : {};

  const accessSays = {
    open: { title: "Anyone can read and download it", why: registers.zenodo ? "Free on Openscholar, on Zenodo and in the communities that add the report." : "Free on Openscholar and in the communities that add the report." },
    embargo: { title: fileAccess.mode === "embargo" ? `Readers get the PDF from ${embargoDate(format, fileAccess.until, "long")}` : "", why: "Until then its page is public and the PDF is held back." },
    readers: { title: "Anyone can read it on Openscholar", why: "Its licence doesn't let anyone pass it on, so nowhere else gets the PDF." },
    private: { title: "Only people who can change the report see the PDF", why: "Its page stays public without the PDF." },
  }[fileAccess.mode];

  // The links it gets by name: Zenodo's copy is under the Crossref DOI where there is one, and brings its own where there isn't.
  const names = [...(picks.own !== null || gets.crossref || gets.zenodo ? ["DOI"] : []), ...(gets.docid ? ["DOCiD"] : [])];
  const lasts = "so people can cite your report and still find it years from now.";
  const linkSays =
    picks.own !== null
      ? { title: "It keeps the DOI it already has", why: "Openscholar registers nothing new for it." }
      : names.length === 2
        ? { title: "It gets two permanent links", why: `Addresses that never change, ${lasts} One is called a DOI and the other a DOCiD.` }
        : names.length === 1
          ? { title: "It gets a permanent link", why: `An address that never changes, ${lasts} It is called a ${names[0]}.` }
          : { title: "It gets no permanent link", why: offer.crossref === "off" && offer.zenodo !== "optional" && offer.docid === "off" ? "It has its page on Openscholar." : "It has its page on Openscholar. You can add a permanent link later, from the report." };

  return (
    <div className="flex flex-1 flex-col">
      <StepHead title="How it's shared">Each of these starts on the most open choice. Change any of them, or go on as they are.</StepHead>
      <ul className={LIST}>
        <ChoiceRow id={`${id}-access`} icon={Globe} title={accessSays.title} why={accessSays.why} open={opened === "access"} onToggle={() => toggle("access")}>
          <FileAccessChoice licence={named} registers={registers} value={access} onChange={onAccess} dateId={fields.until} />
          {shown.until ? <FieldMessage id={`${fields.until}-error`}>{shown.until}</FieldMessage> : null}
        </ChoiceRow>
        <ChoiceRow id={`${id}-licence`} icon={Scale} title={said.title} tags={chosen ? <span className={TAG}>{licenceName(chosen)}</span> : null} why={said.why} open={opened === "licence"} onToggle={() => toggle("licence")}>
          <LicenceChoice id={`${id}-licence`} value={licence} onChange={onLicence} prices={basics.prices} errors={shown} />
        </ChoiceRow>
        <ChoiceRow
          id={`${id}-links`}
          icon={Link2}
          title={linkSays.title}
          tags={
            <>
              {names.map((name) => (
                <span key={name} className={TAG}>
                  {name}
                </span>
              ))}
            </>
          }
          why={linkSays.why}
          open={opened === "links"}
          onToggle={() => toggle("links")}
        >
          <LinkChoice sample={sample} review={review} offer={offer} gets={gets} picks={picks} onPicks={onPicks} asked={asked} onAsk={onAsk} ownId={fields.own} ownWrong={shown.own} />
        </ChoiceRow>
        {by === null ? null : (
          <ChoiceRow
            id={`${id}-page`}
            icon={FileCheck2}
            title={by === "added" ? "We add a last page to the PDF" : "You put the line in the PDF yourself"}
            why={by === "added" ? "It names the series, the licence and the permanent link, so a copy that is passed on can be traced back. Your own pages stay as they are." : "The line names the series, the licence and the permanent link. A check looks for it in your PDF."}
            open={opened === "page"}
            onToggle={() => toggle("page")}
          >
            <BylineChoice id={fields.page} byline={byline} by={by} onPick={onBy} />
            <AutoHeight>
              {by === "self" ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-inset px-4 py-3 text-sm">
                  <p className="flex min-w-0 flex-1 basis-64 items-start gap-2.5">
                    {again === "yes" ? <CircleCheck className="mt-0.5 size-4 shrink-0 ink-success" /> : <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                    <span className="min-w-0">{again === "yes" ? `${sample.file} has the line.` : `${sample.file} doesn't have the line yet. Copy it onto the cover or the inside cover, then upload the PDF again.`}</span>
                  </p>
                  <Button size="sm" variant="outline" className="ms-auto" disabled={again === "sending"} onClick={onAgain}>
                    {again === "sending" ? <Spinner /> : <RotateCcw />} {t("uploadNew")}
                  </Button>
                </div>
              ) : null}
            </AutoHeight>
            {shown.page ? <FieldMessage id={`${fields.page}-error`}>{shown.page}</FieldMessage> : null}
          </ChoiceRow>
        )}
      </ul>
      {bill}
      <StepNav
        onBack={onBack}
        next={
          <NextButton
            onClick={() => {
              const row = rowOf();
              if (!row) return onNext();
              setTried(true);
              setOpened(row);
            }}
          >
            Read the agreement
          </NextButton>
        }
      />
    </div>
  );
}

/** One thing about how the report is shared: said as it stands, with the choice itself a press away. */
function ChoiceRow({ id, icon: Icon, title, tags, why, open, onToggle, children }: { id: string; icon: typeof Globe; /** What happens, as a sentence. */ title: string; /** The name of what was chosen, for those who know it. */ tags?: ReactNode; why: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <li className="px-4 py-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <span className={TILE}>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1 basis-56 pt-0.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
            <span className="min-w-0">{title}</span>
            {tags}
          </p>
          <p className="mt-0.5 max-w-prose text-sm text-pretty text-muted-foreground">{why}</p>
        </div>
        <Button variant="outline" size="sm" aria-expanded={open} aria-controls={`${id}-choice`} onClick={onToggle} className="ms-auto shrink-0">
          {open ? "Done" : "Change"} <ChevronDown className={cn("transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
        </Button>
      </div>
      <AutoHeight>
        {open ? (
          <div id={`${id}-choice`} className="pb-1 pt-5">
            {children}
          </div>
        ) : null}
      </AutoHeight>
    </li>
  );
}

/** What each link is, to someone who has never heard its name. */
const LINKS = {
  doi: { name: "Permanent link", tag: "DOI", what: "An address for your report that never changes. Crossref registers it." },
  zenodo: { name: "Permanent copy", tag: null, what: "A copy of the PDF kept at Zenodo, the research archive run by CERN, so the report outlasts this page." },
  docid: { name: "DOCiD", tag: null, what: "A permanent address from the Africa PID Alliance, for work on indigenous knowledge and cultural heritage." },
  ark: { name: "ARK", tag: null, what: "A permanent address that libraries and archives use for what they keep." },
} as const;
/** The link's own words where Zenodo's copy goes with it. */
const DOI_PAIRED = "An address for your report that never changes. Crossref registers it, and Zenodo keeps a copy of the PDF, so the link always leads somewhere.";

/** The marks of who gives a link. */
function Marks({ id, paired = false }: { id: LinkId; /** Zenodo's copy goes with the DOI. */ paired?: boolean }) {
  return id === "doi" ? (
    <span className="flex shrink-0 items-center gap-2">
      <ServiceMark id="crossref" className="h-4" />
      {paired ? <ServiceMark id="zenodo" className="h-4" /> : null}
    </span>
  ) : id === "zenodo" || id === "docid" ? (
    <ServiceMark id={id} className="h-4" />
  ) : (
    <Library className="size-4 shrink-0 text-muted-foreground" />
  );
}

/** One link as a card: a box to tick where the author picks, a lock where every report gets it. */
function LinkCard({ id, mode, on, shut, paired = false, what, onChange }: { id: "doi" | "zenodo" | "docid"; mode: Mode; on: boolean; /** The report keeps a DOI of its own, so nothing here is picked. */ shut: boolean; paired?: boolean; what: string; onChange: (on: boolean) => void }) {
  const t = useTranslations("publishReports.flow.identifiers");
  const link = LINKS[id];
  const body = (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2 text-sm font-medium">
        {link.name} {link.tag ? <span className={TAG}>{link.tag}</span> : null}
        <span className="ms-auto">
          <Marks id={id} paired={paired} />
        </span>
      </span>
      <span className="mt-0.5 block text-sm text-muted-foreground">{what}</span>
      {mode === "required" ? <span className="mt-1.5 block text-xs text-muted-foreground">{t("included")}</span> : null}
    </span>
  );
  return mode === "required" ? (
    // Always part of the report: a lock where its box would be, with why on hover, as the flow's own cards have.
    <Locked reads why={t(`always_${id === "doi" ? "crossref" : id}`)} className={cn("items-start gap-3 rounded-xl border border-border px-3.5 py-3", shut && "opacity-60")} lock="mt-0.5 size-4" inner="min-w-0 flex-1">
      {body}
    </Locked>
  ) : (
    <label className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors", on && !shut ? "border-primary bg-primary/[0.06]" : "border-border hover:border-foreground/25 hover:bg-muted/50", shut ? "opacity-60" : "cursor-pointer")}>
      <Checkbox checked={on && !shut} disabled={shut} onCheckedChange={(next) => onChange(next === true)} className="mt-0.5" />
      {body}
    </label>
  );
}

/**
 * The links a report gets, as its publisher offers them: one every report gets is locked, one the author picks is a
 * box to tick, one the publisher doesn't use isn't here. A DOCiD this report can't have says why.
 */
function LinkChoice({ sample, review, offer, gets, picks, onPicks, asked, onAsk, ownId, ownWrong }: { sample: Sample; review: boolean; offer: Offer; gets: Gets; picks: Picks; onPicks: (picks: Picks) => void; asked: boolean; onAsk: (asked: boolean) => void; ownId: string; ownWrong?: string | undefined }) {
  const label = useId();
  const has = picks.own !== null;
  const none = offer.crossref === "off" && (offer.zenodo === "off" || offer.zenodo === "with") && offer.docid === "off";
  return (
    <div className="space-y-3">
      <h3 id={label} className="text-sm font-semibold">
        Permanent links
      </h3>
      {none ? <p className="text-sm text-muted-foreground">Reports published here get their page on Openscholar and no other address.</p> : null}
      <div role="group" aria-labelledby={label} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {offer.crossref === "off" ? null : <LinkCard id="doi" mode={offer.crossref} on={picks.doi} shut={has} paired={gets.paired} what={gets.paired ? DOI_PAIRED : LINKS.doi.what} onChange={(doi) => onPicks({ ...picks, doi })} />}
        {offer.zenodo === "with" || offer.zenodo === "off" ? null : (
          // Its own to pick or to be given: with no Crossref DOI to sit under, Zenodo gives the copy a DOI of its own.
          <LinkCard id="zenodo" mode={offer.zenodo} on={picks.zenodo} shut={has} what={gets.crossref || has ? LINKS.zenodo.what : `${LINKS.zenodo.what} Zenodo gives it a DOI.`} onChange={(zenodo) => onPicks({ ...picks, zenodo })} />
        )}
        {offer.docid === "off" ? null : sample.heritage !== null ? (
          <LinkCard id="docid" mode={offer.docid} on={picks.docid} shut={has} what={`${LINKS.docid.what} Openscholar read yours as being about ${sample.heritage}.`} onChange={(docid) => onPicks({ ...picks, docid })} />
        ) : (
          // Not this report's to tick: said with why, so someone looking for it knows it wasn't forgotten.
          <div className="flex items-start gap-3 rounded-xl border border-dashed border-border px-3.5 py-3">
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                {LINKS.docid.name} <span className={TAG}>Not for this report</span>
                <span className="ms-auto opacity-60">
                  <Marks id="docid" />
                </span>
              </span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{LINKS.docid.what} Openscholar didn&apos;t read yours as either.</span>
              {review ? (
                <span className="mt-2.5 flex items-center gap-2">
                  {asked ? (
                    <>
                      <StatusChip tone="neutral" icon={ReviewQueueIcon}>
                        A reviewer will decide
                      </StatusChip>
                      <Button size="sm" variant="outline" onClick={() => onAsk(false)}>
                        Don&apos;t ask
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => onAsk(true)}>
                      <ReviewQueueIcon /> Ask a reviewer
                    </Button>
                  )}
                </span>
              ) : null}
            </span>
          </div>
        )}
      </div>
      {/* For the few whose report was given a DOI somewhere else: it keeps that one, and gets no second. */}
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={has} onCheckedChange={(on) => onPicks({ ...picks, own: on === true ? "" : null })} />
        It already has a DOI
      </label>
      <AutoHeight>
        {has ? (
          <div className="pt-0.5 sm:max-w-sm">
            <Input id={ownId} dir="ltr" value={picks.own ?? ""} placeholder="10.1234/abcd" aria-label="Its DOI" aria-invalid={ownWrong ? true : undefined} aria-describedby={ownWrong ? `${ownId}-error` : undefined} className="font-mono" onChange={(e) => onPicks({ ...picks, own: e.target.value })} />
            {ownWrong ? <FieldMessage id={`${ownId}-error`}>{ownWrong}</FieldMessage> : null}
          </div>
        ) : null}
      </AutoHeight>
    </div>
  );
}

/** The agreement, signed for a report that is already there: it names the work, its pages and what was chosen for it. */
function Agreement({ text, publisher, name, onName, agreed, onAgreed, onBack, onSign }: { text: string; publisher: string; name: string; onName: (name: string) => void; agreed: boolean; onAgreed: (agreed: boolean) => void; onBack: () => void; onSign: () => void }) {
  const t = useTranslations("publishReports.flow");
  const id = useId();
  const [tried, setTried] = useState(false);
  const wrong = { signer: name.trim() ? undefined : "Type your name to sign.", agree: agreed ? undefined : "Tick the box to sign." };
  const shown: Partial<typeof wrong> = tried ? wrong : {};
  return (
    <div className="flex flex-1 flex-col">
      <StepHead title={t("sign")}>{`Between you and ${publisher}. It names your report and what you chose for it on the step before.`}</StepHead>
      <div lang="en" dir="ltr" className="rounded-2xl border border-border-subtle bg-inset/40 px-5" style={{ paddingBlock: EDGE_FADE }}>
        <AutoHeight>
          <MarkdownContent content={text} className="text-sm sm:text-sm" />
        </AutoHeight>
      </div>
      <div className="mt-5 grid gap-4 sm:max-w-md">
        <div>
          <label htmlFor={`${id}-signer`} className="mb-1.5 block text-xs font-medium text-muted-foreground">
            {t("signedBy")}
          </label>
          <Input id={`${id}-signer`} value={name} maxLength={SIGNER_NAME_MAX} onChange={(e) => onName(e.target.value)} autoComplete="name" aria-invalid={shown.signer ? true : undefined} aria-describedby={shown.signer ? `${id}-signer-error` : undefined} />
          {shown.signer ? <FieldMessage id={`${id}-signer-error`}>{shown.signer}</FieldMessage> : null}
        </div>
        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <Checkbox id={`${id}-agree`} checked={agreed} onCheckedChange={(v) => onAgreed(v === true)} className="mt-0.5" aria-invalid={shown.agree ? true : undefined} aria-describedby={shown.agree ? `${id}-agree-error` : undefined} />
            <span className="text-pretty">{t("agree")}</span>
          </label>
          {shown.agree ? <FieldMessage id={`${id}-agree-error`} className="ps-[1.625rem]">{shown.agree}</FieldMessage> : null}
        </div>
      </div>
      <StepNav
        onBack={onBack}
        next={
          <NextButton
            onClick={() => {
              if (!wrong.signer && !wrong.agree) return onSign();
              setTried(true);
              document.getElementById(wrong.signer ? `${id}-signer` : `${id}-agree`)?.focus();
            }}
          >
            {t("sign")}
          </NextButton>
        }
      />
    </div>
  );
}

/**
 * The report once it's live. Its permanent links are a list in the page, not a line under the cover: each says where it
 * stands, and one the report doesn't have yet can be added from here, now or when Openscholar offers a new one.
 */
function Live({ sample, review, later, offer, fresh, standing, onStanding, own, passed, licence, registers, access, onAccess }: {
  sample: Sample;
  review: boolean;
  later: boolean;
  offer: Offer;
  fresh: boolean;
  standing: Record<LinkId, Standing>;
  onStanding: (id: LinkId, next: Standing) => void;
  /** A DOI it had before, which it keeps. */
  own: string | null;
  passed: number;
  licence: Licence;
  registers: { crossref: boolean; zenodo: boolean };
  access: FileAccess;
  onAccess: (access: FileAccess) => void;
}) {
  const t = useTranslations("publishReports.flow");
  const reduce = useReducedMotion();
  const play = fresh && !reduce;
  const rise = (delay: number) => (play ? { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.4, ease: EASE } } : {});
  // Asked for, a link waits for a reviewer where a reviewer approves reports; anywhere else it is registered at once.
  const add = (id: LinkId) => onStanding(id, review ? "waiting" : "registering");
  const paired = offer.zenodo === "with";
  // A row for each service its publisher uses, and for a DOI it brought with it.
  const rows: Array<{ id: LinkId; address: { short: string; url: string }; can: boolean }> = [
    ...(own ? [{ id: "doi" as const, address: { short: `doi.org/${own}`, url: `https://doi.org/${own}` }, can: true }] : offer.crossref !== "off" ? [{ id: "doi" as const, address: { short: `doi.org/${sample.doi}`, url: `https://doi.org/${sample.doi}` }, can: true }] : []),
    ...(offer.zenodo === "required" || offer.zenodo === "optional" ? [{ id: "zenodo" as const, address: { short: `zenodo.org/records/${sample.zenodo}`, url: `https://zenodo.org/records/${sample.zenodo}` }, can: true }] : []),
    ...(offer.docid !== "off" ? [{ id: "docid" as const, address: { short: `hdl.handle.net/${sample.docid}`, url: `https://hdl.handle.net/${sample.docid}` }, can: sample.heritage !== null }] : []),
    ...(later ? [{ id: "ark" as const, address: { short: `n2t.net/ark:/53832/${sample.key.toLowerCase()}`, url: `https://n2t.net/ark:/53832/${sample.key.toLowerCase()}` }, can: true }] : []),
  ];
  return (
    <div className="flex flex-col @3xl:min-h-[var(--cover-height,0px)]">
      <div className="flex flex-col items-center justify-center pb-7 pt-3 text-center @3xl:flex-1 @3xl:pb-10 @3xl:pt-8">
        <Seal play={play} />
        <motion.h2 className="mt-5 text-2xl font-semibold tracking-tight" {...rise(0.45)}>
          {t("liveTitle")}
        </motion.h2>
        <motion.p className="mt-1.5 max-w-md text-sm text-muted-foreground" {...rise(0.55)}>
          Its page is open and can be shared now.
        </motion.p>
      </div>
      <motion.section {...rise(0.7)}>
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h3 className="text-sm font-semibold">Permanent links</h3>
          {/* Green only when every check passed, as on the report's own screen today. */}
          <StatusChip tone="success" icon={ShieldCheck} className="ms-auto">
            {t("checksPassed", { passed, total: passed })}
          </StatusChip>
        </div>
        {rows.length ? (
          <>
            <ul className={LIST}>
              {rows.map((row) => (
                <LinkRow
                  key={row.id}
                  id={row.id}
                  address={row.address}
                  kept={row.id === "doi" && own !== null}
                  paired={paired}
                  can={row.can}
                  review={review}
                  standing={row.id === "doi" && own !== null ? "registered" : standing[row.id]}
                  onAdd={() => add(row.id)}
                  onWithdraw={() => onStanding(row.id, "none")}
                />
              ))}
            </ul>
            <p className="mt-2.5 ps-1 text-xs text-muted-foreground">A link that is registered stays for good. One the report doesn&apos;t have can be added at any time.</p>
          </>
        ) : (
          <p className="rounded-2xl bg-inset px-4 py-3 text-sm text-muted-foreground">Reports published here get their page on Openscholar and no other address.</p>
        )}
      </motion.section>
      {/* Who gets its PDF, only while that can still change: one anyone can have stays so, and the cover's column says it. */}
      {fileCanOpen(licence, access) ? (
        <motion.div className="mt-7" {...rise(0.75)}>
          <FileAccessChange licence={licence} registers={registers} saved={access} live onSave={async (next) => onAccess(next)} />
        </motion.div>
      ) : null}
      <motion.div className="mt-6 flex flex-wrap justify-end gap-2" {...rise(0.8)}>
        <Button asChild size="sm">
          <a href={`https://openscholar.ai/papers/${sample.key}`} target="_blank" rel="noopener noreferrer">
            {t("openPage")} <ArrowUpRight />
          </a>
        </Button>
      </motion.div>
    </div>
  );
}

/** One permanent link of a live report: what it is, its address once it has one, where it stands and what can be done. */
function LinkRow({ id, address, kept, paired, can, review, standing, onAdd, onWithdraw }: { id: LinkId; address: { short: string; url: string }; /** A DOI the report had before it was published here. */ kept: boolean; /** Zenodo's copy goes with the DOI. */ paired: boolean; /** Whether this report can have it. */ can: boolean; review: boolean; standing: Standing; onAdd: () => void; onWithdraw: () => void }) {
  const t = useTranslations("publishReports.flow");
  const tToast = useTranslations("toast");
  const link = LINKS[id];
  const has = standing === "registered" || standing === "registering";
  const called = link.tag ?? (id === "zenodo" ? "link" : link.name);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex items-center gap-2 text-sm font-medium">
          <span className={cn(!has && "text-muted-foreground")}>{link.name}</span>
          {link.tag ? <span className={TAG}>{link.tag}</span> : null}
          <span className={cn(!has && "opacity-60")}>
            <Marks id={id} paired={paired && !kept} />
          </span>
        </p>
        {has ? (
          <p className="mt-1 flex min-w-0 items-center gap-1">
            <a href={address.url} target="_blank" rel="noopener noreferrer" dir="ltr" className={cn("min-w-0 font-mono text-[0.8125rem] underline-offset-4 [overflow-wrap:anywhere] hover:underline", standing === "registering" && "text-muted-foreground")}>
              {breakable(address.short)}
            </a>
            <TooltipHint label={`Copy the ${called}`}>
              <Button variant="ghost" size="icon-xs" aria-label={`Copy the ${called}`} className="shrink-0 text-muted-foreground" onClick={() => void copyText(address.url, { copied: `${called.charAt(0).toUpperCase()}${called.slice(1)} copied`, failed: tToast("couldntCopy"), select: tToast("copyFailedDescription") })}>
                <Copy />
              </Button>
            </TooltipHint>
          </p>
        ) : (
          <p className="mt-0.5 max-w-prose text-sm text-pretty text-muted-foreground">
            {link.what}
            {id === "docid" && !can ? " Openscholar didn't read yours as either." : null}
          </p>
        )}
      </div>
      <div className="ms-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
        {standing === "registered" ? (
          kept ? (
            <StatusChip tone="neutral">Kept as it was</StatusChip>
          ) : id === "doi" ? (
            <>
              <StatusChip tone="success" icon="tone">
                Registered with Crossref
              </StatusChip>
              {paired ? (
                <StatusChip tone="success" icon="tone">
                  Archived on Zenodo
                </StatusChip>
              ) : null}
            </>
          ) : (
            <StatusChip tone="success" icon="tone">
              {id === "zenodo" ? "Archived on Zenodo" : "Registered"}
            </StatusChip>
          )
        ) : standing === "registering" ? (
          <StatusChip tone="running" icon="tone">
            {id === "zenodo" ? "Archiving" : "Registering"}
          </StatusChip>
        ) : standing === "waiting" ? (
          <>
            <StatusChip tone="neutral" icon={ReviewQueueIcon}>
              Waiting for a reviewer
            </StatusChip>
            <Button size="sm" variant="outline" onClick={onWithdraw}>
              Withdraw
            </Button>
          </>
        ) : can ? (
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus /> Add
          </Button>
        ) : review ? (
          // The reader took the report for something else: a reviewer can say otherwise.
          <Button size="sm" variant="outline" onClick={onAdd}>
            <ReviewQueueIcon /> Ask a reviewer
          </Button>
        ) : (
          <StatusChip tone="neutral">Not for this report</StatusChip>
        )}
      </div>
      {/* Said while it is on its way, as the flow does today: live and still registering left people unsure whether to wait. */}
      <AutoHeight className="basis-full">{standing === "registering" && (id === "doi" || id === "docid") ? <p className="text-xs text-muted-foreground">{t("registering", { id })}</p> : null}</AutoHeight>
    </li>
  );
}

const SAMPLE_NAME: Record<SampleId, string> = { heritage: "A report on storytelling", other: "A report on technology in schools" };

/** The mock's own bar, at the foot of the window: what it holds isn't part of the product. */
export function MockPill({ children, raised = false }: { children: ReactNode; /** Stands above the site's footer, on a page that has one. */ raised?: boolean }) {
  // Drawn on the page itself: inside the card it would ride the card's rise at load, then jump to the window's foot.
  if (typeof document === "undefined") return null;
  return createPortal(
    // In the page's own margin under the card, so a step's Back and Next keep the card's foot.
    <div className={cn("pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4", raised ? "bottom-14" : "bottom-1")}>
      <div className="pointer-events-auto flex max-w-full items-center gap-3 overflow-x-auto rounded-full border border-border bg-popover py-1.5 ps-4 pe-1.5 text-sm shadow-lg">
        <span className="flex shrink-0 items-center gap-1.5 font-medium">
          <FlaskConical className="size-4 text-primary" /> Mock
        </span>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** What isn't the author's to do, done from here: which report is walked, whether a reviewer approves, the reviewer's own yes, and the way to the publisher's settings. */
function MockBar({ sampleId, review, later, live, approves, onApprove, onPlace }: { sampleId: SampleId; review: boolean; later: boolean; live: boolean; approves: "report" | "links" | null; onApprove: () => void; onPlace: (next: Partial<Place>) => void }) {
  const search = useSearchParams();
  // Every other choice made in the bar and in the publisher's settings is kept: only the walk starts over.
  const again = () => {
    const kept = new URLSearchParams(search);
    kept.delete("step");
    window.location.assign(`${window.location.pathname}?${kept}`);
  };
  return (
    <MockPill>
      <Select value={sampleId} onValueChange={(next) => onPlace({ report: next as SampleId, step: "upload" })}>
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
        <Checkbox checked={review} onCheckedChange={(on) => onPlace({ review: on === true })} /> A reviewer approves
      </label>
      {/* Only a live report shows a service that came after it. */}
      {live ? (
        <label className="flex shrink-0 cursor-pointer items-center gap-2">
          <Checkbox checked={later} onCheckedChange={(on) => onPlace({ later: on === true })} /> A new service is offered
        </label>
      ) : null}
      <AnimatePresence initial={false}>
        {approves ? (
          <motion.span key="approve" className="shrink-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <Button size="sm" className="rounded-full" onClick={onApprove}>
              <ReviewQueueIcon /> Approve as the reviewer
            </Button>
          </motion.span>
        ) : null}
      </AnimatePresence>
      <Button asChild size="sm" variant="outline" className="shrink-0 rounded-full">
        <NextLink href={`/settings/admin/publishing/mock?${search}`}>
          <Settings2 /> Publisher&apos;s settings
        </NextLink>
      </Button>
      <Button size="sm" variant="ghost" className="shrink-0 rounded-full text-muted-foreground" onClick={again}>
        <RotateCcw /> Start again
      </Button>
    </MockPill>
  );
}
