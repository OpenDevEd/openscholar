"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { toast } from "sonner";
import { FileX, Hash, Pencil, TriangleAlert } from "@/components/icons";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field } from "@/components/evidence-libraries/configuration/section-card";
import { Enter, Segmented } from "@/components/settings/parts";
import { WorkspaceDirectory, type WorkspaceRow } from "@/components/settings/workspace-directory";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";

// MOCK: what is set here is kept in this browser, and the DOIs already under a namespace are made up below.
// Built, a workspace holds its settings and `reportKeys` counts each namespace's DOIs.
const STORE = "mock-workspace-publishing";
const RESERVED: Record<string, number> = { afew: 4, "unesco-iicba": 12 };
const reserved = (namespace: string) => RESERVED[namespace] ?? 0;

/** What a workspace's reports get instead of the series': its own DOI namespace, and no byline in their PDF. */
type Own = { namespace?: string; bylineOff?: true };
type Held = WorkspaceRow & Own;
const readHeld = (): Record<string, Held> => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Record<string, Held>;
  } catch {
    return {};
  }
};

/** What a DOI suffix's namespace may be: lowercase, starting and ending with a letter or digit. */
const NAMESPACE = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

/**
 * What a workspace's reports get instead of the series' settings, set by OpenScholar's admins for an organization
 * or a person's own workspace: a DOI namespace of its own, numbered from 1 for each namespace whichever workspace
 * uses it, and whether its reports' PDFs must carry the byline.
 */
export default function WorkspacePublishingPage() {
  const t = useTranslations("settingsAdmin.workspacePublishing");
  const [show, setShow] = useQueryState("show", parseAsStringLiteral(["all", "own"] as const).withDefault("all").withOptions({ history: "push" }));
  const { data: settings } = useProtectedQuery(api.reports.settings.admin, {});
  const [held, setHeld] = useState(readHeld);
  // The row stays while the dialog closes, so its words don't change as it fades.
  const [editing, setEditing] = useState<WorkspaceRow | null>(null);
  const [open, setOpen] = useState(false);

  if (!settings) return <Enter ready={false}>{null}</Enter>;
  const { crossref } = settings.publication;

  const save = (row: WorkspaceRow, own: Own) => {
    const next = { ...held };
    const changed = Boolean(own.namespace || own.bylineOff);
    if (changed) next[row._id] = { ...row, ...own };
    else delete next[row._id];
    setHeld(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // A browser that keeps nothing still shows the change until a reload.
    }
    toast.success(changed ? t("saved") : t("cleared"));
    setOpen(false);
  };

  return (
    <>
      <WorkspaceDirectory
        label={t("title")}
        only={show === "own" ? Object.values(held) : undefined}
        empty={{ organizations: t("noOrganizations"), people: t("noPeople") }}
        aside={
          <Segmented
            label={t("show")}
            value={show}
            onChange={setShow}
            options={[
              { id: "all" as const, label: t("all") },
              { id: "own" as const, label: t("own") },
            ]}
          />
        }
        trailing={(row) => {
          const own = held[row._id];
          return (
            <>
              {own?.namespace && reserved(own.namespace) > 0 ? (
                <span className="hidden h-6 shrink-0 items-center rounded-full bg-muted px-2.5 text-xs tabular-nums text-muted-foreground sm:inline-flex">{t("dois", { count: reserved(own.namespace) })}</span>
              ) : null}
              {own?.bylineOff ? (
                <span className="hidden h-6 shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs text-muted-foreground sm:inline-flex">
                  <FileX className="size-3.5" /> {t("noByline")}
                </span>
              ) : null}
              {/* A workspace's own namespace is its button: pressing it opens its settings. */}
              <Button
                variant="outline"
                size="sm"
                className={own?.namespace ? "min-w-0 max-w-28 shrink font-mono text-primary sm:max-w-48" : "shrink-0"}
                aria-label={t("editLabel", { name: row.name })}
                onClick={() => {
                  setEditing(row);
                  setOpen(true);
                }}
              >
                {own?.namespace ? (
                  <>
                    <Hash />
                    <span className="truncate">{own.namespace}</span>
                  </>
                ) : (
                  <>
                    <Pencil /> {t("edit")}
                  </>
                )}
              </Button>
            </>
          );
        }}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          {editing ? (
            <OwnForm
              key={editing._id}
              row={editing}
              current={held[editing._id] ?? {}}
              site={crossref.suffixNamespace}
              prefix={crossref.mode === "off" ? null : crossref.prefix}
              onCancel={() => setOpen(false)}
              onSave={(own) => save(editing, own)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function OwnForm({ row, current, site, prefix, onCancel, onSave }: { row: WorkspaceRow; current: Own; site: string; prefix: string | null; onCancel: () => void; onSave: (own: Own) => void }) {
  const t = useTranslations("settingsAdmin.workspacePublishing");
  const [value, setValue] = useState(current.namespace ?? "");
  const [byline, setByline] = useState(!current.bylineOff);
  const typed = value.trim().toLowerCase();
  const invalid = typed !== "" && !NAMESPACE.test(typed);
  // What the next report signed from this workspace gets: under its own namespace, or the site's with its report key.
  const namespace = typed && !invalid ? typed : null;
  const taken = namespace ? reserved(namespace) : 0;
  const asked: Own = { ...(typed && { namespace: typed }), ...(!byline && { bylineOff: true as const }) };
  const unchanged = (asked.namespace ?? "") === (current.namespace ?? "") && !!asked.bylineOff === !!current.bylineOff;

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (!invalid && !unchanged) onSave(asked);
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("dialogTitle", { name: row.name })}</DialogTitle>
        <DialogDescription>{t("dialogIntro")}</DialogDescription>
      </DialogHeader>
      <div className="min-w-0 space-y-5">
        <div className="space-y-3">
          <Field label={t("namespace")} hint={t("emptyHint", { site })} error={invalid ? t("invalid") : null}>
            {(id, isInvalid) => <Input id={id} value={value} onChange={(e) => setValue(e.target.value)} placeholder={site} aria-invalid={isInvalid} autoComplete="off" spellCheck={false} className="font-mono" autoFocus />}
          </Field>
          {prefix === null ? (
            <p className="flex items-start gap-2 rounded-xl bg-inset px-3 py-2.5 text-xs text-muted-foreground">
              <TriangleAlert className="mt-px size-3.5 shrink-0 ink-warning" />
              {t("noCrossref")}
            </p>
          ) : (
            <div className="space-y-1.5 rounded-xl bg-inset px-3 py-2.5">
              <p className="flex items-center gap-2 font-mono text-xs">
                <Hash className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate">
                  <span className="text-muted-foreground">{prefix}/</span>
                  {namespace ? `${namespace}.${taken + 1}` : `${site}.r100015`}
                </span>
              </p>
              <p className="ps-5.5 text-xs text-muted-foreground">{namespace ? (taken > 0 ? t("goesOn", { count: taken, namespace, next: taken + 1 }) : t("startsAt", { namespace })) : t("siteWide")}</p>
            </div>
          )}
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-6 rounded-2xl border border-border-subtle px-4 py-3">
          <span className="min-w-0">
            <span className="block text-sm font-medium">{t("byline")}</span>
            <span className="block text-xs text-muted-foreground">{t(byline ? "bylineOn" : "bylineOff")}</span>
          </span>
          <Switch className="mt-px self-start" checked={byline} onCheckedChange={setByline} />
        </label>
      </div>
      <DialogFooter className="sm:justify-between">
        {current.namespace || current.bylineOff ? (
          <Button type="button" variant="ghost" onClick={() => onSave({})}>
            {t("reset")}
          </Button>
        ) : (
          <span />
        )}
        <span className="flex gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={invalid || unchanged}>
            {t("save")}
          </Button>
        </span>
      </DialogFooter>
    </form>
  );
}
