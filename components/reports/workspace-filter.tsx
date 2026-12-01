"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Building2, Check, ChevronDown, Layers, Search, UserRound, X } from "@/components/icons";
import { Input } from "@/components/ui/input";
import { AVATARS_FADE_IN } from "@/components/ui/avatar";
import { IdentityAvatar } from "@/components/ui/identity-avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { WorkspaceRow } from "@/components/settings/workspace-directory";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { inWorkspace, useWorkspace } from "@/lib/workspaces/url";
import { cn } from "@/lib/utils";

/** The last answer, kept while the next search is read, so the rows stay up dimmed. */
function useHeld<T>(data: T | undefined) {
  const [held, setHeld] = useState(data);
  if (data !== undefined && data !== held) setHeld(data);
  return { value: held, fresh: data !== undefined };
}

/** Most of each kind the menu lists: a search finds the rest. */
const SHOWN = 5;

function Face({ row, className }: { row: Pick<WorkspaceRow, "name" | "imageUrl" | "kind">; className?: string }) {
  return row.imageUrl ? (
    <IdentityAvatar name={row.name} imageUrl={row.imageUrl} kind={row.kind} className={cn("size-5", className)} />
  ) : (
    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground", className)}>{row.kind === "organization" ? <Building2 className="size-3" /> : <UserRound className="size-3" />}</span>
  );
}

/** A workspace chosen in the filter, as it names it. */
export type Chosen = Pick<WorkspaceRow, "name" | "detail" | "imageUrl" | "kind"> & { _id: Id<"workspaces"> };

/** Which workspace's reports the list shows: every one, or an organization's or a person's own, found by name. */
export function WorkspaceFilter({ value, onChange }: { /** The workspace chosen; null for every one. */ value: Chosen | null; onChange: (chosen: Chosen | null) => void }) {
  const t = useTranslations("publishReports.review.workspaceFilter");
  const workspaceId = useWorkspace();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim(), 250);
  const args = inWorkspace(workspaceId, { paginationOpts: { numItems: SHOWN, cursor: null }, show: "all" as const, ...(search ? { search } : {}) });
  // Read where the trigger is, so the menu opens with its rows in it; a search swaps them in place.
  const organizations = useHeld(useProtectedQuery(api.organizations.libraryAccess.list, args).data);
  const people = useHeld(useProtectedQuery(api.organizations.libraryAccess.listPeople, args).data);
  const rows: Chosen[] = [
    ...(organizations.value?.page ?? []).flatMap((row) => (row.workspaceId ? [{ _id: row.workspaceId, name: row.name, imageUrl: row.imageUrl, kind: "organization" as const }] : [])),
    ...(people.value?.page ?? []).flatMap((row) => (row.workspaceId ? [{ _id: row.workspaceId, name: row.name ?? row.email, ...(row.name ? { detail: row.email } : {}), imageUrl: row.imageUrl, kind: "person" as const }] : [])),
  ];
  const pick = (row: Chosen | null) => {
    onChange(row);
    setOpen(false);
    setQuery("");
  };
  const loading = !organizations.fresh || !people.fresh;

  return (
    <span className="flex items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={t("label")}
            className={cn(
              "flex h-8 w-48 items-center gap-2 border bg-field px-3 text-sm whitespace-nowrap shadow-xs outline-none transition-[color,box-shadow] hover:bg-inset focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
              value ? "rounded-s-md border-primary/40 bg-primary/5" : "rounded-md",
            )}
          >
            {value ? <Face row={value} className="size-4" /> : <Layers className="size-4 shrink-0 text-muted-foreground" />}
            <span className="min-w-0 flex-1 truncate text-start">{value ? value.name : t("all")}</span>
            <ChevronDown className="size-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className={cn("w-72 p-1.5", AVATARS_FADE_IN)}>
          <div className="relative mb-1">
            <Search className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-8 ps-8" autoFocus />
          </div>
          <ul className="space-y-px">
            <li>
              <button type="button" onClick={() => pick(null)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <Layers className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex-1 text-start">{t("all")}</span>
                {value ? null : <Check className="size-4 shrink-0 text-primary" />}
              </button>
            </li>
            {/* One height whatever it lists, so the menu keeps its size while its rows are read and after a search;
                more than fit scroll. Opened before both kinds have arrived, it shows neither: one arriving alone
                would push the other down. */}
            <li className={cn("transition-opacity", loading && "opacity-60")}>
              <ScrollArea shades className="h-[17.5rem]">
              {(organizations.value && people.value ? (["organization", "person"] as const) : []).map((kind) => {
                const listed = rows.filter((row) => row.kind === kind);
                return (
                  <div key={kind}>
                    <p className="px-2 pt-2 pb-1 text-2xs font-medium text-muted-foreground">{t(kind === "organization" ? "organizations" : "people")}</p>
                    {listed.length ? (
                      listed.map((row) => (
                        <button key={row._id} type="button" onClick={() => pick(row)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                          <Face row={row} />
                          <span className="min-w-0 flex-1 text-start">
                            <span className="block truncate">{row.name}</span>
                            {row.detail ? <span className="block truncate text-xs text-muted-foreground">{row.detail}</span> : null}
                          </span>
                          {value?._id === row._id ? <Check className="size-4 shrink-0 text-primary" /> : null}
                        </button>
                      ))
                    ) : loading ? null : (
                      <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("none")}</p>
                    )}
                  </div>
                );
              })}
              </ScrollArea>
            </li>
          </ul>
        </PopoverContent>
      </Popover>
      {value ? (
        <button type="button" aria-label={t("clear")} onClick={() => pick(null)} className="flex size-8 items-center justify-center rounded-e-md border border-s-0 border-primary/40 bg-primary/5 text-muted-foreground shadow-xs hover:bg-inset hover:text-foreground">
          <X className="size-3.5" />
        </button>
      ) : null}
    </span>
  );
}
