"use client";

// MOCK (mock/doi-landing): where a report's Crossref DOI leads. The series, or a workspace with its own settings,
// allows any of three places. A report's official page is one of its details, and so is where its DOI leads once it has
// one: typed in the details step, checked and reviewed with them, and changed later as a correction, which waits for a
// reviewer where review is on. Crossref is sent the new address once a change stands. The settings and each report's
// choice are kept in this browser (doi-lead-mock.ts) until the build keeps them.

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { useQueryState } from "nuqs";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { FadeRow } from "@/components/ui/fade-row";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { ArrowRight, ArrowUpRight, CircleCheck, CircleX, FileText, Globe, Hash, Hourglass, Layers, Lock, RefreshCw } from "@/components/icons";
import { Spinner } from "@/components/ui/spinner";
import { FieldHelp } from "@/components/reports/field-help";
import { LogoMark } from "@/components/logo";
import { LIST, LOCKED_LOOK, Locked, Segmented, Shut, Zone, ZoneScope } from "@/components/settings/parts";
import { KIND_ICON } from "@/components/settings/workspace-directory";
import { FieldMessage } from "@/components/reports/form";
import { useSettingsScope } from "@/components/reports/settings-scope";
import { cn } from "@/lib/utils";
import { LEADS, NOTICE_SECONDS, dropLeadDraft, needsUrl, offeredOf, sendLeadDraft, setLeadDraft, shortUrl, urlProblem, useLeadDraft, useLeadOwn, useLeadSettings, useLeadsFor, usePendingLead, useReportLead, type Lead, type LeadSettings, type ReportLead } from "@/components/reports/doi-lead-mock";

const ICON = { page: FileText, notice: Hourglass, official: Globe } as const;

/**
 * Settings > Admin > Publishing, and a workspace's own page: where a report's DOI may lead. Its own section, following
 * the series or the workspace's own like the others.
 */
export function LeadSettingsZone({ crossrefOn }: { /** Crossref registers reports here: only its DOI leads where this says. */ crossrefOn: boolean }) {
  const t = useTranslations("publishReports.lead");
  const tScope = useTranslations("settingsAdmin.workspacePublishing");
  const scope = useSettingsScope();
  const [own, setOwn] = useLeadOwn(scope?.workspace);
  // Following the series, the section shows the series' choices.
  const [settings, save] = useLeadSettings(own ? scope?.workspace : undefined);
  const offered = offeredOf(settings);
  const set = (lead: Lead, on: boolean) => save({ offered: { ...settings.offered, [lead]: on } });
  const zone = (
    <Zone
      label={t("title")}
      aside={
        crossrefOn ? (
          <StatusChip tone={offered.length > 1 ? "neutral" : "success"} icon={offered.length > 1 ? undefined : ICON[offered[0]!]}>
            {offered.length > 1 ? t("authorsPick") : t(`short_${offered[0]!}`)}
          </StatusChip>
        ) : null
      }
    >
      <ul className={LIST}>
        {crossrefOn ? null : (
          <li className="flex items-start gap-2 px-4 py-3.5 text-xs text-pretty text-muted-foreground">
            <Lock className="mt-px size-3.5 shrink-0" />
            {t("crossrefOff")}
          </li>
        )}
        {LEADS.map((lead) => {
          const Icon = ICON[lead];
          const on = settings.offered[lead];
          const last = on && offered.length === 1;
          return (
            <li key={lead} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5 transition-[opacity,filter] duration-200", !crossrefOn && LOCKED_LOOK)}>
              <Shut shut={!crossrefOn}>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="flex items-start gap-2 text-sm font-medium">
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {t(lead)}
                  </span>
                  <span className="block ps-6 text-xs text-pretty text-muted-foreground">{t(`${lead}Hint`, { seconds: NOTICE_SECONDS })}</span>
                </span>
                {/* The one place left on can't go off: a DOI leads somewhere. */}
                <Locked why={t("lastOn")} locked={last} className="shrink-0 gap-2">
                  <Switch checked={on} disabled={last} onCheckedChange={(next) => set(lead, next)} aria-label={t("offer", { choice: t(lead) })} />
                </Locked>
              </Shut>
            </li>
          );
        })}
        <li className={cn("px-4 py-3 text-xs text-pretty text-muted-foreground transition-[opacity,filter] duration-200", !crossrefOn && LOCKED_LOOK)}>
          {offered.length > 1 ? t("pickNote") : t(needsUrl(offered[0]!) ? "fixedUrlNote" : "fixedNote", { to: t(`to_${offered[0]!}`) })}
        </li>
      </ul>
    </Zone>
  );
  if (!scope) return zone;
  const control = (
    <Segmented
      label={tScope("whose", { section: t("title") })}
      wraps
      value={own ? "own" : "series"}
      onChange={(next) => void setOwn(next === "own")}
      options={[
        { id: "series" as const, label: tScope("series"), icon: Layers },
        { id: "own" as const, label: tScope("own"), icon: KIND_ICON[scope.kind] },
      ]}
    />
  );
  return <ZoneScope.Provider value={{ control, following: !own, why: tScope("locked", { own: tScope("own") }) }}>{zone}</ZoneScope.Provider>;
}

/** The way a reader takes from the DOI: the DOI, the report's page here, the wait, and the official page, each a pill. */
export function LeadPath({ lead, url }: { lead: Lead; url: string | undefined }) {
  const t = useTranslations("publishReports.lead");
  const host = url && !urlProblem(url) ? new URL(url).hostname.replace(/^www\./, "") : null;
  const PILL = "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs";
  const steps: Array<{ key: string; node: React.ReactNode }> = [
    { key: "doi", node: <span className={cn(PILL, "bg-inset text-muted-foreground")}><Hash className="size-3.5" />{t("doi")}</span> },
    ...(lead === "official" ? [] : [{ key: "page", node: <span className={cn(PILL, "bg-inset text-foreground")}><LogoMark className="size-3.5" />{t("ourPage")}</span> }]),
    ...(lead === "notice" ? [{ key: "wait", node: <span className={cn(PILL, "bg-inset text-muted-foreground")}><Hourglass className="size-3.5" />{t("seconds", { seconds: NOTICE_SECONDS })}</span> }] : []),
    ...(lead === "page" ? [] : [{ key: "official", node: <span className={cn(PILL, host ? "bg-primary/10 text-primary" : "border border-dashed border-border text-muted-foreground")} dir="ltr"><Globe className="size-3.5" />{host ?? t("officialPending")}</span> }]),
  ];
  return (
    <FadeRow scrolls scrollbar="none" className="flex min-w-0 items-center gap-1.5" aria-label={t("title")}>
      {steps.map((step, at) => (
        <span key={step.key} className="flex shrink-0 items-center gap-1.5">
          {at ? <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : null}
          {step.node}
        </span>
      ))}
    </FadeRow>
  );
}

/**
 * The places a report's DOI may lead, as cards. A place no longer allowed shows while the report still has it; one place
 * allowed is shown locked.
 */
function LeadChoice({ settings, value, onChange, from }: { settings: LeadSettings; value: Lead; onChange: (lead: Lead) => void; /** Where the DOI leads now. */ from: Lead }) {
  const t = useTranslations("publishReports.lead");
  const id = useId();
  const shown = LEADS.filter((lead) => settings.offered[lead] || lead === from);
  const fixed = shown.length === 1;
  const card = (lead: Lead) => {
    const Icon = ICON[lead];
    return (
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2 text-sm font-medium">
          <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">{t(lead)}</span>
          {lead === from && !fixed ? <span className="mt-0.5 shrink-0 rounded bg-inset px-1.5 text-2xs text-muted-foreground">{t(settings.offered[lead] ? "now" : "noLonger")}</span> : null}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{t(`${lead}Body`, { seconds: NOTICE_SECONDS })}</span>
      </span>
    );
  };
  return fixed ? (
    // The one place this series allows: a lock where its radio would be, with why on hover.
    <Locked reads why={t("fixedWhy")} className="items-start gap-3 rounded-xl border border-border px-3.5 py-3" lock="mt-0.5 size-4" inner="min-w-0 flex-1">
      {card(shown[0]!)}
    </Locked>
  ) : (
    // One a row: beside each other, the three titles wrapped unevenly.
    <RadioGroup aria-label={t("title")} value={value} onValueChange={(lead) => onChange(lead as Lead)} className="grid-cols-1 gap-2">
      {shown.map((lead) => {
        const on = value === lead;
        // One no longer allowed can be kept, but not picked again once left.
        const off = !settings.offered[lead] && lead !== from;
        return (
          <label key={lead} htmlFor={`${id}-${lead}`} className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors", off ? "opacity-60" : "cursor-pointer", on ? "border-primary bg-primary/[0.06]" : cn("border-border", !off && "hover:border-foreground/25 hover:bg-muted/50"))}>
            <RadioGroupItem id={`${id}-${lead}`} value={lead} disabled={off} className="mt-0.5" />
            {card(lead)}
          </label>
        );
      })}
    </RadioGroup>
  );
}

/** Where the DOI leads for what is typed: its page without an official page; else the place picked, if allowed, or the first allowed. */
const leadOf = (settings: LeadSettings, value: ReportLead, from: Lead): Lead => {
  if (!value.url?.trim() || urlProblem(value.url)) return "page";
  return settings.offered[value.lead] || value.lead === from ? value.lead : offeredOf(settings)[0]!;
};

/**
 * The official page and where the DOI leads, as a report's details form holds them: what is typed is kept as a draft,
 * sent with the details, and given up with them.
 */
export function useOfficialForm({ reportKey, doi, workspace, crossref }: { reportKey: string; /** The report's DOI, which a page it leads to has to show. */ doi: string; /** Whose settings say where the DOI may lead. */ workspace?: string; /** Crossref registers the report: only its DOI can lead elsewhere. */ crossref: boolean }) {
  const settings = useLeadsFor(workspace);
  const now = useReportLead(reportKey);
  const draft = useLeadDraft(reportKey);
  const value = { ...draft, lead: crossref ? leadOf(settings, draft, now.lead) : "page" } satisfies ReportLead;
  const typed = draft.url?.trim() ?? "";
  const problem = typed ? urlProblem(typed) : null;
  // Whether the official page shows the report's DOI, asked of the page itself: what the last answer was, for which address.
  const [check, setCheck] = useState<{ url: string; result: "checking" | "found" | "missing" | "failed" } | null>(null);
  const needsCheck = crossref && needsUrl(value.lead) && !!typed && !problem;
  const shown = needsCheck ? (draft.seen === typed ? "found" : check?.url === typed ? check.result : null) : null;
  const run = async (url: string, at: ReportLead) => {
    if (!doi || !url || urlProblem(url)) return;
    setCheck({ url, result: "checking" });
    const answer = await fetch(`/api/reports/doi-on-page?${new URLSearchParams({ url, doi })}`).then((response) => response.json() as Promise<{ result: "found" | "missing" | "failed" }>, () => ({ result: "failed" as const }));
    setCheck({ url, result: answer.result });
    if (answer.result === "found") setLeadDraft(reportKey, { ...at, url, seen: url });
  };
  return {
    reportKey,
    settings,
    crossref,
    now,
    value,
    problem,
    doi,
    /** Whether the page the DOI leads on to shows it: null where none is needed, or it wasn't asked yet. */
    check: shown,
    /** Why the details can't be sent as they are, at the address box. */
    wrong: problem ?? (needsCheck && shown !== "found" ? ("unseen" as const) : null),
    /** Asks the page whether it shows the DOI, for the address and place given, or as typed. */
    checkPage: (at: ReportLead = value) => void run(at.url?.trim() ?? "", at),
    set: (next: ReportLead) => setLeadDraft(reportKey, next),
    /** With the details: stands at once, or waits for a reviewer with the rest of the changes. */
    send: (waits: boolean) => sendLeadDraft(reportKey, { lead: value.lead, ...(typed && { url: typed }), ...(draft.seen === typed && { seen: typed }) }, waits),
    drop: () => dropLeadDraft(reportKey),
  };
}

/**
 * In a report's details: its official page, where it has one, and where its DOI leads once it does. The DOI's place is
 * offered only where the series allows more than its page; one place allowed is shown locked. A page the DOI leads on to
 * has to show the DOI: it is asked when the address is left, when such a place is picked, or again on request.
 */
export function OfficialSection({ form, id, invalid, onChange }: { form: ReturnType<typeof useOfficialForm>; /** Given what is typed or picked: the form keeps it as a draft, and counts it as a change. */ onChange: (next: ReportLead) => void; /** The address box, for the step's way on to take the person to. */ id: string; /** The way on was pressed with something here that stops it. */ invalid: boolean }) {
  const t = useTranslations("publishReports.lead");
  const { settings, value, now, problem, crossref, check, wrong } = form;
  const typed = value.url?.trim() ?? "";
  const given = !!typed && !problem;
  const offered = offeredOf(settings);
  const places = crossref && given && (offered.length > 1 || offered[0] !== "page");
  const host = given ? new URL(typed).hostname.replace(/^www\./, "") : "";
  // What the check says, for a place that leads on to the official page: under the way the reader takes.
  const said = check === "checking"
    ? { icon: <Spinner className="size-3.5" />, words: t("check_checking", { host }), tone: "text-muted-foreground" }
    : check === "found"
      ? { icon: <CircleCheck className="size-3.5" />, words: t("check_found", { host }), tone: "ink-success" }
      : check === "missing"
        ? { icon: <CircleX className="size-3.5" />, words: t("check_missing", { host, doi: form.doi }), tone: invalid ? "text-destructive" : "text-foreground" }
        : check === "failed"
          ? { icon: <CircleX className="size-3.5" />, words: t("check_failed", { host }), tone: invalid ? "text-destructive" : "text-foreground" }
          : wrong === "unseen"
            ? { icon: <Globe className="size-3.5" />, words: t("check_needed", { host }), tone: invalid ? "text-destructive" : "text-muted-foreground" }
            : null;
  return (
    <div className="space-y-3">
      <div>
        <Input
          id={id}
          type="url"
          dir="ltr"
          inputMode="url"
          autoComplete="url"
          placeholder="https://"
          aria-label={t("officialLine")}
          aria-invalid={invalid && problem ? true : undefined}
          aria-describedby={invalid && problem ? `${id}-error` : `${id}-hint`}
          value={value.url ?? ""}
          onChange={(event) => onChange({ ...value, url: event.currentTarget.value })}
          // Left with an address the DOI leads on to: asked at once whether it shows the DOI.
          onBlur={() => (needsUrl(value.lead) && crossref ? form.checkPage() : undefined)}
        />
        {invalid && problem ? <FieldMessage id={`${id}-error`}>{t(`url_${problem}`)}</FieldMessage> : <p id={`${id}-hint`} className="pt-1.5 text-xs text-pretty text-muted-foreground">{t("officialHint2")}</p>}
      </div>
      {/* Where the DOI leads, once there is an official page to lead on to; its top space is inside it. */}
      <AutoHeight className="!mt-0">
        {places ? (
          <div className="space-y-3 pt-3">
            <span className="flex items-center gap-0.5">
              <span className="text-sm font-medium">{t("title")}</span>
              <FieldHelp field="doiLeads" />
            </span>
            <LeadChoice
              settings={settings}
              value={value.lead}
              from={now.lead}
              onChange={(lead) => {
                const next = { ...value, lead };
                onChange(next);
                if (needsUrl(lead)) form.checkPage(next);
              }}
            />
            <LeadPath lead={value.lead} url={value.url} />
            <AutoHeight>
              {said ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5" aria-live="polite">
                  <p className={cn("flex min-w-0 flex-1 basis-64 items-start gap-2 text-sm text-pretty", said.tone)}>
                    <span className="mt-[3px] shrink-0">{said.icon}</span>
                    <span className="min-w-0">{said.words}</span>
                  </p>
                  {check !== "checking" && check !== "found" ? (
                    <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => form.checkPage()}>
                      <RefreshCw />
                      {t(check ? "checkAgain" : "checkNow")}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </AutoHeight>
          </div>
        ) : null}
      </AutoHeight>
    </div>
  );
}

/** For a reviewer: the official page and where the DOI leads, as changed by changes waiting, each as the report's other changes are listed. */
export function useLeadChanges(reportKey: string | undefined) {
  const t = useTranslations("publishReports.lead");
  const now = useReportLead(reportKey);
  const pending = usePendingLead(reportKey);
  if (!pending) return [];
  return [
    ...((pending.url ?? "") !== (now.url ?? "") ? [{ label: t("officialLine"), from: now.url ? shortUrl(now.url) : "", to: pending.url ? shortUrl(pending.url) : "" }] : []),
    ...(pending.lead !== now.lead ? [{ label: t("title"), from: t(`short_${now.lead}`), to: t(`short_${pending.lead}`) }] : []),
  ];
}

/** Under a report's DOI on its page: its official page, where it has one. */
export function OfficialLine({ reportKey }: { reportKey: string }) {
  const t = useTranslations("publishReports.lead");
  const chosen = useReportLead(reportKey);
  return (
    <AutoHeight>
      {chosen.url ? (
        <p className="mt-1 flex items-center gap-2 text-sm">
          <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded bg-inset px-1.5 text-[11px] font-semibold text-muted-foreground">
            <Globe className="size-3" />
            {t("officialLine")}
          </span>
          <a href={chosen.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex min-w-0 items-center gap-1 hover:text-primary hover:underline">
            <span className="truncate">{shortUrl(chosen.url)}</span>
            <ArrowUpRight className="size-3 shrink-0" />
          </a>
        </p>
      ) : null}
    </AutoHeight>
  );
}

/**
 * On a report's page reached through its DOI, where the DOI leads on to the official page: a banner at the foot of the
 * window that says where the official page is, counts down and moves on, with a way to go at once and a way to stay.
 * Only Crossref's address carries `?via=doi`: the page opened from results, a library or a link never counts down. The
 * mark leaves the address before the reader moves on or stays, so Back, a reload or a copied link doesn't count again.
 */
export function LeadNotice({ reportKey }: { reportKey: string }) {
  const t = useTranslations("publishReports.lead");
  const chosen = useReportLead(reportKey);
  const [via, setVia] = useQueryState("via");
  const reduce = useReducedMotion();
  const url = chosen.lead === "notice" && chosen.url ? chosen.url : null;
  const open = via === "doi" && !!url;
  const [left, setLeft] = useState(NOTICE_SECONDS);
  const go = async () => {
    await setVia(null);
    window.location.assign(url!);
  };
  // A timer: the count goes down each second while the banner is up, and the reader is taken on at nought.
  useEffect(() => {
    if (!open || !url) return;
    const started = Date.now();
    const tick = window.setInterval(() => {
      const now = NOTICE_SECONDS - Math.floor((Date.now() - started) / 1000);
      setLeft(Math.max(0, now));
      if (now > 0) return;
      window.clearInterval(tick);
      void setVia(null).then(() => window.location.assign(url));
    }, 250);
    return () => window.clearInterval(tick);
  }, [open, url, setVia]);
  const host = url ? new URL(url).hostname.replace(/^www\./, "") : "";
  return <AnimatePresence>{open ? <Banner key="banner" host={host} left={left} reduce={!!reduce} onStay={() => void setVia(null)} onGo={() => void go()} /> : null}</AnimatePresence>;
}

/** The banner itself, on the body and only while open, so never on the server: the paper's header makes its own stacking context, and parts of the page drew over it. */
function Banner({ host, left, reduce, onStay, onGo }: { host: string; /** Seconds before the reader is taken on. */ left: number; reduce: boolean; onStay: () => void; onGo: () => void }) {
  const t = useTranslations("publishReports.lead");
  return createPortal(
    <motion.section
      aria-label={t("noticeTitle")}
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-2xl overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-lg"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
        <span className="flex min-w-0 flex-1 basis-60 items-start gap-3">
          <Globe className="mt-0.5 size-4 shrink-0 text-primary" />
          <span className="min-w-0">
            <span className="block text-sm font-medium text-pretty">{t("noticeSays", { host })}</span>
            <span className="block text-xs tabular-nums text-muted-foreground" aria-live="polite">
              {t("noticeCount", { seconds: left })}
            </span>
          </span>
        </span>
        <span className="flex shrink-0 gap-2 max-sm:w-full max-sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onStay}>
            {t("stay")}
          </Button>
          <Button size="sm" onClick={onGo}>
            {t("goNow", { host })}
            <ArrowUpRight />
          </Button>
        </span>
      </div>
      <div className="h-1 bg-inset">
        <motion.div className="h-full origin-left bg-primary" initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={{ duration: reduce ? 0 : NOTICE_SECONDS, ease: "linear" }} />
      </div>
    </motion.section>,
    document.body,
  );
}
