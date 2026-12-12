import { useSyncExternalStore } from "react";
import { CONSENT_UPDATED_EVENT, readConsent } from "@/lib/consent-cookie";

function subscribeToConsent(onChange: () => void) {
  window.addEventListener(CONSENT_UPDATED_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_UPDATED_EVENT, onChange);
}

/** Whether someone has accepted analytics, here or on openscholar.ai. */
export function useAnalyticsConsent(): boolean {
  return useSyncExternalStore(subscribeToConsent, () => readConsent()?.choice === "granted", () => false);
}

const holds = new Set<symbol>();
const holdListeners = new Set<() => void>();

function holdsChanged() {
  for (const listener of holdListeners) listener();
}

function subscribeToHolds(onChange: () => void) {
  holdListeners.add(onChange);
  return () => void holdListeners.delete(onChange);
}

/**
 * Keeps the cookie card back while something at the foot of the window has to be seen first, and returns what lets it
 * come. The DOI banner counts down to another site there: the card covered it, and a first visit was taken on without
 * seeing where, or its Stay. Nothing is counted before an answer (`opt_out_capturing_by_default`), so the wait costs
 * nothing.
 */
export function holdCookieCard() {
  const hold = Symbol("cookie card hold");
  holds.add(hold);
  holdsChanged();
  return () => {
    holds.delete(hold);
    holdsChanged();
  };
}

/** Whether the cookie card waits for something else at the foot of the window. */
export function useCookieCardHeld(): boolean {
  return useSyncExternalStore(subscribeToHolds, () => holds.size > 0, () => false);
}
