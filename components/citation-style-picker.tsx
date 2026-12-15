"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import useSWR from "swr";
import { useTranslations } from "next-intl";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useFocusedRange } from "@/lib/hooks/use-focused-range";
import { Check, ChevronDown, Search } from "@/components/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useClosing } from "@/components/ui/hold-while-closing";
import { TooltipHint } from "@/components/ui/tooltip";
import { Spinner } from "@/components/ui/spinner";
import { CITATION_FORMATS, type CitationStyle } from "@/lib/citations/formats";
import {
  loadCitationStyles,
  searchCitationStyles,
} from "@/lib/citations/styles";

// The common BibTeX format and the catalogue's generic style share a saved ID.
function optionKey(style: CitationStyle) {
  return style.asset === undefined ? `common:${style.id}` : style.id;
}

function StyleOption({
  style,
  selected,
  active,
  onSelect,
  onFocus,
  id,
  index,
  count,
}: {
  style: CitationStyle;
  selected: boolean;
  active: boolean;
  onSelect: (style: CitationStyle) => void;
  onFocus: (index: number) => void;
  id: string;
  index: number;
  count: number;
}) {
  return (
    <button
      type="button"
      role="option"
      id={id}
      aria-selected={selected}
      aria-posinset={index + 1}
      aria-setsize={count}
      tabIndex={-1}
      onPointerMove={() => onFocus(index)}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onSelect(style)}
      className={`flex min-h-10 w-full items-start gap-3 rounded-lg px-3 py-2 text-start text-sm leading-5 text-popover-foreground hover:bg-accent hover:text-accent-foreground ${active ? "bg-accent text-accent-foreground" : ""}`}
    >
      <span className="min-w-0 flex-1 whitespace-normal break-words">
        {style.label}
      </span>
      {selected && <Check className="mt-0.5 size-4 shrink-0" />}
    </button>
  );
}

type PickerProps = {
  selected: CitationStyle | undefined;
  onPrepare: (style: CitationStyle) => void;
  onSelect: (style: CitationStyle) => void;
};

function StyleMenu({ selected, onPrepare, onSelect, search }: PickerProps & { search: Ref<HTMLInputElement> }) {
  // TanStack Virtual measures rows outside React; its instance must stay reactive.
  "use no memo";
  const t = useTranslations("citation");
  const [query, setQuery] = useState("");
  const closing = useClosing();
  // Use the browser's idle queue for the common styles on view, one per turn.
  // Searching or closing the menu cancels the rest.
  useEffect(() => {
    if (closing || query.trim()) return;
    const choices = CITATION_FORMATS.filter((style) => style.id !== selected?.id);
    let cancel: (() => void) | undefined;
    function next() {
      const choice = choices.shift();
      if (!choice) return;
      const run = () => {
        onPrepare(choice);
        next();
      };
      if (window.requestIdleCallback) {
        const id = window.requestIdleCallback(run);
        cancel = () => window.cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(run, 16);
        cancel = () => window.clearTimeout(id);
      }
    }
    next();
    return () => cancel?.();
  }, [closing, query, selected, onPrepare]);
  const [active, setActive] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const { data, error, isLoading, mutate } = useSWR(
    "citation-styles",
    loadCitationStyles,
    { revalidateOnFocus: false, revalidateIfStale: false },
  );
  const matches = useMemo(
    () => searchCitationStyles(data ?? CITATION_FORMATS, query),
    [data, query],
  );
  const rows = useMemo(() => {
    const entries = matches.map((style, index) => ({ style, index }));
    if (query.trim()) return entries;
    const common = entries.filter((entry) => entry.style.asset === undefined);
    const other = entries.filter((entry) => entry.style.asset !== undefined);
    return [
      { heading: t("commonStyles") },
      ...common,
      ...(other.length ? [{ heading: t("otherStyles") }, ...other] : []),
    ];
  }, [matches, query, t]);
  const rowFor = (index: number) =>
    rows.findIndex((row) => "index" in row && row.index === index);
  const selectedKey = selected && optionKey(selected);
  // A new key function makes the virtualizer recalculate every row's position.
  const getItemKey = useCallback(
    (index: number) =>
      "style" in rows[index] ? optionKey(rows[index].style) : rows[index].heading,
    [rows],
  );
  const rangeExtractor = useFocusedRange(rowFor(active));
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => ("heading" in rows[index] ? 32 : 40),
    getItemKey,
    overscan: 6,
    rangeExtractor,
  });
  const move = (index: number) => {
    const next = Math.max(0, Math.min(matches.length - 1, index));
    setActive(next);
    virtualizer.scrollToIndex(rowFor(next), { align: "auto" });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || !matches.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(active + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      onSelect(matches[active]);
    }
  };
  return (
    <>
      <div className="shrink-0 p-2">
        <div className="flex items-center gap-2 rounded-md bg-inset px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <Input
            ref={search}
            autoFocus
            role="combobox"
            aria-label={t("searchStyles")}
            placeholder={t("searchStyles")}
            aria-expanded
            aria-autocomplete="list"
            aria-controls={listId}
            aria-activedescendant={
              matches[active] ? `${listId}-${optionKey(matches[active])}` : undefined
            }
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              virtualizer.scrollToOffset(0);
            }}
            onKeyDown={onKeyDown}
            className="h-9 border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
          />
        </div>
      </div>
      <div
        ref={scrollRef}
        role="listbox"
        id={listId}
        aria-label={t("style")}
        className="min-h-0 overflow-y-auto overscroll-contain px-1 pb-1"
        style={{
          height: Math.min(352, virtualizer.getTotalSize()),
          maxHeight: "50vh",
        }}
      >
        <div
          role="presentation"
          className="relative w-full"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map((virtual) => {
            const row = rows[virtual.index];
            return (
              <div
                key={virtual.key}
                data-index={virtual.index}
                ref={virtualizer.measureElement}
                role="presentation"
                className="absolute start-0 top-0 w-full"
                style={{ transform: `translateY(${virtual.start}px)` }}
              >
                {"heading" in row ? (
                  <div className="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground">
                    {row.heading}
                  </div>
                ) : (
                  <StyleOption
                    style={row.style}
                    selected={selectedKey === virtual.key}
                    active={active === row.index}
                    id={`${listId}-${virtual.key}`}
                    index={row.index}
                    count={matches.length}
                    onFocus={setActive}
                    onSelect={onSelect}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
      {isLoading && matches.length === 0 && (
        <div className="flex justify-center px-4 py-3">
          <Spinner className="size-5" aria-label={t("loadingStyles")} />
        </div>
      )}
      {error && (
        <div role="alert" className="px-4 py-3 text-sm">
          <p>{t("stylesFailed")}</p>
          <Button size="sm" variant="ghost" onClick={() => void mutate()}>
            {t("retry")}
          </Button>
        </div>
      )}
      {!isLoading && !error && matches.length === 0 && (
        <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
          {t("noStyles")}
        </p>
      )}
    </>
  );
}

export function CitationStylePicker({ selected, onPrepare, onSelect }: PickerProps) {
  const t = useTranslations("citation");
  const [open, setOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  function changeOpen(next: boolean) {
    // WebKit scrolls to the top if the menu goes inert with its search field focused.
    if (!next) search.current?.blur();
    setOpen(next);
  }
  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <TooltipHint label={selected?.label ?? t("style")} onlyWhenClipped>
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            aria-label={
              selected ? `${t("style")}: ${selected.label}` : t("style")
            }
            className="min-w-0 flex-1 justify-between gap-2 border bg-background shadow-xs"
          >
            <span className="truncate">{selected?.label ?? t("style")}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
      </TooltipHint>
      <PopoverContent
        align="start"
        collisionPadding={16}
        className="flex max-h-[var(--radix-popover-content-available-height)] w-(--radix-popover-trigger-width) flex-col overflow-hidden p-0"
        style={{ maxWidth: "calc(100vw - 2rem)" }}
      >
        {open && (
          <StyleMenu
            search={search}
            selected={selected}
            onPrepare={onPrepare}
            onSelect={(style) => {
              onSelect(style);
              changeOpen(false);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
