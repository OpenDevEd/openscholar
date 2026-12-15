import { FileSearch, KeyRound, ListFilter, MessageSquare, Search, TranslateIcon, Undo2, type AppIcon } from "@/components/icons";

export type Kind = "chat" | "extraction" | "screening" | "search" | "translation" | "wallet_api" | "refund";
export const KINDS: Record<Kind, { icon: AppIcon; tint: string }> = {
  chat: { icon: MessageSquare, tint: "#a78bfa" },
  extraction: { icon: FileSearch, tint: "#60a5fa" },
  screening: { icon: ListFilter, tint: "#34d399" },
  search: { icon: Search, tint: "#d9a27c" },
  translation: { icon: TranslateIcon, tint: "#f472b6" },
  wallet_api: { icon: KeyRound, tint: "#2dd4bf" },
  refund: { icon: Undo2, tint: "#94a3b8" },
};
