import type { ReactNode } from "react";
import { SearchFrame } from "@/components/search-frame";

/** The home page and the results pages share one frame, so the filter sidebar stays on screen from one to the other. */
export default function SearchLayout({ children }: { children: ReactNode }) {
  return <SearchFrame>{children}</SearchFrame>;
}
