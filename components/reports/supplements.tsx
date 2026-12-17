"use client";

// A report's supplements in its details form (#1697), at the bottom: files uploaded straight to R2, or links to files
// elsewhere, each with what it is. They are saved with the rest of the details, so they are corrected and reviewed as
// those are. One a live report already carries is marked removed rather than taken out: it stays listed as removed
// once the changes go live.
import { useEffect, useId, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ExternalLink, FileText, Link2, Plus, Trash2, Undo2, Upload } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { TooltipHint } from "@/components/ui/tooltip";
import { FieldLabel } from "@/components/reports/field-help";
import { FieldMessage } from "@/components/reports/form";
import { UPLOAD_MAX_BYTES } from "@/lib/files/limits";
import { useHeldAddress, useUpload } from "@/lib/files/upload";
import { removalDate } from "@/lib/reports/file-dates";
import { useBytes } from "@/lib/files/use-bytes";
import { DETAIL_TEXT, SUPPLEMENTS_MAX, keptSupplementAddress, linkHref, liveSupplements, type Supplement } from "@/lib/reports/report";
import { cn } from "@/lib/utils";

type Sending = { id: string; name: string; sent: number; total: number };

export function Supplements({ reportKey, value, published = [], saved = [], onChange, onBusy }: {
  reportKey: string;
  value: Supplement[];
  /** The supplements the live report carries now: one of these is marked removed, not taken out. */
  published?: Supplement[];
  /** The supplements as the report has them saved: an uploaded one opens once it is among them. */
  saved?: Supplement[];
  onChange: (next: Supplement[]) => void;
  /** Whether files are still on their way up, so the form isn't sent without them. */
  onBusy?: (busy: boolean) => void;
}) {
  const t = useTranslations("publishReports.details.supplements");
  const format = useFormatter();
  const bytes = useBytes();
  const upload = useUpload();
  const held = useHeldAddress();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState<Sending[]>([]);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  // The latest list, for uploads that finish after other changes were made to it: set the moment it changes, so two
  // finishing together each add to the other's.
  const latest = useRef(value);
  latest.current = value;
  const commit = (next: Supplement[]) => {
    latest.current = next;
    onChange(next);
  };
  const pending = useRef(0);
  // Uploads still going when the form closes (Cancel, or the page left) are stopped, and one that finishes anyway
  // changes nothing: the form it would add to is gone, with what was typed in it.
  const closed = useRef(new AbortController());
  useEffect(() => {
    const uploads = new AbortController();
    closed.current = uploads;
    return () => uploads.abort();
  }, []);
  const room = SUPPLEMENTS_MAX - liveSupplements({ supplements: value }).length - sending.length;
  const wasPublished = (supplement: Supplement) => published.some((one) => one.id === supplement.id && one.removedAt === undefined);
  const put = (id: string, patch: Partial<Supplement>) => commit(latest.current.map((one) => (one.id === id ? { ...one, ...patch } : one)));
  const isSaved = (supplement: Supplement) => saved.some((one) => one.id === supplement.id && one.file?.id === supplement.file?.id);

  const send = async (files: File[]) => {
    setTrouble(null);
    const picked = files.slice(0, Math.max(0, room));
    if (files.length > picked.length) setTrouble(t("full", { max: SUPPLEMENTS_MAX }));
    pending.current += picked.length;
    onBusy?.(pending.current > 0);
    await Promise.all(
      picked.map(async (file) => {
        if (file.size === 0) return void (pending.current--, setTrouble(t("empty", { name: file.name })));
        if (file.size > UPLOAD_MAX_BYTES["report-supplement"]) return void (pending.current--, setTrouble(t("tooBig", { name: file.name, max: bytes(UPLOAD_MAX_BYTES["report-supplement"]) })));
        const at = crypto.randomUUID();
        setSending((was) => [...was, { id: at, name: file.name, sent: 0, total: file.size }]);
        try {
          const stored = await upload(file, "report-supplement", { name: file.name, signal: closed.current.signal, onProgress: (sent, total) => setSending((was) => was.map((one) => (one.id === at ? { ...one, sent, total } : one))) });
          if (closed.current.signal.aborted) return;
          commit([...latest.current, { id: at, title: file.name.replace(/\.[^.]+$/, ""), description: "", file: { id: stored, name: file.name, bytes: file.size, type: file.type || "application/octet-stream" } }]);
        } catch {
          if (!closed.current.signal.aborted) setTrouble(t("failed", { name: file.name }));
        } finally {
          setSending((was) => was.filter((one) => one.id !== at));
          pending.current--;
        }
      }),
    );
    onBusy?.(pending.current > 0);
  };

  return (
    <div
      className={cn("space-y-3 rounded-2xl transition-colors", over && "bg-primary/5")}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files") || room <= 0) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        void send([...e.dataTransfer.files]);
      }}
    >
      <p className="text-sm text-pretty text-muted-foreground">{t("intro", { max: SUPPLEMENTS_MAX })}</p>
      {value.length || sending.length ? (
        <ul className="divide-y divide-border-subtle rounded-2xl border border-border-subtle">
          {value.map((supplement) => {
            const gone = supplement.removedAt !== undefined;
            // An uploaded file opens from the report once saved with it; a form that saves only at the end has it there then.
            const href = supplement.file ? (held?.(supplement.file.id) ?? (isSaved(supplement) ? keptSupplementAddress(reportKey, supplement.id) : null)) : supplement.url ? linkHref(supplement.url) : null;
            const wrongLink = !supplement.file && !!supplement.url?.trim() && !linkHref(supplement.url);
            return (
              <li key={supplement.id} className={cn("flex items-start gap-3 px-3 py-3", gone && "bg-muted/40")}>
                {supplement.file ? <FileText className="mt-0.5 size-4 shrink-0 self-start text-muted-foreground" /> : <Link2 className="mt-0.5 size-4 shrink-0 self-start text-muted-foreground" />}
                <div className="min-w-0 flex-1 space-y-2">
                  {gone ? (
                    <p className="text-sm font-medium text-muted-foreground line-through decoration-muted-foreground/50">{supplement.title || supplement.file?.name || supplement.url}</p>
                  ) : (
                    <div className="space-y-1.5">
                      <FieldLabel label={t("titleLabel")} help="supplementTitle" htmlFor={`${id}-${supplement.id}-title`} />
                      <Input id={`${id}-${supplement.id}-title`} maxLength={DETAIL_TEXT.title} value={supplement.title} onChange={(e) => put(supplement.id, { title: e.target.value })} className="h-8 text-sm font-medium" />
                    </div>
                  )}
                  {gone ? null : supplement.file ? null : (
                    <div className="space-y-1.5">
                      <FieldLabel label={t("linkLabel")} help="supplementLink" htmlFor={`${id}-${supplement.id}-url`} />
                      <Input id={`${id}-${supplement.id}-url`} aria-invalid={wrongLink || undefined} aria-describedby={wrongLink ? `${id}-${supplement.id}-link` : undefined} placeholder={t("linkPlaceholder")} maxLength={DETAIL_TEXT.link} value={supplement.url ?? ""} onChange={(e) => put(supplement.id, { url: e.target.value })} className="h-8 font-mono text-xs" />
                    </div>
                  )}
                  {wrongLink ? <FieldMessage id={`${id}-${supplement.id}-link`} className="pt-0">{t("wrongLink")}</FieldMessage> : null}
                  {gone ? null : (
                    <div className="space-y-1.5">
                      <FieldLabel label={t("descriptionLabel")} help="supplementDescription" htmlFor={`${id}-${supplement.id}-description`} />
                      <Textarea id={`${id}-${supplement.id}-description`} maxLength={DETAIL_TEXT.supplement} value={supplement.description} onChange={(e) => put(supplement.id, { description: e.target.value })} rows={2} className="min-h-0 resize-none text-sm" />
                    </div>
                  )}
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {supplement.file ? (
                      <>
                        <span className="min-w-0 truncate">{supplement.file.name}</span>
                        <span className="tabular-nums">{bytes(supplement.file.bytes)}</span>
                      </>
                    ) : null}
                    {gone ? <span>{wasPublished(supplement) ? t("removing") : t("removedOn", { date: removalDate(format, supplement.removedAt!) })}</span> : null}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-1 pt-0.5">
                  {href && !gone ? (
                    <TooltipHint label={t("open")}>
                      <Button asChild variant="ghost" size="icon-xs" className="text-muted-foreground">
                        <a href={href} target="_blank" rel="noopener noreferrer" aria-label={t("openLabel", { name: supplement.title || supplement.file?.name || supplement.url || "" })}>
                          <ExternalLink />
                        </a>
                      </Button>
                    </TooltipHint>
                  ) : null}
                  {gone ? (
                    // Only one these changes are taking off can be kept: one removed before is gone with its file.
                    wasPublished(supplement) ? (
                      <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => put(supplement.id, { removedAt: undefined })}>
                        <Undo2 /> {t("restore")}
                      </Button>
                    ) : null
                  ) : (
                    <TooltipHint label={t("remove")}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t("removeLabel", { name: supplement.title || supplement.file?.name || supplement.url || "" })}
                        className="text-muted-foreground hover:text-destructive"
                        // One the report carries now stays listed as removed; one added in this form simply goes.
                        onClick={() => (wasPublished(supplement) ? put(supplement.id, { removedAt: Date.now() }) : commit(latest.current.filter((one) => one.id !== supplement.id)))}
                      >
                        <Trash2 />
                      </Button>
                    </TooltipHint>
                  )}
                </span>
              </li>
            );
          })}
          {sending.map((one) => (
            // The shape the supplement takes once it is up, so its row keeps its height when it arrives.
            <li key={one.id} className="flex items-start gap-3 px-3 py-3">
              <Spinner className="mt-0.5 size-4 shrink-0 self-start text-primary" />
              <div className="min-w-0 flex-1 space-y-2" aria-busy="true">
                <div className="space-y-1.5">
                  <FieldLabel label={t("titleLabel")} help="supplementTitle" htmlFor={`${id}-${one.id}-title`} />
                  <Input id={`${id}-${one.id}-title`} value={one.name.replace(/\.[^.]+$/, "")} disabled readOnly className="h-8 text-sm font-medium" />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel label={t("descriptionLabel")} help="supplementDescription" htmlFor={`${id}-${one.id}-description`} />
                  <Textarea id={`${id}-${one.id}-description`} value="" disabled readOnly rows={2} className="min-h-0 resize-none text-sm" />
                </div>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">{t("uploading", { name: one.name })}</span>
                  <span className="tabular-nums">{format.number(one.total ? one.sent / one.total : 0, { style: "percent" })}</span>
                </p>
              </div>
              <span className="size-6 shrink-0" />
            </li>
          ))}
        </ul>
      ) : null}
      {trouble ? <FieldMessage id={`${id}-trouble`} className="pt-0">{trouble}</FieldMessage> : null}
      {/* Where files are dropped or chosen, said at rest: a file dropped anywhere on the section goes up too. Full, it keeps its height and says so. */}
      <button
        type="button"
        disabled={room <= 0}
        onClick={() => input.current?.click()}
        className={cn("flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed px-4 py-4 text-center transition-colors", room <= 0 ? "border-border" : over ? "border-primary bg-primary/5" : "border-border hover:border-primary/60 hover:bg-muted/50")}
      >
        {room <= 0 ? (
          <span className="text-sm text-muted-foreground">{t("full", { max: SUPPLEMENTS_MAX })}</span>
        ) : (
          <>
            <Upload className="size-5 text-primary" />
            <span className="text-sm font-medium">{t("drop")}</span>
            <span className="text-xs text-muted-foreground">{t("dropHint", { max: bytes(UPLOAD_MAX_BYTES["report-supplement"]) })}</span>
          </>
        )}
      </button>
      <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={room <= 0} onClick={() => commit([...latest.current, { id: crypto.randomUUID(), title: "", description: "", url: "" }])}>
        <Plus /> {t("addLink")}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void send([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
