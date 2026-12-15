"use client";

import { useFormatter } from "next-intl";
import Link from "@/components/workspace-link";
import { Quote } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ownIdOf, paperPath } from "@/lib/papers/page-address";
import type { SimilarPaper } from "@/lib/papers/paper-lists";

/** Papers as a list of titles, each with its year and citations: the focus mode sheet's similar papers and a paper page's lists. */
export function PaperRows({ papers, onNavigate, className }: { papers: SimilarPaper[]; onNavigate?: () => void; className?: string }) {
  const format = useFormatter();
  return (
    <ol className={cn("divide-y divide-border-subtle", className)}>
      {papers.map((paper) => {
        const href = paperPath(ownIdOf(paper), paper.title);
        return (
          <li key={paper.id} className="flex items-baseline justify-between gap-4 py-2 text-sm">
            <Link href={href} onNavigate={onNavigate} className="min-w-0 hover:underline">{paper.title}</Link>
            <span className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-muted-foreground">
              {paper.year ? <span>{paper.year}</span> : null}
              <span className="flex items-center gap-1"><Quote aria-hidden className="size-3" />{format.number(paper.citations)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
