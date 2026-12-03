"use client";

// MOCK (mock/doi-landing): where a report's Crossref DOI leads. The series, or a workspace with its own settings,
// offers any of three choices, each with what it adds to the price: one offered is every report's, several are the
// author's to pick when they sign, and to change while the report is live. A change sends Crossref the new address.
// The settings and each report's choice are kept in this browser (doi-lead-mock.ts) until the build keeps them.

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { useQueryState } from "nuqs";
import { motion, useReducedMotion } from "motion/react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { PriceInput } from "@/components/reports/saved-input";
import { useSettingsScope } from "@/components/reports/settings-scope";
import { useMoney } from "@/lib/hooks/use-money";
import { cn } from "@/lib/utils";
import { LEADS, NOTICE_SECONDS, crossrefAddress, needsUrl, offeredOf, setReportLead, shortUrl, urlProblem, useLeadOwn, useLeadSettings, useLeadsFor, useReportLead, type Lead, type LeadSettings, type ReportLead } from "@/components/reports/doi-lead-mock";

const ICON = { page: FileText, notice: Hourglass, official: Globe } as const;
/** As the identifier rows lay out their controls: on a phone at large text they shrink and wrap. */
const CONTROLS = "flex shrink-0 items-center gap-3 max-sm:min-w-0 max-sm:shrink max-sm:flex-wrap";

/**
 * Settings > Admin > Publishing, and a workspace's own page: which choices authors are offered for where the DOI
 * leads, and what each adds. Its own section, following the series or the workspace's own like the others.
 */
export function LeadSettingsZone({ crossrefOn }: { /** Crossref registers reports here: only its DOI leads where this says. */ crossrefOn: boolean }) {
  const t = useTranslations("publishReports.lead");
  const tScope = useTranslations("settingsAdmin.workspacePublishing");
  const scope = useSettingsScope();
  const [own, setOwn] = useLeadOwn(scope?.workspace);
  // Following the series, the section shows the series' choices.
  const [settings, save] = useLeadSettings(own ? scope?.workspace : undefined);
  const offered = offeredOf(settings);
  const set = (lead: Lead, patch: { offered?: boolean; price?: number }) =>
    save({ offered: { ...settings.offered, ...(patch.offered !== undefined && { [lead]: patch.offered }) }, prices: { ...settings.prices, ...(patch.price !== undefined && { [lead]: patch.price }) } });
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
                <span className={CONTROLS}>
                  {/* The one choice left on can't go off: a DOI leads somewhere. */}
                  <Locked why={t("lastOn")} locked={last} className="gap-2">
                    <Switch checked={on} disabled={last} onCheckedChange={(next) => set(lead, { offered: next })} aria-label={t("offer", { choice: t(lead) })} />
                  </Locked>
                  {/* A choice that is off adds nothing: its price takes no input and is drawn as anything that can't be changed. */}
                  <span className={cn("flex items-center gap-1 transition-[opacity,filter] duration-200", !on && LOCKED_LOOK)}>
                    <Shut shut={!on}>
                      <span className="text-sm text-muted-foreground">+$</span>
                      <PriceInput value={settings.prices[lead]} onSave={(price) => (set(lead, { price }), Promise.resolve(true))} ariaLabel={t("addOn", { choice: t(lead) })} className="w-16" />
                    </Shut>
                  </span>
                </span>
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
export function LeadPath({ lead, url, doi, href }: { lead: Lead; url: string | undefined; /** Not yet known before signing. */ doi: string | null; /** Where the last pill opens: where the DOI leads now. */ href?: string }) {
  const t = useTranslations("publishReports.lead");
  const host = url && !urlProblem(url) ? new URL(url).hostname.replace(/^www\./, "") : null;
  const PILL = "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs";
  const steps: Array<{ key: string; node: React.ReactNode }> = [
    { key: "doi", node: <span className={cn(PILL, "bg-inset font-mono text-muted-foreground")} dir="ltr"><Hash className="size-3.5" />{doi ?? t("yourDoi")}</span> },
    ...(lead === "official" ? [] : [{ key: "page", node: <span className={cn(PILL, "bg-inset text-foreground")}><LogoMark className="size-3.5" />{t("ourPage")}</span> }]),
    ...(lead === "notice" ? [{ key: "wait", node: <span className={cn(PILL, "bg-inset text-muted-foreground")}><Hourglass className="size-3.5" />{t("seconds", { seconds: NOTICE_SECONDS })}</span> }] : []),
    ...(lead === "page" ? [] : [{ key: "official", node: <span className={cn(PILL, host ? "bg-primary/10 text-primary" : "border border-dashed border-border text-muted-foreground")} dir="ltr"><Globe className="size-3.5" />{host ?? t("officialPending")}</span> }]),
  ];
  const last = steps.length - 1;
  return (
    <FadeRow scrolls scrollbar="none" className="flex min-w-0 items-center gap-1.5" >
      {steps.map((step, at) => (
        <span key={step.key} className="flex shrink-0 items-center gap-1.5">
          {at ? <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : null}
          {at === last && href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-1 rounded-full hover:brightness-95 focus-visible:outline-2 focus-visible:outline-ring">
              {step.node}
            </a>
          ) : (
            step.node
          )}
        </span>
      ))}
    </FadeRow>
  );
}

/**
 * Where a report's DOI leads, as the author picks it: a card for each choice on offer, with what it adds, the official
 * page's address where the choice needs one, and the way a reader takes. One choice on offer is shown locked.
 */
export function LeadChoice({ settings, value, onChange, doi = null, from = null, urlId, invalid = false, disabled = false }: { settings: LeadSettings; value: { lead: Lead; url?: string }; onChange: (next: { lead: Lead; url?: string }) => void; doi?: string | null; /** A live report's choice now: shown even where it is no longer offered, and marked. */ from?: Lead | null; /** The address box, for the step's Next to take the person to. */ urlId?: string; /** Sign or Save was pressed with an address that can't be used. */ invalid?: boolean; disabled?: boolean }) {
  const t = useTranslations("publishReports.lead");
  const money = useMoney();
  const id = useId();
  const box = urlId ?? `${id}-url`;
  const shown = LEADS.filter((lead) => settings.offered[lead] || lead === from);
  const fixed = shown.length === 1;
  const problem = needsUrl(value.lead) ? urlProblem(value.url) : null;
  const card = (lead: Lead) => {
    const Icon = ICON[lead];
    const price = settings.prices[lead];
    return (
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2 text-sm font-medium">
          <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">{t(lead)}</span>
          {lead === from && !fixed ? <span className="mt-0.5 shrink-0 rounded bg-inset px-1.5 text-2xs text-muted-foreground">{t(settings.offered[lead] ? "now" : "noLonger")}</span> : null}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{t(`${lead}Body`, { seconds: NOTICE_SECONDS })}</span>
        {/* Only what costs says so: a report that costs nothing never speaks of cost. */}
        {price > 0 ? <bdi dir="ltr" className="mt-1.5 block text-xs tabular-nums text-muted-foreground">{`+${money(price)}`}</bdi> : null}
      </span>
    );
  };
  return (
    <div className="space-y-3">
      <h3 id={`${id}-label`} className="text-sm font-semibold">
        {t("choiceTitle")}
      </h3>
      {fixed ? (
        // Every report in the series gets it: a lock where its radio would be, with why on hover.
        <Locked reads why={t("fixedWhy")} className="items-start gap-3 rounded-xl border border-border px-3.5 py-3" lock="mt-0.5 size-4" inner="min-w-0 flex-1">
          {card(shown[0]!)}
        </Locked>
      ) : (
        <RadioGroup aria-labelledby={`${id}-label`} value={value.lead} disabled={disabled} onValueChange={(lead) => onChange({ ...value, lead: lead as Lead })} className={cn("grid-cols-1 gap-3", shown.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
          {shown.map((lead) => {
            const on = value.lead === lead;
            // One no longer offered can be kept, but not picked again once left.
            const off = disabled || (!settings.offered[lead] && lead !== from);
            return (
              <label key={lead} htmlFor={`${id}-${lead}`} className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors", off ? "opacity-60" : "cursor-pointer", on ? "border-primary bg-primary/[0.06]" : cn("border-border", !off && "hover:border-foreground/25 hover:bg-muted/50"))}>
                <RadioGroupItem id={`${id}-${lead}`} value={lead} disabled={off} className="mt-0.5" />
                {card(lead)}
              </label>
            );
          })}
        </RadioGroup>
      )}
      {/* The official page's address, under the cards while the choice needs one; its top space is inside it. */}
      <AutoHeight className="!mt-0">
        {needsUrl(value.lead) ? (
          <div className="pt-3">
            <label htmlFor={box} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
              <span className="text-muted-foreground">{t("urlLabel")}</span>
              <Input
                id={box}
                type="url"
                dir="ltr"
                inputMode="url"
                autoComplete="url"
                placeholder="https://"
                className="min-w-0 flex-1 basis-64"
                disabled={disabled}
                value={value.url ?? ""}
                aria-invalid={invalid && problem ? true : undefined}
                aria-describedby={invalid && problem ? `${box}-error` : undefined}
                onChange={(event) => onChange({ ...value, url: event.currentTarget.value })}
              />
            </label>
            {invalid && problem ? <FieldMessage id={`${box}-error`}>{t(`url_${problem}`)}</FieldMessage> : null}
          </div>
        ) : null}
      </AutoHeight>
      <LeadPath lead={value.lead} url={value.url} doi={doi} />
    </div>
  );
}

/** The choice as signing keeps it, in the address with the step's other picks, so a reload keeps it too. */
export function useLeadPick(settings: LeadSettings) {
  const [picked, setPicked] = useQueryState("lead");
  const [url, setUrl] = useQueryState("official");
  const offered = offeredOf(settings);
  const lead = offered.includes(picked as Lead) ? (picked as Lead) : offered[0]!;
  const value = { lead, url: url ?? undefined };
  const onChange = (next: { lead: Lead; url?: string }) => {
    void setPicked(next.lead === offered[0] ? null : next.lead);
    void setUrl(next.url ? next.url : null);
  };
  /** What it adds to the bill, and whether it can be signed as it stands. */
  const price = settings.prices[lead];
  const wrong = needsUrl(lead) && !!urlProblem(value.url);
  const keep = (key: string, workspace: string | undefined) => setReportLead(key, { lead, ...(needsUrl(lead) && { url: value.url!.trim() }), paid: price, ...(workspace && { workspace }) });
  return { value, onChange, price, wrong, keep };
}

/**
 * Where a live report's DOI leads, changed by those who may change it: picked, then confirmed, since Crossref is sent
 * the new address. A choice that costs more than what was paid charges the difference.
 */
export function LeadChange({ reportKey, doi }: { reportKey: string; doi: string }) {
  const t = useTranslations("publishReports.lead");
  const money = useMoney();
  const saved = useReportLead(reportKey);
  const settings = useLeadsFor(saved.workspace);
  const [picked, setPicked] = useState<{ lead: Lead; url?: string } | null>(null);
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);
  const id = useId();
  const value = picked ?? { lead: saved.lead, url: saved.url };
  const changed = picked !== null && (picked.lead !== saved.lead || (needsUrl(picked.lead) && picked.url?.trim() !== saved.url));
  const owed = Math.max(0, settings.prices[value.lead] - saved.paid);
  const wrong = needsUrl(value.lead) && !!urlProblem(value.url);
  // Nothing to change where one choice is offered and it needs no address.
  const offered = offeredOf(settings);
  if (offered.length < 2 && !needsUrl(saved.lead) && offered[0] === saved.lead) return null;
  const save = () => {
    const next: ReportLead = { lead: value.lead, ...(needsUrl(value.lead) && { url: value.url!.trim() }), paid: saved.paid + owed, ...(saved.workspace && { workspace: saved.workspace }) };
    setReportLead(reportKey, next);
    setPicked(null);
    setTried(false);
    setAsking(false);
  };
  return (
    <div className="space-y-3">
      <LeadChoice settings={settings} value={value} onChange={setPicked} doi={doi} from={saved.lead} urlId={`${id}-url`} invalid={tried} />
      <AutoHeight>
        {changed ? (
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" onClick={() => (setPicked(null), setTried(false))}>
              {t("cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (wrong) return (setTried(true), document.getElementById(`${id}-url`)?.focus());
                setAsking(true);
              }}
            >
              {t("save")}
            </Button>
          </div>
        ) : (
          <p className="pt-1 text-xs text-muted-foreground">
            <a href={crossrefAddress(reportKey, saved)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline decoration-border underline-offset-4 hover:decoration-foreground">
              {t("tryIt")}
              <ArrowUpRight className="size-3" />
            </a>
          </p>
        )}
      </AutoHeight>
      <AlertDialog open={asking} onOpenChange={(open) => !open && setAsking(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{owed > 0 ? `${t("confirmBody")} ${t("confirmCost", { price: money(owed) })}` : t("confirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={save}>{owed > 0 ? t("confirmPay", { price: money(owed) }) : t("save")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Under a report's DOI on its page: the official page it leads on to, where its author gave one. */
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
 * On a report's page reached through its DOI, where its DOI leads on to the official page: a notice that says where
 * the reader is, counts down, and moves on, with a way to go at once and a way to stay.
 */
export function LeadNotice({ reportKey }: { reportKey: string }) {
  const t = useTranslations("publishReports.lead");
  const chosen = useReportLead(reportKey);
  const [via, setVia] = useQueryState("via");
  const reduce = useReducedMotion();
  const open = via === "doi" && chosen.lead === "notice" && !!chosen.url;
  const [left, setLeft] = useState(NOTICE_SECONDS);
  // A timer: the count goes down each second while the notice is open, and the reader is taken on at nought.
  useEffect(() => {
    if (!open || !chosen.url) return;
    const started = Date.now();
    const tick = window.setInterval(() => {
      const now = NOTICE_SECONDS - Math.floor((Date.now() - started) / 1000);
      setLeft(Math.max(0, now));
      if (now <= 0) {
        window.clearInterval(tick);
        window.location.assign(chosen.url!);
      }
    }, 250);
    return () => window.clearInterval(tick);
  }, [open, chosen.url]);
  if (!chosen.url) return null;
  const host = new URL(chosen.url).hostname.replace(/^www\./, "");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && void setVia(null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("noticeTitle")}</DialogTitle>
          <DialogDescription>{t("noticeSays", { host })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-inset">
            <motion.div className="h-full origin-left rounded-full bg-primary" initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={{ duration: reduce ? 0 : NOTICE_SECONDS, ease: "linear" }} />
          </div>
          <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
            {t("noticeCount", { seconds: left })}
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => void setVia(null)}>
            {t("stay")}
          </Button>
          <Button asChild>
            <a href={chosen.url}>
              {t("goNow", { host })}
              <ArrowUpRight />
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
