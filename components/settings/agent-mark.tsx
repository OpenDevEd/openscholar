"use client";

import { preload } from "react-dom";
import { FadeImage } from "@/components/ui/fade-image";
import { agents } from "@/lib/agent-access";
import { Tile } from "./parts";
import { KeyRound, Plug } from "@/components/icons";
import claude from "@/marketing/public/agents/claude-color.svg";
import codex from "@/marketing/public/agents/codex-color.svg";
import cursor from "@/marketing/public/agents/cursor.svg";
import gemini from "@/marketing/public/agents/gemini-color.svg";
import opencode from "@/marketing/public/agents/opencode.svg";
import openclaw from "@/marketing/public/agents/openclaw-color.svg";

const marks = { "claude-color": claude, "codex-color": codex, cursor, "gemini-color": gemini, opencode, "openclaw-color": openclaw };

export function preloadAgents() {
  for (const mark of Object.values(marks)) preload(mark.src, { as: "image" });
}
export function AgentMark({ id, isKey }: { id: string; isKey?: boolean }) {
  if (isKey) return <Tile icon={KeyRound} tint="#8b84e8" />;
  const agent = agents.find((a) => a.id === id);
  if (/^\p{Extended_Pictographic}\uFE0F?$/u.test(id)) return <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl border text-xl">{id}</span>;
  if (!agent) return <Tile icon={Plug} tint="#60a5fa" />;
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-black/10 bg-white shadow-xs">
      <FadeImage src={marks[agent.mark].src} className="size-[26px]" />
    </span>
  );
}
