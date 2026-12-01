"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { Building2, Search, UserRound } from "@/components/icons";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Input } from "@/components/ui/input";
import { IdentityRow } from "@/components/ui/identity";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useCursorPageAt } from "@/lib/hooks/use-cursor-page";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Enter, LIST, Paged, Segmented, Zone } from "@/components/settings/parts";
import { WorkspaceTile } from "@/components/workspaces/parts";
import { inWorkspace, useWorkspace } from "@/lib/workspaces/url";

const PER_PAGE = 8;
const ROW_HEIGHT = 61;

/**
 * A workspace's picture on the admins' pages, drawn as the switcher draws it: a person's photo, an organization's
 * logo, and for one that uploaded none the logo made for it, in its colour.
 */
export function DirectoryTile({ row, size, className }: { row: Pick<WorkspaceRow, "name" | "imageUrl" | "colour" | "kind"> & { workspaceId?: string | undefined }; size: "xxs" | "xs" | "row" | "lg"; className?: string }) {
  const { name, imageUrl, colour, workspaceId } = row;
  return <WorkspaceTile workspace={{ kind: row.kind === "person" ? "personal" : "organization", name, ...(imageUrl && { imageUrl }), ...(colour && { colour }), ...(workspaceId && { workspaceId }) }} size={size} className={className} />;
}

/** The icon for each kind of workspace on the admins' pages: an organization's, or a person's own. */
export const KIND_ICON = { organization: Building2, person: UserRound } as const;

/** A workspace in the lists: an organization's or a person's own, with what the admin pages set for it. */
export type WorkspaceRow = {
  _id: string;
  workspaceId?: Id<"workspaces"> | undefined;
  name: string;
  detail?: string;
  imageUrl?: string | undefined;
  /** The colour an organization's admins picked. */
  colour?: string | undefined;
  on: boolean;
  libraries: number;
  kind: "person" | "organization";
  /** Its publishing settings of its own (convex/reports/settings.ts `publishingSummaries`). */
  publishing?: { own: number; namespace?: string | undefined; dois?: number | undefined; bylineOff?: boolean | undefined; free?: boolean | undefined } | undefined;
};

/**
 * Every organization and every person's own workspace, a page at a time, for OpenScholar's admins: what each
 * admin page sets for a workspace goes at the end of its row. `show` narrows the lists to those with Evidence
 * Communities on or off, or to those with publishing settings of their own.
 */
export function WorkspaceDirectory({
  label,
  aside,
  show = "all",
  empty,
  trailing,
}: {
  label: string;
  aside?: ReactNode;
  show?: "all" | "on" | "off" | "publishing";
  /** What an empty list says when nothing is searched for. */
  empty?: { organizations: string; people: string } | undefined;
  trailing: (row: WorkspaceRow) => ReactNode;
}) {
  const workspaceId = useWorkspace();
  const t = useTranslations("settingsAdmin.directory");
  // Which list, and which of its rows, are in the address with its page: a reload or Back lands on the same list.
  const [kind, setKind] = useQueryState("kind", parseAsStringLiteral(["organizations", "people"] as const).withDefault("organizations").withOptions({ history: "push" }));
  // What is searched for is in the address too, changed in place as it is typed, as the Submissions list keeps its own.
  const [query, setQuery] = useQueryState("q", parseAsString.withDefault(""));
  const search = useDebouncedValue(query.trim(), 300);
  const args = inWorkspace(workspaceId, { show, ...(search ? { search } : {}) });
  // One place in the address for the two lists: only the one shown reads it, and a place of the other's is none of its.
  const organizations = useCursorPageAt("page", api.organizations.libraryAccess.list, kind === "organizations" ? args : "skip", PER_PAGE);
  const people = useCursorPageAt("page", api.organizations.libraryAccess.listPeople, kind === "people" ? args : "skip", PER_PAGE);
  const { data: count } = useProtectedQuery(kind === "organizations" ? api.organizations.libraryAccess.count : api.organizations.libraryAccess.countPeople, inWorkspace(workspaceId, { show }));
  // The last count stays up, dimmed with its rows, while another filter's is read.
  const [shownCount, setShownCount] = useState(count);
  if (count !== undefined && count !== shownCount) setShownCount(count);
  const list = kind === "organizations" ? organizations : people;

  if (list.isLoading || shownCount === undefined) return <Enter ready={false}>{null}</Enter>;

  const rows: WorkspaceRow[] =
    kind === "organizations"
      ? organizations.items.map((row) => ({ ...row, kind: "organization" }))
      : people.items.map(({ email, name, ...row }) => ({ ...row, name: name ?? email, ...(name ? { detail: email } : {}), kind: "person" }));
  const pager = { list, size: PER_PAGE, total: search ? undefined : shownCount, counting: count === undefined };

  return (
    <Enter ready>
      <Zone label={label} aside={aside}>
        <div className="space-y-3">
          <Segmented
            label={t("kind")}
            value={kind}
            onChange={(next) => { void setKind(next); void setQuery(null); }}
            fill
            options={[
              { id: "organizations" as const, label: t("organizationsTab"), icon: KIND_ICON.organization },
              { id: "people" as const, label: t("peopleTab"), icon: KIND_ICON.person },
            ]}
          />
          <div className="relative">
            <Search className="absolute start-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => void setQuery(e.target.value || null)} placeholder={kind === "organizations" ? t("search") : t("searchPeople")} aria-label={kind === "organizations" ? t("search") : t("searchPeople")} className="h-11 rounded-2xl border border-border-subtle bg-inset ps-11" />
          </div>
          <Paged pager={pager} rowHeight={ROW_HEIGHT} label={kind === "organizations" ? t("organizations") : t("people")}>
            {/* A filter that leaves few doesn't pull up what's below. */}
            <div style={{ minHeight: PER_PAGE * ROW_HEIGHT + 1 }}>
              <ul className={LIST}>
                {rows.map((row) => (
                  <li key={row._id}>
                    <IdentityRow
                      className="p-3"
                      avatar={<DirectoryTile row={row} size="row" />}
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
