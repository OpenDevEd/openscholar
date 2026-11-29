"use client";

import type { ReactNode } from "react";
import { usePreloadedQuery, type Preloaded } from "convex/react";
import { useTranslations } from "next-intl";
import { PageWrapper } from "@/components/PageWrapper";
import { ExtractionIcon } from "@/components/icons";
import { ListLoading } from "@/components/evidence-libraries/list-controls";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import type { api } from "@/convex/_generated/api";
import { SetupView } from "./setup-view";

/** The new extraction's page around its form, the same while the server reads the plan's limits and once it has. */
function NewExtractionFrame({ children }: { children: ReactNode }) {
  const t = useTranslations("extraction");
  const tc = useTranslations("common");
  return (
    <PageWrapper>
      {/* Its footer sticks to the bottom of the screen, so the card lets it out of its clip. */}
      <LibraryPageShell icon={ExtractionIcon} title={t("newJobTitle")} backHref="/extraction" backLabel={tc("cancel")} allowOverflow>
        <div className="p-4 sm:p-6">{children}</div>
      </LibraryPageShell>
    </PageWrapper>
  );
}

/** The page the moment it is opened: a link to it shows this at once, while the server reads the plan's limits. */
export function NewExtractionLoading() {
  const tc = useTranslations("common");
  return (
    <NewExtractionFrame>
      <ListLoading label={tc("loading")} />
    </NewExtractionFrame>
  );
}

export function NewExtraction({ preloadedLimits }: { preloadedLimits: Preloaded<typeof api.billing.accounts.myLimits> }) {
  // A plan that sets no limit takes any number of papers.
  const paperLimit = usePreloadedQuery(preloadedLimits)?.request_papers ?? Infinity;
  return (
    <NewExtractionFrame>
      <SetupView paperLimit={paperLimit} />
    </NewExtractionFrame>
  );
}
