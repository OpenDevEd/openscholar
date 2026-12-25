"use client";

import React, { useState } from "react";
import { TwoColumnLayout } from "@/components/layout/two-column-layout";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/lib/hooks/use-media-query";
import { motion } from "motion/react";
import { subtleSpring } from "@/lib/animation-config";
import { FileText, ListFilter } from "@/components/icons";
import { useTranslations } from "next-intl";

interface SidebarLayoutProps {
  sidebar: React.ReactNode;
  children: React.ReactNode;
  sidebarTabLabel?: string;
  contentTabLabel?: string;
  /** On a phone, no tabs: the page has nothing for the sidebar to do. On a wider screen the sidebar hides itself. */
  sidebarHidden?: boolean;
  /** On a phone, a change of this shows the page's own tab again: a layout kept across pages arriving at another one. */
  page?: string;
}

export function SidebarLayout({
  sidebar,
  children,
  sidebarTabLabel,
  contentTabLabel,
  sidebarHidden = false,
  page,
}: SidebarLayoutProps) {
  const tc = useTranslations("common");
  const isMobile = useIsMobile();

  const [chosenTab, setActiveTab] = useState<"content" | "sidebar">("content");
  const [pageShown, setPageShown] = useState(page);
  if (page !== pageShown) {
    setPageShown(page);
    setActiveTab("content");
  }
  const activeTab = sidebarHidden ? "content" : chosenTab;

  if (isMobile) {
    return (
      <div className="flex flex-col flex-1 w-full h-full">
        <Tabs
          value={activeTab}
          onValueChange={(value) =>
            setActiveTab(value as "content" | "sidebar")
          }
          className="flex flex-col flex-1 h-full gap-0"
        >
          {/* The app's segmented switch, not a filled bar. It sticks under the app's own top bars when the page itself
              scrolls (a short page under a swipe), as they do, so it never slides under them. */}
          <div className="sticky top-[var(--app-navbar-height)] z-20 shrink-0 border-b bg-background p-2" hidden={sidebarHidden}>
            <TabsList className="h-10 w-full">
              <TabsTrigger value="content">
                <FileText />
                {contentTabLabel ?? tc("results")}
              </TabsTrigger>
              <TabsTrigger value="sidebar">
                <ListFilter />
                {sidebarTabLabel ?? tc("filters")}
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Both tabs stay mounted, the hidden one inert: a switch keeps each one's scroll, typing and anything on its way.
              Their own layer, so nothing raised inside a tab (the home page's sign-in card) draws over the switch as it sticks.
              While a tab holds something drawn over the whole app (the question stage, `data-over-app`), the layer rises to
              its level, or the app's top bars and the switch would draw over it. */}
          <div className="flex-1 relative isolate overflow-hidden has-[[data-over-app]]:z-(--z-over-app)">
            {(["content", "sidebar"] as const).map((tab) => {
              const shown = activeTab === tab;
              // The hidden one waits off to its own side: the results to the left, the filters to the right.
              const aside = tab === "content" ? -40 : 40;
              return (
                <motion.div
                  key={tab}
                  initial={false}
                  animate={{ x: shown ? 0 : aside, opacity: shown ? 1 : 0 }}
                  transition={subtleSpring}
                  inert={!shown}
                  className="absolute inset-0 overflow-auto"
                >
                  {tab === "content" ? children : sidebar}
                </motion.div>
              );
            })}
          </div>
        </Tabs>
      </div>
    );
  }

  return <TwoColumnLayout leftColumn={sidebar} rightColumn={children} />;
}
