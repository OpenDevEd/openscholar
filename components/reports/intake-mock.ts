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
const HOUR = 3_600_000;
const MEETING = { url: "https://us02web.zoom.us/j/81234567890", name: "Publithon drop-in" };
/**
 * Ready-made settings to look at, by `?mockIntake=` in the address: the Publithon as planned, open right now, or
 * waiting for today's hours. The Publithon is also where a browser with nothing kept starts.
 */
function preset(name: string | null): IntakePatch | null {
  const now = Date.now();
  const today = Math.floor(now / (24 * HOUR)) * 24 * HOUR;
  const hour = new Date(now).getUTCHours();
  const dates = { mode: "dates" as const, timezone: "UTC", opensAt: today, closesAt: today + 5 * 24 * HOUR - 60_000, meeting: MEETING };
  if (name === "live") return { ...dates, hours: { from: hour * 60, to: Math.min(hour * 60 + 120, 23 * 60 + 59), days: [0, 1, 2, 3, 4, 5, 6] } };
  if (name === "between") return { ...dates, hours: { from: Math.min(hour + 1, 23) * 60, to: Math.min(hour + 1, 23) * 60 + 30, days: [0, 1, 2, 3, 4, 5, 6] } };
  if (name === "publithon") return { mode: "dates", timezone: "UTC", opensAt: Date.UTC(2026, 10, 30), closesAt: Date.UTC(2026, 11, 4, 23, 59), hours: { from: 12 * 60, to: 13 * 60, days: [1, 2, 3, 4, 5] }, meeting: MEETING };
  return null;
}
function applyPreset() {
  try {
    const asked = preset(new URLSearchParams(window.location.search).get("mockIntake"));
    const patch = asked ?? (localStorage.getItem(KEY) === null ? preset("publithon") : null);
    if (patch) localStorage.setItem(KEY, JSON.stringify(patch));
  } catch {}
}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    applyPreset();
    queueMicrotask(listener);
  }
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
