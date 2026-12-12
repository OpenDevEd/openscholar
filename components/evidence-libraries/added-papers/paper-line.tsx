"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link2 } from "@/components/icons";
import { OpenAlexIcon } from "@/components/icons/openalex-icon";
import { TooltipHint } from "@/components/ui/tooltip";
import { paperHref } from "@/lib/evidence-libraries/added-papers";
import { cn } from "@/lib/utils";

/** A link that reads as one: underlined on hover and when focused. */
export const LINK = "underline-offset-2 decoration-foreground/40 outline-none hover:underline focus-visible:underline";

type ShownPaper = { title: string; authors: string; year: number | null; openalexId: string | null; doi: string | null };

/** A paper on one line and its authors under it, with where it was found as its icon. Every list of added papers uses it. */
export function PaperLine({ paper, trailing, muted, newTab, under }: {
  paper: ShownPaper;
  trailing?: ReactNode;
  muted?: boolean;
  /** Opens the paper's page in a new tab, as from a dialog, which the page would otherwise replace. */
  newTab?: boolean;
  /** In place of the authors and year, such as a reviewer's reason for returning it. */
  under?: ReactNode;
}) {
  const t = useTranslations("addedPapers");
  return (
    <div className={cn("flex h-14 items-center gap-3 px-3", muted && "opacity-60")}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted" aria-hidden>
        {paper.openalexId ? <OpenAlexIcon className="size-4" /> : <Link2 className="size-4 text-muted-foreground" />}
      </span>
      <div className="min-w-0 flex-1">
        <TooltipHint label={paper.title} onlyWhenClipped>
          <a href={paperHref(paper)} {...(newTab || !paper.openalexId ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={cn("block truncate text-sm font-medium", LINK)}>
            {paper.title}
          </a>
        </TooltipHint>
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {under ?? (
            <>
              <span className="min-w-0 truncate">{paper.authors || t("noAuthors")}</span>
              {paper.year ? <span className="shrink-0 tabular-nums">{paper.year}</span> : null}
            </>
          )}
        </div>
      </div>
      {trailing}
    </div>
  );
}
