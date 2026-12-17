"use client";

import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import useSWR, { mutate as revalidate, preload, unstable_serialize, useSWRConfig, type Cache } from "swr";
import { Check, Copy, Download, Quote } from "@/components/icons";
import { PaperIcon } from "@/components/papers/list-icons";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { TooltipHint } from "@/components/ui/tooltip";
import { CitationStylePicker } from "@/components/citation-style-picker";
import { trackExport } from "@/lib/posthog-exports";
import { CitationText } from "@/components/citation-text";
import { Spinner } from "@/components/ui/spinner";
import { AutoHeight } from "@/components/ui/auto-height";
import { citationOptions, citationRequest, loadCitation } from "@/lib/citations/client";
import { paperToCitationData } from "@/lib/citations/paper-data";
import type { CitationData, CitationFile, CitationStyle } from "@/lib/citations/formats";
import { preferredCitationStyle, useCitationStyle } from "@/lib/citations/use-citation-style";
import { useAppToast } from "@/lib/toast/use-app-toast";
import { usePrepareControl } from "@/lib/hooks/use-prepare-control";
import { toast as sonner } from "sonner";
import type { PaperResult } from "@/lib/types";

function metadataRequest(data: CitationData) {
  return ["citation-metadata", data] as const;
}

// A publisher can take seconds to respond. Keep that wait out of the server
// action queue so it cannot delay the next page of results.
async function loadMetadata([, data]: ReturnType<typeof metadataRequest>): Promise<CitationData> {
  const response = await fetch("/api/citations/metadata", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(`Citation metadata returned ${response.status}`);
  return response.json();
}

// SWR holds a preload until the first panel consumes it. From then on the
// result lives in the panel's cache, including when focus returns to Cite.
function prepared<Key extends readonly unknown[], Result>(cache: Cache, key: Key, load: (key: Key) => Promise<Result>) {
  const state = cache.get(unstable_serialize(key));
  const data = state?.data as Result | undefined;
  const request = () => data !== undefined ? Promise.resolve(data) : preload(key, load);
  return {
    async read() {
      try {
        return await request();
      } catch (error) {
        // The keyboard shortcut has no mounted panel to consume a failed preload.
        // Clear it in SWR's preload cache so the next press can try again.
        await revalidate(key);
        throw error;
      }
    },
    prepare() {
      if (data === undefined && !state?.isValidating) {
        void request().catch(() => {
          // The panel can retry a style or use the paper's own metadata.
        });
      }
      return data;
    },
  };
}

function CitationPanel({ data }: { data: CitationData }) {
  const t = useTranslations("citation");
  const locale = useLocale();
  const toast = useAppToast();
  const {
    style: format,
    setStyle: setFormat,
    error: styleError,
    retry: retryStyle,
  } = useCitationStyle();
  const [copied, setCopied] = useState<string | null>(null);
  const { data: enriched } = useSWR(
    data.DOI ? metadataRequest(data) : null,
    loadMetadata,
    { ...citationOptions, shouldRetryOnError: false },
  );
  const record = enriched ?? data;
  const { cache } = useSWRConfig();
  const prepareStyle = useCallback((style: CitationStyle) => {
    prepared(cache, citationRequest(record, locale, style), loadCitation).prepare();
  }, [cache, record, locale]);
  const { data: citation, error, isLoading, mutate } = useSWR(
    format ? citationRequest(record, locale, format) : null,
    loadCitation,
    citationOptions,
  );
  const loading = !format || isLoading;
  const failed = styleError || error;
  const text = citation?.text;
  const [displayed, setDisplayed] = useState(citation);
  if (citation && citation !== displayed) setDisplayed(citation);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <CitationStylePicker
          selected={format}
          onPrepare={prepareStyle}
          onSelect={(style) => {
            setFormat(style);
            setCopied(null);
          }}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!text || loading || Boolean(failed)}
          onClick={async () => {
            if (!text) return;
            try {
              await navigator.clipboard.writeText(text);
              setCopied(text);
              trackExport({ export: "citation", format: "text", delivery: "copy" });
            } catch {
              toast.clipboard.copyFailed(t("citation"));
            }
          }}
        >
          {copied === text && text ? (
            <Check className="size-4" />
          ) : (
            <Copy className="size-4" />
          )}
          {copied === text && text ? t("copied") : t("copy")}
        </Button>
      </div>
      {/* The citation arrives after the panel opens: its height animates, so the download row below glides instead of jumping. */}
      <AutoHeight>
      {loading && !failed && !displayed ? (
        <div className="flex justify-center py-5">
          <Spinner className="size-5" aria-label={t("loading")} />
        </div>
      ) : failed ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>{t("failed")}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (styleError) retryStyle();
              else void mutate();
            }}
          >
            {t("retry")}
          </Button>
        </div>
      ) : (
        <div
          aria-live="polite"
          aria-busy={loading}
          className="max-h-72 overflow-y-auto text-sm text-foreground/80 animate-in fade-in duration-200 transition-none"
        >
          {displayed && <CitationText citation={displayed} />}
        </div>
      )}
      </AutoHeight>
      <CitationFiles data={record} />
    </div>
  );
}

/** The paper as a file for a reference manager, made here from the same record the citation is. */
function CitationFiles({ data }: { data: CitationData }) {
  const t = useTranslations("citation");
  const toast = useAppToast();
  const save = async (kind: CitationFile) => {
    try {
      const { citationFile } = await import("@/lib/citations/files");
      const file = citationFile(data, kind);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([file.text], { type: file.type }));
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(link.href);
      trackExport({ export: "citation", format: kind, delivery: "download" });
    } catch {
      toast.clipboard.copyFailed(t("citation"));
    }
  };
  return (
    // Ghost buttons, pulled into the popover's padding so their invisible padding doesn't add a chin.
    <div className="-me-2 -mb-2 -mt-1 flex justify-end gap-1">
      {(["ris", "bibtex"] as const).map((kind) => (
        <Button key={kind} size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-label={`${t("download")} ${kind === "ris" ? "RIS" : "BibTeX"}`} onClick={() => void save(kind)}>
          <Download className="size-3.5" />
          {kind === "ris" ? "RIS" : "BibTeX"}
        </Button>
      ))}
    </div>
  );
}

export function CitationControl({
  paper,
  compact = true,
  iconOnly = false,
}: {
  paper: PaperResult;
  compact?: boolean;
  /** An outlined icon, as the focus mode header draws its controls, each with its key beside it. */
  iconOnly?: boolean;
}) {
  const t = useTranslations("citation");
  const [open, setOpen] = useState(false);
  const locale = useLocale();
  const { cache } = useSWRConfig();
  const data = paperToCitationData(paper);
  const prepare = usePrepareControl(() => {
    if (!data) return;
    const record = data.DOI ? prepared(cache, metadataRequest(data), loadMetadata).prepare() ?? data : data;
    void preferredCitationStyle().then((style) => {
      prepared(cache, citationRequest(record, locale, style), loadCitation).prepare();
    }).catch(() => {
      // The style picker offers a retry if its catalog could not load.
    });
  });
  if (!data) return null;
  return (
    <div
      onClick={(event) => event.stopPropagation()}
      // Enter and Space on it stay with it, so a card it sits in doesn't open; other keys reach the page, so focus mode's shortcuts work after it.
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") event.stopPropagation(); }}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <TooltipHint label={compact && !iconOnly ? t("cite") : undefined}>
          <PopoverTrigger asChild>
            <Button
              {...prepare}
              variant={compact && !iconOnly ? "ghost" : "outline"}
              size={iconOnly ? "icon-sm" : compact ? "icon" : "sm"}
              className={iconOnly ? undefined : compact ? "size-8" : "max-sm:w-8 max-sm:px-0"}
              aria-label={t("cite")}
            >
              <PaperIcon icon={Quote} className={iconOnly ? "h-3 w-3" : "size-4"} />
              {/* Phones show the icon alone, as the rest of the focus mode header does. */}
              {!compact && !iconOnly && <span className="hidden sm:inline">{t("cite")}</span>}
            </Button>
          </PopoverTrigger>
        </TooltipHint>
        <PopoverContent
          align="end"
          collisionPadding={16}
          className="w-[min(28rem,calc(100vw-2rem))]"
        >
          {open && <CitationPanel key={paper.id} data={data} />}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/**
 * Copies a paper's citation in the style last picked in Cite, without opening it: what C does in focus mode. It reads
 * through the same cache as Cite's panel, so opening Cite afterwards shows it at once.
 */
export function useCopyCitation() {
  const t = useTranslations("citation");
  const locale = useLocale();
  const toast = useAppToast();
  const { cache } = useSWRConfig();
  return async (paper: PaperResult) => {
    const data = paperToCitationData(paper);
    if (!data) return;
    try {
      const [style, record] = await Promise.all([
        preferredCitationStyle(),
        data.DOI ? prepared(cache, metadataRequest(data), loadMetadata).read().catch(() => data) : data,
      ]);
      const citation = await prepared(cache, citationRequest(record, locale, style), loadCitation).read();
      if (!citation?.text) throw new Error("No citation in that style");
      await navigator.clipboard.writeText(citation.text);
      sonner.success(t("copiedIn", { style: style.label }));
      trackExport({ export: "citation", format: "text", delivery: "copy" });
    } catch {
      toast.clipboard.copyFailed(t("citation"));
    }
  };
}
