"use client";

// Settings > Admin > Publishing (plans/publish-reports): the Publish button, human review, each workspace's daily
// limit, the series and its DOIs, the model that reads PDFs, the checks, and the agreement.

import { useState, useTransition, type ComponentProps } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useUser } from "@clerk/nextjs";
import type { FunctionReturnType } from "convex/server";
import { parseAsBoolean, parseAsString, useQueryStates } from "nuqs";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { DIVIDED_ROW, Enter, LIST, Segmented, Tile, Working, Zone } from "@/components/settings/parts";
import { NodeCard, toMapModel, tintOf, type MapModel, type PickedModel } from "@/components/settings/model-map";
import { getModelIcon } from "@/components/icons/provider-icons";
import { ModelPicker } from "@/components/models/model-picker";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { Field } from "@/components/evidence-libraries/configuration/section-card";
import { PublicationForm } from "@/components/evidence-libraries/configuration/sections/publication-section";
import { IdentifierSettings } from "@/components/reports/identifier-settings";
import { NewReportSettings, useIntakeAdmin } from "@/components/reports/new-report-settings";
import { chosenOf, connectedOf, routeOf, withAccounts, type ServiceId } from "@/lib/reports/identifiers";
import { MarkdownContent } from "@/components/markdown-content";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ArrowUpRight, FileText, FileX, Hash, PenLine, Pencil, Plus, Trash2 } from "@/components/icons";
import { DEFAULT_LICENCE, PRICE_MAX, costOf, isPrice, type Prices } from "@/lib/reports/report";
import type { Effort } from "@/lib/ai/core/call-options";
import { isDecisionModel, JEV_MODEL } from "@/lib/ai/decisions";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { AGREEMENT_MAX, BYLINE_CHECK, CHECK_NAME_MAX, CHECK_TEXT_MAX, MAX_CHECKS, bylineOf, canRegister, doisUnder, isIssn, isNamespace, issnOf, keyedDoi, namedOf, withdrawalNote } from "@/lib/reports/settings";
import { senderOf } from "@/lib/reports/emails";
import { fillAgreement } from "@/lib/reports/agreement";
import { useCheckWords, useFailed } from "@/components/reports/words";
import { Scoped, useScopeArgs, useSettingsScope } from "@/components/reports/settings-scope";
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

/** A row of a settings list: a name and a short hint, with its control on the right. */
function Row({ label, hint, children, wide = false }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <li className={cn("flex gap-x-6 gap-y-2 px-4 py-3.5", wide ? "flex-col" : "flex-wrap items-center justify-between")}>
      <span className={cn("min-w-0", !wide && "flex-1 basis-56")}>
        <span className="block text-sm font-medium">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
      {children}
    </li>
  );
}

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
  // What the server refuses in the series, said here in the page's language before anything is sent.
  // A byline that names the series needs one: with none, its wording is written without {series}.
  const named = (part: Partial<Settings["series"]>) => !(part.name ?? settings.series.name).trim() && (part.byline ?? settings.series.byline).includes("{series}");
  const seriesRefusal = ({ name, byline, issn, namespace, publisher: typed }: Partial<Settings["series"]>) =>
    namespace !== undefined && !namespace ? t("namespaceNeeded")
    : namespace !== undefined && !isNamespace(namespace) ? t("namespaceInvalid")
    : typed !== undefined && !typed.trim() ? t("enterPublisher")
    : !bylineOff && named({ name, byline }) ? t(name !== undefined ? "bylineNamesSeries" : "bylineWithoutSeries", { series: "{series}" })
    : byline !== undefined && !byline.trim() ? t("enterByline")
    : byline !== undefined && !byline.includes("{doi}") ? t("bylineNeedsDoi", { doi: "{doi}" })
    : byline !== undefined && !byline.includes("{licence}") ? t("bylineNeedsLicence", { licence: "{licence}" })
    : issn?.trim() && !isIssn(issn.trim().toUpperCase()) ? t("notIssn")
    : null;
  const series = (part: Partial<Settings["series"]>, saved: string) => {
    const refused = seriesRefusal(part);
    return refused ? (toast.error(refused), Promise.resolve(false)) : save({ series: part }, saved);
  };

  const { zenodo, crossref, docid } = settings.publication;
  const registers = canRegister(settings.publication, settings.identifiers);
  // How DOIs end under the namespace: the report's key, or the namespace's next number, going on from Crossref's
  // highest, which the server reads when the numbering or the namespace is saved (`numbers`).
  const { namespace, numbering } = settings.series;
  const under = doisUnder(settings.publication, settings.series);
  const numbered = numbering === "numbered" && under !== null;
  const sampleDoi = !under ? null : numbered ? `${under}.${settings.numbers?.next ?? "…"}` : keyedDoi(under, SAMPLE.key);
  const reader = cardOf(settings.metadataModel, settings.metadataEffort);
  // A workspace's checks and agreement open to edit only once they're its own: following the series, they're shown, not set.
  const checksOpen = !scope || scope.own.includes("checks");
  const editing: CheckRow | "new" | null = !checksOpen ? null : nav.check === "new" ? "new" : (settings.checks.find((check) => check.id === nav.check) ?? null);

  return (
    <div className="space-y-8">
      <Scoped section="publishing">
      <Zone label={t("publishing")}>
        <ul className={LIST}>
          <li>
            <label className={cn("flex items-center justify-between gap-6 px-4 py-3.5 transition-colors", registers && "cursor-pointer hover:bg-muted")}>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{t("publishButton")}</span>
                <span className="block text-xs text-muted-foreground">{t(!registers ? "publishOff" : scope ? "publishOnWorkspace" : "publishOn")}</span>
              </span>
              <Switch className="mt-px self-start" checked={settings.enabled && registers} disabled={!registers} onCheckedChange={(enabled) => void put({ enabled }).catch(failed)} />
            </label>
          </li>
          <li>
            <label className="flex cursor-pointer items-center justify-between gap-6 px-4 py-3.5 transition-colors hover:bg-muted">
              <span className="min-w-0">
                <span className="block text-sm font-medium">{t("humanReview")}</span>
                <span className="block text-xs text-muted-foreground">{t("humanReviewHint")}</span>
              </span>
              <Switch className="mt-px self-start" checked={settings.humanReview} onCheckedChange={(humanReview) => void put({ humanReview }).catch(failed)} />
            </label>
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
          <Row label={t("series")} hint={t("seriesOptional")}>
            <SavedInput value={settings.series.name} onSave={(name) => series({ name }, t("seriesSaved"))} className="w-72 max-w-full" ariaLabel={t("seriesName")} />
          </Row>
          <Row label={t("issn")} hint={t("issnHint")}>
            <SavedInput value={settings.series.issn} onSave={(issn) => series({ issn }, t("issnSaved"))} className="w-72 max-w-full font-mono" ariaLabel={t("issn")} />
          </Row>
          <Row label={t("namespaceRow")} hint={t("namespaceHintAny")}>
            <SavedInput value={namespace} onSave={(typed) => series({ namespace: typed.toLowerCase() }, t("namespaceSaved"))} className="w-72 max-w-full font-mono" ariaLabel={t("namespaceRow")} />
          </Row>
          <Row label={t("numberingRow")} hint={t("numberingHint")}>
            <Segmented
              label={t("numberingRow")}
              value={numbering}
              onChange={(next) => void put({ series: { numbering: next } }).catch(failed)}
              options={[
                { id: "key" as const, label: t("numberingKey") },
                { id: "numbered" as const, label: t("numberingNumbered") },
              ]}
            />
          </Row>
          <Row label={t("publisher")} hint={t("publisherHint")}>
            <SavedInput value={publisher} onSave={(typed) => series({ publisher: typed }, t("publisherSaved"))} className="w-72 max-w-full" ariaLabel={t("publisher")} />
          </Row>
          <li>
            <label className="flex cursor-pointer items-center justify-between gap-6 px-4 py-3.5 transition-colors hover:bg-muted">
              <span className="min-w-0">
                <span className="block text-sm font-medium">{t("requireByline")}</span>
                <span className="block text-xs text-muted-foreground">{t(bylineOff ? "requireBylineOff" : "requireBylineOn")}</span>
              </span>
              <Switch className="mt-px self-start" checked={!bylineOff} onCheckedChange={(on) => (on && named({}) ? void toast.error(t("bylineWithoutSeries", { series: "{series}" })) : void put({ series: { bylineOff: !on } }).catch(failed))} />
            </label>
          </li>
          {/* Without the byline, its wording goes nowhere: in no PDF and out of the agreement. */}
          <AnimatePresence initial={false}>
            {bylineOff ? null : (
              <motion.li key="byline" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={`overflow-hidden ${DIVIDED_ROW}`}>
                <div className="flex flex-col gap-y-2 px-4 py-3.5">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{t("byline")}</span>
                    <span className="block text-xs text-muted-foreground">{t("bylineHint", { series: "{series}", issn: "{issn}", doi: "{doi}", licence: "{licence}" })}</span>
                  </span>
                  <SavedInput value={settings.series.byline} onSave={(byline) => series({ byline }, t("bylineSaved"))} className="w-full" ariaLabel={t("byline")} />
                  <p className="flex items-start gap-2 rounded-xl bg-inset px-3 py-2.5 text-xs text-muted-foreground">
                    <FileText className="mt-px size-3.5 shrink-0" />
                    <span className="min-w-0 break-words">{bylineOf(settings.series, `https://doi.org/${sampleDoi ?? "…"}`, DEFAULT_LICENCE)}</span>
                  </p>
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
            key={settings.publicationSavedAt}
            saved={{ settings: settings.publication, updatedAt: settings.publicationSavedAt, verifiedAt: settings.publicationSavedAt, custom: settings.publicationCustom }}
            words={{
              zenodoHint: t("zenodoHint"),
              crossrefHint: t("crossrefHint"),
              savedHint: t("savedHint"),
            }}
            onSave={(asked) => savePublication({ ...at, ...asked })}
          />
          {/* A workspace's DOI, which its Series section names, is under How reports appear. */}
          {scope ? null : (
            <p className="flex items-center gap-2 rounded-xl bg-inset px-3 py-2.5 font-mono text-xs text-muted-foreground">
              <Hash className="size-3.5 shrink-0" />
              <span className="min-w-0 truncate">{sampleDoi ?? t("noDoi")}</span>
            </p>
          )}
        </div>
      </Zone>
      </Scoped>

      {/* While Crossref is being read for the namespace's numbers, their line keeps its place. */}
      <ReportsAppear series={settings.series} doi={sampleDoi} numbered={!numbered ? undefined : !settings.numbers ? "\u00a0" : settings.numbers.count > 0 ? t("namespaceGoesOn", { count: settings.numbers.count, namespace, next: settings.numbers.next }) : t("namespaceStarts", { namespace })} docid={!!docid && docid.mode !== "off"} />

      <Scoped section="identifiers">
        <IdentifierSettings identifiers={settings.identifiers} connected={connectedOf(settings.publication)} bylineOff={bylineOff} />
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
            <CheckSettingRow key={check.id} check={check} skipped={bylineOff && check.id === BYLINE_CHECK} onEdit={() => go({ check: check.id })} onToggle={(enabled) => void switchCheck({ ...at, id: check.id, enabled }).catch(failed)} />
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
            <Button variant="outline" size="sm" onClick={() => go({ agreement: true })}>
              <Pencil /> {t("edit")}
            </Button>
          </li>
        </ul>
      </Zone>
      </Scoped>

      <CheckDialog check={editing} bylineOff={!!bylineOff} onClose={() => up("check")} />
      <AgreementDialog open={nav.agreement && (!scope || scope.own.includes("agreement"))} agreement={settings.agreement} series={settings.series} feeOff={costOf({ licence: DEFAULT_LICENCE, registration: routeOf(withAccounts(settings.identifiers, settings.publication), [], false) }, settings) === 0} services={chosenOf(routeOf(withAccounts(settings.identifiers, settings.publication), [], false))} onClose={() => up("agreement")} />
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
  const format = useFormatter();
  const failed = useFailed();
  const at = useScopeArgs();
  const send = useMutation(api.reports.settings.update);
  const update = (patch: { prices: Partial<Prices> }) => send({ ...at, ...patch });
  // A price is whole dollars, 0 for none: anything else is refused with why, as the series' boxes above say theirs,
  // and the box shows what is saved. A box left empty is not a 0.
  const save = (which: keyof Prices) => (typed: string) => {
    const text = typed.replace(/^\$/, "");
    const dollars = text === "" ? NaN : Number(text);
    if (!isPrice(dollars)) return (toast.error(t("wholeNumber", { min: format.number(0), max: format.number(PRICE_MAX) })), Promise.resolve(false));
    // Leaving the box is all that saves it, so it says it was saved, as the series' boxes do.
    return update({ prices: { [which]: dollars } }).then(() => (toast.success(t("priceSaved")), true), (error: unknown) => (failed(error), false));
  };
  return (
    <Zone label={t("prices")}>
      <ul className={LIST}>
        {PRICE_ROWS.map(({ which, label, hint }) => (
          <Row key={which} label={t(label)} hint={t(hint)}>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-sm text-muted-foreground">$</span>
              <SavedInput value={String(now[which])} onSave={save(which)} ariaLabel={t(label)} className="w-20 text-end tabular-nums" />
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

/** An input that saves when it loses focus or Enter is pressed. */
function SavedInput({ value, onSave, className, ariaLabel }: { value: string; /** Resolves false when the value was refused: the box then shows what is saved. */ onSave: (v: string) => Promise<boolean>; className?: string; ariaLabel?: string }) {
  const [draft, setDraft] = useState(value);
  const [was, setWas] = useState(value);
  if (value !== was) {
    setWas(value);
    // Only a box still showing what was saved follows a new saved value: typing done since is never replaced.
    if (draft === was) setDraft(value);
  }
  const commit = () => {
    const next = draft.trim();
    setDraft(next);
    if (next !== value) void onSave(next).then((kept) => kept || setDraft(value));
  };
  return (
    <Input
      value={draft}
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      className={cn("h-8", className)}
    />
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
  const run = (work: () => Promise<unknown>, done: string) =>
    start(async () => {
      try {
        await work();
        toast.success(done);
        onClose();
      } catch (error) {
        failed(error);
      }
    });
  return (
    <Dialog open={check !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t(isNew ? "addTitle" : "editTitle")}</DialogTitle>
          <DialogDescription>
            {t(bylineOff && form.id === BYLINE_CHECK ? "skippedIntro" : form.builtIn ? "builtInIntro" : "checkIntro")}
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
          <label className="flex cursor-pointer items-center justify-between gap-6 rounded-2xl border border-border-subtle px-4 py-3">
            <span className="min-w-0">
              <span className="block text-sm font-medium">{t("blocksPublishing")}</span>
              <span className="block text-xs text-muted-foreground">{t(form.blocking ? "blocksOn" : "blocksOff")}</span>
            </span>
            <Switch className="mt-px self-start" checked={form.blocking} onCheckedChange={(blocking) => set("blocking", blocking)} />
          </label>
          <Field label={t("answer")}>{(id) => <pre id={id} className="overflow-x-auto rounded-xl bg-inset px-3.5 py-3 font-mono text-xs/5">{JSON.stringify(sample, null, 2)}</pre>}</Field>
        </div>
        <DialogFooter className="sm:justify-between">
          {!isNew && !form.builtIn ? (
            <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => run(() => removeCheck({ ...at, id: form.id! }), t("checkRemoved"))}>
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
                  t(isNew ? "checkAdded" : "checkSaved"),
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

function AgreementDialog({ open, agreement, series, services, feeOff, onClose }: { /** A report signed as the preview is, under CC BY with nothing picked, costs nothing: the fee's section is left out, as authors read it. */ feeOff: boolean; open: boolean; agreement: Settings["agreement"]; /** The series the preview names. Where its reports go without the byline, the byline's paragraph is left out. */ series: Settings["series"]; /** What a report gets before the author picks anything, which the preview names. */ services: ServiceId[]; onClose: () => void }) {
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
            <div className="h-full overflow-y-auto rounded-xl border border-border-subtle px-5 py-4">
              {/* Filled the way the sign step fills it, with the admin as the signer. */}
              <MarkdownContent content={fillAgreement(text, { bylineOff: series.bylineOff, feeOff, series: series.name, publisher: series.publisher, name: user?.fullName ?? "", date: today, byline: bylineOf(series, "https://doi.org/…", DEFAULT_LICENCE), licence: DEFAULT_LICENCE, services, ownArchive: false })} />
            </div>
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
                  toast.success(t("agreementSaved", { version: agreement.next }));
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

/** A sample report under these settings: a key, a title and its first author, the same on every page. */
const SAMPLE = { key: "R100123", title: "Coaching teachers by phone in rural Kenya", author: "Otieno, A.", year: 2026 };

/**
 * How the reports these settings publish read, wherever they go: their DOI, the byline in their PDF, how they're
 * cited, what the registries, the emails and DOCiD's first record name them.
 */
function ReportsAppear({ series, doi, numbered, docid }: { series: Settings["series"]; doi: string | null; /** Where its DOIs go on from in Crossref, where they're numbered. */ numbered?: string | undefined; docid: boolean }) {
  const { publisher, bylineOff } = series;
  const t = useTranslations("publishReports.settings.appear");
  const settings = useTranslations("publishReports.settings");
  const link = doi ? `https://doi.org/${doi}` : `https://openscholar.ai/papers/${SAMPLE.key}`;
  // A series with no name isn't one: its reports carry the publisher alone, which names them where the series would.
  const named = namedOf(series);
  const Value = ({ children, mono = false }: { children: React.ReactNode; mono?: boolean }) => <span className={cn("block min-w-0 text-sm [overflow-wrap:anywhere]", mono && "font-mono text-xs")}>{children}</span>;
  const Named = ({ children }: { children: React.ReactNode }) => <span className="inline-flex h-6 items-center rounded-full bg-muted px-2.5 text-xs">{children}</span>;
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
          <Value>
            {SAMPLE.author} ({SAMPLE.year}). <i>{SAMPLE.title}</i> ({series.name ? `${series.name} ${SAMPLE.key}` : SAMPLE.key}). {publisher}. {link}
          </Value>
        </Row>
        <Row label={t("registries")} hint={!series.name ? t("registriesHintNoSeries") : docid ? t("registriesHint") : t("registriesHintNoDocid")} wide>
          <span className="flex flex-wrap items-center gap-1.5">
            <Named>
              <span className="me-1.5 text-muted-foreground">{t("publisher")}</span> {publisher}
            </Named>
            {series.name ? (
              <Named>
                <span className="me-1.5 text-muted-foreground">{t("series")}</span> {series.name}
              </Named>
            ) : (
              <Named>
                <span className="me-1.5 text-muted-foreground">{t("institution")}</span> {publisher}
              </Named>
            )}
            {issnOf(series) ? <Named><span className="me-1.5 text-muted-foreground">ISSN</span> {issnOf(series)}</Named> : null}
          </span>
        </Row>
        <Row label={t("emails")} hint={t("emailsHint")} wide>
          {/* Mail from Openscholar's address under another's name says whose service sends it. */}
          <Value>{senderOf(series)}</Value>
        </Row>
        {docid ? (
          <Row label={t("docidFirst")} hint={t("docidFirstHint")} wide>
            <Value>{`${named} ${SAMPLE.key}`}</Value>
          </Row>
        ) : null}
        <Row label={t("withdrawn")} hint={t("withdrawnHint")} wide>
          <Value>{withdrawalNote(series)}</Value>
        </Row>
      </ul>
    </Zone>
  );
}
