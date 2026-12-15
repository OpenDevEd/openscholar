"use client";

import useSWR from "swr";
import { APA, commonStyle, type CitationStyle } from "./formats";
import { loadCitationStyles } from "./styles";
import { create } from "zustand";
import { persist } from "zustand/middleware";

const usePreference = create<{ id: string; setId: (id: string) => void }>()(
  persist((set) => ({ id: APA.id, setId: (id) => set({ id }) }), {
    name: "citation-style",
  }),
);

function savedStyle(id: string, catalog: readonly CitationStyle[]) {
  return catalog.find((style) => style.id === id) ?? APA;
}

// Event handlers read the preference without subscribing every paper card or list.
export async function preferredCitationStyle(): Promise<CitationStyle> {
  const { id } = usePreference.getState();
  return commonStyle(id) ?? savedStyle(id, await loadCitationStyles());
}

/** Store the ID only so saved preferences use the current catalog and asset hashes. */
export function useCitationStyle() {
  const { id, setId } = usePreference();
  const common = commonStyle(id);
  const { data, error, mutate } = useSWR(
    common ? null : "citation-styles",
    loadCitationStyles,
    { revalidateOnFocus: false, revalidateIfStale: false },
  );
  const style: CitationStyle | undefined = common ?? (data ? savedStyle(id, data) : undefined);
  return {
    style,
    setStyle: (next: CitationStyle) => setId(next.id),
    error,
    retry: () => {
      void mutate();
    },
  };
}
