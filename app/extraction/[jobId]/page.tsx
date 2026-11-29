"use client";

import { useConvex } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useParams } from "next/navigation";
import { ItemBar } from "@/components/workspaces/activity";
import { ShareButton } from "@/components/workspaces/share-dialog";
import { useTranslations, useFormatter, useNow } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  FileText,
  FileX,
  RefreshCw,
  Trash2,
  XCircle,
  Pause,
  Play,
  Download,
  MoreHorizontal,
  ListChecks,
  SearchX,
  ExtractionIcon,
  AiIcon,
} from "@/components/icons";
import posthog from "posthog-js";
import { PageWrapper } from "@/components/PageWrapper";
import { ListEmpty, ListLoading } from "@/components/evidence-libraries/list-controls";
import { LibraryPageShell, PageFrameLoading } from "@/components/evidence-libraries/library-page-shell";
import { JobStatusIcon } from "@/components/extraction/job-status-icon";
import { GettingPapersCaption, PapersOnTheirWay, useGettingPapers } from "@/components/extraction/getting-papers";
import { CommandCenterContainer } from "@/components/command-center";
import { TwoColumnLayout } from "@/components/layout/two-column-layout";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useState, useMemo, useCallback } from "react";
import { useAppToast } from "@/lib/toast";
import { ResultsColumnsMenu, ResultsFilterMenu, ResultsFilters, ResultsViewSwitch, type ResultsSortBy } from "@/components/extraction/results-toolbar";
import { TableView, CardView, SplitView } from "@/components/extraction/results-views";
import { ListFocus, openListFocus } from "@/components/focus-mode/list-focus";
import { SmartPagination } from "@/components/extraction/smart-pagination";
import { BulkActionsBar } from "@/components/extraction/bulk-actions-bar";
import { ExportDialog } from "@/components/extraction/export-dialog";
import { ExtractionExportError, readExtractionExport } from "@/lib/extraction/export";
import { RESULTS_PAGE_SIZE_MAX } from "@/lib/extraction/limits";
import { useCursorPageAt } from "@/lib/hooks/use-cursor-page";
import { ExtractionResultsShell } from "@/components/extraction/extraction-results-shell";
import { ExtractionCitationSidebar } from "@/components/extraction/extraction-citation-sidebar";
import { CostBadge } from "@/components/extraction/cost-badge";
import { JobStatusBanner } from "@/components/extraction/job-status-banner";
import { JobProgressBar } from "@/components/extraction/job-progress-bar";
import { NowProcessing } from "@/components/extraction/now-processing";
import { MixedSuccessSummary } from "@/components/extraction/mixed-success-summary";
import { RetrySummary } from "@/components/extraction/retry-summary";
import { useSelection } from "@/lib/hooks/use-selection";
import { useIsMobile, usePhoneView } from "@/lib/hooks";
import { useUrlState } from "@/lib/hooks/use-url-state";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { openAnswerKey, type OpenAnswer } from "@/components/extraction/answer-panel";
import { useExtractionCitationPanelStore } from "@/lib/store";
import { AuthStatePanel } from "@/components/auth/auth-state-panel";
import {
  useProtectedQuery,
} from "@/lib/auth/use-auth-query";
import {
  defaultFilters,
  type FilterState,
  type PaperWithResults,
  type Question,
} from "@/lib/extraction/filtering";
import { getAuthSensitiveListRenderState } from "@/lib/auth/list-render-state";
import { inWorkspace, useWorkspace, useWorkspaceMutation } from "@/lib/workspaces/url";
import { useWorkspaceRouter } from "@/lib/workspaces/href";

export default function JobDetailPage() {
  const toast = useAppToast();
  const tError = useTranslations('errorPages');
  const tJob = useTranslations('jobStatus');
  const tConfirm = useTranslations('confirmations');
  const tView = useTranslations('extractionView');
  const tExtraction = useTranslations('extraction');
  const tc = useTranslations('common');
  const tPdf = useTranslations('pdfViewer');
  const tScreeningPage = useTranslations("screeningPage");
  const format = useFormatter();
  const now = useNow();
  
  const params = useParams();
  const router = useWorkspaceRouter();
  const isMobile = useIsMobile();
  const jobId = params.jobId as Id<"extractionJobs">;

  const viewModeSerialize = useCallback((v: 'table' | 'cards' | 'split') => v, []);
  const viewModeDeserialize = useCallback((v: string) => v as 'table' | 'cards' | 'split', []);

  const [pickedView, setViewMode] = useUrlState<'table' | 'cards' | 'split'>(
    'view',
    'table',
    viewModeSerialize,
    viewModeDeserialize
  );
  // A phone or tablet has no room for the table's columns or the split's two panes: it shows cards.
  const viewMode = usePhoneView(pickedView, "cards");

  // Plan-04: per-paper Credits column visibility. URL-backed so refresh
  // and deep-links preserve the user's chosen column set.
  const showCreditsSerialize = useCallback(
    (v: boolean) => (v ? "1" : "0"),
    [],
  );
  const showCreditsDeserialize = useCallback(
    (v: string) => v === "1",
    [],
  );
  const [showCreditsColumn, setShowCreditsColumn] = useUrlState<boolean>(
    "credits",
    false,
    showCreditsSerialize,
    showCreditsDeserialize,
  );

  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [searchQueryResetKey, setSearchQueryResetKey] = useState(0);
  const debouncedFilters = useDebouncedValue(filters, 150);

  const [pageSize, setPageSize] = useState(200);

  const [resultsSortBy, setResultsSortBy] = useState<ResultsSortBy>('default');
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [confirming, setConfirming] = useState<"cancel" | "delete" | "rerun" | null>(null);
  const [openAnswer, setOpenAnswer] = useState<OpenAnswer | null>(null);
  const [mobilePane, setMobilePane] = useState<"results" | "citation">("results");
  // Only the action: reading the whole store would redraw this page each time the panel collapses or expands.
  const expandCitationPanel = useExtractionCitationPanelStore((state) => state.expand);

  const cancelJob = useWorkspaceMutation(api.extraction.mutations.cancelExtraction);
  const deleteJob = useWorkspaceMutation(api.extraction.mutations.deleteExtraction);
  const duplicateJob = useWorkspaceMutation(api.extraction.mutations.duplicateJob);
  const workspaceId = useWorkspace();
  const pauseJob = useWorkspaceMutation(api.extraction.mutations.pause.pauseExtraction);
  const resumeJob = useWorkspaceMutation(api.extraction.mutations.resume.resumeExtraction);

  const jobShellQuery = useProtectedQuery(api.extraction.queries.getJobShell, {
    jobId,
  });
  const jobShell = jobShellQuery.data;
  const hasCurrentJobShell =
    jobShell?.status !== "ok" || jobShell.job._id === jobId;
  const shellJob = jobShell?.status === "ok" ? jobShell.job : undefined;
  // Someone the job is shared with reads it (#653): what changes it, what it cost and what it waits on are its workspace's.
  const guest = jobShell?.status === "ok" ? jobShell.guest : undefined;
  const guests = jobShell?.status === "ok" ? (jobShell.guests ?? 0) : 0;
  const isExtractionJob = hasCurrentJobShell && shellJob !== undefined;
  const jobDetailsQuery = useProtectedQuery(
    api.extraction.queries.getJobDetails,
    inWorkspace(workspaceId, isExtractionJob ? { jobId } : "skip"),
  );
  const jobDetails = jobDetailsQuery.data;
  // MOCK: while its setup reads its papers, the page says they are on their way (components/extraction/getting-papers.tsx).
  const getting = useGettingPapers(jobDetails?.status === "ok" ? jobDetails.job : undefined);
  const hasCurrentJobDetails =
    jobDetails?.status !== "ok" || jobDetails.job._id === jobId;
  const jobProgressQuery = useProtectedQuery(
    api.extraction.queries.subscribeToJobProgress,
    isExtractionJob ? { jobId } : "skip",
  );
  const jobProgress = jobProgressQuery.data;

  const serializedResultsFilters = useMemo(
    () => ({
      searchQuery: debouncedFilters.searchQuery,
      confidenceRange: debouncedFilters.confidenceRange,
      statusFilters: Array.from(debouncedFilters.statusFilters),
      questionFilters: Array.from(
        debouncedFilters.questionFilters,
        ([questionKey, value]) => ({
          questionKey,
          value,
        }),
      ),
    }),
    [debouncedFilters],
  );

  const hasActiveResultFilters =
    debouncedFilters.searchQuery.trim().length > 0 ||
    debouncedFilters.confidenceRange[0] > 0 ||
    debouncedFilters.confidenceRange[1] < 100 ||
    debouncedFilters.statusFilters.size > 0 ||
    debouncedFilters.questionFilters.size > 0;

  // The results are read a page at a time, sorted and filtered on the server; the hook starts
  // over from the first page whenever the filters, the order or the page size change.
  const resultsView = useMemo(() => ({ jobId, filters: serializedResultsFilters }), [jobId, serializedResultsFilters]);
  const results = useCursorPageAt(
    "page",
    api.extraction.queries.listJobResults,
    inWorkspace(workspaceId, isExtractionJob ? { ...resultsView, sortBy: resultsSortBy } : "skip"),
    pageSize,
    // The table sits under the job's summary: the next page opens where the table is.
    { scroll: false },
  );
  // Only a filtered view is counted: without filters every paper of the job matches.
  const { data: resultCounts } = useProtectedQuery(
    api.extraction.queries.countJobResults,
    inWorkspace(workspaceId, isExtractionJob && hasActiveResultFilters ? resultsView : "skip"),
  );
  // The last count stays up, dimmed, while the filters now set are counted.
  const [lastMatching, setLastMatching] = useState(resultCounts?.matching);
  if (resultCounts && resultCounts.matching !== lastMatching) setLastMatching(resultCounts.matching);

  const convex = useConvex();
  const loadExport = useCallback(
    (signal?: AbortSignal, selectedPaperIds?: Id<"extractionPapers">[]) => {
      if (!workspaceId) throw new Error("The workspace hasn't loaded yet. Try again in a moment.");
      const exportView = { workspaceId, ...(selectedPaperIds === undefined ? resultsView : {
        jobId,
        filters: { ...defaultFilters, statusFilters: [], questionFilters: [] },
      }) };
      return readExtractionExport(
        (cursor) =>
          convex.query(api.extraction.queries.listJobResults, {
            ...exportView,
            selectedPaperIds,
            sortBy: resultsSortBy,
            paginationOpts: { cursor, numItems: RESULTS_PAGE_SIZE_MAX },
          }),
        () => convex.query(api.extraction.queries.countJobResults, { ...exportView, selectedPaperIds, includeRevision: true }),
        async () => {
          const details = await convex.query(api.extraction.queries.getJobDetails, { jobId, workspaceId });
          if (details.status !== "ok") throw new Error("This extraction is no longer available.");
          return { job: details.job, questions: details.questions };
        },
        { signal },
      );
    },
    [convex, jobId, resultsView, resultsSortBy, workspaceId],
  );
  const loadAllExport = useCallback((signal?: AbortSignal) => loadExport(signal), [loadExport]);

  const questions: Question[] = useMemo(() => {
    if (jobDetails?.status !== "ok") return [];
    return jobDetails.questions.map((q: { key: string; question: string; type: string; description?: string }) => ({
      key: q.key,
      question: q.question,
      type: q.type as 'boolean' | 'string' | 'array' | 'number',
      description: q.description,
    }));
  }, [jobDetails]);

  const papersWithResults = results.items as PaperWithResults[];
  const resultsRenderState = getAuthSensitiveListRenderState({
    settlement: "ready",
    hasLoadedFirstPage: !results.isLoading,
    visibleCount: getting?.simulated ? Math.min(getting.done, papersWithResults.length) : papersWithResults.length,
    hasActiveFilter: hasActiveResultFilters,
  });

  // MOCK: the simulation shows only the papers it says have arrived.
  const displayedPapers = useMemo(() => (getting?.simulated ? papersWithResults.slice(0, getting.done).map((paper) => ({ ...paper, status: "pending" as const, results: [] })) : papersWithResults), [getting?.simulated, getting?.done, papersWithResults]);
  // Focus mode steps through the papers as the page lists them; an extraction calls a paper's venue its `venueName`.
  const focusPapers = useMemo(() => displayedPapers.map((paper) => ({ ...paper, paper: paper.paperKey, venue: paper.venueName })), [displayedPapers]);


  const paperIds = useMemo(
    () => papersWithResults.map(p => p._id),
    [papersWithResults]
  );

  const {
    selectedIds,
    clearSelection,
    setSelection,
  } = useSelection<string>(paperIds);

  const loadSelectedExport = useCallback(async (signal?: AbortSignal) => {
    const data = await loadExport(signal, [...selectedIds] as Id<"extractionPapers">[]);
    if (data.papers.length !== selectedIds.size) throw new ExtractionExportError("exportChanged");
    return data;
  }, [loadExport, selectedIds]);

  const handleTableSelectionChange = useCallback((newIds: Set<string>) => {
    setSelection(newIds);
  }, [setSelection]);

  const handleCardSelectionChange = useCallback((newIds: Set<string>) => {
    setSelection(newIds);
  }, [setSelection]);

  // Clicking the answer that is already open closes the panel again. The callback
  // never changes, so the table's rows are not redrawn for it. With no answer open
  // the panel and the mobile pane are not shown, so setting them either way is the same.
  const openAnswerPanel = useCallback((answer: OpenAnswer) => {
    setOpenAnswer((current) => (openAnswerKey(answer) === openAnswerKey(current) ? null : answer));
    expandCitationPanel();
    setMobilePane("citation");
  }, [expandCitationPanel]);

  const handleCancel = async () => {
    try {
      await cancelJob({ jobId });
    } catch (error) {
      toast.job.cancelFailed();
    }
  };

  const handlePause = async () => {
    const details =
      jobDetails?.status === "ok" ? jobDetails : undefined;
    try {
      const result = await pauseJob({ jobId });
      if (result.paused && details) {
        posthog.capture("extraction_job_paused", {
          jobId,
          duration_so_far_ms: Date.now() - details.job.createdAt,
          processed_papers:
            jobProgress?.status === "ok"
              ? jobProgress.processedPapers
              : undefined,
        });
      }
    } catch (error) {
      toast.job.pauseFailed();
    }
  };

  const handleResume = async () => {
    const job =
      jobDetails?.status === "ok" ? jobDetails.job : undefined;
    // Capture the source BEFORE calling the mutation — post-mutation the
    // status has already flipped away from creditsExhausted/paused.
    const source: "user" | "credits_topup" =
      job?.status === "creditsExhausted" ? "credits_topup" : "user";
    const pausedForMs =
      job?.pausedAt !== undefined ? Date.now() - job.pausedAt : 0;
    try {
      const result = await resumeJob({ jobId });
      if (result.resumed) {
        posthog.capture("extraction_job_resumed", {
          jobId,
          paused_for_ms: pausedForMs,
          source,
        });
      }
    } catch (error) {
      // resumeFailed carries through INSUFFICIENT_CREDITS context so the
      // user gets the "buy credits" CTA.
      toast.job.resumeFailed(error);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteJob({ jobId });
      router.push("/extraction");
    } catch (error) {
      toast.job.deleteFailed();
    }
  };

  const handleDuplicate = async () => {
    try {
      const result = await duplicateJob({ jobId });
      router.push(`/extraction/${result.jobId}`);
    } catch (error) {
      toast.job.createFailed(error);
    }
  };

  if (
    jobShellQuery.isDeferred ||
    jobShell === undefined ||
    !hasCurrentJobShell ||
    (isExtractionJob &&
      (jobDetailsQuery.isDeferred ||
        jobDetails === undefined ||
        !hasCurrentJobDetails))
  ) {
    // The page loads inside the frame it will end up in, so nothing jumps when the job arrives.
    return (
      <PageWrapper>
        <PageFrameLoading label={tJob("loadingExtractionResults")} />
      </PageWrapper>
    );
  }

  if (jobShell.status === "unauthenticated") {
    return (
      <PageWrapper>
        <div className="container mx-auto max-w-4xl p-6">
          <AuthStatePanel
            variant="sign_in_required"
            description={tError('signInToView')}
            primaryHref="/sign-in"
            primaryLabel={tc('signIn')}
            secondaryHref="/extraction"
            secondaryLabel={tError('backToJobs')}
          />
        </div>
      </PageWrapper>
    );
  }

  if (jobShell.status === "no_access") {
    return (
      <PageWrapper>
        <div className="container mx-auto max-w-4xl p-6">
          <AuthStatePanel
            variant="no_access"
            description={tError('noAccess')}
            primaryHref="/extraction"
            primaryLabel={tError('backToJobs')}
          />
        </div>
      </PageWrapper>
    );
  }

  if (jobDetails?.status !== "ok" || !hasCurrentJobDetails) {
    return (
      <PageWrapper>
        <PageFrameLoading label={tJob("loadingExtractionResults")} />
      </PageWrapper>
    );
  }

  const { job } = jobDetails;
  const statusLabel =
    ({
      pending: tJob("statusPending"),
      downloading_pdfs: tJob("statusDownloadingPdfs"),
      extracting: tJob("statusExtracting"),
      completed: tJob("statusCompleted"),
      failed: tJob("statusFailed"),
      cancelled: tJob("statusCancelled"),
    } as Record<string, string>)[job.status ?? "pending"] ?? (job.status ?? "pending").replace(/_/g, " ");
  const statusShown = getting ? tScreeningPage("phase.reading") : statusLabel;
  const jobProgressSafe = jobProgress?.status === "ok" ? jobProgress : null;
  const resolvedProgress = jobProgressSafe
    ? {
        total: jobProgressSafe.totalPapers,
        processed: jobProgressSafe.processedPapers,
        failed: jobProgressSafe.failedPapers,
        percentage:
          jobProgressSafe.totalPapers > 0
            ? Math.round(
                ((jobProgressSafe.processedPapers +
                  jobProgressSafe.failedPapers) /
                  jobProgressSafe.totalPapers) *
                  100,
              )
            : 0,
      }
    : {
        total: job.totalPapers ?? 0,
        processed: 0,
        failed: 0,
        percentage: 0,
      };
  const authoritativeTotalPapers = resolvedProgress.total;
  const countsAreStale = hasActiveResultFilters && resultCounts === undefined;
  const authoritativeFilteredPapers = hasActiveResultFilters
    ? (resultCounts?.matching ?? lastMatching ?? resolvedProgress.total)
    : resolvedProgress.total;
  const resultsScope = "full";

  const isProcessing =
    job.status === "pending" ||
    job.status === "downloading_pdfs" ||
    job.status === "extracting";

  return (
    <div
      className="flex w-full flex-1 flex-col overflow-x-clip"
      data-job-mode="extraction"
    >
      <TwoColumnLayout
        leftColumn={
          isMobile ? null : (
            <ExtractionCitationSidebar
              answer={openAnswer}
            />
          )
        }
        rightColumn={
          <PageWrapper>
            <LibraryPageShell
              icon={ExtractionIcon}
              title={job.name}
              backHref="/extraction"
              backLabel={tError("backToJobs")}
              titleAside={
                <JobStatusIcon
                  status={getting?.simulated ? "pending" : (job.status ?? "pending")}
                  label={statusShown}
                />
              }
              tabs={<ResultsViewSwitch value={pickedView} onChange={setViewMode} />}
              filters={
                <ResultsFilters
                  filters={filters}
                  searchQueryResetKey={searchQueryResetKey}
                  onFiltersChange={setFilters}
                  sortBy={resultsSortBy}
                  onSortChange={setResultsSortBy}
                />
              }
              actions={<>
                <ResultsFilterMenu
                  filters={filters}
                  onFiltersChange={setFilters}
                />
                {viewMode === "table" && !guest && <ResultsColumnsMenu showCredits={showCreditsColumn} onShowCreditsChange={setShowCreditsColumn} />}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 text-muted-foreground hover:text-foreground"
                      aria-label={tc("export")}
                      disabled={authoritativeFilteredPapers === 0}
                      onClick={() => {
                        setExportDialogOpen(true);
                      }}
                    >
                      <Download className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{tc("export")}</TooltipContent>
                </Tooltip>
                {isProcessing && !guest && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-foreground"
                        data-action="pause"
                        onClick={handlePause}
                        aria-label={tExtraction('pause.button')}
                      >
                        <Pause className="size-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{tExtraction('pause.button')}</TooltipContent>
                  </Tooltip>
                )}

                {job.status === "paused" && !guest && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-foreground"
                        data-action="resume"
                        onClick={handleResume}
                        aria-label={tExtraction('paused.resume')}
                      >
                        <Play className="size-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{tExtraction('paused.resume')}</TooltipContent>
                  </Tooltip>
                )}

                {/* Less frequent and destructive actions stay one click away. A guest has none of them. */}
                {guest ? null : <DropdownMenu>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-foreground" aria-label={tExtraction("chatHeaderMore")}>
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent>{tExtraction("chatHeaderMore")}</TooltipContent>
                  </Tooltip>
                  <DropdownMenuContent align="end" className="min-w-44">
                    {/* A copy that runs, and spends, at once: it asks first and says so. */}
                    <DropdownMenuItem onSelect={() => setConfirming("rerun")}>
                      <RefreshCw className="size-4" />
                      {tJob('restart')}
                    </DropdownMenuItem>
                    {isProcessing && (
                      <DropdownMenuItem variant="destructive" onSelect={() => setConfirming("cancel")}>
                        <XCircle className="size-4" />
                        {tc('cancel')}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirming("delete")}>
                      <Trash2 className="size-4" />
                      {tc('delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>}
                <AlertDialog open={confirming === "cancel"} onOpenChange={(open) => !open && setConfirming(null)}>
                  <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{tConfirm('cancelJob')}</AlertDialogTitle>
                        <AlertDialogDescription>
                          {tConfirm('cancelJobDescription')}
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>{tConfirm('keepRunning')}</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={handleCancel}
                          className="bg-destructive hover:bg-destructive/90"
                        >
                          {tConfirm('yesCancel')}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
                <AlertDialog open={confirming === "rerun"} onOpenChange={(open) => !open && setConfirming(null)}>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{tConfirm('rerunJob')}</AlertDialogTitle>
                      <AlertDialogDescription>{tConfirm('rerunJobDescription')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{tc('cancel')}</AlertDialogCancel>
                      <AlertDialogAction onClick={handleDuplicate}>{tConfirm('rerunJobConfirm')}</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <AlertDialog open={confirming === "delete"} onOpenChange={(open) => !open && setConfirming(null)}>
                  <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{tConfirm('deleteJob')}</AlertDialogTitle>
                        <AlertDialogDescription>
                          {tConfirm('deleteJobDescription')}
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>{tc('cancel')}</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={handleDelete}
                          className="bg-destructive hover:bg-destructive/90"
                        >
                          {tc('delete')}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
              </>}
              intro={<>
          {/* The card's first row: who ran it, in an organization, and its Activity (#656). */}
          <ItemBar kind="extraction" id={job._id} name={job.name} started="runBy" className="md:px-6" share={<ShareButton kind="extraction" id={job._id} name={job.name} guests={guests} />} guest={guest} />
          {/* What the job covers and how far it has got. Its name and state sit in the bar. */}
          <div className="space-y-3 border-b border-border-subtle px-4 py-4 md:px-6">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <FileText className="size-3.5" />
                {tJob('papersCount', { count: format.number(getting?.of ?? job.totalPapers ?? 0) })}
              </span>
              {/* Left out with full texts off, since there was nothing of theirs to read: said, so the count above isn't a mystery. */}
              {job.skippedPapers ? (
                <span className="flex items-center gap-1.5 ink-warning">
                  <FileX className="size-3.5" />
                  {tJob('skippedNoText', { count: job.skippedPapers })}
                </span>
              ) : null}
              <span className="flex items-center gap-1.5">
                <ListChecks className="size-3.5" />
                {tJob('questionsCount', { count: questions.length })}
              </span>
              <span className="flex items-center gap-1.5">
                {isProcessing ? <AiIcon working size={14} className="size-3.5" /> : <RefreshCw className="size-3.5" />}
                {tJob('updated', { timeAgo: format.relativeTime(new Date(job.updatedAt), now) })}
              </span>
              {guest ? null : (
                <CostBadge
                  jobId={jobId}
                  compact
                  href={`/settings/billing?jobId=${jobId}`}
                />
              )}
            </div>
            <JobProgressBar
              jobName={job.name}
              processed={getting?.simulated ? 0 : resolvedProgress.processed}
              failed={getting?.simulated ? 0 : resolvedProgress.failed}
              total={getting?.of ?? resolvedProgress.total}
              arriving={getting?.of ? getting.of - getting.done : undefined}
              caption={getting ? <GettingPapersCaption getting={getting} /> : undefined}
              complete={job.status === "completed"}
            />
            {job.status === "completed" && (
              <MixedSuccessSummary
                jobId={jobId}
                papersRead={resolvedProgress.processed}
                onShowFailures={() => {
                  setFilters((prev) => ({ ...prev, statusFilters: new Set([...prev.statusFilters, "has-errors"]) }));
                }}
              />
            )}
          </div>

          {/* Status banner stack. Each child self-hides (returns null)
              when it has nothing to show; `space-y-4` only emits gaps
              between real DOM siblings, and `empty:hidden` collapses
              the whole strip when every banner is null — so no phantom
              padding remains on clean completed / idle jobs. */}
          <div className="space-y-3 border-b border-border-subtle px-4 py-4 empty:hidden md:px-6">
            {job.status === "creditsExhausted" && !guest && (
              <JobStatusBanner
                variant="creditsExhausted"
                jobId={job._id}
                allowed={job.spendCap}
                onResume={handleResume}
                onCancelRemaining={handleCancel}
              />
            )}

            {job.status === "paused" && !guest && (
              <JobStatusBanner
                variant="paused"
                processedPapers={resolvedProgress.processed}
                totalPapers={job.totalPapers}
                onResume={handleResume}
                onCancelRemaining={handleCancel}
              />
            )}

            {(job.status === "completed" ||
              job.status === "failed" ||
              job.status === "creditsExhausted") && !guest && (
              <RetrySummary jobId={jobId} />
            )}


            <NowProcessing jobId={jobId} />
          </div>

              </>}
            >
          {/* Results */}
          <div className="min-w-0 overflow-x-hidden">
            <div className="min-w-0">
              <ExtractionResultsShell
                answer={openAnswer}
                mobilePane={mobilePane}
                onMobilePaneChange={setMobilePane}
                primaryLabel={tView('results')}
              >

                <div
                  className={cn("min-h-[500px] min-w-0", results.isStale && "pointer-events-none opacity-60")}
                  data-results-scope={resultsScope}
                  data-total-papers={authoritativeTotalPapers}
                  data-filtered-papers={authoritativeFilteredPapers}
                >
                  {resultsRenderState === "loading" ? (
                    <ListLoading label={tJob('loadingExtractionResults')} />
                  ) : resultsRenderState === "empty" ||
                    resultsRenderState === "filtered_empty" ? (
                    resultsRenderState === "filtered_empty" ? (
                      <ListEmpty
                        icon={SearchX}
                        description={tc('tryAdjustingSearch')}
                        action={
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setFilters(defaultFilters);
                              setSearchQueryResetKey((k) => k + 1);
                            }}
                          >
                            {tJob('clearFilters')}
                          </Button>
                        }
                      >
                        {tJob('noMatches')}
                      </ListEmpty>
                    ) : getting ? (
                      <PapersOnTheirWay getting={getting} />
                    ) : (
                      <ListEmpty
                        icon={FileText}
                        // One that has ended has no more to bring: only a job still going promises results.
                        // A job that failed before reading a paper says why, as its papers' source answered.
                        description={job.status === "failed" && job.error?.message ? job.error.message : job.status === "completed" || job.status === "failed" || job.status === "cancelled" ? tPdf('noResultsDescription') : tPdf('resultsWillAppear')}
                      >
                        {tc('noResultsFound')}
                      </ListEmpty>
                    )
                  ) : (
                    <>
                      {viewMode === 'table' && (
                        <TableView
                          papers={displayedPapers}
                          questions={questions}
                          selectedIds={selectedIds}
                          onSelectionChange={handleTableSelectionChange}
                          searchQuery={filters.searchQuery}
                          onOpenAnswer={openAnswerPanel}
                          openAnswer={openAnswerKey(openAnswer)}
                          usePdfs={job.usePdfs ?? false}
                          showCredits={showCreditsColumn && !guest}
                          onOpenPaper={openListFocus}
                        />
                      )}
                      {viewMode === 'cards' && (
                        <CardView
                          papers={displayedPapers}
                          questions={questions}
                          selectedIds={selectedIds}
                          onSelectionChange={handleCardSelectionChange}
                          onOpenAnswer={openAnswerPanel}
                          openAnswer={openAnswerKey(openAnswer)}
                          onOpenPaper={openListFocus}
                        />
                      )}
                      {viewMode === 'split' && (
                        <SplitView
                          papers={displayedPapers}
                          questions={questions}
                          onOpenAnswer={openAnswerPanel}
                          onOpenPaper={openListFocus}
                        />
                      )}
                      <ListFocus papers={focusPapers} />
                    </>
                  )}
                </div>

                {(displayedPapers.length > 0 || results.hasPages) && (
                  <SmartPagination
                    currentPage={results.page}
                    pageSize={pageSize}
                    hasPages={results.hasPages}
                    canPrevious={results.canPrevious}
                    canNext={results.canNext}
                    onPrevious={results.previous}
                    onNext={results.next}
                    onPageSizeChange={setPageSize}
                    totalCount={authoritativeTotalPapers}
                    filteredCount={authoritativeFilteredPapers}
                    filteredAtLeast={hasActiveResultFilters && resultCounts?.atLeast === true}
                    stale={countsAreStale || results.isStale}
                    offset={results.offset}
                    displayedCount={displayedPapers.length}
                  />
                )}

                {viewMode !== 'split' && (
                  <BulkActionsBar
                    selectedIds={selectedIds}
                    loadExport={loadSelectedExport}
                    onClearSelection={clearSelection}
                  />
                )}

              </ExtractionResultsShell>
              {/* Outside the shell, whose phone layout draws one pane at a time: Export, in the header of both, opens from either. */}
              <ExportDialog
                open={exportDialogOpen}
                onOpenChange={setExportDialogOpen}
                loadExport={loadAllExport}
                paperCount={authoritativeFilteredPapers}
                label={
                  authoritativeFilteredPapers === 1
                      ? tView('filteredPapersCount', { count: authoritativeFilteredPapers })
                      : tView('filteredPapersCountPlural', { count: authoritativeFilteredPapers })
                }
              />
            </div>
          </div>
            </LibraryPageShell>
          </PageWrapper>
        }
      />
    </div>
  );
}
