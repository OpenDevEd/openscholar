"use client";

import { useRatedPapers } from "@/lib/research/reads";
import { FocusMode } from "@/components/ui/focus-mode";
import { downloadLibraryEssentialItem, downloadLibraryItem } from "@/lib/library/download-handlers";
import type { PaperResult } from "@/lib/types";

/** A reply opens one paper, with no list to step through. Show it with the person's rating already in place. */
export function PaperFocus({ work, open, onClose }: { work: PaperResult; open: boolean; onClose: () => void }) {
  const rated = useRatedPapers([work]);
  const paper = rated.papers[0];
  if (!paper || rated.loading) return null;
  return <FocusMode isOpen={open} onClose={onClose} papers={[paper]} onDownloadItem={downloadLibraryItem} onDownloadEssentialItem={downloadLibraryEssentialItem} />;
}
