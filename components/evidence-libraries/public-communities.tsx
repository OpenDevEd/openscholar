"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/convex/_generated/api";
import { CommandCenterPagination } from "@/components/command-center/command-center-pagination";
import { SearchX } from "@/components/icons";
import { AutoHeight } from "@/components/ui/auto-height";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCursorPageAt } from "@/lib/hooks/use-cursor-page";
import { PUBLIC_PER_PAGE } from "@/lib/evidence-libraries/directory";
import type { Preloaded } from "convex/react";
import { preloadedQueryResult } from "convex/nextjs";
import { cn } from "@/lib/utils";
import { LIST_FILTER, ListEmpty, ListLoading, STALE_ROWS } from "./list-controls";
import { CommunityCard } from "./community-card";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useWorkspace } from "@/lib/workspaces/url";

const PER_PAGE = PUBLIC_PER_PAGE;
/** Two rows of cards and the pager under them (its top padding and buttons, and its margin): the place held while the first are read. */
const FULL_PAGE_WITH_PAGER = "min-h-[calc(6*var(--card-h)+5rem+4.5rem)] @xl/public:min-h-[calc(3*var(--card-h)+2rem+4.5rem)] @4xl/public:min-h-[calc(2*var(--card-h)+1rem+4.5rem)]";
const SORTS = ["newest", "name", "records"] as const;
type Sort = (typeof SORTS)[number];

/** Every public community, as cards, a page at a time, sorted and searched on the server (#1090), for anyone, signed in or not. */
export function PublicCommunities({ search, preloaded, heading, signedIn = false, preloadedStanding }: {
  search: string;
  preloaded?: Preloaded<typeof api.evidenceLibraries.directory.directory>;
  /** Signed in, each card's corner says where the person stands with it: Apply, Applied, or nothing for one they're in. */
  signedIn?: boolean;
  /** Where the person stands with the cards of the server's first page, read with the page. */
  preloadedStanding?: Preloaded<typeof api.evidenceLibraries.applications.standing>;
  /** In place of the title, such as the tabs that switch to Your submissions. The title stays for screen readers. */
  heading?: ReactNode;
}) {
  const t = useTranslations("libraryList.directory");
  const [sort, setSort] = useState<Sort>("newest");
  const live = useCursorPageAt("page", api.evidenceLibraries.directory.directory, { sort, ...(search ? { search } : {}) }, PER_PAGE, { open: true });
  // The server's first page, newest first, until the live one arrives: the cards are there from the first frame.
  const first = preloaded && live.isLoading && live.page === 1 && sort === "newest" && !search ? preloadedQueryResult(preloaded) : undefined;
  const read = first ? { ...live, items: first.page, isLoading: false, hasPages: !first.isDone } : live;
  // Where the person stands with each card shown, read for the page of cards; the first page's comes with the page.
  const workspaceId = useWorkspace();
  const ids = read.items.map((community) => community._id);
  const standingLive = useProtectedQuery(api.evidenceLibraries.applications.standing, signedIn && workspaceId && ids.length ? { workspaceId, libraryIds: ids } : "skip").data;
  const standingRead = standingLive ?? (preloadedStanding ? preloadedQueryResult(preloadedStanding) : undefined);
  const standing = new Map((standingRead?.page ?? []).map((row) => [row.libraryId as string, row]));
  return (
    <section aria-labelledby="public-communities" className="@container/public flex min-w-0 flex-col p-4 sm:p-5" style={{ "--card-h": "17.25rem" } as React.CSSProperties}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="public-communities" className={heading ? "sr-only" : "text-base font-semibold"}>{t("title")}</h2>
        {heading}
        <Select value={sort} onValueChange={(value) => setSort(value as Sort)}>
          <SelectTrigger size="sm" aria-label={t("sortLabel")} className={cn("w-36", LIST_FILTER)}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {SORTS.map((key) => <SelectItem key={key} value={key}>{t(`sort.${key}`)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {/* What a community is, for someone who has never met one. */}
      <p className="-mt-2 mb-4 max-w-prose text-sm text-muted-foreground">{t("intro")}</p>
      {/* The cards arrive after the page: the grid slides to their height instead of moving what's below in one frame. */}
      <AutoHeight>
        {/* Until the cards are read, two rows of them and a pager hold their place; more slide the page longer below the window. */}
        {read.isLoading ? <div className={cn("grid place-items-center", FULL_PAGE_WITH_PAGER)}><ListLoading label={t("loading")} /></div> : read.items.length ? (
          // A full page's height while there are pages, so a short last page keeps the pager where it was.
          // Another sort, search or page is a new list: its cards fade in, in place of each card's text changing where it stood.
          <ul
            key={read.items.map((community) => community._id).join(",")}
            // One column of the panel's width on a phone: an implicit column would be as wide as a card's whole name.
            className={cn("grid grid-cols-1 content-start gap-4 @xl/public:grid-cols-2 @4xl/public:grid-cols-3", read.isStale && STALE_ROWS)}
            inert={read.isStale || undefined}
          >
            {read.items.map((community) => <CommunityCard key={community._id} community={community} signedIn={signedIn} standing={standing.get(community._id)} />)}
          </ul>
        ) : (
          <ListEmpty icon={SearchX}>{search ? t("noMatches") : t("none")}</ListEmpty>
        )}
        {read.hasPages && (
          <CommandCenterPagination
            className="mt-4"
            currentPage={read.page}
            itemLabel="communities"
            // While another sort or search is read, the pager keeps saying there's more, as the page it shows did.
            steps={{ canPrevious: read.canPrevious, canNext: read.canNext || (read.isStale && read.hasPages), onPrevious: read.previous, onNext: read.next, offset: read.offset, shown: read.items.length }}
          />
        )}
      </AutoHeight>
    </section>
  );
}
