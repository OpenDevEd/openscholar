"use client";

// Settings > Admin > Publishing (plans/publish-reports): the Publish button, human review, when new reports are open
// and their limits, prices, the series and its DOIs, the registrars and identifiers, the model that reads PDFs, the
// checks, and the agreement. On a workspace's page (settings-scope.tsx), each section is the series' or its own.

import { useState, useTransition, type ComponentProps } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useUser } from "@clerk/nextjs";
import type { FunctionReturnType } from "convex/server";
import { parseAsBoolean, parseAsString, useQueryStates } from "nuqs";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import useSWR from "swr";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { DIVIDED_ROW, Enter, LIST, Segmented, Tile, Working, Zone, SwitchRow, Chip } from "@/components/settings/parts";
import { NodeCard, toMapModel, tintOf, type MapModel, type PickedModel } from "@/components/settings/model-map";
import { getModelIcon } from "@/components/icons/provider-icons";
import { ModelPicker } from "@/components/models/model-picker";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { Field } from "@/components/evidence-libraries/configuration/section-card";
import { PublicationForm } from "@/components/evidence-libraries/configuration/sections/publication-section";
import { IdentifierSettings } from "@/components/reports/identifier-settings";
import { LandingSettings } from "@/components/reports/doi-landing";
import { firstPick } from "@/components/reports/identifier-choice";
import { NewReportSettings, useIntakeAdmin } from "@/components/reports/new-report-settings";
import { chosenOf, connectedOf, routeOf, withAccounts, type ServiceId } from "@/lib/reports/identifiers";
import { MarkdownContent } from "@/components/markdown-content";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ArrowUpRight, FileText, FileX, PenLine, Pencil, Plus, Trash2 } from "@/components/icons";
import { DEFAULT_LICENCE, costOf, type Metadata, type Prices } from "@/lib/reports/report";
import type { Effort } from "@/lib/ai/core/call-options";
import { isDecisionModel, JEV_MODEL } from "@/lib/ai/decisions";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { AGREEMENT_MAX, CHECK_NAME_MAX, CHECK_TEXT_MAX, MAX_CHECKS, NAMESPACE_MAX, SERIES_TEXT_MAX, bylineOf, fixedOfDoi, type DoiEdit, canRegister, checkSkipped, docidPlaceholder, doisUnder, issnOf, keyedDoi, numberedUnder, pendingAddress, seriesProblem, withdrawalNote, type SeriesProblem } from "@/lib/reports/settings";
import { senderOf } from "@/lib/reports/emails";
import { fillAgreement } from "@/lib/reports/agreement";
import { useCheckWords, useFailed } from "@/components/reports/words";
import { CitationText } from "@/components/citation-text";
import { AutoHeight } from "@/components/ui/auto-height";
import { loadPaperCitations } from "@/lib/citations/client";
import { paperToCitationData } from "@/lib/citations/paper-data";
import { reportPaper } from "@/lib/reports/report-paper";
import { PriceInput, SavedInput } from "@/components/reports/saved-input";
import { breakable } from "@/components/reports/breakable";
import { Scoped, useOwns, useScopeArgs, useSettingsScope } from "@/components/reports/settings-scope";
import { AnimatePresence, motion } from "motion/react";
import { EASE } from "@/components/ui/opening";
import { stepBack, withoutKeys } from "@/lib/url-state/step-back";
import { cn } from "@/lib/utils";

type Settings = FunctionReturnType<typeof api.reports.settings.admin>;
type CheckRow = Settings["checks"][number];

/** How sure, as a percentage in the reader's language. */
const usePct = () => {
  const format = useFormatter();
  return (n: number) => format.number(n, { style: "percent", maximumFractionDigits: 0 });
};
/** A check's or the reader's model as its card shows it, or none when the model has left the catalog. */
const cardOf = (model: Settings["metadataModel"], effort: Effort | undefined) => (model ? toMapModel(model, effort ?? null) : undefined);
/** The picker's trigger: it takes the popover's handlers and ref through `asChild`, so it passes them to its button. */
function PickButton(props: ComponentProps<typeof Button>) {
  const t = useTranslations("publishReports.settings");
  return (
    <Button type="button" variant="outline" size="sm" {...props}>
      {t("pickModel")}
    </Button>
  );
}

/**
 * What is open on the page, in its address: the check being edited (its ID, or "new") and the agreement's editor.
 * Opening one is a step in the browser's history, so Back closes it and a link or a reload lands on the same thing.
 */
export const SETTINGS_PLACE = { check: parseAsString, agreement: parseAsBoolean.withDefault(false) };
const NAV = SETTINGS_PLACE;

const Tag = ({ children }: { children: React.ReactNode }) => <span className="shrink-0 rounded bg-background px-1.5 text-2xs tabular-nums text-muted-foreground">{children}</span>;

/** What a series may let its authors change of their DOI, in the order its switch shows them. */
const DOI_EDITS = ["none", "number", "suffix"] as const satisfies readonly DoiEdit[];

/**
 * What an author may change of the DOI their report is given, so a paper with a DOI already printed on it can be
 * published under that DOI (convex/reports/ownDoi.ts). The sample shows the part they can type.
 */
function DoiEditRow({ under, edit, onChange }: { /** prefix/namespace; null with Crossref off, where there is no DOI to change. */ under: string | null; edit: DoiEdit; onChange: (edit: DoiEdit) => void }) {
  const t = useTranslations("publishReports.settings");
  if (!under) return null;
  // A DOI as one printed on a PDF might be, ending with a number: a report key is never one an author may type.
  const sample = `${under}.1234`;
  const prefix = under.slice(0, under.indexOf("/"));
  const hintOf = (one: DoiEdit) => t(one === "none" ? "doiEditHintNone" : one === "number" ? "doiEditHintNumber" : "doiEditHintSuffix", { prefix });
  // The sample, its typed part boxed. On a phone at large text it wraps after a "/" or a ".", the box under the rest.
  const sampleOf = (one: DoiEdit, live: boolean) => {
    const fixed = one === "none" ? sample : fixedOfDoi(sample, one);
    const Box = live ? motion.span : "span";
    return (
      <span dir="ltr" className="mt-1 inline-flex max-w-full items-baseline font-mono text-xs max-sm:flex-wrap">
        <span className="text-muted-foreground">{breakable(fixed)}</span>
        {one === "none" ? null : (
          <Box {...(live ? { layout: "position" as const } : {})} className="rounded-md border border-dashed border-primary/50 bg-primary/[0.07] px-1 py-px font-medium text-primary">
            {breakable(sample.slice(fixed.length))}
          </Box>
        )}
      </span>
    );
  };
  // Every choice's hint and sample stand in one cell, the others unseen, so the row is as tall as the tallest whatever is
  // picked and at any width: the rows below never move. Two lines kept for the hint, as before.
  const others = DOI_EDITS.filter((one) => one !== edit);
  return (
    <Row
      label={t("doiEditRow")}
      hint={
        <span className="grid min-h-[2lh] *:[grid-area:1/1]">
          <span>{hintOf(edit)}</span>
          {others.map((one) => <span key={one} aria-hidden className="invisible">{hintOf(one)}</span>)}
        </span>
      }
      below={
        <span className="grid *:[grid-area:1/1]">
          <span aria-label={t("doiEditSample")}>{sampleOf(edit, true)}</span>
          {others.map((one) => <span key={one} aria-hidden className="invisible">{sampleOf(one, false)}</span>)}
        </span>
      }
    >
      <Segmented
        wraps
        label={t("doiEditRow")}
        value={edit}
        onChange={onChange}
        options={[
          { id: "none" as const, label: t("doiEditNone") },
          { id: "number" as const, label: t("doiEditNumber") },
          { id: "suffix" as const, label: t("doiEditSuffix") },
        ]}
      />
    </Row>
  );
}

/** A row of a settings list: a name and a short hint, with its control on the right. */
function Row({ label, hint, below, children, wide = false }: { label: string; hint?: React.ReactNode; /** Shown under the hint, such as a sample of what the setting does. */ below?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <li className={cn("flex gap-x-6 gap-y-2 px-4 py-3.5", wide ? "flex-col" : "flex-wrap items-center justify-between")}>
      <span className={cn("min-w-0", !wide && "flex-1 basis-56")}>
        <span className="block text-sm font-medium">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
        {below}
      </span>
      {children}
    </li>
  );
}

/** The page's words for each thing wrong with a series but a byline naming a missing one, which is said from the box being changed. */
const SERIES_WORDS = {
  namespaceNeeded: "namespaceNeeded",
  namespaceInvalid: "namespaceInvalid",
  publisherNeeded: "enterPublisher",
  bylineNeeded: "enterByline",
  bylineNeedsDoi: "bylineNeedsDoi",
  bylineNeedsLicence: "bylineNeedsLicence",
  notIssn: "notIssn",
} as const satisfies Record<Exclude<SeriesProblem, "bylineNamesSeries">, string>;

/** The series' settings, or on a workspace's page (`ScopeProvider`) the ones its reports get. */
export function AdminPublishingSettings() {
  const { data: settings } = useProtectedQuery(api.reports.settings.admin, useScopeArgs());
  const links = useQuery(api.admins.queries.links, {});
  const { data, ...intake } = useIntakeAdmin();
  if (!settings || links === undefined || !data) return <Enter ready={false}>{null}</Enter>;
  return (
    <Enter ready>
      <SettingsView settings={settings} autumn={links.autumn ?? null} intake={{ ...intake, data }} />
    </Enter>
  );
}

function SettingsView({ settings, autumn, intake }: { settings: Settings; /** Autumn's dashboard. */ autumn: string | null; /** New reports, read with the settings. */ intake: ComponentProps<typeof NewReportSettings> }) {
  const [nav, setNav] = useQueryStates(NAV);
  const t = useTranslations("publishReports.settings");
  const format = useFormatter();
  const failed = useFailed();
  // A dialog opens over the page where it is, and closing it with its own button takes the step back when that step
  // is there (lib/url-state/step-back.ts), so Back never reopens what was just closed.
  const go = (next: Parameters<typeof setNav>[0]) => void setNav(next, { history: "push", scroll: false });
  const up = (...closed: Array<keyof typeof NAV>) => {
    if (!stepBack(withoutKeys(closed))) void setNav(Object.fromEntries(closed.map((key) => [key, null])));
  };
  // The workspace whose settings these are, on its page: every read and change names it.
  const scope = useSettingsScope();
  const at = useScopeArgs();
  // A switch moves at once and the server's answer follows; a refusal moves it back.
  const update = useMutation(api.reports.settings.update).withOptimisticUpdate((store, { enabled, humanReview, series }) => {
    const now = store.getQuery(api.reports.settings.admin, at);
    if (now) store.setQuery(api.reports.settings.admin, at, { ...now, ...(enabled !== undefined && { enabled }), ...(humanReview !== undefined && { humanReview }), ...(series && { series: { ...now.series, ...series } }) });
  });
  const switchCheck = useMutation(api.reports.settings.switchCheck).withOptimisticUpdate((store, { id, enabled }) => {
    const now = store.getQuery(api.reports.settings.admin, at);
    if (now) store.setQuery(api.reports.settings.admin, at, { ...now, checks: now.checks.map((check) => (check.id === id ? { ...check, enabled } : check)) });
  });
  const setMetadataModel = useMutation(api.reports.settings.setMetadataModel);
  const savePublication = useAction(api.reports.publicationActions.save);
  // Whether reports' PDFs go without the byline.
  const { bylineOff, publisher } = settings.series;
  // A typed value says it was saved, since leaving the box is all that saves it.
  const said = (work: Promise<unknown>, saved: string) =>
    work.then(
      () => (toast.success(saved), true),
      (error) => (failed(error), false),
    );
  const put = (patch: Omit<Parameters<typeof update>[0], "workspace">) => update({ ...at, ...patch });
  const save = (patch: Parameters<typeof update>[0], saved: string) => said(put(patch), saved);
  // What the server refuses in the series (lib/reports/settings.ts `seriesProblem`), said here in the page's
  // language before anything is sent. A byline that names a missing series is said from the box being changed.
  const seriesRefusal = (part: Partial<Settings["series"]>) => {
    const problem = seriesProblem(part, settings.series);
    return !problem ? null : problem === "bylineNamesSeries" ? t(part.name !== undefined ? "bylineNamesSeries" : "bylineWithoutSeries", { series: "{series}" }) : t(SERIES_WORDS[problem], { doi: "{doi}", licence: "{licence}" });
  };
  // `saved` is said for a typed value, since leaving the box is all that saves it; a switch shows its own change.
  const series = (part: Partial<Settings["series"]>, saved: string | null) => {
    const refused = seriesRefusal(part);
    return refused ? (toast.error(refused), Promise.resolve(false)) : saved === null ? put({ series: part }).then(() => true, (error) => (failed(error), false)) : save({ series: part }, saved);
  };

  const { zenodo, crossref, docid } = settings.publication;
  const registers = canRegister(settings.publication, settings.identifiers);
  // How DOIs end under the namespace: the report's key, or the namespace's next number, going on from Crossref's
  // highest, which the server reads when the numbering or the namespace is saved (`numbers`).
  const { namespace, numbering } = settings.series;
  const under = doisUnder(settings.publication, settings.series);
  const numbered = numberedUnder(settings.publication, settings.series) !== null;
  const sampleDoi = !under ? null : numbered ? `${under}.${settings.numbers?.next ?? "…"}` : keyedDoi(under, SAMPLE.key);
  const reader = cardOf(settings.metadataModel, settings.metadataEffort);
  // A workspace's checks and agreement open to edit only once they're its own: following the series, they're shown, not set.
  // What a report is signed for before its author picks anything: the series' services and the first picks its
  // rule asks for, as the agreement step starts with (identifier-choice.tsx `firstPick`).
  const offered = withAccounts(settings.identifiers, settings.publication);
  const firstRoute = routeOf(offered, firstPick(offered), false);
  const checksOpen = useOwns("checks");
  const agreementOpen = useOwns("agreement");
  const editing: CheckRow | "new" | null = !checksOpen ? null : nav.check === "new" ? "new" : (settings.checks.find((check) => check.id === nav.check) ?? null);

  return (
    <div className="space-y-8">
      <Scoped section="publishing">
      <Zone label={t("publishing")}>
        <ul className={LIST}>
          <li>
            <SwitchRow label={t("publishButton")} hint={t(!registers ? "publishOff" : scope ? "publishOnWorkspace" : "publishOn")} checked={settings.enabled && registers} disabled={!registers} onChange={(enabled) => void put({ enabled }).catch(failed)} />
          </li>
          <li>
            <SwitchRow label={t("humanReview")} hint={t("humanReviewHint")} checked={settings.humanReview} onChange={(humanReview) => void put({ humanReview }).catch(failed)} />
          </li>
        </ul>
      </Zone>
      </Scoped>

      <Scoped section="intake">
        <NewReportSettings {...intake} />
      </Scoped>

      <Scoped section="prices">
        <PriceSettings prices={settings.prices} autumn={autumn} />
      </Scoped>

      <Scoped section="series">
      <Zone label={t("series")}>
        <ul className={LIST}>
          <Row label={t("seriesName")} hint={t("seriesOptional")}>
            <SavedInput value={settings.series.name} onSave={(name) => series({ name }, t("seriesSaved"))} className="w-72 max-w-full" ariaLabel={t("seriesName")} maxLength={SERIES_TEXT_MAX} />
          </Row>
          <Row label={t("issn")} hint={t("issnHint")}>
            <SavedInput value={settings.series.issn} onSave={(issn) => series({ issn }, t("issnSaved"))} className="w-72 max-w-full font-mono" ariaLabel={t("issn")} />
          </Row>
          <Row label={t("namespaceRow")} hint={t("namespaceHintAny")}>
            <SavedInput value={namespace} onSave={(typed) => series({ namespace: typed.toLowerCase() }, t("namespaceSaved"))} className="w-72 max-w-full font-mono" ariaLabel={t("namespaceRow")} maxLength={NAMESPACE_MAX} />
          </Row>
          <Row label={t("numberingRow")} hint={t("numberingHint")}>
            <Segmented
              wraps
              label={t("numberingRow")}
              value={numbering}
              onChange={(next) => void put({ series: { numbering: next } }).catch(failed)}
              options={[
                { id: "key" as const, label: t("numberingKey") },
                { id: "numbered" as const, label: t("numberingNumbered") },
              ]}
            />
          </Row>
          <DoiEditRow under={under} edit={settings.series.doiEdit} onChange={(doiEdit) => void put({ series: { doiEdit } }).catch(failed)} />
          <Row label={t("publisher")} hint={t("publisherHint")}>
            <SavedInput value={publisher} onSave={(typed) => series({ publisher: typed }, t("publisherSaved"))} className="w-72 max-w-full" ariaLabel={t("publisher")} maxLength={SERIES_TEXT_MAX} />
          </Row>
          <li>
            <SwitchRow label={t("requireByline")} hint={t(bylineOff ? "requireBylineOff" : "requireBylineOn")} checked={!bylineOff} onChange={(on) => void series({ bylineOff: !on }, null)} />
          </li>
          {/* Without the byline, its wording goes nowhere: in no PDF and out of the agreement. It stays in reach where
              it is what keeps the byline from being asked for (it names a series that has no name). */}
          <AnimatePresence initial={false}>
            {bylineOff && !seriesProblem({ bylineOff: false }, settings.series) ? null : (
              <motion.li key="byline" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={`overflow-hidden ${DIVIDED_ROW}`}>
                <div className="flex flex-col gap-y-2 px-4 py-3.5">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{t("byline")}</span>
                    <span className="block text-xs text-muted-foreground">{t("bylineHint", { series: "{series}", issn: "{issn}", doi: "{doi}", licence: "{licence}" })}</span>
                  </span>
                  <SavedInput value={settings.series.byline} onSave={(byline) => series({ byline }, t("bylineSaved"))} className="w-full" ariaLabel={t("byline")} maxLength={SERIES_TEXT_MAX} />
                </div>
              </motion.li>
            )}
          </AnimatePresence>
        </ul>
      </Zone>
      </Scoped>

      {/* The form a community's settings use, with the same rule: Crossref needs Zenodo, which keeps every report's copy. */}
      <Scoped section="registration">
      <Zone
        label={t("registration")}
        aside={
          <span className="flex flex-wrap items-center justify-end gap-2">
            {zenodo.mode !== "off" ? <StatusChip tone={zenodo.mode === "sandbox" ? "warning" : "success"}>{zenodo.mode === "sandbox" ? t("zenodoSandbox") : "Zenodo"}</StatusChip> : null}
            {crossref.mode !== "off" ? <StatusChip tone={crossref.mode === "sandbox" ? "warning" : "success"}>{crossref.mode === "sandbox" ? t("crossrefSandbox") : "Crossref"}</StatusChip> : null}
            {docid && docid.mode !== "off" ? <StatusChip tone={docid.mode === "sandbox" ? "warning" : "success"}>{docid.mode === "sandbox" ? t("docidSandbox") : "DOCiD"}</StatusChip> : null}
            {registers ? null : <StatusChip tone="neutral">{t("off")}</StatusChip>}
          </span>
        }
      >
        <div className="@container/settings space-y-5 rounded-2xl border border-border-subtle p-4">
          <PublicationForm
            docid
            namespace={false}
            licence={false}
            key={settings.publicationSavedAt}
            saved={{ settings: settings.publication, updatedAt: settings.publicationSavedAt, verifiedAt: settings.publicationSavedAt, custom: settings.publicationCustom }}
            words={{
              zenodoHint: t("zenodoHint"),
              crossrefHint: t("crossrefHint"),
              savedHint: t("savedHint"),
            }}
            onSave={(asked) => savePublication({ ...at, ...asked })}
          />
        </div>
      </Zone>
      </Scoped>

      {/* While Crossref is being read for the namespace's numbers, their line keeps its place. */}
      <ReportsAppear series={settings.series} doi={sampleDoi} numbered={!numbered ? undefined : !settings.numbers ? "\u00a0" : settings.numbers.count > 0 ? t("namespaceGoesOn", { count: settings.numbers.count, namespace, next: settings.numbers.next }) : Number(settings.numbers.next) > 1 ? t("namespaceTaken", { next: settings.numbers.next }) : t("namespaceStarts", { namespace, next: settings.numbers.next })} docid={!!docid && docid.mode !== "off" && settings.identifiers.services.docid.mode !== "off" && settings.identifiers.docidAtSigning} />

      <Scoped section="identifiers">
        <IdentifierSettings identifiers={settings.identifiers} connected={connectedOf(settings.publication)} bylineOff={bylineOff} />
      </Scoped>

      <Scoped section="landing">
        <LandingSettings landings={settings.landing} crossrefOn={connectedOf(settings.publication).crossref && settings.identifiers.services.crossref.mode !== "off"} />
      </Scoped>

      <Scoped section="metadata">
      <Zone label={t("metadata")}>
        <div className="space-y-2">
          <ModelPicker
            current={reader}
            efforts
            tasks={["extraction"]}
            onChange={(picked, effort) => void setMetadataModel({ ...at, modelId: picked._id!, ...(effort && { effort }) }).catch(failed)}
            trigger={reader ? <NodeCard model={reader} paidBy="credits" interactive /> : <PickButton />}
          />
          <p className="ps-1 text-xs text-muted-foreground">{t(reader ? "readerHint" : "readerGone")}</p>
        </div>
      </Zone>
      </Scoped>

      <Scoped section="checks">
      <Zone
        label={t("checks")}
        aside={
          <span className="flex items-center gap-2">
            <StatusChip tone="neutral">{t("version", { version: settings.checksVersion })}</StatusChip>
            <Button size="sm" variant="outline" disabled={settings.checks.length >= MAX_CHECKS} onClick={() => go({ check: "new" })}>
              <Plus /> {t("addCheck")}
            </Button>
          </span>
        }
      >
        <ul className={LIST}>
          {settings.checks.map((check) => (
            <CheckSettingRow key={check.id} check={check} skipped={checkSkipped(check, bylineOff)} onEdit={() => go({ check: check.id })} onToggle={(enabled) => void switchCheck({ ...at, id: check.id, enabled }).catch(failed)} />
          ))}
        </ul>
        <p className="ps-1 text-xs text-muted-foreground">{t("checksHint")}</p>
      </Zone>
      </Scoped>

      <Scoped section="agreement">
      <Zone label={t("agreement")}>
        <ul className={LIST}>
          <li className="flex items-center gap-3 px-4 py-3.5">
            <Tile icon={PenLine} tint="var(--primary)" className="self-start" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-medium">
                {t("agreementName")} <Tag>v{settings.agreement.version}</Tag>
              </span>
              <span className="block truncate text-xs text-muted-foreground">{settings.agreement.updatedAt ? t("changed", { date: format.dateTime(settings.agreement.updatedAt, { day: "numeric", month: "short", year: "numeric" }) }) : t("asWritten")}</span>
            </span>
            {/* As each check's Edit is drawn, a few rows up: the same job, the same control. */}
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => go({ agreement: true })}>
              <Pencil /> {t("edit")}
            </Button>
          </li>
        </ul>
      </Zone>
      </Scoped>

      <CheckDialog check={editing} bylineOff={!!bylineOff} onClose={() => up("check")} />
      {/* The preview is the agreement a report signs under the first licence and the first picks: its fee section is there or not as that selection costs (lib/reports/report.ts `costOf`). */}
      <AgreementDialog open={nav.agreement && agreementOpen} agreement={settings.agreement} series={settings.series} feeOff={costOf({ licence: DEFAULT_LICENCE, registration: firstRoute }, settings) === 0} services={chosenOf(firstRoute)} pending={pendingAddress(offered, firstPick(offered))} onClose={() => up("agreement")} />
    </div>
  );
}

/** Each price by the licences it is for: Creative Commons' open ones, the rest and open own licences, and own ones that aren't open. */
const PRICE_ROWS = [
  { which: "standard", label: "priceOne", hint: "priceHint" },
  { which: "other", label: "priceThree", hint: "priceThreeHint" },
  { which: "closed", label: "priceClosed", hint: "priceClosedHint" },
] as const;

/**
 * What publishing a report costs, by its licence, and where the balances that pay it are given: the prices are
 * saved here, and each workspace's publication balance is Autumn's.
 */
function PriceSettings({ prices: now, autumn }: { prices: Prices; autumn: string | null }) {
  const t = useTranslations("publishReports.settings");
  const failed = useFailed();
  const at = useScopeArgs();
  const send = useMutation(api.reports.settings.update);
  const update = (patch: { prices: Partial<Prices> }) => send({ ...at, ...patch });
  const save = (which: keyof Prices) => (dollars: number) => update({ prices: { [which]: dollars } }).then(() => true, (error: unknown) => (failed(error), false));
  return (
    <Zone label={t("prices")}>
      <ul className={LIST}>
        {PRICE_ROWS.map(({ which, label, hint }) => (
          <Row key={which} label={t(label)} hint={t(hint)}>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-sm text-muted-foreground">$</span>
              <PriceInput value={now[which]} onSave={save(which)} ariaLabel={t(label)} className="w-20" />
            </span>
          </Row>
        ))}
        <Row label={t("balances")} hint={t("balancesHint")}>
          {autumn ? (
            <Button variant="outline" size="sm" asChild>
              <a href={autumn} target="_blank" rel="noopener noreferrer">
                {t("openAutumn")} <ArrowUpRight />
              </a>
            </Button>
          ) : null}
        </Row>
      </ul>
    </Zone>
  );
}

function CheckSettingRow({ check, skipped, onEdit, onToggle }: { check: CheckRow; /** It looks for the byline, which isn't asked for: it never runs. */ skipped: boolean; onEdit: () => void; onToggle: (on: boolean) => void }) {
  const Brand = getModelIcon(check.modelId);
  const t = useTranslations("publishReports.settings");
  const pct = usePct();
  // In the admin's language while it is a check as Openscholar ships it; the form still edits the stored words.
  const name = useCheckWords().name(check.name);
  return (
    <li className={cn("flex items-center gap-3 px-4 py-3", (!check.enabled || skipped) && "opacity-60")}>
      <Tile icon={Brand} tint={tintOf(check.modelId)} className="self-start" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{name}</span>
          {check.builtIn ? <Tag>{t("builtIn")}</Tag> : null}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{check.model?.name ?? t("modelGone")}</span>
          {check.builtIn ? null : <Tag>{t("passesAt", { percent: pct(check.threshold) })}</Tag>}
          {skipped ? <Tag>{t("skippedNoByline")}</Tag> : <Tag>{t(check.blocking ? "blocks" : "flags")}</Tag>}
        </span>
      </span>
      <Button variant="ghost" size="sm" aria-label={t("editCheck", { name })} className="text-muted-foreground" onClick={onEdit}>
        <Pencil /> {t("edit")}
      </Button>
      <Switch checked={check.enabled && !skipped} disabled={skipped} onCheckedChange={onToggle} aria-label={t("checkOn", { name })} />
    </li>
  );
}

type CheckForm = { id?: string; name: string; question: string; fix: string; model: (MapModel & Partial<Pick<PickedModel, "_id">>) | undefined; threshold: number; blocking: boolean; enabled: boolean; builtIn: boolean };
const BLANK: CheckForm = { name: "", question: "", fix: "", model: undefined, threshold: 0.7, blocking: true, enabled: true, builtIn: false };
const formOf = (check: CheckRow): CheckForm => ({ id: check.id, name: check.name, question: check.question, fix: check.fix ?? "", model: cardOf(check.model, check.effort), threshold: check.threshold, blocking: check.blocking, enabled: check.enabled, builtIn: !!check.builtIn });

/** A check: a yes-or-no question, the model that answers it, how sure of yes it must be, and what a fail does. */
function CheckDialog({ check, bylineOff, onClose }: { check: CheckRow | "new" | null; /** No byline is asked for: the check that looks for it never runs, which its editor says as its row does. */ bylineOff: boolean; onClose: () => void }) {
  const saveCheck = useMutation(api.reports.settings.saveCheck);
  const removeCheck = useMutation(api.reports.settings.removeCheck);
  const at = useScopeArgs();
  const [form, setForm] = useState<CheckForm>(BLANK);
  const [was, setWas] = useState<CheckRow | "new" | null>(null);
  // Filled when it opens, and left as it is while it closes, so the fade-out shows what was there.
  if (check !== was) {
    setWas(check);
    if (check && (check === "new" || was === null || was === "new" || was.id !== check.id)) setForm(check === "new" ? BLANK : formOf(check));
  }
  const [busy, start] = useTransition();
  const t = useTranslations("publishReports.settings");
  const failed = useFailed();
  const pct = usePct();
  const set = <K extends keyof CheckForm>(key: K, value: CheckForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const isNew = form.id === undefined;
  const decides = isDecisionModel(form.model?.id ?? JEV_MODEL);
  const sample = form.builtIn ? { found: null } : { answer: "yes", confidence: 0.94, ...(decides ? {} : { reasoning: t("sampleReasoning") }) };
  const ready = form.name.trim() && form.question.trim() && form.model?._id;
  // The dialog closing says it was done, and the list behind it shows the check as it now is.
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      try {
        await work();
        onClose();
      } catch (error) {
        failed(error);
      }
    });
  return (
    <Dialog open={check !== null} onOpenChange={(open) => !open && onClose()}>
      {/* What it asks scrolls in the app's scroll area, a shade where more is below, with its buttons kept under it:
          the whole dialog scrolled with the browser's bar, and on a short window Save was out of sight. */}
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 p-0 sm:max-w-xl">
        <ScrollArea shades className="min-h-0 flex-1">
        <div className="grid gap-4 p-6">
        <DialogHeader>
          <DialogTitle>{t(isNew ? "addTitle" : "editTitle")}</DialogTitle>
          <DialogDescription>
            {t(checkSkipped(form, bylineOff) ? "skippedIntro" : form.builtIn ? "builtInIntro" : "checkIntro")}
          </DialogDescription>
        </DialogHeader>
        {/* min-w-0: the sample answer's long lines scroll in their own box and never widen the dialog past a phone's screen. */}
        <div className="min-w-0 space-y-5">
          <Field label={t("name")} counter={`${form.name.length} / ${CHECK_NAME_MAX}`}>
            {(id) => <Input id={id} value={form.name} maxLength={CHECK_NAME_MAX} onChange={(e) => set("name", e.target.value)} placeholder={t("namePlaceholder")} />}
          </Field>
          {form.builtIn ? null : (
            <Field label={t("question")} hint={t("questionHint", { byline: "{byline}", doi: "{doi}" })} counter={`${form.question.length} / ${CHECK_TEXT_MAX}`}>
              {(id) => <Textarea id={id} value={form.question} maxLength={CHECK_TEXT_MAX} onChange={(e) => set("question", e.target.value)} rows={4} placeholder={t("questionPlaceholder")} />}
            </Field>
          )}
          <Field label={t("fix")} hint={t("fixHint", { byline: "{byline}", doi: "{doi}" })} counter={`${form.fix.length} / ${CHECK_TEXT_MAX}`}>
            {(id) => <Textarea id={id} value={form.fix} onChange={(e) => set("fix", e.target.value)} rows={2} maxLength={CHECK_TEXT_MAX} placeholder={t("fixPlaceholder")} />}
          </Field>
          <Field label={t(form.builtIn ? "compareModel" : "model")} hint={form.builtIn || !form.model ? undefined : t(decides ? "decisionHint" : "llmHint")}>
            {() => <ModelPicker align="start" current={form.model} efforts tasks={["screening"]} onChange={(picked, effort) => set("model", { ...picked, effort })} trigger={form.model ? <NodeCard model={form.model} paidBy="credits" interactive /> : <PickButton />} />}
          </Field>
          {form.builtIn ? null : (
            <Field label={t("threshold")}>
              {() => (
                <div className="flex items-center gap-4 px-1">
                  <Slider value={[Math.round(form.threshold * 100)]} min={50} max={99} step={1} onValueChange={([v]) => set("threshold", (v ?? 50) / 100)} aria-label={t("thresholdLabel")} />
                  <span className="w-12 text-end text-sm font-medium tabular-nums">{pct(form.threshold)}</span>
                </div>
              )}
            </Field>
          )}
          <SwitchRow boxed label={t("blocksPublishing")} hint={t(form.blocking ? "blocksOn" : "blocksOff")} checked={form.blocking} onChange={(blocking) => set("blocking", blocking)} />
          <Field label={t("answer")}>{(id) => <pre id={id} className="overflow-x-auto rounded-xl bg-inset px-3.5 py-3 font-mono text-xs/5">{JSON.stringify(sample, null, 2)}</pre>}</Field>
        </div>
        </div>
        </ScrollArea>
        <DialogFooter className="border-t border-border-subtle px-6 py-4 sm:justify-between">
          {!isNew && !form.builtIn ? (
            <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => run(() => removeCheck({ ...at, id: form.id! }))}>
              <Trash2 /> {t("remove")}
            </Button>
          ) : (
            <span />
          )}
          <span className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button
              className="relative"
              disabled={busy || !ready}
              onClick={() =>
                run(
                  () => saveCheck({ ...at, ...(form.id && { id: form.id }), name: form.name, question: form.question, fix: form.fix, modelId: form.model!._id!, ...(form.model!.effort && { effort: form.model!.effort }), threshold: form.threshold, blocking: form.blocking, enabled: form.enabled }),
                )
              }
            >
              <Working busy={busy}>{t(isNew ? "addCheckButton" : "save")}</Working>
            </Button>
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AgreementDialog({ open, agreement, series, services, pending, feeOff, onClose }: { /** A report signed as the preview is, under CC BY with nothing picked, costs nothing: the fee's section is left out, as authors read it. */ feeOff: boolean; open: boolean; agreement: Settings["agreement"]; /** The series the preview names. Where its reports go without the byline, the byline's paragraph is left out. */ series: Settings["series"]; /** What a report gets before the author picks anything, which the preview names. */ services: ServiceId[]; /** The address its byline waits for, as that report would print it. */ pending: string; onClose: () => void }) {
  const setAgreement = useMutation(api.reports.settings.setAgreement);
  const at = useScopeArgs();
  const { user } = useUser();
  const [today] = useState(() => new Date());
  const [text, setText] = useState(agreement.text);
  const [preview, setPreview] = useState(false);
  const [busy, start] = useTransition();
  const t = useTranslations("publishReports.settings");
  const format = useFormatter();
  const failed = useFailed();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setText(agreement.text);
      setPreview(false);
    }
  }
  const changed = text.trim() !== agreement.text.trim() && text.trim() !== "";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("agreementTitle")}</DialogTitle>
          <DialogDescription>
            {t("agreementIntro", { version: agreement.next })}
          </DialogDescription>
        </DialogHeader>
        <Segmented
          label={t("agreementView")}
          value={preview ? "preview" : "edit"}
          onChange={(v) => setPreview(v === "preview")}
          options={[
            { id: "edit", label: t("markdown"), icon: Pencil },
            { id: "preview", label: t("asAuthors"), icon: FileText },
          ]}
        />
        <div className="h-[55vh]">
          {preview ? (
            <ScrollArea shades className="h-full rounded-xl border border-border-subtle">
              <div className="px-5 py-4">
              {/* Filled the way the sign step fills it, with the admin as the signer. */}
              <MarkdownContent content={fillAgreement(text, { bylineOff: series.bylineOff, feeOff, series: series.name, publisher: series.publisher, name: user?.fullName ?? "", date: today, byline: bylineOf(series, pending, DEFAULT_LICENCE), licence: DEFAULT_LICENCE, services, ownArchive: false })} />
              </div>
            </ScrollArea>
          ) : (
            <Textarea value={text} maxLength={AGREEMENT_MAX} aria-label={t("agreementLabel")} onChange={(e) => setText(e.target.value)} className="h-full resize-none font-mono text-xs/5" />
          )}
        </div>
        <DialogFooter className="sm:items-center">
          <span className="me-auto text-xs tabular-nums text-muted-foreground">
            {format.number(text.length)} / {format.number(AGREEMENT_MAX)}
          </span>
          <Button variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            className="relative"
            disabled={!changed || busy}
            onClick={() =>
              start(async () => {
                try {
                  await setAgreement({ ...at, text });
                  onClose();
                } catch (error) {
                  failed(error);
                }
              })
            }
          >
            <Working busy={busy}>{t("saveVersion", { version: agreement.next })}</Working>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A sample report under these settings: a key, and the details a citation is made from, the same on every page. */
const SAMPLE = { key: "R100123" };
const SAMPLE_DETAILS: Metadata = {
  title: "Coaching teachers by phone in rural Kenya",
  subtitle: "",
  type: "report",
  language: "en",
  date: "2026-03-01",
  licence: DEFAULT_LICENCE,
  authors: [{ name: "Achieng Otieno", given: "Achieng", family: "Otieno", orcid: "", openalexId: null, affiliations: [], corresponding: true, roles: [] }],
  abstract: "",
  topics: [],
  keywords: [],
  sdgs: [],
  studyDesigns: [],
  countries: [],
  funding: [],
  references: [],
  relations: [],
};

/**
 * How the reports these settings publish read, wherever they go: their DOI, the byline in their PDF, how they're
 * cited, what the registries, the emails and DOCiD's first record name them.
 */
function ReportsAppear({ series, doi, numbered, docid }: { series: Settings["series"]; doi: string | null; /** Where its DOIs go on from in Crossref, where they're numbered. */ numbered?: string | undefined; docid: boolean }) {
  const { publisher, bylineOff } = series;
  const t = useTranslations("publishReports.settings.appear");
  const settings = useTranslations("publishReports.settings");
  const link = doi ? `https://doi.org/${doi}` : `https://openscholar.ai/papers/${SAMPLE.key}`;
  // The sample cited as a reader's Cite menu cites a report: through the same record and the same formatter, so a
  // change to either shows here. It is made when the page opens, and the row slides to its height.
  const locale = useLocale();
  const record = paperToCitationData(reportPaper({ key: SAMPLE.key, doi: doi ?? "", pdfUrl: null, updatedAt: 0 }, SAMPLE_DETAILS, series));
  const { data: cited } = useSWR(record ? (["paper-citations", record, locale] as const) : null, loadPaperCitations, { revalidateOnFocus: false, revalidateOnReconnect: false, revalidateIfStale: false, keepPreviousData: true });
  const Value = ({ children, mono = false }: { children: React.ReactNode; mono?: boolean }) => <span className={cn("block min-w-0 text-sm [overflow-wrap:anywhere]", mono && "font-mono text-xs")}>{children}</span>;
  const Named = ({ children }: { children: React.ReactNode }) => <Chip className="text-foreground">{children}</Chip>;
  return (
    <Zone label={t("title")}>
      <ul className={LIST}>
        <Row label={t("doi")} hint={numbered} wide>
          <Value mono>{doi ?? settings("noDoi")}</Value>
        </Row>
        <Row label={t("byline")} wide>
          {bylineOff ? <span className="flex items-center gap-2 text-sm text-muted-foreground"><FileX className="size-4" /> {t("noByline")}</span> : <Value>{bylineOf(series, link, DEFAULT_LICENCE)}</Value>}
        </Row>
        <Row label={t("citation")} wide>
          {/* A sample: its addresses lead nowhere, so they are text, which a screen reader still reads. */}
          <AutoHeight>
            {cited ? (
              <div className="text-sm animate-in fade-in duration-200">
                <CitationText citation={cited.citations.apa} links={false} />
              </div>
            ) : (
              <span aria-hidden className="block h-10" />
            )}
          </AutoHeight>
        </Row>
        <Row label={t("registries")} hint={t(series.name ? "registriesHint" : "registriesHintNoSeries")} wide>
          <span className="flex flex-wrap items-center gap-1.5">
            <Named>
              <span className="text-muted-foreground">{t("publisher")}</span> {publisher}
            </Named>
            {series.name ? (
              <Named>
                <span className="text-muted-foreground">{t("series")}</span> {series.name}
              </Named>
            ) : (
              <Named>
                <span className="text-muted-foreground">{t("institution")}</span> {publisher}
              </Named>
            )}
            {issnOf(series) ? <Named><span className="text-muted-foreground">ISSN</span> {issnOf(series)}</Named> : null}
          </span>
        </Row>
        <Row label={t("emails")} hint={t("emailsHint")} wide>
          {/* Mail from Openscholar's address under another's name says whose service sends it. */}
          <Value>{senderOf(series)}</Value>
        </Row>
        {docid ? (
          <Row label={t("docidFirst")} hint={t("docidFirstHint")} wide>
            <Value>{docidPlaceholder(series, SAMPLE.key).title}</Value>
          </Row>
        ) : null}
        <Row label={t("withdrawn")} hint={t("withdrawnHint")} wide>
          <Value>{withdrawalNote(series)}</Value>
        </Row>
      </ul>
    </Zone>
  );
}
