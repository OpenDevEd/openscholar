"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Building2, Search, UserRound } from "@/components/icons";
import { api } from "@/convex/_generated/api";
import { Input } from "@/components/ui/input";
import { IdentityAvatar } from "@/components/ui/identity-avatar";
import { IdentityRow } from "@/components/ui/identity";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useCursorPageAt } from "@/lib/hooks/use-cursor-page";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Enter, LIST, Paged, Segmented, Zone } from "@/components/settings/parts";
import { inWorkspace, useWorkspace } from "@/lib/workspaces/url";

const PER_PAGE = 8;
const ROW_HEIGHT = 61;

export type WorkspaceRow = { _id: string; name: string; detail?: string; imageUrl?: string; on: boolean; libraries: number; kind: "person" | "organization" };

/**
 * Every organization and every person's own workspace, a page at a time, for OpenScholar's admins: what each
 * admin page sets for a workspace goes at the end of its row. `show` narrows the lists to those with Evidence
 * Communities on or off; `only` shows the rows given instead of the lists, narrowed by the search.
 */
export function WorkspaceDirectory({
  label,
  aside,
  show = "all",
  only,
  empty,
  trailing,
}: {
  label: string;
  aside?: ReactNode;
  show?: "all" | "on" | "off";
  only?: WorkspaceRow[];
  /** What an empty list says when nothing is searched for. */
  empty?: { organizations: string; people: string };
  trailing: (row: WorkspaceRow) => ReactNode;
}) {
  const workspaceId = useWorkspace();
  const t = useTranslations("settingsAdmin.directory");
  // Which list, and which of its rows, are in the address with its page: a reload or Back lands on the same list.
  const [kind, setKind] = useQueryState("kind", parseAsStringLiteral(["organizations", "people"] as const).withDefault("organizations").withOptions({ history: "push" }));
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim(), 300);
  const args = inWorkspace(workspaceId, { show, ...(search ? { search } : {}) });
  // One place in the address for the two lists: only the one shown reads it, and a place of the other's is none of its.
  const organizations = useCursorPageAt("page", api.organizations.libraryAccess.list, !only && kind === "organizations" ? args : "skip", PER_PAGE);
  const people = useCursorPageAt("page", api.organizations.libraryAccess.listPeople, !only && kind === "people" ? args : "skip", PER_PAGE);
  const { data: count } = useProtectedQuery(kind === "organizations" ? api.organizations.libraryAccess.count : api.organizations.libraryAccess.countPeople, only ? "skip" : inWorkspace(workspaceId, { show }));
  // The last count stays up, dimmed with its rows, while another filter's is read.
  const [shownCount, setShownCount] = useState(count);
  if (count !== undefined && count !== shownCount) setShownCount(count);
  const list = kind === "organizations" ? organizations : people;

  if (!only && (list.isLoading || shownCount === undefined)) return <Enter ready={false}>{null}</Enter>;

  const needle = search.toLowerCase();
  const rows: WorkspaceRow[] = only
    ? only.filter((row) => (row.kind === "organization") === (kind === "organizations") && `${row.name} ${row.detail ?? ""}`.toLowerCase().includes(needle))
    : kind === "organizations"
      ? organizations.items.map((row) => ({ _id: row._id, name: row.name, imageUrl: row.imageUrl, on: row.on, libraries: row.libraries, kind: "organization" }))
      : people.items.map((row) => ({ _id: row._id, name: row.name ?? row.email, ...(row.name ? { detail: row.email } : {}), imageUrl: row.imageUrl, on: row.on, libraries: row.libraries, kind: "person" }));
  const pager = only
    ? { page: 1, pages: 1, size: PER_PAGE, total: rows.length, setPage: () => {} }
    : { list, size: PER_PAGE, total: search ? undefined : shownCount, counting: count === undefined };

  return (
    <Enter ready>
      <Zone label={label} aside={aside}>
        <div className="space-y-3">
          <Segmented
            label={t("kind")}
            value={kind}
            onChange={(next) => { void setKind(next); setQuery(""); }}
            fill
            options={[
              { id: "organizations" as const, label: t("organizationsTab"), icon: Building2 },
              { id: "people" as const, label: t("peopleTab"), icon: UserRound },
            ]}
          />
          <div className="relative">
            <Search className="absolute start-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={kind === "organizations" ? t("search") : t("searchPeople")} aria-label={kind === "organizations" ? t("search") : t("searchPeople")} className="h-11 rounded-2xl border border-border-subtle bg-inset ps-11" />
          </div>
          <Paged pager={pager} rowHeight={ROW_HEIGHT} label={kind === "organizations" ? t("organizations") : t("people")}>
            {/* A filter that leaves few doesn't pull up what's below. */}
            <div style={{ minHeight: PER_PAGE * ROW_HEIGHT + 1 }}>
              <ul className={LIST}>
                {rows.map((row) => (
                  <li key={row._id}>
                    <IdentityRow
                      className="p-3"
                      avatar={
                        row.imageUrl ? (
                          <IdentityAvatar name={row.name} imageUrl={row.imageUrl} kind={row.kind} className="size-9" />
                        ) : (
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                            {row.kind === "organization" ? <Building2 className="size-4" /> : <UserRound className="size-4" />}
                          </span>
                        )
                      }
                      name={row.name}
                      detail={row.detail}
                    >
                      {trailing(row)}
                    </IdentityRow>
                  </li>
                ))}
                {rows.length === 0 ? <li className="py-10 text-center text-sm text-muted-foreground">{empty && !search ? empty[kind] : kind === "organizations" ? t("noMatches") : t("noPeopleMatch")}</li> : null}
              </ul>
            </div>
          </Paged>
        </div>
      </Zone>
    </Enter>
  );
}
