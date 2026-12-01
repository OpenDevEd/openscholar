"use client";

// Which workspace a new report will belong to (#1412), chosen first, on Prepare and again on the agreement step: the
// workspace decides the series, what each licence costs and the agreement under it. The report is that workspace's from signing on: its
// members see it and its publication balance pays for it. Two walkers out of two with a lab published in their own
// workspace, because publishing never said which one it was in.

import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight, TriangleAlert } from "@/components/icons";
import { FieldHelp } from "@/components/reports/field-help";
import { AVATARS_FADE_IN } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MemberFaces, type WorkspaceRow } from "@/components/workspaces/parts";
import { WorkspaceLine } from "@/components/workspaces/switcher";
import type { Id } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";

/**
 * `workspaces` are the person's, their own first; `value` is the one the report is to belong to. Each is drawn as the
 * rail's switcher draws it, in the selector and in its list, where the person's own account is set apart from their
 * organizations. Beside the selector, on one line that never wraps: who will see the report there, or why that
 * workspace starts no report now, with where its plans are.
 */
export function WorkspaceChoice({ workspaces, value, onChange, heading, blocked, free = false }: { /** What is picked costs nothing: its "?" says nothing of what pays. */ free?: boolean; workspaces: WorkspaceRow[]; value: Id<"workspaces">; onChange: (workspaceId: Id<"workspaces">) => void; /** How the step names its sections. */ heading: string; /** Why the workspace picked can't have a report now, in a few words, said where it was picked: the button it shuts is a screen further down. With the way on: its plans, or an email to us. */ blocked?: { why: string; /** Where to go about it, when there is somewhere. */ way?: WayOn | undefined } | null }) {
  const t = useTranslations("workspaces");
  const option = (workspace: WorkspaceRow) => (
    <SelectItem key={workspace.workspaceId} value={workspace.workspaceId} className="py-1.5 *:[span]:last:min-w-0 *:[span]:last:flex-1 *:[span]:last:gap-2.5">
      {/* Without its plan's name: "Free" under an organization read as what publishing costs there. */}
      <WorkspaceLine workspace={workspace} plan={false} />
    </SelectItem>
  );
  const chosen = workspaces.find((workspace) => workspace.workspaceId === value);
  return (
    <>
      <h3 className={heading}>
        {t("workspace")}
        <FieldHelp field="workspace" free={free} />
      </h3>
      {/* The step shows after the page has loaded, so its photos and logos fade in. */}
      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2", AVATARS_FADE_IN)}>
        {/* ponytail: lists the first page of the person's workspaces (20) and the one the page is in. Someone in more
            reaches the others from the rail's switcher; page this list as the Move dialog's picker does if that is asked for. */}
        <Select value={value} onValueChange={(picked) => onChange(picked as Id<"workspaces">)}>
          {/* As tall as a row of the switcher, which it shows: the picture, the name, and the line under it. */}
          <SelectTrigger aria-label={t("workspace")} className="w-full py-1.5 ps-2 data-[size=default]:h-auto *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1 *:data-[slot=select-value]:gap-2.5 sm:w-80">
            <SelectValue />
          </SelectTrigger>
          {/* The list is drawn outside the row, so it is given the fade itself. Under the selector and as wide, as a list of rows is. */}
          <SelectContent position="popper" align="start" className={cn("w-(--radix-select-trigger-width)", AVATARS_FADE_IN)}>
            <SelectGroup>
              <SelectLabel>{t("account")}</SelectLabel>
              {workspaces.filter((workspace) => workspace.kind === "personal").map(option)}
            </SelectGroup>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>{t("organizations")}</SelectLabel>
              {workspaces.filter((workspace) => workspace.kind === "organization").map(option)}
            </SelectGroup>
          </SelectContent>
        </Select>
        {blocked ? (
          // Its words stay on one line. Where the row is too narrow for them and the button, the button goes under them.
          // Only on a phone at large text, where one line can't fit, do they wrap.
          <p role="status" className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
            <span className="flex items-start gap-2 sm:whitespace-nowrap">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 ink-warning" />
              {blocked.why}
            </span>
            {blocked.way ? <WayOnButton way={blocked.way} size="sm" /> : null}
          </p>
        ) : chosen ? (
          <p key={chosen.workspaceId} className="flex min-h-9 items-center gap-2 text-sm text-muted-foreground sm:whitespace-nowrap">
            {chosen.kind === "organization" ? <MemberFaces workspaceId={chosen.workspaceId} label={t("members", { count: chosen.members ?? 0 })} ring="ring-card" count={chosen.members} /> : null}
            {chosen.kind === "organization" ? t("move.membersSee", { count: chosen.members ?? 0 }) : t("move.onlyYou")}
          </p>
        ) : null}
      </div>
    </>
  );
}

/** Where to go when a workspace can't have a report: its plans, or an email to us. */
export type WayOn = { label: string; href: string };

/** The way on as a button: a page of ours, or the person's own email app. */
export function WayOnButton({ way, size }: { way: WayOn; size?: "sm" }) {
  const external = way.href.startsWith("mailto:");
  return (
    <Button size={size} variant="outline" asChild>
      {external ? (
        <a href={way.href}>
          {way.label} <ArrowUpRight />
        </a>
      ) : (
        <NextLink href={way.href}>
          {way.label} <ArrowUpRight />
        </NextLink>
      )}
    </Button>
  );
}
