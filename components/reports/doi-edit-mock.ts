"use client";
// MOCK (mock/own-doi): what the build keeps in Convex, kept in this browser. `doiEdit` on the series and on a
// workspace's own Series section, and the DOI an author typed over the reserved one, by report key.
import { useSyncExternalStore } from "react";

/** What an author may change of the DOI their report is given: nothing, the part after the namespace, or all after the prefix. */
export type DoiEdit = "none" | "number" | "suffix";
type Store = { edit: Record<string, DoiEdit>; chosen: Record<string, { doi: string; reserved: string }> };

const KEY = "mock-own-doi";
const EMPTY: Store = { edit: {}, chosen: {} };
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

/** The setting on a settings page: the series' (no workspace) or a workspace's own. */
export function useDoiEdit(workspace?: string) {
  const store = useStore();
  const at = workspace ?? "series";
  return [store.edit[at] ?? "none", (edit: DoiEdit) => write((s) => ({ ...s, edit: { ...s.edit, [at]: edit } }))] as const;
}
/** The setting a report is signed under: its workspace's own where it has one, else the series'. */
export const useEditFor = (workspace?: string) => {
  const store = useStore();
  return (workspace && store.edit[workspace]) || store.edit.series || "none";
};

/** The DOI an author chose for a report, over the one reserved for it. */
export function useChosen(key: string | undefined) {
  const store = useStore();
  return key ? store.chosen[key] : undefined;
}
export const choose = (key: string, doi: string, reserved: string) => write((s) => ({ ...s, chosen: { ...s.chosen, [key]: { doi, reserved } } }));
export const unchoose = (key: string) => write((s) => ({ ...s, chosen: Object.fromEntries(Object.entries(s.chosen).filter(([at]) => at !== key)) }));

/** A report as the build will keep it: its DOI the chosen one, and its byline printing it. */
export function withChosen<R extends { doi: string; byline: string }>(report: R, chosen: { doi: string } | undefined): R {
  if (!chosen || !report.doi) return report;
  return { ...report, doi: chosen.doi, byline: report.byline.split(report.doi).join(chosen.doi) };
}

/** What doi.org says of a DOI: registered (and where it opens), free, or couldn't say. Called from the browser here; the build asks from the server (references.ts `registered`). */
export async function onDoiOrg(doi: string): Promise<{ registered: true; url: string | null } | { registered: false } | null> {
  try {
    const response = await fetch(`https://doi.org/api/handles/${encodeURI(doi)}?type=URL`, { signal: AbortSignal.timeout(10_000) });
    const body = (await response.json()) as { responseCode?: number; values?: Array<{ data?: { value?: string } }> };
    if (body.responseCode === 100) return { registered: false };
    if (body.responseCode === 1) return { registered: true, url: body.values?.[0]?.data?.value ?? null };
  } catch {}
  return null;
}

/** What may follow a DOI's prefix, as Crossref advises; the part after the namespace is letters and digits. */
export const SUFFIX = /^[a-z0-9\-._;()/:]+$/i;
export const NUMBER = /^[a-z0-9]+$/i;
