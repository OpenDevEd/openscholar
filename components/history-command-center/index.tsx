"use client";
"use no memo"; // Date.now in posthog handler

import { useShallow } from "zustand/react/shallow";
import { useWaitingInvitations } from "@/lib/workspaces/use-waiting-invitations";
import { invitationsFor, WaitingInvitations } from "@/components/workspaces/waiting-invitations";
import React, { useState } from "react";
import { useConvex } from "convex/react";
import { Clock, Search, ArrowRight, HistoryIcon } from "@/components/icons";
import Link from "@/components/workspace-link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { localSearchHistoryStore, useSearchHistoryStore, useUIStore } from "@/lib/store";
import { usePhoneView } from "@/lib/hooks/use-media-query";
import { restoreFromHistory } from "@/lib/search/actions";
import {
  downloadAsFile,
  uploadFile,
  triggerFileUpload,
} from "@/lib/utils";
import { downloadExport, exportFiles } from "@/lib/export";
import { trackExport } from "@/lib/posthog-exports";
import { serializeSearch } from "@/lib/research/records";
import { showConfirmation } from "@/lib/confirmation";
import { useAppToast } from "@/lib/toast";
import { validateAndExpandKeywordsSilently } from "@/lib/keyword-validation-browser";
import { COMMAND_CENTER_ITEMS_PER_PAGE } from "@/lib/constants/view-modes";
import type { SearchResult, HistorySortBy } from "@/lib/types";
import {
  CommandCenterContainer,
  CommandCenterToolbar,
  CommandCenterList,
  CommandCenterPagination,
} from "@/components/command-center";
import { CommandCenterFileActions, CommandCenterFilters } from "@/components/command-center/command-center-toolbar";
import { ViewModeSwitch } from "@/components/view-mode-toggle";
import { HistoryItem } from "./history-item";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { ListLoading } from "@/components/evidence-libraries/list-controls";
import { usePersistedStoreReady } from "@/lib/use-persisted-store-ready";
import { useResearchStatus } from "@/lib/research/provider";
import { ResearchAccountChangedError } from "@/lib/research/binding";
import { usePreloadSearch, useResearchSession } from "@/lib/research/reads";
import { useSearchList } from "@/lib/research/search-list";
import { useWorkspace } from "@/lib/workspaces/url";
import { useWorkspaceRouter, useWorkspaceSlug } from "@/lib/workspaces/href";
import { PersonTag } from "@/components/ui/identity";
import { useRunBy } from "@/components/workspaces/run-by";
import { useCurrentWorkspace } from "@/components/workspaces/parts";
import { AuthStatePanel } from "@/components/auth/auth-state-panel";

import posthog from "posthog-js";
import { toast as notify } from "sonner";

interface HistoryCommandCenterProps {
  /**
   * Turns the page into a chooser: picking a search hands it to the caller
   * instead of opening it, and the import, export and clear-all tools are
   * left out.
   */
  pick?: { onPick: (item: SearchResult) => void; excludeId?: string };
}

export function HistoryCommandCenter({ pick }: HistoryCommandCenterProps = {}) {
  const workspaceId = useWorkspace();
  const inOrganization = useWorkspaceSlug() !== undefined;
  const admin = useCurrentWorkspace()?.role === "admin";
  const toast = useAppToast();
  const th = useTranslations("historyPage");
  const tc = useTranslations("common");
  const tcc = useTranslations("commandCenter");
  const tToast = useTranslations("toast");

  const SORT_OPTIONS: { value: HistorySortBy; label: string }[] = [
    { value: "recent", label: tc("recent") },
    { value: "oldest", label: tc("oldest") },
    { value: "most", label: th("mostResults") },
    { value: "least", label: th("leastResults") },
  ];
  const router = useWorkspaceRouter();
  const convex = useConvex();
  const account = useResearchSession();
  const preloadSearch = usePreloadSearch();
  const [searchFilter, setSearchFilter] = useState("");

  const clearSearchHistory = useSearchHistoryStore((state) => state.clearSearchHistory);
  const importSearchHistory = useSearchHistoryStore((state) => state.importSearchHistory);
  const { ready: listReady, error, retry } = useResearchStatus();
  const settingsReady = usePersistedStoreReady(useUIStore);
  const [pickedView, setHistoryViewMode, historySortBy, setHistorySortBy] = useUIStore(
    useShallow((s) => [s.historyViewMode, s.setHistoryViewMode, s.historySortBy, s.setHistorySortBy] as const),
  );
  // On a phone or tablet each entry is a card of its own: the only view with room for its chips.
  const historyViewMode = usePhoneView(pickedView, "grid-2");
  // Read a page at a time: the page number can't be jumped to, so it stays out of the URL.
  // In an organization, everyone's searches or one member's (#656); a chooser lists them all.
  const runBy = useRunBy("searches");
  const history = useSearchList({ sort: historySortBy, text: searchFilter, pageSize: COMMAND_CENTER_ITEMS_PER_PAGE, excludeId: pick?.excludeId, by: pick ? undefined : runBy.by });
  const ready = listReady && settingsReady && !history.isLoading;
  // The page's own steps go back to its top; a chooser stays where its host put it.
  const step = (to: () => void) => () => {
    to();
    if (!pick) window.scrollTo({ top: 0 });
  };

  // Handlers
  const handleSearchClick = (item: SearchResult) => {
    if (pick) {
      pick.onPick(item);
      return;
    }
    // Track history item restored event
    posthog.capture("history_item_restored", {
      query: item.query,
      results_count: item.count || 0,
      has_screening_questions: (item.screeningQuestions?.length || 0) > 0,
      screening_questions_count: item.screeningQuestions?.length || 0,
      history_age_days: Math.floor(
        (Date.now() - new Date(item.createdAt).getTime()) / (1000 * 60 * 60 * 24)
      ),
    });

    preloadSearch(item);
    router.push(restoreFromHistory(item));
  };

  // An account's history is written by the server, a page at a time; this browser's is all here.
  const download = async (format: "json" | "csv") => {
    try {
      if (account) {
        if (!workspaceId) throw new Error("The workspace hasn't loaded yet. Try again in a moment.");
        await downloadExport(convex, workspaceId, { kind: "history" }, format);
        return trackExport({ export: "search_history", format, delivery: "download" });
      }
      const data = localSearchHistoryStore.getState().searchHistory.map((item) => {
        const { expandedQuery } = validateAndExpandKeywordsSilently(item.query);
        return { ...serializeSearch(item), resolvedQuery: expandedQuery };
      });
      const file = exportFiles.history[format];
      downloadAsFile(file.start(new Date()) + data.map(file.item).join('') + file.end(), `search_history.${format}`, format);
      trackExport({ export: "search_history", format, delivery: "download", count: data.length });
    } catch (error) {
      console.error(`[History] Failed to export as ${format}:`, error);
      toast.io.downloadFailed(tToast(format === "json" ? "entityJson" : "entityCsv"));
    }
  };

  const upload = async (format: "json" | "csv") => {
    if (!listReady) return;
    try {
      const file = await triggerFileUpload(`.${format}`);
      const data = await uploadFile(file);
      if (useSearchHistoryStore.getState().importSearchHistory !== importSearchHistory) {
        throw new ResearchAccountChangedError();
      }
      importSearchHistory(data);
      if (data.some(row => row.spec === undefined && typeof row.search_query === "string")) notify.info(th("importMissingFilters"));
    } catch (error) {
      toast.io.uploadFailed(tToast(format === "json" ? "entityJson" : "entityCsv"), error);
    }
  };
  const handleUploadJSON = () => upload("json");
  const handleUploadCSV = () => upload("csv");

  const handleClearAll = () => {
    showConfirmation({
      title: th("clearAllHistoryTitle"),
      // Until the count is read it says what it deletes without one, not that it's none.
      message: history.count == null ? th("clearAllHistoryConfirmWhole") : th("clearAllHistoryConfirm", { count: history.count }),
      confirmText: tc("clearAll"),
      cancelText: tc("cancel"),
      onConfirm: () => {
        if (useSearchHistoryStore.getState().clearSearchHistory !== clearSearchHistory) {
          toast.validation.failed(tToast("accountChanged"));
          return;
        }
        clearSearchHistory();
      },
    });
  };

  const filters = {
    sortOptions: SORT_OPTIONS,
    currentSort: historySortBy,
    onSortChange: setHistorySortBy,
    searchFilter,
    onSearchChange: setSearchFilter,
    placeholder: th("searchPlaceholder"),
  };

  const list = (
    <div>
      {!ready ? error ? <AuthStatePanel variant="sync_error_retry" onRetry={retry} /> : <ListLoading label={tc("loading")} /> : <CommandCenterList
        items={history.items}
        viewMode={historyViewMode}
        keyExtractor={(item) => item.id}
        emptyIcon={Clock}
        emptyTitle={th("noHistoryYet")}
        emptyDescription={th("noHistoryDescription")}
        emptyAction={pick ? undefined : (
          <Button asChild size="sm" className="gap-2">
            <Link href="/">
              <Search className="h-4 w-4" />
              {th("startSearch")}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        )}
        hasFilter={!!searchFilter.trim()}
        onClearFilter={() => setSearchFilter("")}
        renderItem={(item) => (
          <HistoryItem
            item={item}
            viewMode={historyViewMode}
            onSearchClick={handleSearchClick}
            choosing={Boolean(pick)}
            runBy={item.by ? <PersonTag {...item.by} /> : undefined}
            canDelete={!item.by || item.by.you || admin}
          />
        )}
      />}

      {/* Pagination */}
      {ready && history.hasPages && (
        <CommandCenterPagination
          className="border-t border-border-subtle p-4"
          currentPage={history.page}
          itemLabel={tcc("searchesLabel")}
          steps={{
            canPrevious: history.canPrevious,
            canNext: history.canNext,
            onPrevious: step(history.previous),
            onNext: step(history.next),
            offset: history.offset,
            shown: history.items.length,
            total: history.total,
            pageCount: history.pageCount,
          }}
        />
      )}
    </div>
  );

  // A chooser sits in its host's frame with its own toolbar; the page puts its controls in the page bar.
  if (pick) return <CommandCenterContainer><CommandCenterToolbar viewMode={pickedView} onViewModeChange={setHistoryViewMode} {...filters} />{list}</CommandCenterContainer>;
  return <HistoryPageFrame
    text={searchFilter}
    intro={runBy.filter}
    tabs={<ViewModeSwitch value={pickedView} onChange={setHistoryViewMode} />}
    filters={<CommandCenterFilters {...filters} />}
    actions={<CommandCenterFileActions
      disabled={!listReady}
      onDownloadJSON={() => void download("json")}
      onDownloadCSV={() => download("csv")}
      onUploadJSON={handleUploadJSON}
      onUploadCSV={handleUploadCSV}
      // An organization's History has no Clear all: whoever ran a search, or an admin, deletes it (#651).
      onClearAll={inOrganization ? undefined : handleClearAll}
      clearTooltip={th("clearAllHistory")}
      totalCount={history.count}
    />}
  >{list}</HistoryPageFrame>;
}

/** The history page's frame, shared with its loading state so nothing moves when it loads. */
function HistoryPageFrame({ children, text = "", ...controls }: { children: React.ReactNode; tabs?: React.ReactNode; filters?: React.ReactNode; actions?: React.ReactNode; intro?: React.ReactNode; /** The search typed, which narrows the invitations as it does the list. */ text?: string }) {
  const tc = useTranslations("common");
  // Searches shared with the person that wait for their answer, above their own. The list waits for them, so they never push it down.
  const invitations = useWaitingInvitations();
  return <LibraryPageShell icon={HistoryIcon} title={tc("searchHistory")} {...controls}><WaitingInvitations rows={invitationsFor(invitations, "search", text)} />{invitations === undefined ? <ListLoading label={tc("loading")} /> : children}</LibraryPageShell>;
}

export function HistoryLoading() {
  const tc = useTranslations("common");
  // The Run by row is there while it loads too, so the list below it doesn't move when it comes.
  const runBy = useRunBy("searches");
  return <HistoryPageFrame intro={runBy.filter}><ListLoading label={tc("loading")} /></HistoryPageFrame>;
}
