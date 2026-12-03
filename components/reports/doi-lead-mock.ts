"use client";
// MOCK (mock/doi-landing): what the build keeps in Convex, kept in this browser. Where a report's Crossref DOI leads,
// as the series or a workspace's own settings offer it (each choice on or off, with what it adds to the price), and
// what each report was given, by report key.
import { useSyncExternalStore } from "react";

/** Where a report's DOI leads: its page here, its page with a notice that moves on to the official page, or the official page. */
export type Lead = "page" | "notice" | "official";
export const LEADS: Lead[] = ["page", "notice", "official"];
export type LeadSettings = { offered: Record<Lead, boolean>; prices: Record<Lead, number> };
export const DEFAULT_LEADS: LeadSettings = { offered: { page: true, notice: false, official: false }, prices: { page: 0, notice: 0, official: 0 } };
/** A report's choice: where its DOI leads, the official page it leads on to, what was paid for it, and the workspace whose settings it was signed under. */
export type ReportLead = { lead: Lead; url?: string; paid: number; workspace?: string };
type Store = { settings: Record<string, LeadSettings>; own: Record<string, boolean>; reports: Record<string, ReportLead> };

const KEY = "mock-doi-lead";
const EMPTY: Store = { settings: {}, own: {}, reports: {} };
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

/** What a report was given; a report signed before any choice leads to its page. */
export function useReportLead(key: string | undefined): ReportLead {
  const store = useStore();
  return (key && store.reports[key]) || { lead: "page", paid: 0 };
}
export const setReportLead = (key: string, lead: ReportLead) => write((s) => ({ ...s, reports: { ...s.reports, [key]: lead } }));

export const offeredOf = (settings: LeadSettings) => LEADS.filter((lead) => settings.offered[lead]);
/** The least a report signed under these settings pays for where its DOI leads: what every report gets. */
export const leastLead = (settings: LeadSettings) => Math.min(...offeredOf(settings).map((lead) => settings.prices[lead]));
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

/** The address a report's page has here: the one Crossref is sent for the first two choices. */
export const pageAddress = (key: string) => `${process.env.NEXT_PUBLIC_APP_URL ?? window.location.origin}/papers/${key}`;
/** The address Crossref is sent for a report: its page, its page marked as reached by the DOI (which shows the notice), or the official page. */
export const crossrefAddress = (key: string, chosen: ReportLead) => (chosen.lead === "official" && chosen.url ? chosen.url : chosen.lead === "notice" ? `${pageAddress(key)}?via=doi` : pageAddress(key));
/** An address as it is read: its host and path, without the scheme or a closing slash. */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
/** How long the notice waits before moving on, in seconds. */
export const NOTICE_SECONDS = 5;
