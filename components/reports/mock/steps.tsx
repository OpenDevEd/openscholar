"use client";

// The publish mock's own screens: the PDF, how the report is shared, the agreement and the live report with its links.
// The details, the checks, paying, a PDF sent again and changes to a live report are the flow's own components
// (publish-mock.tsx draws those).

import { useId, useState, type ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import { motion, useReducedMotion } from "motion/react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { copyText } from "@/components/copy-text";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { AiIcon, ArrowUpRight, ChevronDown, CircleCheck, CircleX, Copy, FileCheck2, FileText, FileUp, Globe, Library, Link2, PenLine, Pencil, Plus, ReviewQueueIcon, RotateCcw, Scale, ShieldCheck, TriangleAlert } from "@/components/icons";
import { SaveControl } from "@/components/library/save-control";
import { MarkdownContent } from "@/components/markdown-content";
import { breakable } from "@/components/reports/breakable";
import { LandingSection, landingWrong, offersLanding, type LandingOptions } from "@/components/reports/doi-landing";
import { FieldHelp } from "@/components/reports/field-help";
import { FileAccessChange, FileAccessChoice, embargoProblem, fileCanOpen } from "@/components/reports/file-access-choice";
import { FieldMessage, StepNav } from "@/components/reports/form";
import { ServiceMark } from "@/components/reports/identifier-settings";
import { ANOTHER, LicenceChoice, licenceFields, type LicencePick } from "@/components/reports/licence-choice";
import { NextButton } from "@/components/reports/next-button";
import { Problem, useProblem } from "@/components/reports/problem";
import { BylineChoice, DoiEditor, SECTION, Seal, StepHead, type DoiRefusal } from "@/components/reports/publish-flow";
import { WorkspaceChoice, type WayOn } from "@/components/reports/workspace-choice";
import { Locked } from "@/components/settings/parts";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { EDGE_FADE } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { TooltipHint } from "@/components/ui/tooltip";
import { REPORT_PDF_BYTES, REPORT_PDF_MB } from "@/lib/files/limits";
import { useBytes } from "@/lib/files/use-bytes";
import { EASE } from "@/lib/motion";
import type { PaperResult } from "@/lib/types/search.types";
import { embargoDate } from "@/lib/reports/file-dates";
import { SIGNER_NAME_MAX, fileAccessOf, licenceName, pickedLicence, type CheckResult, type FileAccess, type Landing, type Licence } from "@/lib/reports/report";
import { cn } from "@/lib/utils";
import { pause } from "./fake";
import { chooseOf, landingsOf, pickable, type Mode, type Offer } from "./place";
import type { Sample } from "./samples";
import type { Situations } from "./situations";

export type Basics = FunctionReturnType<typeof api.reports.settings.forAuthors>;

/** The permanent links a report can have. Each says what it is in plain words, who gives it and whether this report can have it. */
export type LinkId = "doi" | "zenodo" | "docid" | "ark";
/** Where a link stands once the report is live. */
export type Standing = "none" | "waiting" | "registering" | "registered" | "refused";
export type Picks = { doi: boolean; zenodo: boolean; docid: boolean; /** A DOI the report already has, which is then kept: nothing new is registered. */ own: string | null };
/** What a report registers with: what its publisher gives every report, and what its author picked of the rest. */
export type Gets = { crossref: boolean; zenodo: boolean; docid: boolean; /** Zenodo's copy goes with the Crossref DOI and under it: not a link of its own. */ paired: boolean };
export function getsOf(offer: Offer, picks: Picks, eligible: boolean): Gets {
  const takes = (mode: Mode, picked: boolean) => picks.own === null && (mode === "required" || (mode === "optional" && picked));
  const crossref = takes(offer.crossref, picks.doi);
  return { crossref, zenodo: offer.zenodo === "with" ? crossref : takes(offer.zenodo, picks.zenodo), docid: eligible && takes(offer.docid, picks.docid), paired: offer.zenodo === "with" };
}
/** Where each link stands for a report that registers so: `as` right after Publish, registered on one opened later. */
export const standingOf = (gets: Gets, as: Standing): Record<LinkId, Standing> => ({ doi: gets.crossref ? as : "none", zenodo: gets.zenodo && !gets.paired ? as : "none", docid: gets.docid ? as : "none", ark: "none" });
/** What a report starts with ticked: every link left to its author, or the first alone where its publisher has them pick one. */
export function firstPicks(offer: Offer, eligible: boolean): Picks {
  const optional = pickable(offer).filter((service) => service !== "docid" || eligible);
  const one = chooseOf(offer.choose, optional.length).max === 1 && optional.length > 1;
  const on = (service: "crossref" | "zenodo" | "docid") => !one || optional[0] === service;
  return { doi: on("crossref"), zenodo: on("zenodo"), docid: eligible && on("docid"), own: null };
}

const TAG = "shrink-0 rounded bg-inset px-1.5 text-2xs font-normal text-muted-foreground";
export const LIST = "divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border-subtle";
const TILE = "flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-primary";

/**
 * The PDF, and nothing asked before it: no agreement, no licence and no DOI to copy into it first. What it costs and
 * whether a reviewer approves it are said here, before anything is sent, as the flow's first screen says them today.
 */
export function Upload({ sample, pdf, situation, after, cost, review, workspace, shut, settling, onSend, onNext }: {
  sample: Sample;
  pdf: "none" | "sending" | "reading" | "read";
  /** What the mock's bar says happens to the PDF sent. */
  situation: Situations["pdf"];
  /** What became of the last PDF sent, said under the drop area until the next one. */
  after: "offline" | "unopened" | "stuck" | null;
  /** What publishing costs under each licence and what pays for it, in the flow's own words (`useCostWords`). */
  cost: string;
  review: boolean;
  workspace: { list: Parameters<typeof WorkspaceChoice>[0]["workspaces"]; value: Id<"workspaces">; onChange: (workspaceId: Id<"workspaces">) => void; free: boolean } | null;
  /** Why no report can start now, and where to go about it (`useStartShut`). */
  shut: { blocked: string; way?: WayOn | undefined } | null;
  /** The picked workspace's prices and balance are still being read. */
  settling: boolean;
  onSend: () => void;
  onNext: () => void;
}) {
  const t = useTranslations("publishReports.flow");
  const bytes = useBytes();
  const drop = useId();
  const [over, setOver] = useState(false);
  const [tried, setTried] = useState(false);
  const { problem, say } = useProblem();
  const busy = pdf === "sending" || pdf === "reading";
  const missing = tried && pdf === "none";
  // A file dropped is held to the flow's own rules, by its name and size; the mock then sends its own report in its
  // place, so nothing of the person's leaves their computer. The bar's choice says the same of whatever is sent.
  const take = (file?: File) => {
    say(null);
    if (shut) return say(shut.blocked);
    if (situation === "notPdf" || (file && !/\.pdf$/i.test(file.name))) return say(t("notPdf", { name: file && !/\.pdf$/i.test(file.name) ? file.name : "report.docx" }));
    if (situation === "empty" || file?.size === 0) return say(t("emptyFile"));
    if (situation === "tooBig" || (file && file.size > REPORT_PDF_BYTES)) return say(t("tooBig", { max: REPORT_PDF_MB }));
    onSend();
  };
  return (
    <div className="flex flex-1 flex-col">
      <StepHead title="Upload your report">Start with the PDF, just as it is. Openscholar reads the title, the authors and the summary from it, so you only check them.</StepHead>
      {workspace ? (
        <section className="mb-6">
          <WorkspaceChoice heading={SECTION} workspaces={workspace.list} value={workspace.value} onChange={workspace.onChange} blocked={shut ? { why: shut.blocked, way: shut.way } : null} free={workspace.free} />
        </section>
      ) : shut ? (
        // With one workspace there is no picker to say it beside.
        <p role="status" className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-inset px-4 py-3 text-sm">
          <span className="flex min-w-0 flex-1 basis-64 items-start gap-2.5">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 ink-warning" />
            {shut.blocked}
          </span>
          {shut.way ? (
            <Button size="sm" variant="outline" asChild>
              <a href={shut.way.href}>{shut.way.label}</a>
            </Button>
          ) : null}
        </p>
      ) : null}
      <button
        id={drop}
        type="button"
        aria-describedby={missing ? `${drop}-error` : undefined}
        onClick={() => take()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files[0]);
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
      <Problem className="ps-1 pt-3">{busy ? null : (problem ?? (after === "offline" ? t("offline") : null))}</Problem>
      {busy ? null : after === "unopened" ? (
        <p role="alert" className="mt-3 flex items-start gap-2 ps-1 text-sm text-destructive">
          <CircleX className="mt-0.5 size-4 shrink-0" />
          {t("unopenedPdf", { name: sample.file })}
        </p>
      ) : after === "stuck" ? (
        <p role="alert" className="mt-3 flex items-start gap-2 ps-1 text-sm text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 ink-warning" />
          {t("stuck", { name: sample.file })}
        </p>
      ) : pdf === "read" ? (
        <p className="mt-3 flex items-center gap-2 ps-1 text-xs text-muted-foreground">
          <FileText className="size-3.5" />
          {t("replaces", { name: sample.file })}
        </p>
      ) : null}
      {pdf === "read" ? null : (
        // What it costs under each licence and who approves it, said before anything is sent: today the first screen
        // and the agreement's licences say it. It follows the workspace picked, dimmed while that one's is read.
        <p className={cn("mt-3 max-w-prose ps-1 text-xs text-pretty text-muted-foreground transition-opacity", settling && "opacity-60")} aria-busy={settling || undefined}>
          {cost}{review ? ` A reviewer approves each report before it can go live. ${t("reviewTakes")}` : null}
        </p>
      )}
      <StepNav
        next={
          <NextButton busy={busy} disabled={settling} onClick={() => (pdf === "read" ? onNext() : setTried(true))}>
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
export function Sharing({ basics, sample, review, licence, onLicence, named, access, onAccess, registers, offer, gets, picks, onPicks, asked, onAsk, doi, onDoi, landing, onLanding, byline, by, onBy, again, onAgain, bill, onBack, onNext }: {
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
  /** The DOI held for the report since its PDF was sent. */
  doi: string;
  onDoi: (doi: string) => void;
  /** Where its DOI leads, as its details hold it. */
  landing: Landing | undefined;
  onLanding: (landing: Landing) => void;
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
  const tIds = useTranslations("publishReports.flow.identifiers");
  const fields = { ...licenceFields(`${id}-licence`), until: `${id}-until`, own: `${id}-own-doi`, page: `${id}-page`, pick: `${id}-pick`, doi: `${id}-doi`, landing: `${id}-landing` };
  // The DOI is being changed, and Next was pressed meanwhile: the box says to use it or cancel first.
  const [changing, setChanging] = useState(false);
  const [nudged, setNudged] = useState(0);
  // How many of the links left to the author this report picks, as its publisher set: a DOCiD it can't have isn't one.
  const optional = pickable(offer).filter((service) => service !== "docid" || sample.heritage !== null);
  const choose = chooseOf(offer.choose, optional.length);
  const count = optional.filter((service) => picks[service === "crossref" ? "doi" : service]).length;
  const short = picks.own !== null ? null : count < choose.min ? "tooFew" : count > choose.max ? "tooMany" : null;
  // Where its Crossref DOI may lead, which the series' settings allow.
  const leads: LandingOptions = { landings: landingsOf(offer), crossref: gets.crossref, doi };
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
    // In the flow's own words (identifier-choice.tsx).
    pick: short ? (choose.max === 1 ? tIds(short === "tooFew" ? "pickOne" : "pickOnlyOne") : tIds(short === "tooFew" ? "pickAtLeast" : "pickAtMost", { count: short === "tooFew" ? choose.min : choose.max })) : undefined,
    landing: gets.crossref && landingWrong(landing, leads) ? "landing" : undefined,
    page: by === "self" && again !== "yes" ? "Upload the PDF with the line in it, or let us add the page." : undefined,
  };
  const rowOf = (): RowId | null => (wrong.which || wrong.name || wrong.url || wrong.open ? "licence" : wrong.until ? "access" : wrong.own || wrong.pick || wrong.landing ? "links" : wrong.page ? "page" : null);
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
          <LinkChoice
            sample={sample}
            review={review}
            offer={offer}
            gets={gets}
            picks={picks}
            onPicks={onPicks}
            asked={asked}
            onAsk={onAsk}
            ownId={fields.own}
            ownWrong={shown.own}
            rule={{ one: choose.max === 1 && optional.length > 1, optional, id: fields.pick, wrong: shown.pick }}
            // The link the line on the PDF prints, where a line is asked for.
            printed={by === null || picks.own !== null ? null : gets.crossref ? "doi" : gets.zenodo ? "zenodo" : gets.docid ? "docid" : null}
            doi={{ id: fields.doi, value: doi, onChange: onDoi, changing, onChanging: setChanging, nudged }}
            landing={{ id: fields.landing, value: landing, options: leads, onChange: onLanding, invalid: !!shown.landing }}
          />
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
              // A DOI still being typed is used or given up first (`DoiEditor`).
              if (changing) {
                setNudged((n) => n + 1);
                setOpened("links");
                return;
              }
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
function LinkCard({ id, mode, on, shut, paired = false, printed = false, what, onChange }: { /** The line on the PDF prints this one. */ printed?: boolean; id: "doi" | "zenodo" | "docid"; mode: Mode; on: boolean; /** The report keeps a DOI of its own, so nothing here is picked. */ shut: boolean; paired?: boolean; what: string; onChange: (on: boolean) => void }) {
  const t = useTranslations("publishReports.flow.identifiers");
  const link = LINKS[id];
  const body = (
    <span className="min-w-0 flex-1">
      {/* Its name never breaks: on a narrow card the marks go under it. */}
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
        <span className="whitespace-nowrap">{link.name}</span> {link.tag ? <span className={TAG}>{link.tag}</span> : null}
        {printed && (mode === "required" || on) && !shut ? <span className={cn(TAG, "whitespace-nowrap")}>{t("inByline")}</span> : null}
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
function LinkChoice({ sample, review, offer, gets, picks, onPicks, asked, onAsk, ownId, ownWrong, rule, printed, doi, landing }: {
  sample: Sample;
  review: boolean;
  offer: Offer;
  gets: Gets;
  picks: Picks;
  onPicks: (picks: Picks) => void;
  asked: boolean;
  onAsk: (asked: boolean) => void;
  ownId: string;
  ownWrong?: string | undefined;
  /** The publisher's rule for the links left to the author: with `one`, ticking one unticks the others. */
  rule: { one: boolean; optional: ReadonlyArray<"crossref" | "zenodo" | "docid">; id: string; wrong?: string | undefined };
  printed: LinkId | null;
  doi: { id: string; value: string; onChange: (doi: string) => void; changing: boolean; onChanging: (changing: boolean) => void; nudged: number };
  landing: { id: string; value: Landing | undefined; options: LandingOptions; onChange: (landing: Landing) => void; invalid: boolean };
}) {
  const t = useTranslations("publishReports.flow");
  const tLead = useTranslations("publishReports.lead");
  const label = useId();
  const pick = (id: "doi" | "zenodo" | "docid", on: boolean) => onPicks(on && rule.one ? { ...picks, ...Object.fromEntries(rule.optional.map((other) => [other === "crossref" ? "doi" : other, false])), [id]: true } : { ...picks, [id]: on });
  // Whether the DOI typed can be the report's: the mock refuses one that ends in "taken", as one registered elsewhere.
  const check = async (rest: string, next: string): Promise<DoiRefusal | null> => {
    await pause(900);
    if (/taken$/i.test(rest.trim())) return { problem: "registered", url: `https://zenodo.org/records/${sample.zenodo}` };
    doi.onChange(next);
    return null;
  };
  const has = picks.own !== null;
  const none = offer.crossref === "off" && (offer.zenodo === "off" || offer.zenodo === "with") && offer.docid === "off";
  return (
    <div className="space-y-3">
      <h3 id={label} className="text-sm font-semibold">
        Permanent links
      </h3>
      {none ? <p className="text-sm text-muted-foreground">Reports published here get their page on Openscholar and no other address.</p> : null}
      <div role="group" aria-labelledby={label} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {offer.crossref === "off" ? null : <LinkCard id="doi" mode={offer.crossref} on={picks.doi} shut={has} paired={gets.paired} printed={printed === "doi"} what={gets.paired ? DOI_PAIRED : LINKS.doi.what} onChange={(on) => pick("doi", on)} />}
        {offer.zenodo === "with" || offer.zenodo === "off" ? null : (
          // Its own to pick or to be given: with no Crossref DOI to sit under, Zenodo gives the copy a DOI of its own.
          <LinkCard id="zenodo" mode={offer.zenodo} on={picks.zenodo} shut={has} printed={printed === "zenodo"} what={gets.crossref || has ? LINKS.zenodo.what : `${LINKS.zenodo.what} Zenodo gives it a DOI.`} onChange={(on) => pick("zenodo", on)} />
        )}
        {offer.docid === "off" ? null : sample.heritage !== null ? (
          <LinkCard id="docid" mode={offer.docid} on={picks.docid} shut={has} printed={printed === "docid"} what={`${LINKS.docid.what} Openscholar read yours as being about ${sample.heritage}.`} onChange={(on) => pick("docid", on)} />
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
      <AutoHeight className="!mt-0">{rule.wrong ? <FieldMessage id={`${rule.id}-error`}>{rule.wrong}</FieldMessage> : null}</AutoHeight>
      {/* The DOI Crossref registers, held for the report since its PDF was sent, so the line on the PDF can print it
          before anything is signed. Where the series lets its author change it, one already printed is typed here. */}
      <AutoHeight className="!mt-0">
        {gets.crossref && !has ? (
          <div className="space-y-5 pt-3">
            <div className="rounded-xl bg-inset px-3.5 py-3">
              {doi.changing && offer.doiEdit !== "none" ? (
                <DoiEditor id={doi.id} nudged={doi.nudged} reportKey={sample.key} doi={doi.value} reserved={sample.doi} edit={offer.doiEdit} onDone={() => doi.onChanging(false)} check={check} />
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p className="min-w-0 flex-1 basis-64 text-sm">
                    <span dir="ltr" className="block font-mono text-[0.8125rem] [overflow-wrap:anywhere]">{breakable(`doi.org/${doi.value}`)}</span>
                    <span className="mt-0.5 block text-muted-foreground">Held for your report. It starts working once the report is live.</span>
                  </p>
                  {offer.doiEdit !== "none" ? (
                    <Button size="sm" variant="outline" className="ms-auto shrink-0" onClick={() => doi.onChanging(true)}>
                      <Pencil /> {t("changeDoi")}
                    </Button>
                  ) : null}
                </div>
              )}
            </div>
            {/* Where the DOI leads, where the series leaves that to its authors: the details' own choice. */}
            {offersLanding(landing.options, landing.value) ? (
              <section>
                <h3 className={SECTION}>
                  {tLead("title")}
                  <FieldHelp field="doiLeads" />
                </h3>
                <LandingSection value={landing.value} options={landing.options} onChange={landing.onChange} id={landing.id} invalid={landing.invalid} />
              </section>
            ) : null}
          </div>
        ) : null}
      </AutoHeight>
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
export function Agreement({ text, series, version, publisher, name, onName, agreed, dropped, onAgreed, onBack, onSign }: {
  text: string;
  /** The series it is the agreement of, and which wording of it this is. */
  series: string;
  version: number;
  publisher: string;
  name: string;
  onName: (name: string) => void;
  agreed: boolean;
  /** It was ticked for other choices than the ones it now names, so it is asked again. */
  dropped: boolean;
  onAgreed: (agreed: boolean) => void;
  onBack: () => void;
  onSign: () => void;
}) {
  const t = useTranslations("publishReports.flow");
  const locale = useLocale();
  const id = useId();
  const [tried, setTried] = useState(false);
  const wrong = { signer: name.trim() ? undefined : "Type your name to sign.", agree: agreed ? undefined : "Tick the box to sign." };
  const shown: Partial<typeof wrong> = tried ? wrong : {};
  return (
    <div className="flex flex-1 flex-col">
      <StepHead title={t("agreementTitle", { series })} help="agreement" aside={<StatusChip tone="neutral">{t("version", { version })}</StatusChip>}>
        {`Between you and ${publisher}. It names your report and what you chose for it on the step before.`}
        {/* Said before it is read: the agreement's text is the same for everyone, whatever language the page is in. */}
        {locale.startsWith("en") ? null : ` ${t("agreementInEnglish")}`}
      </StepHead>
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
            <Checkbox id={`${id}-agree`} checked={agreed} onCheckedChange={(v) => onAgreed(v === true)} className="mt-0.5" aria-invalid={shown.agree ? true : undefined} aria-describedby={shown.agree ? `${id}-agree-error` : dropped ? `${id}-agree-again` : undefined} />
            <span className="text-pretty">{t("agree")}</span>
          </label>
          {shown.agree ? (
            <FieldMessage id={`${id}-agree-error`} className="ps-[1.625rem]">{shown.agree}</FieldMessage>
          ) : dropped ? (
            // The tick was for the agreement as it then read: with another licence or other links it reads otherwise.
            <p id={`${id}-agree-again`} className="mt-1.5 ps-[1.625rem] text-xs text-muted-foreground">
              You changed what the agreement names since you ticked this, so it asks again.
            </p>
          ) : null}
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
 * stands, and one the report doesn't have yet can be added from here, now or when Openscholar offers a new one. Under
 * them, what the flow's own live screen has: who gets the PDF, saving it to a library, and correcting its details.
 */
export function Live({ sample, review, later, offer, fresh, standing, onStanding, own, doi, results, correctedAt, licence, registers, access, onAccess, paper, onCorrect }: {
  sample: Sample;
  review: boolean;
  later: boolean;
  offer: Offer;
  fresh: boolean;
  standing: Record<LinkId, Standing>;
  onStanding: (id: LinkId, next: Standing) => void;
  /** A DOI it had before, which it keeps. */
  own: string | null;
  /** The DOI Crossref registers for it. */
  doi: string;
  /** What the checks said of it. */
  results: CheckResult[];
  /** When changes to its details last went live. */
  correctedAt: number | null;
  licence: Licence;
  registers: { crossref: boolean; zenodo: boolean };
  access: FileAccess;
  onAccess: (access: FileAccess) => void;
  /** The report as the app's papers are, for saving it. */
  paper: PaperResult;
  onCorrect: () => void;
}) {
  const t = useTranslations("publishReports.flow");
  const format = useFormatter();
  const reduce = useReducedMotion();
  const play = fresh && !reduce;
  const rise = (delay: number) => (play ? { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.4, ease: EASE } } : {});
  // Asked for, a link waits for a reviewer where a reviewer approves reports; anywhere else it is registered at once.
  const add = (id: LinkId) => onStanding(id, review ? "waiting" : "registering");
  const paired = offer.zenodo === "with";
  const passed = results.filter((result) => result.pass).length;
  // A row for each service its publisher uses, and for a DOI it brought with it.
  const rows: Array<{ id: LinkId; address: { short: string; url: string }; can: boolean }> = [
    ...(own ? [{ id: "doi" as const, address: { short: `doi.org/${own}`, url: `https://doi.org/${own}` }, can: true }] : offer.crossref !== "off" ? [{ id: "doi" as const, address: { short: `doi.org/${doi}`, url: `https://doi.org/${doi}` }, can: true }] : []),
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
        <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-2">
          <h3 className="me-auto text-sm font-semibold">Permanent links</h3>
          {correctedAt ? (
            <StatusChip tone="neutral" icon={PenLine}>
              {t("corrected", { date: format.dateTime(correctedAt, { day: "numeric", month: "short" }) })}
            </StatusChip>
          ) : null}
          {/* Green only when every check passed: a report a reviewer approved over one says how many did, plainly. */}
          <StatusChip tone={passed === results.length ? "success" : "neutral"} icon={ShieldCheck}>
            {t("checksPassed", { passed, total: results.length })}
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
      {/* On a phone the three are even rows, in place of a ragged wrap; at large text, one column. */}
      <motion.div className="mt-6 flex flex-wrap justify-end gap-2 max-sm:grid max-sm:grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] max-sm:[&>*]:h-auto max-sm:[&>*]:min-h-9 max-sm:[&>*]:w-full max-sm:[&>*]:whitespace-normal" {...rise(0.8)}>
        {/* The app's own three, as on the report's page: save to the library, add to a collection, add to a community. */}
        <SaveControl paper={paper} named />
        {/* Today only the list of reports has this: its details, its supplements and, for 30 days, its PDF. */}
        <Button size="sm" variant="outline" onClick={onCorrect}>
          <PenLine /> {t("correct")}
        </Button>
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
export function LinkRow({ id, address, kept, paired, can, review, standing, onAdd, onWithdraw }: { id: LinkId; address: { short: string; url: string }; /** A DOI the report had before it was published here. */ kept: boolean; /** Zenodo's copy goes with the DOI. */ paired: boolean; /** Whether this report can have it. */ can: boolean; review: boolean; standing: Standing; onAdd: () => void; onWithdraw: () => void }) {
  const t = useTranslations("publishReports.flow");
  const tToast = useTranslations("toast");
  const link = LINKS[id];
  const tRegistrar = useTranslations("publishReports.registration");
  const has = standing === "registered" || standing === "registering" || standing === "refused";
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
            <a href={address.url} target="_blank" rel="noopener noreferrer" dir="ltr" className={cn("min-w-0 font-mono text-[0.8125rem] underline-offset-4 [overflow-wrap:anywhere] hover:underline", standing !== "registered" && "text-muted-foreground")}>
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
        ) : standing === "refused" ? (
          // The registrar's own word for it, as the report's screen says it today.
          <StatusChip tone="danger" icon={CircleX}>
            {tRegistrar(`${id === "zenodo" ? "zenodo" : id === "docid" ? "docid" : "crossref"}.failed`)}
          </StatusChip>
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
      <AutoHeight className="basis-full">
        {standing === "registering" && (id === "doi" || id === "docid") ? (
          <p className="text-xs text-muted-foreground">{t("registering", { id })}</p>
        ) : standing === "refused" ? (
          // Today the chip is all the author is told. What happens next is said here: nothing is theirs to do.
          <p className="text-xs text-muted-foreground">The report&apos;s page stays open. Openscholar sends it again, and the link starts working once it is taken.</p>
        ) : null}
      </AutoHeight>
    </li>
  );
}