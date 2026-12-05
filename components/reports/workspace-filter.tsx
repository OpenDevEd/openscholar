"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Check, ChevronDown, Layers, Search, X } from "@/components/icons";
import { Input } from "@/components/ui/input";
import { AVATARS_FADE_IN } from "@/components/ui/avatar";
import { PersonName } from "@/components/ui/identity";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TooltipHint } from "@/components/ui/tooltip";
import { DirectoryTile, type WorkspaceRow } from "@/components/settings/workspace-directory";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useHeld } from "@/lib/hooks/use-held";
import { inWorkspace, useWorkspace } from "@/lib/workspaces/url";
import { cn } from "@/lib/utils";

/** Most of each kind the menu lists: a search finds the rest. */
const SHOWN = 5;

/** A workspace chosen in the filter, as it names it. */
export type Chosen = Pick<WorkspaceRow, "name" | "detail" | "imageUrl" | "colour" | "kind"> & { _id: Id<"workspaces"> };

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
    ...(organizations.value?.page ?? []).flatMap((row) => (row.workspaceId ? [{ _id: row.workspaceId, name: row.name, imageUrl: row.imageUrl, colour: row.colour, kind: "organization" as const }] : [])),
    ...(people.value?.page ?? []).flatMap((row) => (row.workspaceId ? [{ _id: row.workspaceId, name: row.name ?? row.email, ...(row.name ? { detail: row.email } : {}), imageUrl: row.imageUrl, kind: "person" as const }] : [])),
  ];
  const pick = (row: Chosen | null) => {
    onChange(row);
    setOpen(false);
    setQuery("");
  };
  // The rows are an earlier search's from the first key pressed, not only once the new one is asked for.
  const loading = search !== query.trim() || !organizations.fresh || !people.fresh;

  const kinds = organizations.value && people.value ? (["organization", "person"] as const).map((kind) => ({ kind, listed: rows.filter((row) => row.kind === kind) })).filter(({ listed }) => listed.length) : [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* One box of one width whatever it holds: with a workspace chosen, the way to clear it takes the chevron's place,
          so the search beside it never gives up room. The menu is as wide as the box. */}
      <PopoverAnchor asChild>
        <span className={cn("flex h-8 w-64 max-w-full shrink-0 items-center rounded-md border bg-field shadow-xs", value && "border-primary/40 bg-primary/5")}>
          <TooltipHint label={value?.name} onlyWhenClipped>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={t("label")}
                className={cn("flex h-full min-w-0 flex-1 items-center gap-2 px-3 text-sm whitespace-nowrap outline-none transition-[color,box-shadow] hover:bg-inset focus-visible:ring-[3px] focus-visible:ring-ring/50", value ? "rounded-s-[inherit]" : "rounded-[inherit]")}
              >
                {value ? <DirectoryTile row={{ ...value, workspaceId: value._id }} size="xxs" /> : <Layers className="size-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate text-start">{value ? value.name : t("all")}</span>
                {value ? null : <ChevronDown className="size-4 shrink-0 opacity-50" />}
              </button>
            </PopoverTrigger>
          </TooltipHint>
          {value ? (
            <button type="button" aria-label={t("clear")} onClick={() => pick(null)} className="flex h-full w-8 shrink-0 items-center justify-center rounded-e-[inherit] text-muted-foreground outline-none hover:bg-inset hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <X className="size-3.5" />
            </button>
          ) : null}
        </span>
      </PopoverAnchor>
      <PopoverContent align="start" className={cn("w-(--radix-popover-trigger-width) p-1.5", AVATARS_FADE_IN)}>
        <div className="relative mb-1">
          <Search className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            // Enter picks the workspace a search has narrowed to, once that search is the one answered.
            onKeyDown={(e) => e.key === "Enter" && !loading && rows.length === 1 && pick(rows[0]!)}
            placeholder={t("search")}
            aria-label={t("search")}
            className="h-8 ps-8"
            autoFocus
          />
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
              would push the other down. A kind with nothing found isn't headed. */}
          <li className={cn("transition-opacity", loading && "opacity-60")} inert={loading}>
            <ScrollArea shades className="h-[17.5rem] [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
              {kinds.map(({ kind, listed }) => (
                <div key={kind}>
                  <p className="px-2 pt-2 pb-1 text-2xs font-medium text-muted-foreground">{t(kind === "organization" ? "organizations" : "people")}</p>
                  {listed.map((row) => (
                    <button key={row._id} type="button" onClick={() => pick(row)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                      <DirectoryTile row={{ ...row, workspaceId: row._id }} size="xs" className="self-start" />
                      {/* A name too long for the menu runs onto a second line; an address is cut and read whole under the pointer. */}
                      <span className="min-w-0 flex-1 text-start">
                        <PersonName name={row.name} wrap />
                        {row.detail ? <PersonName name={row.detail} className="text-xs text-muted-foreground" /> : null}
                      </span>
                      {value?._id === row._id ? <Check className="size-4 shrink-0 text-primary" /> : null}
                    </button>
                  ))}
                </div>
              ))}
              {organizations.value && people.value && !kinds.length && !loading ? <p className="px-2 py-3 text-xs text-muted-foreground">{t("none")}</p> : null}
              {/* It lists the first few of each kind: where there are more, it says a search finds them. */}
              {kinds.length && (!organizations.value?.isDone || !people.value?.isDone) ? <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">{t("more")}</p> : null}
            </ScrollArea>
          </li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}
