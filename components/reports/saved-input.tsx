"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { PRICE_MAX, isPrice } from "@/lib/reports/report";
import { cn } from "@/lib/utils";

/** An input that saves when it loses focus or Enter is pressed. */
export function SavedInput({ value, onSave, className, ariaLabel, maxLength, inputMode }: { value: string; /** Resolves false when the value was refused: the box then shows what is saved. */ onSave: (v: string) => Promise<boolean>; className?: string; ariaLabel?: string; maxLength?: number; inputMode?: "numeric" }) {
  const [draft, setDraft] = useState(value);
  const [was, setWas] = useState(value);
  // What the box sent, once its save went through. It may be kept tidied ("ACME" as "acme", "03" as "3"), and the
  // tidied value may be the one already saved, which no new value announces.
  const [settled, setSettled] = useState<string | null>(null);
  if (value !== was) {
    setWas(value);
    // Only a box still showing what was saved follows a new saved value: typing done since is never replaced.
    if (draft === was) setDraft(value);
  }
  if (settled !== null) {
    setSettled(null);
    // A box still showing what it sent shows what was kept of it.
    if (draft === settled) setDraft(value);
  }
  const commit = () => {
    const next = draft.trim();
    setDraft(next);
    if (next !== value) void onSave(next).then((kept) => (kept ? setSettled(next) : setDraft(value)));
  };
  return (
    <Input
      value={draft}
      aria-label={ariaLabel}
      maxLength={maxLength}
      inputMode={inputMode}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      className={cn("h-8", className)}
    />
  );
}

/**
 * A price in whole US dollars, from 0, saved when its box is left: a licence's, or what a service adds to it. A box
 * left empty is not a 0, anything else that isn't a price is refused with why, and a saved one says so, since leaving
 * the box is all that saves it. `onSave` resolves false when the server refused it.
 */
export function PriceInput({ value, onSave, ariaLabel, className }: { value: number; onSave: (dollars: number) => Promise<boolean>; ariaLabel: string; className?: string }) {
  const t = useTranslations("publishReports.settings");
  const format = useFormatter();
  const save = (typed: string) => {
    const text = typed.replace(/^\+?\$?/, "").trim();
    const dollars = text === "" ? NaN : Number(text);
    if (!isPrice(dollars)) return (toast.error(t("wholeNumber", { min: format.number(0), max: format.number(PRICE_MAX) })), Promise.resolve(false));
    // The same price typed another way ("05"): the box goes back to how it is written.
    if (dollars === value) return Promise.resolve(false);
    return onSave(dollars).then((kept) => (kept && toast.success(t("priceSaved")), kept));
  };
  return <SavedInput value={String(value)} onSave={save} ariaLabel={ariaLabel} inputMode="numeric" className={cn("text-end tabular-nums", className)} />;
}
