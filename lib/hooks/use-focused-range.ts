import { defaultRangeExtractor, type Range } from "@tanstack/react-virtual";
import { useCallback } from "react";

/** Keep keyboard focus mounted even when the reader scrolls it out of view. */
export function useFocusedRange(focused: number, neighbors = 0) {
  return useCallback((range: Range) => {
    const indexes = defaultRangeExtractor(range);
    if (focused < 0) return indexes;
    const count = indexes.length;
    const first = Math.max(0, focused - neighbors);
    const last = Math.min(range.count - 1, focused + neighbors);
    for (let index = first; index <= last; index++) {
      if (!indexes.includes(index)) indexes.push(index);
    }
    return indexes.length === count ? indexes : indexes.sort((a, b) => a - b);
  }, [focused, neighbors]);
}
