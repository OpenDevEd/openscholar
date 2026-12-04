"use client";

// MOCK (mock/doi-landing): where a report's Crossref DOI leads. The series, or a workspace with its own settings,
// allows any of three places. Every report starts at its page; on the live report, next to its DOI, those who may change
// the report pick another place allowed, at no cost, and Crossref is sent the new address. The settings and each
// report's place are kept in this browser (doi-lead-mock.ts) until the build keeps them.

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { useQueryState } from "nuqs";
import { Portal } from "radix-ui";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { FadeRow } from "@/components/ui/fade-row";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { ArrowRight, ArrowUpRight, FileText, Globe, Hash, Hourglass, Layers, Lock } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { LIST, LOCKED_LOOK, Locked, Segmented, Shut, Zone, ZoneScope } from "@/components/settings/parts";
import { KIND_ICON } from "@/components/settings/workspace-directory";
import { FieldMessage } from "@/components/reports/form";
import { useSettingsScope } from "@/components/reports/settings-scope";
import { cn } from "@/lib/utils";
import { LEADS, NOTICE_SECONDS, needsUrl, offeredOf, setReportLead, shortUrl, urlProblem, useLeadOwn, useLeadSettings, useLeadsFor, useReportLead, type Lead, type LeadSettings } from "@/components/reports/doi-lead-mock";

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
    { key: "doi", node: <span className={cn(PILL, "bg-background text-muted-foreground")}><Hash className="size-3.5" />{t("doi")}</span> },
    ...(lead === "official" ? [] : [{ key: "page", node: <span className={cn(PILL, "bg-background text-foreground")}><LogoMark className="size-3.5" />{t("ourPage")}</span> }]),
    ...(lead === "notice" ? [{ key: "wait", node: <span className={cn(PILL, "bg-background text-muted-foreground")}><Hourglass className="size-3.5" />{t("seconds", { seconds: NOTICE_SECONDS })}</span> }] : []),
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
 * The places a report's DOI may lead, as cards, with the official page's address where the place needs one. A place no
 * longer allowed shows while the report still has it; one place allowed is shown locked.
 */
function LeadChoice({ settings, value, onChange, from, urlId, invalid }: { settings: LeadSettings; value: { lead: Lead; url?: string }; onChange: (next: { lead: Lead; url?: string }) => void; /** Where the DOI leads now. */ from: Lead; /** The address box, for Save to take the person to. */ urlId: string; /** Save was pressed with an address that can't be used. */ invalid: boolean }) {
  const t = useTranslations("publishReports.lead");
  const id = useId();
  const shown = LEADS.filter((lead) => settings.offered[lead] || lead === from);
  const fixed = shown.length === 1;
  const problem = needsUrl(value.lead) ? urlProblem(value.url) : null;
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
  return (
    <div>
      {fixed ? (
        // The one place this series allows: a lock where its radio would be, with why on hover.
        <Locked reads why={t("fixedWhy")} className="items-start gap-3 rounded-xl border border-border bg-background px-3.5 py-3" lock="mt-0.5 size-4" inner="min-w-0 flex-1">
          {card(shown[0]!)}
        </Locked>
      ) : (
        <RadioGroup aria-label={t("title")} value={value.lead} onValueChange={(lead) => onChange({ ...value, lead: lead as Lead })} className={cn("grid-cols-1 gap-3", shown.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
          {shown.map((lead) => {
            const on = value.lead === lead;
            // One no longer allowed can be kept, but not picked again once left.
            const off = !settings.offered[lead] && lead !== from;
            return (
              <label key={lead} htmlFor={`${id}-${lead}`} className={cn("flex items-start gap-3 rounded-xl border bg-background px-3.5 py-3 transition-colors", off ? "opacity-60" : "cursor-pointer", on ? "border-primary bg-primary/[0.06]" : cn("border-border", !off && "hover:border-foreground/25"))}>
                <RadioGroupItem id={`${id}-${lead}`} value={lead} disabled={off} className="mt-0.5" />
                {card(lead)}
              </label>
            );
          })}
        </RadioGroup>
      )}
      {/* The official page's address, under the cards while the place needs one; its top space is inside it. */}
      <AutoHeight>
        {needsUrl(value.lead) ? (
          <div className="pt-3">
            <label htmlFor={urlId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
              <span className="text-muted-foreground">{t("urlLabel")}</span>
              <Input
                id={urlId}
                type="url"
                dir="ltr"
                inputMode="url"
                autoComplete="url"
                placeholder="https://"
                className="min-w-0 flex-1 basis-64 bg-background"
                value={value.url ?? ""}
                aria-invalid={invalid && problem ? true : undefined}
                aria-describedby={invalid && problem ? `${urlId}-error` : undefined}
                onChange={(event) => onChange({ ...value, url: event.currentTarget.value })}
              />
            </label>
            {invalid && problem ? <FieldMessage id={`${urlId}-error`}>{t(`url_${problem}`)}</FieldMessage> : null}
          </div>
        ) : null}
      </AutoHeight>
    </div>
  );
}

/**
 * Next to a live report's DOI: where it leads, as a row of pills, and a way for those who may change the report to send
 * it elsewhere among the places allowed. Saving sends Crossref the new address; it costs nothing.
 */
export function LeadChange({ reportKey, workspace }: { reportKey: string; /** Whose settings say where it may lead: its workspace's own, else the series'. */ workspace?: string }) {
  const t = useTranslations("publishReports.lead");
  const saved = useReportLead(reportKey);
  const settings = useLeadsFor(workspace);
  const offered = offeredOf(settings);
  const [picked, setPicked] = useState<{ lead: Lead; url?: string } | null>(null);
  const [tried, setTried] = useState(false);
  const id = useId();
  // Nothing to change where its page is the one place allowed, and the DOI leads there.
  if (offered.length === 1 && offered[0] === "page" && saved.lead === "page") return null;
  const value = picked ?? saved;
  const changed = picked !== null && (picked.lead !== saved.lead || (needsUrl(picked.lead) && picked.url?.trim() !== saved.url));
  const wrong = needsUrl(value.lead) && !!urlProblem(value.url);
  // Where the one place allowed needs an official page not given yet, the DOI leads to its page until it is.
  const waiting = offered.length === 1 && needsUrl(offered[0]!) && !saved.url;
  const close = () => (setPicked(null), setTried(false));
  const save = () => {
    if (wrong) return (setTried(true), document.getElementById(`${id}-url`)?.focus());
    setReportLead(reportKey, { lead: value.lead, ...(needsUrl(value.lead) && { url: value.url!.trim() }) });
    close();
  };
  return (
    <div>
      <div className="flex min-h-8 min-w-0 items-center gap-3">
        <LeadPath lead={value.lead} url={value.url} />
        {picked ? null : (
          <Button type="button" variant="ghost" size="sm" className="ms-auto shrink-0" onClick={() => setPicked(settings.offered[saved.lead] || !waiting ? { ...saved } : { lead: offered[0]!, url: saved.url })}>
            {t(waiting ? "addOfficial" : "change")}
          </Button>
        )}
      </div>
      <AutoHeight>
        {picked ? (
          <div className="space-y-3 pt-3">
            <LeadChoice settings={settings} value={value} onChange={setPicked} from={saved.lead} urlId={`${id}-url`} invalid={tried} />
            <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
              <p className="me-auto min-w-0 basis-56 text-xs text-pretty text-muted-foreground">{t("sendNote")}</p>
              <div className="flex shrink-0 gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={close}>
                  {t("cancel")}
                </Button>
                <Button type="button" size="sm" disabled={!changed} onClick={save}>
                  {t("save")}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </AutoHeight>
    </div>
  );
}

/** Under a report's DOI on its page: the official page it leads on to, where one was given. */
export function OfficialLine({ reportKey }: { reportKey: string }) {
  const t = useTranslations("publishReports.lead");
  const chosen = useReportLead(reportKey);
  return (
    <AutoHeight>
      {needsUrl(chosen.lead) && chosen.url ? (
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
  // On the body: the paper's header makes its own stacking context, and parts of the page drew over the banner.
  return (
    <Portal.Root>
      <AnimatePresence>
        {open ? (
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
                <Button variant="ghost" size="sm" onClick={() => void setVia(null)}>
                  {t("stay")}
                </Button>
                <Button size="sm" onClick={() => void go()}>
                  {t("goNow", { host })}
                  <ArrowUpRight />
                </Button>
              </span>
            </div>
            <div className="h-1 bg-inset">
              <motion.div className="h-full origin-left bg-primary" initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={{ duration: reduce ? 0 : NOTICE_SECONDS, ease: "linear" }} />
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </Portal.Root>
  );
}
