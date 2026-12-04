"use client";

import React, { useEffect } from "react";
import { FilterCountControl } from "./filter-count-control";
import { motion, AnimatePresence } from "motion/react";
import { Filter, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { sidebarSpring, hoverSpring } from "@/lib/ui/sidebar-motion";
import { useLocale, useTranslations } from "next-intl";
import { isRightToLeft } from "@/lib/i18n/locale-map";

/** Its width open, and folded to the strip that holds its button. */
const EXPANDED_WIDTH = 320;
const COLLAPSED_WIDTH = 48;

interface FilterSidebarProps {
  /** Page-specific filter content rendered in the scrollable area */
  children: React.ReactNode;
  /** Number of active filters -- drives badge display */
  activeFilterCount: number;
  /** Called when user clicks the clear button */
  onClearAll: () => void;
  /** Whether it is folded to its strip. */
  collapsed: boolean;
  /** False until a remembered state is read: nothing is drawn before, so it doesn't open and then fold. */
  hydrated: boolean;
  /** Opens or folds it. */
  onToggle: () => void;
  /** Slides it shut to nothing, buttons and all: for a page with nothing for it to filter. */
  away?: boolean;
  /** Dimmed and still, buttons and all: what it shows isn't the page's own yet. */
  still?: boolean;
}

/**
 * Generic sidebar chrome shell.
 *
 * Provides the visual sidebar frame (glassmorphic background, collapse animation,
 * floating controls with badge/clear/toggle, scrollable content area) without
 * any knowledge of specific filters. Page-specific filter content is passed
 * via `children`.
 */
export function FilterSidebar({
  children,
  activeFilterCount,
  onClearAll,
  collapsed: isCollapsed,
  hydrated,
  onToggle: toggle,
  away = false,
  still = false,
}: FilterSidebarProps) {
  const t = useTranslations("sidebarLayout");
  const locale = useLocale();

  // Keyboard shortcut: Ctrl+Shift+F (or Cmd+Shift+F) to toggle sidebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        toggle();
      }
    };
    // Gone or still, it isn't there to open: the shortcut would only flip the remembered state behind it.
    if (away || still) return;
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggle, away, still]);

  // Not drawn until its remembered state is read. On a phone its callers show the filters in a tab instead.
  if (!hydrated) return null;

  // When collapsed it slides towards the page's edge, so only the strip is visible.
  const shownWidth = away ? 0 : isCollapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;
  const offset = EXPANDED_WIDTH - shownWidth;
  const translateX = away || isCollapsed ? (isRightToLeft(locale) ? offset : -offset) : 0;

  return (
    <div
      className="h-full relative"
      inert={away || still}
      style={{
        width: shownWidth,
        // Dimmed here, not on the sliding aside: one element doesn't both slide and fade.
        opacity: still ? 0.5 : 1,
        transition: `width ${sidebarSpring.stiffness}ms ease-out, opacity 200ms ease-out`,
      }}
    >
      {/* Sidebar that translates */}
      <motion.aside
        className={cn(
          "h-full flex flex-col overflow-hidden absolute end-0 top-0 bottom-0",
          "bg-background",
          "border-s border-border-subtle"
        )}
        initial={false}
        animate={{ x: translateX }}
        transition={sidebarSpring}
        style={{ width: EXPANDED_WIDTH }}
      >
        {/* Subtle gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-br from-primary/[0.02] via-transparent to-transparent pointer-events-none" />

        {/* Floating controls in top-right corner */}
        <div className="absolute top-3 end-3 z-10 flex items-center gap-1 rounded-lg border border-border-subtle bg-card p-1">
          <AnimatePresence>
            {activeFilterCount > 0 && (
              <FilterCountControl
                count={activeFilterCount}
                onClearAll={onClearAll}
                orientation="row"
              />
            )}
          </AnimatePresence>
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <motion.div
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                transition={hoverSpring}
              >
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggle}
                  aria-label={isCollapsed ? t("expandFilters") : t("collapseFilters")}
                  className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-all duration-200"
                >
                  <motion.div
                    animate={{ rotate: 0 }}
                    whileHover={{ rotate: isCollapsed ? 90 : -90 }}
                    transition={{ duration: 0.3 }}
                  >
                    <Filter className="h-4 w-4" />
                  </motion.div>
                </Button>
              </motion.div>
            </TooltipTrigger>
            <TooltipContent side="left">
              {isCollapsed ? t("expandFilters") : t("collapseFilters")}
            </TooltipContent>
          </Tooltip>
        </div>

        {/* At rest the edge with more fades to say the list scrolls; the bar shows only while the pointer is over it. */}
        <ScrollArea shades type="hover" className="min-h-0 flex-1">
          {children}
        </ScrollArea>
      </motion.aside>

      {/* Fixed controls that stay visible when collapsed */}
      <AnimatePresence>
        {isCollapsed && !away && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute top-4 end-0 z-20 flex flex-col items-center gap-2"
          >
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <motion.div
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  transition={hoverSpring}
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggle}
                    aria-label={t("expandFilters")}
                    className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-all duration-200"
                  >
                    <motion.div
                      animate={{ rotate: 0 }}
                      whileHover={{ rotate: 90 }}
                      transition={{ duration: 0.3 }}
                    >
                      <Filter className="h-4 w-4" />
                    </motion.div>
                  </Button>
                </motion.div>
              </TooltipTrigger>
              <TooltipContent side="left">
                {t("expandFilters")}
              </TooltipContent>
            </Tooltip>

            {/* Filter count badge and clear button */}
            {activeFilterCount > 0 && (
              <FilterCountControl
                count={activeFilterCount}
                onClearAll={onClearAll}
                orientation="column"
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
