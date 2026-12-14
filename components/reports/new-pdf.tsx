"use client";

// A new PDF for a live report (#1696), at the top of its corrections and of a reviewer's edit: while Zenodo still lets
// the file under its DOI change, 30 days after it published the record. It goes up and is read as an upload is; the
// details read from it are offered, never put over the form's. It replaces the report's PDF once the changes go live.
import { useId, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { AiIcon, ArrowUpRight, CircleX, FileText, FileUp, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { Id } from "@/convex/_generated/dataModel";
import { REPORT_PDF_BYTES, REPORT_PDF_MB } from "@/lib/files/limits";
import { useUpload } from "@/lib/files/upload";
import { drawCover } from "@/lib/reports/draw-cover";
import type { Metadata } from "@/lib/reports/report";
import { cn } from "@/lib/utils";
import { Problem, useProblem } from "@/components/reports/problem";
import { BylineChoice, type BylineBy } from "@/components/reports/publish-flow";

type Attach = (upload: { file: Id<"storedFiles">; name: string; cover?: Id<"storedFiles">; coverShape?: number; bylineBy?: BylineBy }) => Promise<string | null>;

export type NewPdfReport = {
  key: string;
  byline: string;
  bylineOff?: boolean;
  /** Until when its PDF can be replaced; none for a report that isn't live. */
  pdfUntil?: number;
  nextPdf?: { name: string; bytes: number; at: number; pages?: number; trouble?: string; lacksByline?: boolean; mismatch?: { expected: string; found: string }; bylineBy?: BylineBy; bylineTrouble?: string; url: string };
  nextRead?: Metadata;
};

export function NewPdf({ report, start, attach, remove, onUseDetails, disabled = false, held = false }: {
  report: NewPdfReport;
  /** Asks whether the report takes a new PDF now, before the file goes up. */
  start: () => Promise<unknown>;
  attach: Attach;
  remove: () => Promise<unknown>;
  /** Puts the details read from the new PDF in the form, in place of its own. */
  onUseDetails?: (metadata: Metadata) => void;
  disabled?: boolean;
  /** Changes sent with the PDF there is now wait for a reviewer: it stays as it was sent until they are decided or discarded. */
  held?: boolean;
}) {
  const t = useTranslations("publishReports.flow.newPdf");
  const flow = useTranslations("publishReports.flow");
  const format = useFormatter();
  const upload = useUpload();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [by, setBy] = useState<BylineBy | null>(report.bylineOff ? "self" : null);
  const [sending, setSending] = useState<File | null>(null);
  const [removing, setRemoving] = useState(false);
  const [over, setOver] = useState(false);
  const { problem, say, failed } = useProblem(report.key);
  const until = report.pdfUntil;
  if (until === undefined) return null;
  const day = format.dateTime(new Date(until), { dateStyle: "long" });
  // Zenodo's window has closed: the box says so, in its place, rather than going without a word.
  if (until < Date.now() && !report.nextPdf) return <p className="mb-6 text-sm text-pretty text-muted-foreground">{t("ended", { date: day })}</p>;
  const next = report.nextPdf;
  const reading = !!next && next.pages === undefined && next.trouble === undefined;
  const busy = disabled || held || !!sending || removing;
  const ended = until < Date.now();
  const send = async (picked: File | undefined) => {
    if (!picked || busy) return;
    say(null);
    if (!/\.pdf$/i.test(picked.name)) return say(flow("notPdf", { name: picked.name }));
    if (picked.size === 0) return say(flow("emptyFile"));
    if (picked.size > REPORT_PDF_BYTES) return say(flow("tooBig", { max: REPORT_PDF_MB }));
    setSending(picked);
    try {
      await start();
      const [file, cover] = await Promise.all([
        upload(new Blob([picked], { type: "application/pdf" }), "report-pdf", { name: picked.name }),
        drawCover(picked).then(async (drawn) => (drawn ? { id: await upload(new Blob([drawn.picture], { type: "image/jpeg" }), "report-cover", { name: `${report.key}-page-1.jpg` }), shape: drawn.shape } : undefined)).catch(() => undefined),
      ]);
      const refused = await attach({ file, name: picked.name, ...(by && !report.bylineOff && { bylineBy: by }), ...(cover && { cover: cover.id, coverShape: cover.shape }) });
      if (refused) say(refused);
    } catch (error) {
      if (error instanceof TypeError) say(flow("offline"));
      else failed(flow("uploadFailed"))(error);
    } finally {
      setSending(null);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <section aria-labelledby={`${id}-title`} className="mb-7">
      <h3 id={`${id}-title`} className="text-sm font-semibold">
        {t("title")}
      </h3>
      <p className="mt-1 mb-3 text-sm text-pretty text-muted-foreground">{held ? t(next ? "heldWith" : "held") : t(ended ? "ended" : "until", { date: day })}</p>
      {next ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-3.5 py-3">
          {reading ? <AiIcon working className="mt-0.5 size-5 shrink-0 self-start text-primary" /> : <FileText className="mt-0.5 size-5 shrink-0 self-start text-muted-foreground" />}
          <span className="min-w-0 flex-1 basis-56">
            <a href={next.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1 text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-foreground">
              <span className="truncate">{next.name}</span>
              <ArrowUpRight className="size-3 shrink-0" />
            </a>
            <span className="block text-xs text-muted-foreground">{reading ? flow("reading") : next.pages !== undefined ? t("pages", { pages: next.pages }) : null}</span>
          </span>
          {!reading && !ended && report.nextRead && onUseDetails ? (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onUseDetails(report.nextRead!)}>
              {t("useDetails")}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            // Even while it is read, so a reading that never ends never leaves it stuck there.
            disabled={busy}
            onClick={async () => {
              setRemoving(true);
              try {
                await remove();
              } catch (error) {
                failed(t("removeFailed"))(error);
              } finally {
                setRemoving(false);
              }
            }}
          >
            <Trash2 /> {t("remove")}
          </Button>
        </div>
      ) : held ? null : (
        <>
          {report.bylineOff ? null : <BylineChoice id={id} byline={report.byline} by={by} disabled={busy} onPick={setBy} />}
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void send(e.dataTransfer.files[0]);
            }}
            disabled={busy || !by}
            className={cn("flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed text-center transition-colors", over ? "border-primary bg-primary/5" : !by ? "border-border" : "border-border hover:border-primary/60 hover:bg-muted/50")}
          >
            {sending ? (
              <>
                <Spinner className="size-5 text-primary" />
                <span className="max-w-full truncate px-6 text-sm font-medium">{flow("uploading", { name: sending.name })}</span>
              </>
            ) : (
              <>
                <FileUp className="size-5 text-primary" />
                <span className="text-sm font-medium">{flow(by ? "drop" : "bylineBy.chooseFirst")}</span>
                <span className="text-xs text-muted-foreground">{flow("dropHint", { max: REPORT_PDF_MB })}</span>
              </>
            )}
          </button>
          <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void send(e.target.files?.[0])} />
        </>
      )}
      {next?.trouble === "unopened" ? (
        <p role="alert" className="mt-3 flex items-start gap-2 ps-1 text-sm text-destructive">
          <CircleX className="mt-0.5 size-4 shrink-0" />
          {flow("unopenedPdf", { name: next.name })}
        </p>
      ) : next?.lacksByline && !report.bylineOff ? (
        <p role="alert" className="mt-3 flex items-start gap-2 ps-1 text-sm text-destructive">
          <CircleX className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{next.mismatch ? flow("bylineMismatch", next.mismatch) : flow(next.bylineBy !== "added" ? "lacksByline" : next.bylineTrouble === "protected" ? "bylineBy.failedProtected" : next.bylineTrouble === "damaged" ? "bylineBy.failedDamaged" : "bylineBy.failed", { name: next.name })}</span>
        </p>
      ) : next && !held && !ended ? (
        <p className="mt-2 ps-1 text-xs text-pretty text-muted-foreground">{t("goesWith")}</p>
      ) : null}
      <Problem className="ps-1 pt-3">{problem}</Problem>
    </section>
  );
}
