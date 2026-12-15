"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parsePaperKey } from "@/lib/papers/paper-ref";
import { useSearchSource } from "@/lib/search/use-search-source";
import { similarSearchHref } from "@/lib/search/similar-href";
import { ItemPresence } from "@/components/workspaces/presence";
import { useQueryStates } from "nuqs";
import { useFormatter, useTranslations } from "next-intl";
import { useConvex } from "convex/react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Compass } from "@/components/icons";
import Link from "@/components/workspace-link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useCursorPageAt } from "@/lib/hooks/use-cursor-page";
import { libraryRanges } from "@/lib/library/filters";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { usePhoneView } from "@/lib/hooks/use-media-query";
import {
  endOfDayTimestampFromParam,
  dateToParam,
  librarySearchParams,
  parseDateParam,
  parseLibrarySort,
  startOfDayTimestampFromParam,
  type LibrarySortCombined,
  type LibraryViewMode,
} from "@/lib/library/search-params";
import { MIN_YEAR } from "@/lib/constants";
import type { DateRange } from "react-day-picker";
import { downloadExport } from "@/lib/export";
import { libraryCardId, libraryItemToPaperResult } from "@/lib/library/library-item-to-paper-result";
import {
  downloadLibraryItem,
  downloadLibraryEssentialItem,
} from "@/lib/library/download-handlers";
import { useUIStore } from "@/lib/store";
import type { PaperResult } from "@/lib/types/search.types";
import type { ViewMode } from "@/lib/types";
import {
  TranslationContext,
  ScreeningContext,
  CollectionRatingContext,
  ServerRatingsContext,
} from "@/components/results-contexts";
import { AddedBy, CollectionRatings, MembersAverage, useRateInCollection } from "@/components/workspaces/collection-ratings";
import { useCurrentWorkspace } from "@/components/workspaces/parts";
import { PaperCard } from "@/components/paper-card";
import { PaperCardList } from "@/components/papers/list-icons";
import { FocusMode } from "@/components/ui/focus-mode";
import { SidebarLayout } from "@/components/shared/sidebar-layout";
import { PageWrapper } from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";
import { CommandCenterContainer } from "@/components/command-center/command-center-container";
import { cn } from "@/lib/utils";
import { ManageCollectionsDialog, NewCollectionDialog, useCollectionDialogsReady, useManageCollections } from "./collection-dialogs";
import { ActivityButton, MoveButton } from "@/components/workspaces/activity";
import { ShareButton } from "@/components/workspaces/share-dialog";
import { GuestChips } from "@/components/workspaces/guest-access";
import { LibraryCommandCenter } from "./library-command-center";
import { LibraryEmptyState } from "./library-empty-state";
import { LibraryFilterSidebar } from "./library-filter-sidebar";
import { LibraryItemSkeleton } from "./library-item-skeleton";
import { inWorkspace, useWorkspace } from "@/lib/workspaces/url";
import { STALE_ROWS } from "@/components/evidence-libraries/list-controls";

const PAGE_SIZE = 20;

const GRID_CLASSES: Record<ViewMode, string> = {
  "list-simple": "flex flex-col gap-2",
  "list-detail": "flex flex-col gap-4",
  "grid-2": "grid grid-cols-2 gap-4",
  "grid-3": "grid grid-cols-3 gap-3",
};

export function LibraryPageClient() {
  const workspaceId = useWorkspace();
  const t = useTranslations("libraryPage");
  const ts = useTranslations("similarPapers");
  const tf = useTranslations("searchFilters");
  const format = useFormatter();
  const [params, setParams] = useQueryStates(librarySearchParams);

  const [rawSearch, setRawSearch] = useState(params.q);
  const debouncedSearch = useDebouncedValue(rawSearch, 300);

  useEffect(() => {
    setRawSearch(params.q);
  }, [params.q]);

  useEffect(() => {
    if (rawSearch === debouncedSearch && debouncedSearch !== params.q) {
      setParams({ q: debouncedSearch });
    }
  }, [debouncedSearch, params.q, rawSearch, setParams]);

  // Publication date range (date tab in the publication timeframe filter).
  // When a date range is selected, we convert to year params for the backend query.
  const [publicationDateRange, setPublicationDateRange] = useState<DateRange | undefined>(undefined);

  const handlePublicationDateRangeChange = useCallback((range: DateRange | undefined) => {
    setPublicationDateRange(range);
    if (range?.from || range?.to) {
      const yf = range.from ? range.from.getFullYear() : null;
      const yt = range.to ? range.to.getFullYear() : null;
      setParams({ yf, yt });
    } else {
      setParams({ yf: null, yt: null });
    }
  }, [setParams]);

  const [collectionDialog, setCollectionDialog] = useState<"new" | "manage" | null>(null);
  // The dialogs open with what they show already read: New collection's counts, and Manage's list, which this page holds.
  useCollectionDialogsReady();
  const manage = useManageCollections();
  // The sidebar control that opened a collection dialog, which focus goes back to.
  const dialogOpener = useRef<HTMLElement | null>(null);
  const openCollectionDialog = (which: "new" | "manage") => {
    dialogOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Manage opens on the whole list.
    if (which === "manage") manage.setQuery("");
    setCollectionDialog(which);
  };

  const { data: selectedCollection } = useProtectedQuery(
    api.library.collections.getCollection,
    inWorkspace(workspaceId, params.col ? { collectionId: params.col as Id<"collections"> } : "skip"),
  );
  const { data: libraryCount } = useProtectedQuery(
    api.library.queries.getLibraryCount,
    inWorkspace(workspaceId, params.col ? "skip" : {}),
  );
  const totalCount = params.col ? selectedCollection?.itemCount : libraryCount;

  const queryText = debouncedSearch.trim();
  const { sortBy: resolvedSortBy, sortOrder: resolvedSortOrder } = useMemo(
    () => parseLibrarySort(params.sort),
    [params.sort],
  );
  const savedAfter = useMemo(
    () => startOfDayTimestampFromParam(params.sf),
    [params.sf],
  );
  const savedBefore = useMemo(
    () => endOfDayTimestampFromParam(params.st),
    [params.st],
  );

  const libraryFilters = useMemo(
    () => ({
      sortBy: resolvedSortBy,
      sortOrder: resolvedSortOrder,
      minRating: params.rmin ?? undefined,
      maxRating: params.rmax ?? undefined,
      savedAfter,
      savedBefore,
      yearFrom: params.yf ?? undefined,
      yearTo: params.yt ?? undefined,
      collectionId: (params.col ?? undefined) as Id<"collections"> | undefined,
    }),
    [
      params.col,
      params.rmax,
      params.rmin,
      params.yf,
      params.yt,
      resolvedSortBy,
      resolvedSortOrder,
      savedAfter,
      savedBefore,
    ],
  );

  // One place in the address for the two reads: only the one running reads it.
  const browseItems = useCursorPageAt(
    "page",
    api.library.queries.browseLibrary,
    inWorkspace(workspaceId, queryText ? "skip" : libraryFilters),
    PAGE_SIZE,
  );
  const searchItems = useCursorPageAt(
    "page",
    api.library.queries.searchLibrary,
    inWorkspace(workspaceId, queryText ? { ...libraryFilters, searchText: queryText } : "skip"),
    PAGE_SIZE,
    { exactEnd: true },
  );
  const paged = queryText ? searchItems : browseItems;
  // A search counts its matches as it reads them. An older server may still answer with just the page.
  // Browsing needs a separate count only when a range filters the library or collection.
  const narrowed = !!queryText || libraryRanges(libraryFilters).length > 0;
  const searchTotal = searchItems.lastRead?.total;
  const countSeparately = queryText ? !searchTotal && !paged.isLoading && !paged.isStale : narrowed;
  const { data: counted } = useProtectedQuery(
    api.library.queries.getLibraryFilteredCount,
    inWorkspace(workspaceId, countSeparately ? { ...libraryFilters, searchText: queryText || undefined } : "skip"),
  );
  const filteredTotalCount = searchTotal ?? counted;

  const [isExporting, setIsExporting] = useState(false);
  const convex = useConvex();

  const handleExport = useCallback(
    async (format: "csv" | "json") => {
      if (isExporting) return;
      setIsExporting(true);
      try {
        if (!workspaceId) throw new Error("The workspace hasn't loaded yet. Try again in a moment.");
        await downloadExport(convex, workspaceId, { kind: "library", view: { ...libraryFilters, searchText: queryText || undefined } }, format);
      } catch (error) {
        console.error(`[Library] Failed to start the ${format} export:`, error);
        toast.error(t("exportError"));
      } finally {
        setIsExporting(false);
      }
    },
    [convex, isExporting, libraryFilters, queryText, t, workspaceId],
  );

  const pageItems = paged.items;

  const { isFocusModeOpen } = useUIStore();
  const isLoading = paged.isLoading;
  const effectiveViewMode = usePhoneView(params.view as ViewMode, "list-detail");

  // Convert library items to PaperResult[] for PaperCard/FocusMode
  const paperResults = useMemo(
    () => pageItems.map(libraryItemToPaperResult),
    [pageItems],
  );

  // In an organization's collection, how its members rated each paper there (#655), by the paper.
  const collectionRatings = useMemo(
    () => new Map(pageItems.flatMap((item) => (item.collection ? [[libraryCardId(item), { libraryItemId: item._id, average: item.rating, ratings: item.collection }] as const] : []))),
    [pageItems],
  );

  // In an organization's library, who saved each paper (#656), by the paper.
  // Papers like what's on the first page, the newest, on our index only: the saved papers it can name. Later pages have no
  // button, so it means the same search wherever it's offered.
  const ownIndex = useSearchSource() === "openscholar";
  const likeHref = useMemo(() => {
    if (!ownIndex || paged.page > 1) return null;
    const papers = pageItems.flatMap((item) => {
      const ref = parsePaperKey(item.paperKey);
      return ref?.source === "openalex" || ref?.source === "openscholar" ? [ref.work] : [];
    });
    return similarSearchHref(papers);
  }, [ownIndex, pageItems, paged.page]);
  const addedBy = useMemo(() => new Map(pageItems.flatMap((item) => (item.by ? [[libraryCardId(item), item.by] as const] : []))), [pageItems]);

  // In an organization's library outside a collection, how its members rated each paper themselves (#801): their average and who gave what.
  const memberRatings = useMemo(
    () => new Map(pageItems.flatMap((item) => (item.members && item.rating !== undefined ? [[libraryCardId(item), { libraryItemId: item._id, average: item.rating, ratings: item.members }] as const] : []))),
    [pageItems],
  );

  // The person's own ratings, from the server, for the cards and FocusMode; null marks a paper they haven't rated
  const serverRatingsMap = useMemo(
    () =>
      new Map(
        pageItems.map((item) => [libraryCardId(item), item.myRating ?? null]),
      ),
    [pageItems],
  );

  // Download handlers for PaperCard and FocusMode
  const handleDownloadItem = useCallback(
    (item: PaperResult, fmt: "json" | "csv") => {
      downloadLibraryItem(item, fmt);
    },
    [],
  );

  const handleDownloadEssentialItem = useCallback(
    (item: PaperResult, fmt: "json" | "csv") => {
      downloadLibraryEssentialItem(item, fmt);
    },
    [],
  );

  const clearSidebarFilters = useCallback(() => {
    setParams({
      rmin: null,
      rmax: null,
      sf: null,
      st: null,
      yf: null,
      yt: null,
      col: null,
      sort: "savedAt:desc",
    });
  }, [setParams]);

  const resetAllNarrowing = useCallback(() => {
    setRawSearch("");
    setParams({
      q: "",
      rmin: null,
      rmax: null,
      sf: null,
      st: null,
      yf: null,
      yt: null,
      col: null,
      sort: "savedAt:desc",
    });
  }, [setParams]);

  const pageResults = paperResults;
  const pageStart = paged.offset;
  const rangeStart = pageResults.length > 0 ? pageStart + 1 : 0;
  const rangeEnd = rangeStart + pageResults.length - 1;
  const exact = !narrowed ? totalCount : filteredTotalCount?.capped ? undefined : filteredTotalCount?.count;
  const filteredTotal = exact ?? (paged.hasPages || paged.isLoading ? undefined : pageItems.length);
  // A count that stopped before the end: at least this many, and at least what's been paged to.
  const filteredAtLeast =
    filteredTotal === undefined && filteredTotalCount?.capped
      ? Math.max(filteredTotalCount.count, pageStart + pageItems.length)
      : undefined;
  const totalPages =
    filteredTotal === undefined
      ? undefined
      : Math.max(1, Math.ceil(filteredTotal / PAGE_SIZE));

  const guest = selectedCollection?.guest;
  const workspace = useCurrentWorkspace();
  // In an open collection whose members rate in it, the cards' rating control is the person's rating there (#655).
  // A guest gives none in it, so theirs stays their own rating of the paper.
  const rateInCollection = useRateInCollection(params.col ? (params.col as Id<"collections">) : undefined);
  const collectionName = selectedCollection?.name;
  const ratesInCollection = !selectedCollection?.guest && collectionRatings.size > 0 && collectionName !== undefined;
  const collectionScope = useMemo(
    () =>
      ratesInCollection
        ? {
            name: collectionName,
            ratings: new Map([...collectionRatings].map(([paperId, rated]) => [paperId, rated.ratings.mine ?? null] as const)),
            rate: (paperId: string, rating: number | null) => {
              const rated = collectionRatings.get(paperId);
              if (rated) rateInCollection(rated.libraryItemId, rating);
            },
          }
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `rateInCollection` is a new function each render over the same mutation.
    [ratesInCollection, collectionName, collectionRatings],
  );

  // The heading as last settled: an opened collection's name once it's read, so a switch keeps the last one meanwhile and a cold visit shows none.
  const settledHeading = params.col ? (selectedCollection === undefined ? undefined : (selectedCollection?.name ?? t("title"))) : t("title");
  const [heading, setHeading] = useState(settledHeading);
  if (settledHeading !== undefined && settledHeading !== heading) setHeading(settledHeading);

  const sortLabelMap = useMemo<Record<LibrarySortCombined, string>>(
    () => ({
      "savedAt:desc": t("sortSavedAtDesc"),
      "savedAt:asc": t("sortSavedAtAsc"),
      "rating:desc": t("sortRatingDesc"),
      "rating:asc": t("sortRatingAsc"),
      "publicationYear:desc": t("sortPublicationYearDesc"),
      "publicationYear:asc": t("sortPublicationYearAsc"),
      "citedByCount:desc": t("sortCitationsDesc"),
      "citedByCount:asc": t("sortCitationsAsc"),
      "title:asc": t("sortTitleAsc"),
      "title:desc": t("sortTitleDesc"),
    }),
    [t],
  );

  const activeFilterLabels = useMemo(() => {
    const labels: string[] = [];

    if (params.rmin !== null || params.rmax !== null) {
      const min = params.rmin ?? 1;
      const max = params.rmax ?? 5;
      const ratingLabel =
        min === max
          ? tf("filterRatingRangeSingle", { min })
          : tf("filterRatingRangeMulti", { min, max });
      labels.push(`${t("sortRating")}: ${ratingLabel}`);
    }

    const savedFromDate = parseDateParam(params.sf);
    const savedToDate = parseDateParam(params.st);
    if (savedFromDate || savedToDate) {
      const formattedSavedRange =
        savedFromDate && savedToDate
          ? `${format.dateTime(savedFromDate, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })} → ${format.dateTime(savedToDate, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })}`
          : savedFromDate
            ? `${format.dateTime(savedFromDate, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}+`
            : format.dateTime(savedToDate!, {
                year: "numeric",
                month: "short",
                day: "numeric",
              });
      labels.push(`${t("filterDateSaved")}: ${formattedSavedRange}`);
    }

    if (params.yf !== null || params.yt !== null) {
      labels.push(
        `${t("filterYearRange")}: ${params.yf ?? "1900"} → ${params.yt ?? new Date().getFullYear()}`,
      );
    }

    if (params.sort !== "savedAt:desc") {
      labels.push(`${t("sortBy")}: ${sortLabelMap[params.sort]}`);
    }

    return labels;
  }, [
    format,
    params.rmax,
    params.rmin,
    params.sf,
    params.sort,
    params.st,
    params.yf,
    params.yt,
    selectedCollection,
    sortLabelMap,
    t,
    tf,
  ]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (params.rmin !== null || params.rmax !== null) count += 1;
    if (params.sf !== null || params.st !== null) count += 1;
    if (params.yf !== null || params.yt !== null) count += 1;
    if (params.col !== null) count += 1;
    if (params.sort !== "savedAt:desc") count += 1;
    return count;
  }, [
    params.col,
    params.rmax,
    params.rmin,
    params.sf,
    params.sort,
    params.st,
    params.yf,
    params.yt,
  ]);

  // A mistyped date in the address can still be cleared even when it gave no range.
  const hasNarrowingCriteria = narrowed || params.sf !== null || params.st !== null || params.col !== null;

  const isEmptyLibrary =
    !isLoading &&
    pageItems.length === 0 &&
    !hasNarrowingCriteria &&
    totalCount === 0;
  // A collection that was deleted, or isn't shared with the person, isn't a filter that found nothing: the page says which.
  // Until its read says which it is, an empty list says neither.
  const lostCollection = Boolean(params.col) && selectedCollection === null;
  const readingCollection = Boolean(params.col) && selectedCollection === undefined;
  const isNoResults =
    !isLoading && pageItems.length === 0 && hasNarrowingCriteria && !paged.hasPages && !lostCollection && !readingCollection;

  return (
    <TranslationContext.Provider value={{}}>
      <ScreeningContext.Provider value={{}}>
        <ServerRatingsContext.Provider value={serverRatingsMap}>
        <FocusMode
          isOpen={isFocusModeOpen}
          onClose={() => useUIStore.getState().setIsFocusModeOpen(false)}
          papers={paperResults}
          onDownloadItem={handleDownloadItem}
          onDownloadEssentialItem={handleDownloadEssentialItem}
        />

        <SidebarLayout
          sidebar={
            <LibraryFilterSidebar
              ratingRange={[params.rmin ?? 0, params.rmax ?? 5]}
              onRatingRangeChange={(range) => {
                const isDefault = range[0] <= 0 && range[1] >= 5;
                setParams({ rmin: isDefault ? null : range[0], rmax: isDefault ? null : range[1] });
              }}
              isRatingActive={params.rmin !== null || params.rmax !== null}
              savedDateRange={(() => {
                const from = parseDateParam(params.sf);
                const to = parseDateParam(params.st);
                if (!from && !to) return undefined;
                return { from, to } as DateRange;
              })()}
              onSavedDateRangeChange={(range) =>
                setParams({
                  sf: range?.from ? dateToParam(range.from) : null,
                  st: range?.to ? dateToParam(range.to) : null,
                })
              }
              isSavedDateActive={params.sf !== null || params.st !== null}
              yearRange={[params.yf ?? MIN_YEAR, params.yt ?? new Date().getFullYear()]}
              onYearRangeChange={(range) => {
                setParams({ yf: range[0], yt: range[1] });
              }}
              onYearToggleEnabled={(enabled) => {
                setParams({
                  yf: enabled ? params.yf ?? MIN_YEAR : null,
                  yt: enabled ? params.yt ?? new Date().getFullYear() : null,
                });
              }}
              isYearActive={params.yf !== null || params.yt !== null}
              publicationDateRange={publicationDateRange}
              onPublicationDateRangeChange={handlePublicationDateRangeChange}
              isPublicationDateActive={publicationDateRange !== undefined && (publicationDateRange.from !== undefined || publicationDateRange.to !== undefined)}
              collectionId={params.col}
              onCollectionChange={(id) => setParams({ col: id })}
              onManageCollections={() => openCollectionDialog("manage")}
              onNewCollection={() => openCollectionDialog("new")}
              sort={params.sort}
              onSortChange={(value) => setParams({ sort: value })}
              activeFilterCount={activeFilterCount}
              onClearAll={clearSidebarFilters}
            />
          }
        >
          <PageWrapper>
            <div className="container mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-6">
              <div className="space-y-6">
                <LibraryCommandCenter
                  // An open collection heads the command center; its name is no longer a filter chip.
                  title={heading}
                  // A collection shared with you from another workspace says whose it is and what you may do with it (#653).
                  meta={guest ? <GuestChips from={guest.from} role={guest.role} person /> : undefined}
                  // An open collection's Activity (#656), Move and Share, at the end of its heading: they are its workspace's, not a guest's.
                  // With no collection open, who else has the whole library open.
                  actions={
                    selectedCollection && !guest ? (
                      <>
                        {likeHref && <Button variant="ghost" size="sm" className="h-auto min-h-8 shrink gap-1.5 whitespace-normal rounded-lg px-2 py-1 text-muted-foreground hover:text-foreground" asChild><Link href={likeHref}><Compass className="h-3.5 w-3.5" />{ts("likeCollection")}</Link></Button>}
                        <ItemPresence kind="collection" id={selectedCollection._id} />
                        <ActivityButton kind="collection" id={selectedCollection._id} name={selectedCollection.name} />
                        <MoveButton kind="collection" id={selectedCollection._id} name={selectedCollection.name} />
                        <ShareButton kind="collection" id={selectedCollection._id} name={selectedCollection.name} guests={selectedCollection.guests ?? 0} />
                      </>
                    ) : !params.col && workspaceId ? (
                      <>
                        {likeHref && <Button variant="ghost" size="sm" className="h-auto min-h-8 shrink gap-1.5 whitespace-normal rounded-lg px-2 py-1 text-muted-foreground hover:text-foreground" asChild><Link href={likeHref}><Compass className="h-3.5 w-3.5" />{ts("likeLibrary")}</Link></Button>}
                        <ItemPresence kind="library" id={workspaceId} />
                      </>
                    ) : undefined
                  }
                  rawSearch={rawSearch}
                  onSearchChange={setRawSearch}
                  // In a collection the count is the collection's, for a guest and the owner alike: "1 / 36" read as one of the
                  // collection's 36. Filtered within it, it's out of the collection's papers.
                  totalCount={totalCount}
                  filteredCount={filteredTotal ?? filteredAtLeast}
                  filteredCountIsAtLeast={filteredAtLeast !== undefined}
                  activeFilterLabels={activeFilterLabels}
                  viewMode={params.view}
                  onViewModeChange={(mode) =>
                    setParams({ view: mode as LibraryViewMode })
                  }
                  onExportCSV={() => void handleExport("csv")}
                  onExportJSON={() => void handleExport("json")}
                  hasExportableResults={
                    !isExporting &&
                    !isEmptyLibrary &&
                    !isNoResults &&
                    (filteredTotal ?? filteredAtLeast ?? 0) !== 0
                  }
                />

                {isLoading && (
                  <LibraryItemSkeleton
                    count={
                      effectiveViewMode === "grid-2" ||
                      effectiveViewMode === "grid-3"
                        ? 6
                        : 4
                    }
                    viewMode={effectiveViewMode}
                  />
                )}

                {isEmptyLibrary && (
                  <LibraryEmptyState variant="empty-library" />
                )}

                {isNoResults && (
                  <LibraryEmptyState
                    variant="no-results"
                    onClearFilters={resetAllNarrowing}
                  />
                )}

                {lostCollection && !isLoading && <LibraryEmptyState variant="lost" onClearFilters={resetAllNarrowing} />}

                {/* A sparse filter can leave a page empty with more after it: the pager stays to reach them. */}
                {/* One that's gone takes its papers with it: the page of them still shown while the list catches up goes at once. */}
                {!isLoading && !lostCollection && (pageResults.length > 0 || paged.hasPages) && (
                  <>
                    {/* The page shown stays, dimmed and still, until the one it steps to arrives. */}
                    {/* Only the cards rate in the open collection. Focus mode keeps the person's own rating, on its stars, its shortcuts and its phone control alike. */}
                    <CollectionRatingContext.Provider value={collectionScope}>
                    <PaperCardList count={pageResults.length} className={cn(GRID_CLASSES[effectiveViewMode], paged.isStale && STALE_ROWS)}>
                      {pageResults.map((paper, index) => {
                        const globalIndex = pageStart + index;
                        return (
                          <PaperCard
                            key={paper.id}
                            result={paper}
                            resultIndex={globalIndex}
                            onDownloadItem={handleDownloadItem}
                            onDownloadEssentialItem={
                              handleDownloadEssentialItem
                            }
                            viewMode={effectiveViewMode}
                            extra={(() => {
                              const by = addedBy.get(paper.id);
                              const who = by ? <AddedBy {...by} compact={effectiveViewMode === "list-simple"} /> : null;
                              // Who rated in a collection is for anyone who reads it. Rating in it is its members', through the card's own rating control.
                              const rated = params.col ? collectionRatings.get(paper.id) : undefined;
                              // Outside a collection, an organization's library shows its members' average of their own ratings, beside yours.
                              const members = !rated && workspace ? memberRatings.get(paper.id) : undefined;
                              const ratings = rated ? <CollectionRatings collectionId={params.col as Id<"collections">} libraryItemId={rated.libraryItemId} average={rated.average} ratings={rated.ratings} />
                                : members ? <MembersAverage workspace={workspace!} libraryItemId={members.libraryItemId} average={members.average} ratings={members.ratings} /> : null;
                              if (!who) return ratings ?? undefined;
                              return <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">{who}{ratings}</span>;
                            })()}
                          />
                        );
                      })}
                    </PaperCardList>
                    </CollectionRatingContext.Provider>

                    <CommandCenterContainer>
                      <div className="relative flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-muted-foreground">
                          {/* An empty page between others has no range; the line keeps its height. */}
                          {pageResults.length === 0
                            ? "\u00a0"
                            : t("showingRange", {
                                start: rangeStart,
                                end: rangeEnd,
                                total:
                                  filteredTotal ??
                                  `${format.number(filteredAtLeast ?? pageStart + pageItems.length)}+`,
                              })}
                        </p>

                        {paged.hasPages && (
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={paged.previous}
                              disabled={!paged.canPrevious}
                              className="rounded-xl"
                            >
                              <ChevronLeft className="me-1 h-4 w-4" />
                              {t("previousPage")}
                            </Button>

                            <span className="min-w-[110px] text-center text-sm text-muted-foreground">
                              {format.number(paged.page)}
                              {totalPages === undefined
                                ? ` / ${format.number(paged.page)}+`
                                : ` / ${format.number(Math.max(paged.page, totalPages))}`}
                            </span>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={paged.next}
                              disabled={!paged.canNext}
                              className="rounded-xl"
                            >
                              {t("nextPage")}
                              <ChevronRight className="ms-1 h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </CommandCenterContainer>
                  </>
                )}
              </div>
            </div>
          </PageWrapper>
        </SidebarLayout>
        {/* Outside the layout, whose phone tabs show the sidebar or the results, never both: the sidebar opens them. A collection made here opens, as a new folder does. */}
        <NewCollectionDialog open={collectionDialog === "new"} onOpenChange={(open) => setCollectionDialog(open ? "new" : null)} onCreated={(id) => setParams({ col: id })} returnFocus={() => dialogOpener.current} />
        <ManageCollectionsDialog manage={manage} open={collectionDialog === "manage"} onOpenChange={(open) => setCollectionDialog(open ? "manage" : null)} onNew={() => setCollectionDialog("new")} returnFocus={() => dialogOpener.current} />
        </ServerRatingsContext.Provider>
      </ScreeningContext.Provider>
    </TranslationContext.Provider>
  );
}
