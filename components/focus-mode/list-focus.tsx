"use client";

import { useMemo } from "react";
import { FocusMode } from "@/components/ui/focus-mode";
import { downloadLibraryEssentialItem, downloadLibraryItem } from "@/lib/library/download-handlers";
import { useRatedPapers } from "@/lib/research/reads";
import { closeListFocus, useFocusOrder, usePaperFocus } from "@/lib/store/focus";
import type { PaperResult } from "@/lib/types";
import { paperIdOf } from "@/lib/papers/paper-ref";

/** A paper as a job keeps it: what it stored when it took the paper on, whether or not OpenAlex has a record of it. */
export type StoredPaper = {
  /** The paper's key (lib/papers/paper-ref.ts). */
  paper: string;
  /** An uploaded PDF's address, which opens it. */
  fileUrl?: string;
  title: string;
  abstract?: string;
  doi?: string;
  publicationYear?: number;
  citedByCount?: number;
  authors?: string[];
  authorsUnparsed?: string;
  workType?: string;
  venue?: string;
  isOpenAccess?: boolean;
  oaStatus?: string;
  oaUrl?: string;
  pdfUrl?: string;
};

/** A stored paper as focus mode reads one, so a paper from Zotero or an upload opens the same way as one from OpenAlex. */
function storedPaperResult(paper: StoredPaper): PaperResult {
  const access = {
    ...(paper.isOpenAccess !== undefined ? { is_oa: paper.isOpenAccess } : {}),
    ...(paper.oaStatus ? { oa_status: paper.oaStatus as NonNullable<PaperResult["open_access"]>["oa_status"] } : {}),
    ...(paper.oaUrl ? { oa_url: paper.oaUrl } : {}),
  };
  return {
    // An OpenAlex paper's address, so rating, saving and its OpenAlex page all key on it; a paper from elsewhere goes by its key.
    id: paperIdOf(paper.paper),
    title: paper.title,
    abstract: paper.abstract,
    doi: paper.doi,
    publication_year: paper.publicationYear,
    cited_by_count: paper.citedByCount,
    type: paper.workType as PaperResult["type"],
    authorships: paper.authors?.map((name) => ({ author: { id: "", display_name: name } })),
    authors_unparsed: paper.authorsUnparsed,
    primary_location:
      paper.venue || paper.pdfUrl || paper.fileUrl
        ? { ...(paper.venue ? { source: { id: "", display_name: paper.venue } } : {}), ...(paper.pdfUrl || paper.fileUrl ? { pdf_url: paper.pdfUrl ?? paper.fileUrl } : {}) }
        : undefined,
    open_access: Object.keys(access).length ? access : undefined,
  };
}

/**
 * Focus mode over the papers a page lists: its arrows step through that list, in that order.
 * The order is held from the moment it opens, so a list that reorders as a job's results
 * arrive never swaps the paper being read; each paper still shows its newest data.
 */
export function ListFocus({ papers }: { papers: StoredPaper[] }) {
  const open = usePaperFocus((state) => state.open);
  const read = useMemo(() => papers.map(storedPaperResult), [papers]);
  // Watched while the page shows, so a paper's rating is known when it opens.
  useRatedPapers(read);
  const shown = useFocusOrder(open, read) ?? read;
  return <FocusMode isOpen={open} onClose={closeListFocus} papers={shown} onDownloadItem={downloadLibraryItem} onDownloadEssentialItem={downloadLibraryEssentialItem} />;
}
