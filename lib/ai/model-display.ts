import type { Effort } from "./core/call-options";

/**
 * Display helpers for chat model rows. Centralised so the composer
 * picker, the retry tooltip, and any future surface (settings,
 * leaderboards, etc.) all show the model the same way.
 */

/**
 * OpenRouter-sourced rows arrive as "OpenAI: GPT-5.4 Mini". The
 * provider glyph already carries that information visually, so strip
 * the prefix for a cleaner row.
 */
export function stripProviderPrefix(name: string): string {
  const idx = name.indexOf(": ");
  return idx >= 0 ? name.slice(idx + 2) : name;
}

/** Model summaries list their inputs. Catalog rows carry a string such as "text+image+file->text". */
export function modelInputs(model?: { inputModalities?: string[]; modality?: string }) {
  return model?.inputModalities ?? model?.modality?.split("->")[0]?.split("+");
}

type Reasoning = { effort?: Effort; reasoningEfforts?: Effort[]; defaultEffort?: Effort };
/** Whether a model takes a reasoning effort. */
const reasons = (model: Pick<Reasoning, "reasoningEfforts">) => Boolean(model.reasoningEfforts?.length);
/** The effort a model runs at: its pick's, else its own default. Null when it doesn't reason or OpenRouter names no default. */
export const effortOf = (model: Reasoning): Effort | null => (reasons(model) ? (model.effort ?? model.defaultEffort ?? null) : null);
