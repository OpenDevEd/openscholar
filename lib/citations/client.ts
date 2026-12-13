import type { CitationData, CitationStyle } from "./formats";
import { formatCitation } from "./formatter";

export function citationRequest(data: CitationData, locale: string, style: CitationStyle) {
  return ["citation-style", data, locale, style] as const;
}

export function loadCitation([, data, locale, style]: ReturnType<typeof citationRequest>) {
  return formatCitation(data, locale, style);
}

export const citationOptions = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  revalidateIfStale: false,
};
