"use client";

import { useState, type MouseEventHandler, type ReactNode } from "react";
import { CommandCenterContainer } from "@/components/command-center/command-center-container";
import { StickyPageHeader } from "@/components/layout/sticky-page-header";
import { cn } from "@/lib/utils";
import { PanelHeader } from "./configuration/panel-header";
import { ListLoading } from "./list-controls";
import { EvidenceLibrariesIcon, type AppIcon } from "@/components/icons";

/**
 * The page frame shared by the library, topic, author, history and bookmark
 * pages: the sticky command bar, then one elevated card holding the page.
 *
 * Tabs and filters render in both places and CSS shows one copy, so nothing
 * moves after load. Whatever the bar cannot fit at the page's width shows in the
 * card's toolbar instead: filters first, then tabs.
 */
export function LibraryPageShell({
  icon = EvidenceLibrariesIcon,
  image,
  title,
  backHref,
  backLabel,
  onBackClick,
  trail,
  titleAside,
  tabs,
  filters,
  actions,
  intro,
  stickyIntro = false,
  fill = false,
  filtersInCard = false,
  allowOverflow = false,
  wide = false,
  children,
}: {
  icon?: AppIcon | null;
  image?: string | null;
  title: string;
  backHref?: string;
  backLabel?: string;
  /** Called with the back link's click before it navigates, for a page that can step back in history instead. */
  onBackClick?: MouseEventHandler<HTMLAnchorElement>;
  /** The pages above this one, nearest last: a labelled trail before the title. */
  trail?: Array<{ label: string; href: string }>;
  titleAside?: ReactNode;
  tabs?: ReactNode;
  filters?: ReactNode;
  actions?: ReactNode;
  /** The top of a detail page's card, above the toolbar and the list. */
  intro?: ReactNode;
  /** Keep the intro under the page's bar while the page scrolls, from a laptop's width: for one that holds the page's own tabs. */
  stickyIntro?: boolean;
  /**
   * From a laptop's width the card takes the window's height under the page's bar, and what is in it scrolls inside it
   * instead of the page: a workbench, such as the page a screening is voted on. The card is a column, so its content
   * takes the room the intro leaves with `min-h-0 flex-1`. A window too short for it scrolls as any page does.
   */
  fill?: boolean;
  /** Keep the filters in the card at every width, for a search that belongs to one tab's list. */
  filtersInCard?: boolean;
  /** Let the card's content overflow, for a sticky footer or popovers inside it. */
  allowOverflow?: boolean;
  /** Work across the whole window, not the site's 72rem strip: the open screening. */
  wide?: boolean;
  children: ReactNode;
}) {
  // A tab can drop its filters. The last ones stay rendered while their row closes.
  const [keptFilters, keepFilters] = useState(filters);
  if (filters && filters !== keptFilters) keepFilters(filters);
  const cardFilters = filters || keptFilters;
  const filtersInBar = !filtersInCard && filters;
  // Until the container has a width, keep the duplicate controls out of
  // the tab order and leave the row unsized. Otherwise Firefox slides an
  // initially open row shut as soon as it measures a wide page.
  // A tab's own search stays in the card. Let its outer row size normally
  // under the tabs or WebKit can clip the search when the tabs wrap.
  const cardToolbar = filtersInCard && filters ? `${OPEN} @max-3xl:block` : filtersInBar
    ? "invisible @max-6xl:visible @max-6xl:grid-rows-[1fr] @max-6xl:motion-safe:transition-[grid-template-rows] @6xl:grid-rows-[0fr]"
    : "invisible @max-3xl:visible @max-3xl:grid-rows-[1fr] @max-3xl:motion-safe:transition-[grid-template-rows] @3xl:grid-rows-[0fr]";
  return (
    <div className={cn("@container w-full pb-16", fill && "lg:pb-0")}>
      <StickyPageHeader wide={wide}>
        <PanelHeader
          icon={icon}
          image={image}
          title={title}
          backHref={backHref}
          backLabel={backLabel}
          onBackClick={onBackClick}
          trail={trail}
          titleAside={titleAside}
          tabs={tabs}
          filters={filtersInBar}
        >
          {actions}
        </PanelHeader>
      </StickyPageHeader>

      {/* A wide page stops short of the assistant's button in the window's corner, so nothing in its card is ever under it. */}
      {/* A wide page grows with the window up to the width it has on a 1080p screen (1920px, less the 5rem sidebar), and centres past that, so a 4K screen does not push everything to its edges. */}
      <div className={wide ? "mx-auto w-full max-w-[115rem] p-4 sm:p-6 lg:pe-[5.5rem]" : "container mx-auto max-w-6xl p-4 sm:p-6"}>
        {/* Its pages come from the server (papers, topics, authors): the card rises in CSS from the first paint, not once the code loads. */}
        <CommandCenterContainer allowOverflow={allowOverflow} serverDrawn className={fill ? FILL : undefined}>
          {intro ? <div className={cn("border-b border-border-subtle", stickyIntro && "rounded-t-2xl bg-card lg:sticky lg:top-[calc(var(--app-navbar-height)+var(--page-header-height,4rem))] lg:z-20")}>{intro}</div> : null}
          {tabs || cardFilters ? (
            <Collapse className={cardToolbar}>
              <div className="group/toolbar flex flex-wrap items-center gap-x-3 border-b border-border-subtle p-4">
                {/* A view switch hides on a phone or tablet, and takes its row with it. */}
                {tabs ? <div className="-mx-1 max-w-full overflow-x-auto px-1 @3xl:hidden max-lg:has-[[data-view-switch]]:hidden">{tabs}</div> : null}
                {cardFilters ? (
                  <Collapse className={cn("w-full min-w-0 @lg:w-auto @lg:flex-1", filters ? OPEN : CLOSED)}>
                    {/* Filters sit beside the tabs in equal columns. On a phone they go two to a row, and a lone or leading filter takes the full row. */}
                    <div className={cn("grid gap-2 [&>*]:w-full [&_input]:w-full @max-lg:grid-cols-2 @max-lg:[&>:only-child]:col-span-2 @max-lg:[&>:first-child:nth-last-child(3)]:col-span-2", tabs && "pt-3 @lg:pt-0 max-lg:group-has-[[data-view-switch]]/toolbar:pt-0", filtersInCard ? "@lg:ms-auto @lg:w-64" : "@lg:grid-flow-col @lg:auto-cols-fr")}>
                      {cardFilters}
                    </div>
                  </Collapse>
                ) : null}
              </div>
            </Collapse>
          ) : null}
          {children}
        </CommandCenterContainer>
      </div>
    </div>
  );
}

// The 3rem is the padding over and under the card.
const FILL = "lg:flex lg:h-[calc(100dvh-var(--app-navbar-height)-var(--page-header-height,4rem)-3rem)] lg:min-h-[30rem] lg:flex-col";
// Only a closing row delays hiding its contents. Open filters inherit the
// toolbar's visibility immediately, including when it finishes closing.
const OPEN = "grid-rows-[1fr] motion-safe:transition-[grid-template-rows]";
const CLOSED = "invisible grid-rows-[0fr]";

/**
 * Opens and closes its content by height instead of jumping. While closed it is
 * hidden from focus and screen readers; the clip margin keeps focus rings whole.
 */
function Collapse({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={cn("grid transition-[grid-template-rows,visibility] duration-200 ease-out motion-reduce:transition-none", className)}>
      <div className="min-h-0 overflow-clip [overflow-clip-margin:4px]">{children}</div>
    </div>
  );
}

/**
 * The page frame, empty, with the list spinner in its card: what a page shows
 * while it loads, so the bar and card are already in place when the content
 * arrives and nothing jumps.
 */
export function PageFrameLoading({ label }: { label: string }) {
  return (
    <LibraryPageShell icon={null} title="">
      <ListLoading label={label} />
    </LibraryPageShell>
  );
}
