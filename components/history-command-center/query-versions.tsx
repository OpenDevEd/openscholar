"use client";

import { useState, type FocusEvent } from "react";
import { useTranslations, useFormatter, useNow } from "next-intl";
import { BookmarkPlus, Copy, History, Trash2 } from "@/components/icons";
import { BookmarkForm, bookmarkable } from "@/components/command-center";
import { EntryAction, EntryAside } from "@/components/command-center/entry";
import { useSearchHistoryStore } from "@/lib/store";
import { useAppToast } from "@/lib/toast";
import type { QueryHistoryEntry, SearchResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { QueryText } from "@/components/ui/query-text";
import { OQL_FIELD } from "@/lib/openalex/oql";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TooltipHint } from "@/components/ui/tooltip";
import { useSearchHistoryEntries } from "@/lib/research/history";
import { usePrepareControl } from "@/lib/hooks/use-prepare-control";

export function QueryVersions({ item, open, setOpen, readOnly }: {
  item: SearchResult;
  open: boolean;
  setOpen: (next: boolean) => void;
  readOnly: boolean;
}) {
  const th = useTranslations("historyPage");
  const label = th("queryHistory");
  const [wanted, setWanted] = useState(false);
  const prepare = usePrepareControl(() => setWanted(true), () => setWanted(false));
  // Keep the same read through the closing animation while Radix hands focus
  // back to the trigger. A click elsewhere lets it go when the list unmounts.
  const [present, setPresent] = useState(false);
  const history = useSearchHistoryEntries(item, "query", wanted || open || present);

  return (
    <Popover open={open && !history.isLoading} onOpenChange={(next) => !next && setOpen(false)}>
      <TooltipHint label={label}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className="relative z-10 inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground"
            {...prepare}
            // WebKit would blur a focused trigger before the click, dropping the read.
            onMouseDown={(event) => {
              if (event.button === 0 && event.currentTarget === document.activeElement) event.preventDefault();
            }}
            // Release the tap and open in the same update to keep the subscription.
            // A second click must still cancel while the queries load.
            onClick={(event) => {
              event.preventDefault();
              prepare.onClick(event);
              setOpen(!open);
            }}
          >
            <History aria-hidden className="size-3.5" />
            {item.queryHistoryCount}
          </button>
        </PopoverTrigger>
      </TooltipHint>
      <PopoverContent
        align="start"
        collisionPadding={16}
        className="w-[min(36rem,calc(100vw-2rem))] overflow-hidden p-0"
        // Focus the list itself, not its first action, so no row looks pointed at on opening.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          setPresent(true);
          (event.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={() => setPresent(false)}
      >
        <VersionList
          similarTo={item.similarTo}
          queryHistory={history.entries}
          total={history.total}
          onLoadOlder={history.hasOlder ? history.loadOlder : undefined}
          searchId={item.id}
          readOnly={readOnly}
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * The queries a search has had, newest first and numbered in the order they
 * were made; the highest number is the query the search has now.
 */
function VersionList({
  queryHistory,
  total,
  onLoadOlder,
  searchId,
  readOnly,
  similarTo,
}: {
  /** The newest queries; older ones are read as the list is scrolled to its end. */
  queryHistory: QueryHistoryEntry[];
  total: number;
  onLoadOlder?: () => void;
  searchId: string;
  readOnly?: boolean;
  similarTo?: string[];
}) {
  const toast = useAppToast();
  const tc = useTranslations("common");
  const tToast = useTranslations("toast");
  const format = useFormatter();
  const now = useNow();
  const [bookmarking, setBookmarking] = useState<string | null>(null);
  const removeQueryHistoryEntry = useSearchHistoryStore((state) => state.removeQueryHistoryEntry);

  // A tooltip opened by keyboard focus would take the first Escape from the popover.
  const noTooltipOnFocus = { onFocus: (event: FocusEvent) => event.preventDefault() };

  const copy = async (query: string) => {
    try {
      await navigator.clipboard.writeText(query);
    } catch {
      toast.clipboard.copyFailed(tToast("entityQuery"));
    }
  };

  return (
    <ol
      className="max-h-[min(20rem,var(--radix-popover-content-available-height))] divide-y divide-border-subtle overflow-y-auto"
      onScroll={onLoadOlder && ((event) => {
        const list = event.currentTarget;
        if (list.scrollTop + list.clientHeight >= list.scrollHeight - 48) onLoadOlder();
      })}
    >
      {[...queryHistory].reverse().map((entry, index) => {
        const key = `${entry.timestamp}-${entry.query}`;
        const current = index === 0;
        return (
          <li
            key={key}
            data-entry
            data-active={bookmarking === key || undefined}
            aria-current={current || undefined}
            className="group/entry relative flex items-start gap-3 px-3 py-2.5"
          >
            <span
              aria-hidden
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-medium tabular-nums",
                current ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
              )}
            >
              {total - index}
            </span>
            {bookmarking === key ? (
              <BookmarkForm query={entry.query} onDone={() => setBookmarking(null)} className="flex-1" />
            ) : (
              <>
                <QueryText query={entry.query} oql={entry.field === OQL_FIELD} className="block min-w-0 flex-1 py-0.5 text-sm [overflow-wrap:anywhere]" />
                <EntryAside meta={<time dateTime={entry.timestamp}>{format.relativeTime(new Date(entry.timestamp), now)}</time>} className="h-6">
                  <EntryAction label={tc("copyQuery")} icon={Copy} onClick={() => void copy(entry.query)} {...noTooltipOnFocus} />
                  {!readOnly && bookmarkable(entry.query, entry.field, similarTo) && <EntryAction label={tc("saveAsBookmark")} icon={BookmarkPlus} onClick={() => setBookmarking(key)} {...noTooltipOnFocus} />}
                  {!readOnly && !current && <EntryAction label={tc("delete")} icon={Trash2} danger onClick={() => removeQueryHistoryEntry(searchId, entry)} {...noTooltipOnFocus} />}
                </EntryAside>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
