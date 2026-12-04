"use client";

import React, { useState } from "react";
import { TwoColumnLayout } from "@/components/layout/two-column-layout";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/lib/hooks";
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
          {/* The app's segmented switch, not a filled bar. */}
          <div className="border-b bg-background p-2" hidden={sidebarHidden}>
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

          {/* Both tabs stay mounted, the hidden one inert: a switch keeps each one's scroll, typing and anything on its way. */}
          <div className="flex-1 relative overflow-hidden">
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
