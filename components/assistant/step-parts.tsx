"use client";

import { createContext } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AuthorsIcon, Compass, FileSearch, Globe, type AppIcon } from "@/components/icons";
import { RECORD_KINDS } from "@/components/record-kinds";
import { ZoteroIcon } from "@/components/icons/zotero-icon";
import type { Kind } from "@/lib/assistant/actions";
import { cn } from "@/lib/utils";

/** Each kind's icon, the same as everywhere in the app, and its colour, which only the assistant uses (components/record-kinds.ts). `other` is an action on no one record. */
export const KIND = {
  web: { icon: Globe, tint: "var(--kind-web)" },
  file: { icon: FileSearch, tint: "var(--kind-file)" },
  search: RECORD_KINDS.search,
  paper: RECORD_KINDS.paper,
  collection: RECORD_KINDS.collection,
  screening: RECORD_KINDS.screening,
  extraction: RECORD_KINDS.extraction,
  chat: RECORD_KINDS.chat,
  library: RECORD_KINDS.library,
  topic: RECORD_KINDS.topic,
  zotero: { icon: ZoteroIcon, tint: "var(--kind-zotero)" },
  author: { icon: AuthorsIcon, tint: "var(--kind-author)" },
  other: { icon: Compass, tint: "var(--muted-foreground)" },
} satisfies Record<Kind, { icon: AppIcon; tint: string }>;

/** A tinted icon square; the tile of the model cards, one size down. */
export function KindTile({ kind, size = "md", working, className }: { kind: Kind; size?: "sm" | "md"; working?: boolean; className?: string }) {
  const { icon: Icon, tint } = KIND[kind];
  const reduceMotion = useReducedMotion();
  return (
    <motion.span
      animate={working && !reduceMotion ? { scale: [1, 1.08, 1] } : { scale: 1 }}
      transition={working ? { duration: 1.1, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
      className={cn("flex shrink-0 items-center justify-center", size === "sm" ? "size-5 rounded-md" : "size-9 rounded-xl", className)}
      style={{ backgroundColor: `color-mix(in oklab, ${tint} 18%, transparent)`, color: tint }}
    >
      <Icon className={size === "sm" ? "size-3" : "size-4"} />
    </motion.span>
  );
}

/** What the credits a card's top-up is for: the call that waits, as the Add credits sheet names it. */
export type Waiting = { kind: Kind; title: string; credits: number };
/** Opens the Add credits sheet over the panel, for a call that waits on a balance too low for it. */
export const AddCredits = createContext<(waiting: Waiting) => void>(() => {});
