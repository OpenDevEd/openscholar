"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Whether this screen can't hover, so what opens on hover has to open on a tap. */
export const useNoHover = () => useMediaQuery("(hover: none)");

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

// Mobile detection hook using standard breakpoint
export function useIsMobile(): boolean {
  return useMediaQuery("(max-width: 767px)");
}

export function useIsTablet(): boolean {
  return useMediaQuery("(max-width: 1023px)");
}

/** The view a list shows: the one picked, or on a phone or tablet the one that fits it. View switches hide at the same width. */
export function usePhoneView<T extends string>(picked: T, phone: T): T {
  return useIsTablet() ? phone : picked;
}
