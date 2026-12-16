"use client";

import { useMemo, useState } from "react";
import { create } from "zustand";
import type { PaperResult } from "@/lib/types";

interface PaperFocus {
  open: boolean;
  index: number;
  // The AI overview can cite papers outside the page of results.
  cited: PaperResult[] | null;
}

// Moving between papers leaves saved view and screening preferences alone.
export const usePaperFocus = create<PaperFocus>(() => ({ open: false, index: 0, cited: null }));

/** What had the keyboard when focus mode opened. */
export const focusOpener: { element: HTMLElement | null } = { element: null };

export function openListFocus(index: number, cited: PaperResult[] | null = null) {
  if (!usePaperFocus.getState().open) {
    focusOpener.element = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  usePaperFocus.setState({ open: true, index, cited });
}

export function closeListFocus() {
  // Keep the index while the current paper slides out.
  usePaperFocus.setState({ open: false, cited: null });
}

export function setFocusIndex(index: number | ((previous: number) => number)) {
  usePaperFocus.setState((state) => ({ index: typeof index === "function" ? index(state.index) : index }));
}

/** Keep the order in which a changing list opened, with each paper's latest details.
 * A rating change can remove the paper being read. Keep it through the slide out, too. */
export function useFocusOrder(open: boolean, papers: PaperResult[] | null) {
  const [held, setHeld] = useState<{ open: boolean; papers: PaperResult[] | null }>({ open: false, papers: null });
  if (held.open !== open) setHeld({ open, papers: open ? papers : held.papers });

  const order = held.papers;
  return useMemo(() => {
    if (!open || !order || !papers || order === papers) return order;
    const latest = new Map(papers.map((paper) => [paper.id, paper]));
    return order.map((paper) => latest.get(paper.id) ?? paper);
  }, [open, order, papers]);
}
