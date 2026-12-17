"use client";

import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, FileJson } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { ExtractionExportError, exportToCSV, exportToJSON } from "@/lib/extraction/export";
import { exportToExcel } from "@/lib/extraction/export-excel";
import { trackExport } from "@/lib/posthog-exports";
import type { ExtractionExport } from "@/lib/extraction/export";
import { useTranslations } from "next-intl";
import { useAppToast } from "@/lib/toast";

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Read when the user exports, so opening the dialog reads nothing. */
  loadExport: (signal?: AbortSignal) => Promise<ExtractionExport>;
  paperCount: number;
  label?: string;
}

export function ExportDialog({
  open,
  onOpenChange,
  loadExport,
  paperCount,
  label,
}: ExportDialogProps) {
  const t = useTranslations("extraction");
  const tc = useTranslations("common");
  const toast = useAppToast();
  const [isLoading, setIsLoading] = useState(false);
  // Each export gets a number; closing the dialog moves it on, so a canceled export's
  // papers, arriving later, are dropped instead of downloaded.
  const exportRun = useRef(0);
  const download = useRef<AbortController | null>(null);
  // Cancel the browser download if navigation unmounts its dialog.
  useEffect(() => () => download.current?.abort(), []);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      exportRun.current++;
      download.current?.abort();
      setIsLoading(false);
    }
    onOpenChange(next);
  };

  const [format, setFormat] = useState<"csv" | "json" | "excel">("csv");
  const [includeMetadata, setIncludeMetadata] = useState(true);
  const [includeConfidence, setIncludeConfidence] = useState(true);
  const [includeReasoning, setIncludeReasoning] = useState(true);
  const [includeCitations, setIncludeCitations] = useState(true);

  const handleExport = async () => {
    if (isLoading || paperCount === 0) return;

    const controller = new AbortController();
    download.current = controller;
    const options = {
      includeMetadata,
      includeConfidence,
      includeReasoning,
      includeCitations,
      signal: controller.signal,
    };

    const run = ++exportRun.current;
    setIsLoading(true);
    try {
      const { papers, questions, job } = await loadExport(controller.signal);
      if (controller.signal.aborted || run !== exportRun.current) return;
      if (format === "csv") {
        exportToCSV(papers, questions, { ...options, job });
      } else if (format === "json") {
        exportToJSON(papers, questions, { ...options, job });
      } else {
        await exportToExcel(papers, questions, { ...options, job });
      }
      if (run !== exportRun.current) return;
      trackExport({ export: "extraction_results", format: format === "excel" ? "xlsx" : format, delivery: "download", count: papers.length });
      handleOpenChange(false);
    } catch (error) {
      if (controller.signal.aborted || run !== exportRun.current) return;
      console.error("[Extraction] Failed to export results:", error);
      if (error instanceof ExtractionExportError) toast.error(t("exportResults"), t(error.code));
      else toast.io.downloadFailed(t(`${format}Label`));
    } finally {
      if (!controller.signal.aborted && run === exportRun.current) setIsLoading(false);
    }
  };

  const displayLabel =
    label ?? tc("paperCount", { count: paperCount });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("exportResults")}</DialogTitle>
          <DialogDescription>
            {t("exportDescription", { label: displayLabel })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>{t("exportFormat")}</Label>
            <RadioGroup
              value={format}
              onValueChange={(v) => setFormat(v as "csv" | "json" | "excel")}
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="csv" id="export-csv" />
                <Label
                  htmlFor="export-csv"
                  className="font-normal cursor-pointer flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  {t("csvLabel")}
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="excel" id="export-excel" />
                <Label
                  htmlFor="export-excel"
                  className="font-normal cursor-pointer flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  {t("excelLabel")}
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="json" id="export-json" />
                <Label
                  htmlFor="export-json"
                  className="font-normal cursor-pointer flex items-center gap-2"
                >
                  <FileJson className="w-4 h-4" />
                  {t("jsonLabel")}
                </Label>
              </div>
            </RadioGroup>
          </div>
          <div className="space-y-2">
            <Label>{tc("include")}</Label>
            <div className="space-y-2">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="export-metadata"
                  checked={includeMetadata}
                  onCheckedChange={(checked) =>
                    setIncludeMetadata(checked as boolean)
                  }
                />
                <Label
                  htmlFor="export-metadata"
                  className="font-normal cursor-pointer"
                >
                  {t("paperMetadata")}
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="export-confidence"
                  checked={includeConfidence}
                  onCheckedChange={(checked) =>
                    setIncludeConfidence(checked as boolean)
                  }
                />
                <Label
                  htmlFor="export-confidence"
                  className="font-normal cursor-pointer"
                >
                  {t("confidenceScores")}
                </Label>
              </div>
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="export-reasoning"
                      checked={includeReasoning}
                      onCheckedChange={(checked) =>
                        setIncludeReasoning(checked as boolean)
                      }
                    />
                    <Label
                      htmlFor="export-reasoning"
                      className="font-normal cursor-pointer"
                    >
                      {t("aiReasoning")}
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="export-citations"
                      checked={includeCitations}
                      onCheckedChange={(checked) =>
                        setIncludeCitations(checked as boolean)
                      }
                    />
                    <Label
                      htmlFor="export-citations"
                      className="font-normal cursor-pointer"
                    >
                      {t("citationText")}
                    </Label>
                  </div>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            {tc("cancel")}
          </Button>
          <Button className="grid" disabled={isLoading || paperCount === 0} onClick={handleExport}>
            <span className="col-start-1 row-start-1" style={{ visibility: isLoading ? "hidden" : "visible" }}>
              {t("exportButton", { label: displayLabel })}
            </span>
            {isLoading && (
              <span className="col-start-1 row-start-1 flex items-center justify-center">
                <Spinner aria-label={tc("loading")} />
              </span>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
