"use client";

import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { useTranslations } from "next-intl";
import { SearchInitializer } from "@/lib/search/initializer";
import { ResearchLoading, useResearchStatus } from "@/lib/research/provider";
import { QuestionStage } from "./question-stage";
import { AuthStatePanel } from "@/components/auth/auth-state-panel";
import { Gone } from "@/components/workspaces/shared";
import { useWorkspaceSlug, workspaceHref } from "@/lib/workspaces/href";
import { useResultsGateOf } from "@/components/search-frame";

/** What the results page shows for its address, worked out once by the search frame, which also hides its sidebar on a page with no search. */
function InitializeResults({ children }: { children: React.ReactNode }) {
  const t = useTranslations("searchCommand");
  const { retry } = useResearchStatus();
  const gate = useResultsGateOf();
  const slug = useWorkspaceSlug();
  if (gate.page === "leave") redirect(workspaceHref(slug, "/"));
  if (gate.page === "failed") return <AuthStatePanel variant="sync_error_retry" onRetry={retry} />;
  if (gate.page === "waiting") return <ResultsLoading />;
  if (gate.page === "lost") return <Gone title={t("lost")} />;
  return gate.page === "ready" ? children : <SearchInitializer onMade={gate.made}>{children}</SearchInitializer>;
}

function ResultsLoading() {
  return (
    <div className="bg-background min-h-screen flex items-center justify-center" aria-busy="true">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-foreground" />
    </div>
  );
}

export function ResultsClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
    <Suspense fallback={null}><QuestionStage /></Suspense>
    {/* No loading boundary of its own: arriving from a search, the page it leaves stays until this one can draw. */}
    <ResearchLoading><InitializeResults>
      {children}
    </InitializeResults></ResearchLoading>
    </>
  );
}
