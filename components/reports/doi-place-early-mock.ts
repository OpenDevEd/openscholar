// MOCK (mock/doi-place-early): where the DOI leads, picked on the agreement step before a report exists, kept in this
// browser until its details step takes it as its first value. The build keeps it on the report when it is signed.
import { useSyncExternalStore } from "react";
import type { Landing } from "@/lib/reports/report";

const KEY = "mock-doi-place-early";
const listeners = new Set<() => void>();
const read = (): Landing | undefined => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Landing) : undefined;
  } catch {
    return undefined;
  }
};
let cached = typeof window === "undefined" ? undefined : read();
export function setEarlyPick(next: Landing | undefined) {
  cached = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {}
  for (const listener of listeners) listener();
}
export const useEarlyPick = () =>
  useSyncExternalStore(
    (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    () => cached,
    () => undefined,
  );
