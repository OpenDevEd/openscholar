"use client";

// MOCK (mock/report-daily-hours): New reports' settings are kept in this browser over what Convex saved, so trying
// daily hours and a meeting link never changes shared dev. Settings and the Publish page both read them from here.

import { useSyncExternalStore } from "react";
import type { Intake } from "@/lib/reports/intake";

const KEY = "mock.reports.intake";
const listeners = new Set<() => void>();
const read = () => {
  try {
    return localStorage.getItem(KEY) ?? "{}";
  } catch {
    return "{}";
  }
};
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export type IntakePatch = Partial<Omit<Intake, "openedAt">>;

/** What Convex saved, with this browser's changes over it, and the way to change it. */
export function useMockIntake<T extends Intake | undefined>(saved: T): [T, (patch: IntakePatch) => void] {
  const raw = useSyncExternalStore(subscribe, read, () => "{}");
  const local = JSON.parse(raw) as IntakePatch;
  const set = (patch: IntakePatch) => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...local, ...patch }));
    } catch {}
    listeners.forEach((listener) => listener());
  };
  return [(saved ? { ...saved, ...local } : saved) as T, set];
}
