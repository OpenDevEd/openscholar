"use client";
// MOCK (mock/doi-landing): what the build keeps in Convex, kept in this browser. Where a report's Crossref DOI may lead,
// as the series or a workspace's own settings allow it, and each report's official page and where its DOI leads, by
// report key: as it stands, as typed in its details, and as changes waiting for a reviewer. The build keeps the
// official page and the DOI's place in the report's details, so they go through checks, review and corrections with
// the rest.
import { useSyncExternalStore } from "react";

/** Where a report's DOI leads: its page here, its page with a notice that moves on to the official page, or the official page. */
export type Lead = "page" | "notice" | "official";
export const LEADS: Lead[] = ["page", "notice", "official"];
export type LeadSettings = { offered: Record<Lead, boolean> };
export const DEFAULT_LEADS: LeadSettings = { offered: { page: true, notice: false, official: false } };
/** A report's official page, where it has one, and where its DOI leads. */
export type ReportLead = { lead: Lead; url?: string };
type Store = { settings: Record<string, LeadSettings>; own: Record<string, boolean>; reports: Record<string, ReportLead>; drafts: Record<string, ReportLead>; pending: Record<string, ReportLead> };

const KEY = "mock-doi-lead";
const EMPTY: Store = { settings: {}, own: {}, reports: {}, drafts: {}, pending: {} };
let cache: { raw: string | null; value: Store } = { raw: null, value: EMPTY };
const listeners = new Set<() => void>();

function read(): Store {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw !== cache.raw) cache = { raw, value: raw ? { ...EMPTY, ...(JSON.parse(raw) as Store) } : EMPTY };
  return cache.value;
}
function write(change: (store: Store) => Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(change(read())));
  } catch {}
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => (listeners.delete(listener), window.removeEventListener("storage", listener));
};
const useStore = () => useSyncExternalStore(subscribe, read, () => EMPTY);

const settingsAt = (store: Store, at: string) => store.settings[at] ?? DEFAULT_LEADS;

/** The settings on a settings page: the series' (no workspace) or a workspace's own. */
export function useLeadSettings(workspace?: string) {
  const store = useStore();
  const at = workspace ?? "series";
  return [settingsAt(store, at), (next: LeadSettings) => write((s) => ({ ...s, settings: { ...s.settings, [at]: next } }))] as const;
}

/** Whether a workspace's "Where the DOI leads" is its own, and the switch: made own the first time, it starts as a copy of the series'. */
export function useLeadOwn(workspace?: string) {
  const store = useStore();
  const own = !workspace || store.own[workspace] === true;
  const set = (next: boolean) =>
    workspace &&
    write((s) => ({ ...s, own: { ...s.own, [workspace]: next }, settings: next && !s.settings[workspace] ? { ...s.settings, [workspace]: settingsAt(s, "series") } : s.settings }));
  return [own, set] as const;
}

/** The settings a report is signed under: its workspace's own where it has them, else the series'. */
export function useLeadsFor(workspace?: string) {
  const store = useStore();
  return settingsAt(store, workspace && store.own[workspace] ? workspace : "series");
}

const NONE: ReportLead = { lead: "page" };
/** A report's official page and where its DOI leads, as they stand: its page until its details say otherwise. */
export function useReportLead(key: string | undefined, /** For a report with none yet. */ fallback: ReportLead = NONE): ReportLead {
  const store = useStore();
  return (key && store.reports[key]) || fallback;
}
/** Changes to them waiting for a reviewer, if any. */
export function usePendingLead(key: string | undefined): ReportLead | null {
  const store = useStore();
  return (key && store.pending[key]) || null;
}
/** As the details form shows them: typed, else waiting, else as they stand. */
export function useLeadDraft(key: string) {
  const store = useStore();
  return store.drafts[key] ?? store.pending[key] ?? store.reports[key] ?? NONE;
}
const without = (record: Record<string, ReportLead>, key: string) => Object.fromEntries(Object.entries(record).filter(([at]) => at !== key));
export const setLeadDraft = (key: string, lead: ReportLead) => write((s) => ({ ...s, drafts: { ...s.drafts, [key]: lead } }));
export const dropLeadDraft = (key: string) => write((s) => ({ ...s, drafts: without(s.drafts, key) }));
/** The details are sent: what was typed stands at once, or waits for a reviewer. */
export const sendLeadDraft = (key: string, lead: ReportLead, waits: boolean) =>
  write((s) => ({ ...s, drafts: without(s.drafts, key), ...(waits ? { pending: { ...s.pending, [key]: lead } } : { reports: { ...s.reports, [key]: lead }, pending: without(s.pending, key) }) }));
/** A reviewer's word on changes waiting: approved, they stand and Crossref is sent the new address. */
export const decidePendingLead = (key: string, approve: boolean) =>
  write((s) => (s.pending[key] ? { ...s, pending: without(s.pending, key), ...(approve && { reports: { ...s.reports, [key]: s.pending[key] } }) } : s));

export const offeredOf = (settings: LeadSettings) => LEADS.filter((lead) => settings.offered[lead]);
export const needsUrl = (lead: Lead) => lead !== "page";

/** What is wrong with an official page's address as typed. */
export function urlProblem(typed: string | undefined): "missing" | "invalid" | "ours" | null {
  const text = typed?.trim() ?? "";
  if (!text) return "missing";
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return "invalid";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "invalid";
  if (!url.hostname.includes(".")) return "invalid";
  // A DOI leading to a DOI, or back to Openscholar, goes round in a circle.
  if (/(^|\.)doi\.org$/i.test(url.hostname) || /(^|\.)openscholar\.ai$/i.test(url.hostname) || url.hostname === window.location.hostname) return "ours";
  return null;
}

// The build sends Crossref, for each choice: the report's page, the report's page marked `?via=doi` (only a visit from
// the DOI carries the mark, so only it counts down to the official page), or the official page.
/** An address as it is read: its host and path, without the scheme or a closing slash. */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
/** How long the notice waits before moving on, in seconds. */
export const NOTICE_SECONDS = 5;
