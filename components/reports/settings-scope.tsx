"use client";

// MOCK: a workspace's own publishing settings, kept in this browser. Built, each settings mutation takes the
// workspace, `reports.settings.admin` answers its settings over the series', and a report keeps at signing the
// accounts, namespace, agreement and byline rule it was signed under.

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { Building2, Layers, UserRound } from "@/components/icons";
import { Segmented, ZoneScope } from "@/components/settings/parts";
import type { MapModel } from "@/components/settings/model-map";
import type { WorkspaceRow } from "@/components/settings/workspace-directory";
import type { Effort } from "@/lib/ai/core/call-options";
import { useCurrentWorkspace } from "@/components/workspaces/parts";

/** The check that looks for the byline in a report's PDF, skipped where the byline isn't asked for. */
const BYLINE_CHECK = "byline";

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
  /** Its DOIs' namespace and how they're numbered under it: by the report's key, or by the namespace's next number. */
  series?: Settings["series"] & { bylineOff?: boolean; publisher?: string; namespace?: string; numbering?: Numbering };
  registration?: { publication: Settings["publication"]; savedAt: number };
  identifiers?: Settings["identifiers"];
  metadata?: { model: Settings["metadataModel"]; effort?: Effort };
  checks?: { checks: Settings["checks"]; version: number };
  agreement?: Settings["agreement"];
  /** Sections whose own settings are kept but not used: the workspace follows the series in them for now. */
  following?: Section[];
};
/** How the DOIs under a namespace end: with the report's key (`.r100015`), or the namespace's next number (`.0148`). */
export type Numbering = "key" | "numbered";
type Store = { /** The series' own "Require the byline", publisher and numbering, which aren't saved anywhere yet. */ bylineOff?: boolean; publisher?: string; numbering?: Numbering; workspaces: Record<string, { row: WorkspaceRow; own: Own }> };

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

/** A workspace's own settings in use: those of the sections it doesn't follow the series in. */
export const activeOf = (own: Own | undefined): Own => {
  if (!own) return {};
  const { following = [], ...kept } = own;
  return Object.fromEntries(Object.entries(kept).filter(([section]) => !following.includes(section as Section))) as Own;
};
/** The sections a workspace sets for itself now. */
export const ownSections = (own: Own | undefined) => SECTIONS.filter((section) => activeOf(own)[section] !== undefined);

/** Remembers the row a workspace is opened from, so its page can name it. */
export const keepRow = (row: WorkspaceRow) => write((store) => ({ ...store, workspaces: { ...store.workspaces, [row._id]: { row, own: store.workspaces[row._id]?.own ?? {} } } }));
export const setSeriesByline = (off: boolean) => write((store) => ({ ...store, bylineOff: off }));
export const setSeriesPublisher = (publisher: string) => write((store) => ({ ...store, publisher }));
export const setSeriesNumbering = (numbering: Numbering) => write((store) => ({ ...store, numbering }));
/** Who publishes the series' reports, as every registry, citation and added byline page names it. */
export const PUBLISHER = "Openscholar";
const setOwn = (id: string, change: (own: Own) => Own) => write((store) => {
  const kept = store.workspaces[id];
  return kept ? { ...store, workspaces: { ...store.workspaces, [id]: { ...kept, own: change(kept.own) } } } : store;
});
/** Every section back on the series' settings, with the workspace's own kept for when it switches back. */
export const followAll = (id: string) => setOwn(id, (own) => ({ ...own, following: SECTIONS.filter((section) => own[section] !== undefined) }));

// MOCK: what Crossref had under 10.53832 on 2026-11-30. Built, the first report under a namespace reads Crossref for
// its highest number and goes on from there at the same width, and every reservation checks the number is still free.
const IN_CROSSREF: Record<string, { count: number; highest: string }> = {
  edtechhub: { count: 334, highest: "1251" },
  opendeved: { count: 133, highest: "1209" },
  "evidence-fund": { count: 126, highest: "0147" },
  unlockingdata: { count: 35, highest: "1059" },
  ekitabu: { count: 24, highest: "1032" },
};
/** How many DOIs a namespace has in Crossref, and the number its next report gets, as wide as its highest. */
export const numberingOf = (namespace: string) => {
  const held = IN_CROSSREF[namespace];
  return held ? { count: held.count, next: String(Number(held.highest) + 1).padStart(held.highest.length, "0") } : { count: 0, next: "1" };
};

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

/** The namespace from a workspace's Series section over the accounts' settings, which name the series'. */
const withNamespace = (publication: Settings["publication"], namespace: string | undefined): Settings["publication"] =>
  namespace ? { ...publication, crossref: { ...publication.crossref, suffixNamespace: namespace } } : publication;

/** What a DOI namespace may be: lowercase, starting and ending with a letter or digit. */
export const NAMESPACE = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

/** The settings a workspace's reports get: its own sections over the series'. */
export const merged = (series: Settings, own: Own): Settings => ({
  ...series,
  ...own.publishing,
  series: own.series ? { name: own.series.name, issn: own.series.issn, byline: own.series.byline } : series.series,
  prices: own.prices ?? series.prices,
  identifiers: own.identifiers ?? series.identifiers,
  publication: withNamespace(own.registration?.publication ?? series.publication, own.series?.namespace),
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
  /** Who publishes its reports, from its Series section or the series'. */
  publisher: string;
  setPublisher: (publisher: string) => Saved;
  setNamespace: (namespace: string) => Saved;
  /** How its DOIs are numbered, from its Series section or the series'. */
  numbering: Numbering;
  setNumbering: (numbering: Numbering) => void;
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
  const own = activeOf(store.workspaces[row._id]?.own);
  const change = (patch: (own: Own) => Own): Saved => (setOwn(row._id, patch), done);
  const checks = (own: Own, next: Settings["checks"]) => ({ ...own, checks: { checks: next, version: (own.checks?.version ?? 0) + 1 } });
  return {
    row,
    own,
    bylineOff: own.series ? !!own.series.bylineOff : !!store.bylineOff,
    publisher: (own.series ? own.series.publisher : store.publisher) || PUBLISHER,
    setPublisher: (publisher) => change((now) => (now.series ? { ...now, series: { ...now.series, publisher } } : now)),
    numbering: (own.series ? own.series.numbering : store.numbering) ?? "key",
    setNumbering: (numbering) => void change((now) => (now.series ? { ...now, series: { ...now.series, numbering } } : now)),
    setNamespace: (namespace) => change((now) => (now.series ? { ...now, series: { ...now.series, namespace } } : now)),
    // Like a credentials tab: following the series keeps the workspace's own settings, and switching back brings
    // them back as they were. Only the first switch to its own starts them, as a copy of the series'.
    follow: (section, follows) => {
      if (!series || !intake) return;
      setOwn(row._id, (now) => {
        const following = (now.following ?? []).filter((one) => one !== section);
        if (follows) return { ...now, following: [...following, section] };
        if (now[section] !== undefined) return { ...now, following };
        const started = fromSeries(section, series, intake, !!store.bylineOff);
        return { ...now, following, [section]: section === "series" ? { ...(started as Own["series"]), publisher: store.publisher || PUBLISHER, namespace: series.publication.crossref.suffixNamespace, numbering: store.numbering ?? "key" } : started };
      });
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

/** MOCK: the saved agreement with the blanks a new version gets for the series and its publisher. */
export const blanked = (text: string) => text.replace("single work (Openscholar Reports)", "single work ([series])").replace("in the series Openscholar Reports", "in the series [series], published by [publisher],");

type ForAuthors = FunctionReturnType<typeof api.reports.settings.forAuthors>;
/** What the Publish page and the rail read of the workspace they are in: its own settings, its byline rule and publisher. */
export type Here = { own: Own; bylineOff: boolean; publisher: string };

/** MOCK: the workspace the page is in, found among those given settings by its name and kind; built, by its ID. */
export function useHere(): Here {
  const store = useMockStore();
  const current = useCurrentWorkspace();
  const kept = current ? Object.values(store.workspaces).find(({ row }) => row.name === current.name && (row.kind === "organization") === (current.kind === "organization")) : undefined;
  const own = activeOf(kept?.own);
  return { own, bylineOff: own.series ? !!own.series.bylineOff : !!store.bylineOff, publisher: (own.series ? own.series.publisher : store.publisher) || PUBLISHER };
}

/** The Publish page's settings for the workspace it is in: its own sections over the series'. */
export const authorsOf = (basics: ForAuthors | undefined, { own, bylineOff, publisher }: Here): ForAuthors | undefined =>
  basics && {
    ...basics,
    ...(own.publishing && { open: own.publishing.enabled, humanReview: own.publishing.humanReview }),
    // A series with no name is named by its publisher wherever the page names it.
    series: own.series ? { name: own.series.name || publisher, issn: own.series.issn, byline: own.series.byline } : basics.series,
    prices: own.prices ?? basics.prices,
    identifiers: own.identifiers ?? basics.identifiers,
    // The series' version is kept: signing checks it against the series' until the build keeps each workspace's.
    agreement: { version: basics.agreement.version, text: blanked(own.agreement ? own.agreement.text : basics.agreement.text) },
    intake: own.intake ?? basics.intake,
    checks: (own.checks ? own.checks.checks.filter((check) => check.enabled).map(({ id, name, blocking, builtIn }) => ({ id, name, blocking, ...(builtIn && { builtIn }) })) : basics.checks).filter((check) => !(bylineOff && check.id === BYLINE_CHECK)),
  };
