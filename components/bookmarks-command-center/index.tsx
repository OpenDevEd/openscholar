"use client";

import { useShallow } from "zustand/react/shallow";
import { cn } from "@/lib/utils";
import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { useConvex } from "convex/react";
import { BookOpen, BookmarksIcon } from "@/components/icons";
import {
  localKeywordExpansionStore,
  useKeywordExpansionStore,
  useUIStore,
} from "@/lib/store";
import { usePhoneView } from "@/lib/hooks/use-media-query";
import { downloadExport } from "@/lib/export";
import { trackExport } from "@/lib/posthog-exports";
import { useWorkspace } from "@/lib/workspaces/url";
import {
  jsonToCSV,
  downloadAsFile,
  triggerFileUpload,
  uploadFile,
} from "@/lib/utils";
import { showConfirmation } from "@/lib/confirmation";
import { useAppToast } from "@/lib/toast";
import { COMMAND_CENTER_ITEMS_PER_PAGE } from "@/lib/constants/view-modes";
import type { BookmarkSortBy } from "@/lib/types";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { ListLoading, STALE_ROWS } from "@/components/evidence-libraries/list-controls";
import { usePersistedStoreReady } from "@/lib/use-persisted-store-ready";
import { useResearchStatus } from "@/lib/research/provider";
import { ResearchAccountChangedError } from "@/lib/research/binding";
import { useResearchSession } from "@/lib/research/reads";
import { useShortcutList } from "@/lib/research/shortcut-list";
import { PersonTag } from "@/components/ui/identity";
import { useCurrentWorkspace } from "@/components/workspaces/parts";
import { useRunBy } from "@/components/workspaces/run-by";
import { AuthStatePanel } from "@/components/auth/auth-state-panel";
import { CommandCenterFileActions, CommandCenterFilters } from "@/components/command-center/command-center-toolbar";
import { ViewModeSwitch } from "@/components/view-mode-toggle";
import { CommandCenterList } from "@/components/command-center/command-center-list";
import { CommandCenterPagination } from "@/components/command-center/command-center-pagination";
import { BookmarksItem } from "./bookmarks-item";
import type { ViewMode } from "@/lib/types";

function createBookmarkListItem(
  viewMode: ViewMode,
  editingBookmark: string | null,
  onEdit: (name: string) => void,
  onSaveEdit: (name: string, newExpansion: string) => void,
  onCancelEdit: () => void,
  onDelete: (name: string) => void,
  admin: boolean
) {
  return function BookmarkListItem({ item }: { item: BookmarkEntry }) {
    return (
      <BookmarksItem
        bookmark={item}
        viewMode={viewMode}
        addedBy={item.by ? <PersonTag {...item.by} /> : undefined}
        canChange={!item.by || item.by.you || admin}
        isEditing={editingBookmark === item.name}
        onEdit={() => onEdit(item.name)}
        onSaveEdit={(newExpansion) => onSaveEdit(item.name, newExpansion)}
        onCancelEdit={onCancelEdit}
        onDelete={() => onDelete(item.name)}
      />
    );
  };
}
import { NewBookmarkDialog } from "./new-bookmark-dialog";
import { BookmarksGuide } from "./bookmarks-guide";
import posthog from "posthog-js";
import type { BookmarkEntry } from "./types";

export function BookmarksCommandCenter() {
  const workspaceId = useWorkspace();
  const toast = useAppToast();
  const tb = useTranslations("bookmarksPage");
  const tc = useTranslations("common");
  const tcc = useTranslations("commandCenter");
  const tToast = useTranslations("toast");

  const SORT_OPTIONS: { value: BookmarkSortBy; label: string }[] = [
    { value: "recent", label: tc("recent") },
    { value: "oldest", label: tc("oldest") },
    { value: "alpha", label: tc("aToZ") },
    { value: "alpha-desc", label: tc("zToA") },
  ];
  const [searchFilter, setSearchFilter] = useState("");
  const [editingBookmark, setEditingBookmark] = useState<string | null>(null);
  const convex = useConvex();
  const account = useResearchSession();

  const updateKeyword = useKeywordExpansionStore((state) => state.updateKeyword);
  const removeKeyword = useKeywordExpansionStore((state) => state.removeKeyword);
  const clearKeywords = useKeywordExpansionStore((state) => state.clearKeywords);
  const importKeywords = useKeywordExpansionStore((state) => state.importKeywords);
  // Bookmarks and view settings are saved in the browser; wait for them rather than flash an empty list.
  const { ready: listReady, error, retry } = useResearchStatus();
  const settingsReady = usePersistedStoreReady(useUIStore);
  const [pickedView, setBookmarkViewMode, bookmarkSortBy, setBookmarkSortBy] = useUIStore(
    useShallow((s) => [s.bookmarkViewMode, s.setBookmarkViewMode, s.bookmarkSortBy, s.setBookmarkSortBy] as const),
  );
  // On a phone or tablet each bookmark is a card of its own: the only view with room for its chips.
  const bookmarkViewMode = usePhoneView(pickedView, "grid-2");
  // Read a page at a time: the page number can't be jumped to, so it stays out of the URL.
  // In an organization, everyone's bookmarks or one member's (#656).
  const runBy = useRunBy("queryShortcuts", { label: "addedBy" });
  const admin = useCurrentWorkspace()?.role === "admin";
  const bookmarks = useShortcutList({ sort: bookmarkSortBy, text: searchFilter, pageSize: COMMAND_CENTER_ITEMS_PER_PAGE, by: runBy.by, byCount: runBy.by ? runBy.countOf(runBy.by) : undefined });
  const ready = listReady && settingsReady && !bookmarks.isLoading;
  const step = (to: () => void) => () => {
    to();
    window.scrollTo({ top: 0 });
  };

  // Handlers
  const handleEdit = (name: string) => setEditingBookmark(name);
  const handleSaveEdit = (name: string, newExpansion: string) => {
    const bookmark = bookmarks.items.find((item) => item.name === name);
    if (bookmark) updateKeyword(name, newExpansion, bookmark.createdAt);
    setEditingBookmark(null);
  };
  const handleCancelEdit = () => setEditingBookmark(null);
  const handleDelete = (name: string) => {
    showConfirmation({
      title: tb("deleteBookmarkTitle"),
      message: tb("deleteBookmarkConfirm", { name }),
      confirmText: tc("delete"),
      cancelText: tc("cancel"),
      onConfirm: () => deleteBookmark(name),
    });
  };

  const deleteBookmark = (name: string) => {
    // Track bookmark deletion event
    posthog.capture("bookmark_deleted", {
      bookmark_name: name,
      expansion_length: bookmarks.items.find((item) => item.name === name)?.expansion.length || 0,
      remaining_bookmarks: (bookmarks.count ?? 1) - 1,
    });

    removeKeyword(name);
    if (editingBookmark === name) setEditingBookmark(null);
  };

  // An account's bookmarks are written by the server, a page at a time; this browser's are all here.
  const download = async (format: "json" | "csv") => {
    try {
      if (account) {
        if (!workspaceId) throw new Error("The workspace hasn't loaded yet. Try again in a moment.");
        await downloadExport(convex, workspaceId, { kind: "shortcuts" }, format);
        return trackExport({ export: "bookmarks", format, delivery: "download" });
      }
      const data = Object.entries(localKeywordExpansionStore.getState().keywords).map(([name, bookmark]) => ({
        name,
        expansion: bookmark.expansion,
        createdAt: format === "json" ? bookmark.createdAt : new Date(bookmark.createdAt).toISOString(),
      }));
      downloadAsFile(format === "json" ? JSON.stringify(data, null, 2) : jsonToCSV(data), `bookmarks.${format}`, format);
      trackExport({ export: "bookmarks", format, delivery: "download", count: data.length });
    } catch (error) {
      console.error(`[Bookmarks] Failed to export as ${format}:`, error);
      toast.io.downloadFailed(tToast(format === "json" ? "entityJson" : "entityCsv"));
    }
  };

  const upload = async (format: "json" | "csv") => {
    if (!listReady) return;
    try {
      const file = await triggerFileUpload(`.${format}`);
      const data = await uploadFile(file);
      if (useKeywordExpansionStore.getState().importKeywords !== importKeywords) {
        throw new ResearchAccountChangedError();
      }
      await importKeywords(data);
    } catch (error) {
      toast.io.uploadFailed(tToast(format === "json" ? "entityJson" : "entityCsv"), error);
    }
  };

  const handleClearAll = () => {
    showConfirmation({
      title: tb("clearAllBookmarksTitle"),
      message: tb("clearAllBookmarksConfirm", { count: bookmarks.count ?? 0 }),
      confirmText: tc("clearAll"),
      cancelText: tc("cancel"),
      onConfirm: () => {
        if (useKeywordExpansionStore.getState().clearKeywords !== clearKeywords) {
          toast.validation.failed(tToast("accountChanged"));
          return;
        }
        clearKeywords();
      },
    });
  };

  return (
    <BookmarksPageFrame
      intro={runBy.filter}
      tabs={<ViewModeSwitch value={pickedView} onChange={setBookmarkViewMode} />}
      filters={<CommandCenterFilters
        sortOptions={SORT_OPTIONS}
        currentSort={bookmarkSortBy}
        onSortChange={setBookmarkSortBy}
        searchFilter={searchFilter}
        onSearchChange={setSearchFilter}
        placeholder={tb("searchPlaceholder")}
      />}
      actions={<>
        <NewBookmarkDialog />
        <CommandCenterFileActions
        // Until the count is read, Clear all would ask to delete "all 0 bookmarks".
        disabled={!listReady || bookmarks.count === undefined}
        onDownloadJSON={() => void download("json")}
        onDownloadCSV={() => download("csv")}
        onUploadJSON={() => upload("json")}
        onUploadCSV={() => upload("csv")}
        onClearAll={handleClearAll}
        clearTooltip={tb("clearAllBookmarks")}
        totalCount={bookmarks.count}
      />
      </>}
    >

      {/* A page kept from before the filter, sort or search changed is dimmed and takes no clicks until its own arrives. */}
      <div className={cn(bookmarks.isStale && STALE_ROWS)} inert={bookmarks.isStale || undefined}>
        {!ready ? error ? <AuthStatePanel variant="sync_error_retry" onRetry={retry} /> : <ListLoading label={tc("loading")} /> : <CommandCenterList
          items={bookmarks.items}
          viewMode={bookmarkViewMode}
          keyExtractor={(bookmark) => bookmark.name}
          emptyIcon={BookOpen}
          emptyTitle={tb("noBookmarksYet")}
          emptyDescription={tb("addFirstBookmark")}
          hasFilter={!!searchFilter.trim()}
          onClearFilter={() => setSearchFilter("")}
          ItemComponent={createBookmarkListItem(
            bookmarkViewMode,
            editingBookmark,
            handleEdit,
            handleSaveEdit,
            handleCancelEdit,
            handleDelete,
            admin
          )}
        />}

        {/* Pagination */}
        {ready && bookmarks.hasPages && (
          <CommandCenterPagination
            className="border-t border-border-subtle p-4"
            currentPage={bookmarks.page}
            itemLabel={tcc("bookmarksLabel")}
            steps={{
              canPrevious: bookmarks.canPrevious,
              canNext: bookmarks.canNext,
              onPrevious: step(bookmarks.previous),
              onNext: step(bookmarks.next),
              offset: bookmarks.offset,
              shown: bookmarks.items.length,
              total: bookmarks.total,
              pageCount: bookmarks.pageCount,
            }}
          />
        )}

        {/* Usage Guide */}
        <BookmarksGuide />
      </div>
    </BookmarksPageFrame>
  );
}

/** The bookmarks page's frame, shared with its loading state so nothing moves when it loads. */
function BookmarksPageFrame({ children, ...controls }: { children: React.ReactNode; tabs?: React.ReactNode; filters?: React.ReactNode; actions?: React.ReactNode; intro?: React.ReactNode }) {
  const tc = useTranslations("common");
  return <LibraryPageShell icon={BookmarksIcon} title={tc("bookmarks")} {...controls}>{children}</LibraryPageShell>;
}

export function BookmarksLoading() {
  const tc = useTranslations("common");
  // The Added by row is there while it loads too, so the list below it doesn't move when it comes.
  const runBy = useRunBy("queryShortcuts", { label: "addedBy" });
  return <BookmarksPageFrame intro={runBy.filter}><ListLoading label={tc("loading")} /></BookmarksPageFrame>;
}
