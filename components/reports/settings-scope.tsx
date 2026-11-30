"use client";

// MOCK: a workspace's own publishing settings, kept in this browser. Built, each settings mutation takes the
// workspace, `reports.settings.admin` answers its settings over the series', and a report keeps at signing the
// accounts, namespace, agreement and byline rule it was signed under.

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Building2, Layers, UserRound } from "@/components/icons";
import { Segmented, ZoneScope } from "@/components/settings/parts";
import type { MapModel } from "@/components/settings/model-map";
import type { WorkspaceRow } from "@/components/settings/workspace-directory";
import type { Effort } from "@/lib/ai/core/call-options";

type Settings = FunctionReturnType<typeof api.reports.settings.admin>;
type IntakeAdmin = FunctionReturnType<typeof api.reports.intake.admin>;
type Intake = IntakeAdmin["intake"];
type Summary = NonNullable<Settings["metadataModel"]>;

/** The Publishing page's sections, each of which a workspace follows the series in or sets for itself. */
export const SECTIONS = ["publishing", "intake", "prices", "series", "registration", "identifiers", "metadata", "checks", "agreement"] as const;
export type Section = (typeof SECTIONS)[number];

export type Own = {
  publishing?: Pick<Settings, "enabled" | "humanReview">;
  intake?: Intake;
  prices?: Settings["prices"];
  series?: Settings["series"] & { bylineOff?: boolean };
  registration?: { publication: Settings["publication"]; savedAt: number };
  identifiers?: Settings["identifiers"];
  metadata?: { model: Settings["metadataModel"]; effort?: Effort };
  checks?: { checks: Settings["checks"]; version: number };
  agreement?: Settings["agreement"];
};
type Store = { /** The series' own "Require the byline", which isn't saved anywhere yet. */ bylineOff?: boolean; workspaces: Record<string, { row: WorkspaceRow; own: Own }> };

const KEY = "mock-workspace-settings";
const EMPTY: Store = { workspaces: {} };
const listeners = new Set<() => void>();
let raw: string | null = null;
let parsed: Store = EMPTY;
const read = (): Store => {
  let now: string | null = null;
  try {
    now = localStorage.getItem(KEY);
  } catch {
    // A browser that keeps nothing reads as nothing set.
  }
  if (now !== raw) {
    raw = now;
    try {
      parsed = now ? (JSON.parse(now) as Store) : EMPTY;
    } catch {
      parsed = EMPTY;
    }
  }
  return parsed;
};
const write = (change: (store: Store) => Store) => {
  const next = change(read());
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Kept for this page until a reload.
  }
  raw = JSON.stringify(next);
  parsed = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};
export const useMockStore = () => useSyncExternalStore(subscribe, read, () => EMPTY);

/** The sections a workspace sets for itself. */
export const ownSections = (own: Own | undefined) => SECTIONS.filter((section) => own?.[section] !== undefined);

/** Remembers the row a workspace is opened from, so its page can name it. */
export const keepRow = (row: WorkspaceRow) => write((store) => ({ ...store, workspaces: { ...store.workspaces, [row._id]: { row, own: store.workspaces[row._id]?.own ?? {} } } }));
export const setSeriesByline = (off: boolean) => write((store) => ({ ...store, bylineOff: off }));
const setOwn = (id: string, change: (own: Own) => Own) => write((store) => {
  const kept = store.workspaces[id];
  return kept ? { ...store, workspaces: { ...store.workspaces, [id]: { ...kept, own: change(kept.own) } } } : store;
});
export const clearOwn = (id: string) => setOwn(id, () => ({}));

// MOCK: the DOIs already under a namespace are made up.
const RESERVED: Record<string, number> = { afew: 4, "unesco-iicba": 12 };
export const reservedUnder = (namespace: string) => RESERVED[namespace] ?? 0;

/** A model as the catalog summary has it, from the picker's card. */
const summaryOf = (model: MapModel): Summary => ({
  _id: model._id!,
  modelId: model.id,
  name: model.name,
  inputPricePerMillion: model.inputPricePerMillion,
  outputPricePerMillion: model.outputPricePerMillion,
  ...(model.longPrompt && { longPrompt: model.longPrompt }),
  ...(model.contextLength !== undefined && { contextLength: model.contextLength }),
  reasoningEfforts: model.reasoningEfforts ?? [],
  ...(model.defaultEffort && { defaultEffort: model.defaultEffort }),
  ...(model.intelligenceIndex !== undefined && { intelligenceIndex: model.intelligenceIndex }),
  inputModalities: model.inputs ?? ["text"],
}) as Summary;

/** What a section starts as when a workspace takes it over: the series' as it is now. */
const fromSeries = (section: Section, series: Settings, intake: Intake, bylineOff: boolean): Own[Section] => {
  switch (section) {
    case "publishing":
      return { enabled: series.enabled, humanReview: series.humanReview };
    case "intake":
      return intake;
    case "prices":
      return series.prices;
    case "series":
      return { ...series.series, bylineOff };
    case "registration":
      return { publication: series.publication, savedAt: Date.now() };
    case "identifiers":
      return series.identifiers;
    case "metadata":
      return { model: series.metadataModel, ...(series.metadataEffort && { effort: series.metadataEffort }) };
    case "checks":
      return { checks: series.checks, version: 1 };
    case "agreement":
      return { ...series.agreement, version: 1, updatedAt: null };
  }
};

/** The settings a workspace's reports get: its own sections over the series'. */
export const merged = (series: Settings, own: Own): Settings => ({
  ...series,
  ...own.publishing,
  series: own.series ? { name: own.series.name, issn: own.series.issn, byline: own.series.byline } : series.series,
  prices: own.prices ?? series.prices,
  identifiers: own.identifiers ?? series.identifiers,
  publication: own.registration?.publication ?? series.publication,
  publicationSavedAt: own.registration?.savedAt ?? series.publicationSavedAt,
  metadataModel: own.metadata ? own.metadata.model : series.metadataModel,
  ...(own.metadata ? { metadataEffort: own.metadata.effort } : {}),
  checks: own.checks?.checks ?? series.checks,
  checksVersion: own.checks?.version ?? series.checksVersion,
  agreement: own.agreement ?? series.agreement,
});

type Saved = Promise<null>;
const done: Saved = Promise.resolve(null);

/** What the Publishing page's sections save through on a workspace's page, in place of the series' mutations. */
export type Scope = {
  row: WorkspaceRow;
  own: Own;
  /** Whether its reports' PDFs go without the byline: its own rule, or the series'. */
  bylineOff: boolean;
  follow: (section: Section, follows: boolean) => void;
  update: (patch: { enabled?: boolean; humanReview?: boolean; series?: Partial<Settings["series"]>; prices?: Partial<Settings["prices"]>; identifiers?: Settings["identifiers"] }) => Saved;
  setByline: (off: boolean) => void;
  switchCheck: (args: { id: string; enabled: boolean }) => Saved;
  saveCheck: (args: { id?: string; name: string; question: string; fix: string; modelId: string; effort?: Effort; threshold: number; blocking: boolean; enabled: boolean }, model: MapModel) => Saved;
  removeCheck: (args: { id: string }) => Saved;
  setMetadataModel: (model: MapModel, effort: Effort | undefined) => Saved;
  setAgreement: (args: { text: string }) => Saved;
  saveIntake: (patch: Partial<Intake>) => Saved;
  savePublication: (input: { settings: Settings["publication"] }) => Saved;
};

/** A workspace's page, with the series' settings it starts its own from. */
export function useScope(row: WorkspaceRow, series: Settings | undefined, intake: Intake | undefined): Scope {
  const store = useMockStore();
  const own = store.workspaces[row._id]?.own ?? {};
  const t = useTranslations("settingsAdmin.workspacePublishing");
  const change = (patch: (own: Own) => Own): Saved => (setOwn(row._id, patch), done);
  const checks = (own: Own, next: Settings["checks"]) => ({ ...own, checks: { checks: next, version: (own.checks?.version ?? 0) + 1 } });
  return {
    row,
    own,
    bylineOff: own.series ? !!own.series.bylineOff : !!store.bylineOff,
    follow: (section, follows) => {
      if (!series || !intake) return;
      setOwn(row._id, (now) => {
        const { [section]: _left, ...rest } = now;
        return follows ? rest : { ...now, [section]: fromSeries(section, series, intake, !!store.bylineOff) };
      });
      toast.success(t(follows ? "followsNow" : "ownNow"));
    },
    update: ({ enabled, humanReview, series: part, prices, identifiers }) =>
      change((now) => ({
        ...now,
        ...((enabled !== undefined || humanReview !== undefined) && now.publishing && { publishing: { ...now.publishing, ...(enabled !== undefined && { enabled }), ...(humanReview !== undefined && { humanReview }) } }),
        ...(part && now.series && { series: { ...now.series, ...part } }),
        ...(prices && now.prices && { prices: { ...now.prices, ...prices } }),
        ...(identifiers && now.identifiers && { identifiers }),
      })),
    setByline: (off) => void change((now) => (now.series ? { ...now, series: { ...now.series, bylineOff: off } } : now)),
    switchCheck: ({ id, enabled }) => change((now) => (now.checks ? checks(now, now.checks.checks.map((check) => (check.id === id ? { ...check, enabled } : check))) : now)),
    saveCheck: ({ id, effort, ...rest }, model) =>
      change((now) => {
        if (!now.checks) return now;
        const was = now.checks.checks.find((check) => check.id === id);
        const check = { ...was, id: id ?? crypto.randomUUID(), ...rest, ...(effort && { effort }), model: summaryOf(model) };
        return checks(now, was ? now.checks.checks.map((kept) => (kept.id === id ? check : kept)) : [...now.checks.checks, check]);
      }),
    removeCheck: ({ id }) => change((now) => (now.checks ? checks(now, now.checks.checks.filter((check) => check.id !== id)) : now)),
    setMetadataModel: (model, effort) => change((now) => (now.metadata ? { ...now, metadata: { model: summaryOf(model), ...(effort && { effort }) } } : now)),
    setAgreement: ({ text }) => change((now) => (now.agreement ? { ...now, agreement: { version: now.agreement.version + 1, text, updatedAt: Date.now() } } : now)),
    saveIntake: (patch) => change((now) => (now.intake ? { ...now, intake: { ...now.intake, ...patch } } : now)),
    savePublication: ({ settings }) => change((now) => (now.registration ? { ...now, registration: { publication: settings, savedAt: Date.now() } } : now)),
  };
}

const ScopeContext = createContext<Scope | null>(null);
export const ScopeProvider = ScopeContext.Provider;
/** The workspace whose settings the page sets; null on the series' own page. */
export const useSettingsScope = () => useContext(ScopeContext);

/**
 * A section of the Publishing page. On a workspace's page its heading carries the choice between the series'
 * settings and its own; following the series, it shows the series' and takes no input.
 */
export function Scoped({ section, children }: { section: Section; children: ReactNode }) {
  const scope = useSettingsScope();
  const t = useTranslations("settingsAdmin.workspacePublishing");
  if (!scope) return children;
  const following = scope.own[section] === undefined;
  const control = (
    <Segmented
      label={t("whose", { section: t(`sections.${section}`) })}
      value={following ? "series" : "own"}
      onChange={(next) => scope.follow(section, next === "series")}
      options={[
        { id: "series" as const, label: t("series"), icon: Layers },
        { id: "own" as const, label: t("own"), icon: scope.row.kind === "organization" ? Building2 : UserRound },
      ]}
    />
  );
  return <ZoneScope.Provider value={{ control, following }}>{children}</ZoneScope.Provider>;
}
