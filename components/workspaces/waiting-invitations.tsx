"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, X } from "@/components/icons";
import { Tile } from "@/components/settings/parts";
import { nameHas } from "@/lib/screening/rules";
import { Button } from "@/components/ui/button";
import { IdentityAvatar } from "@/components/ui/identity-avatar";
import { toast } from "sonner";
import { showStyledToast } from "@/components/ui/sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/convex/_generated/api";
import type { SharedKind } from "@/convex/sharing/validators";
import { getErrorMessage } from "@/lib/toast/use-app-toast";
import { useWorkspaceAction } from "@/lib/workspaces/url";
import type { WaitingInvitation } from "@/lib/workspaces/use-waiting-invitations";
import { GuestChips, openShared, SHARED_KINDS } from "./guest-access";

/** Match every word in any order, and use the same rows for the list and its empty state. */
export function invitationsFor(rows: WaitingInvitation[] | undefined, kind: SharedKind | null, text: string) {
  const needle = text.trim();
  return (rows ?? []).filter(row => (!kind || row.kind === kind) && (!needle || nameHas(row.name, needle)));
}

/** Accepting an invitation opens the shared item in the person's own workspace. */
export function WaitingInvitations({ rows: shown }: { rows: WaitingInvitation[] }) {
  const t = useTranslations("workspaces.shared");
  const router = useRouter();
  const respond = useWorkspaceAction(api.sharing.invitations.respond);
  const [answering, setAnswering] = useState<string | null>(null);
  if (!shown.length) return null;
  const answer = (row: WaitingInvitation, accept: boolean) => {
    setAnswering(row.invitationId);
    void respond({ invitationId: row.invitationId, accept }).then(
      (item) => {
        setAnswering(null);
        if (!accept || !item) return void toast(t("declined", { name: row.name }));
        openShared(item, router.push);
      },
      (error) => {
        setAnswering(null);
        showStyledToast("error", getErrorMessage(error, t("answerFailed")));
      },
    );
  };
  return (
    <ul aria-label={t("invitations")} className="divide-y divide-border-subtle border-b border-border-subtle">
      <li className="flex items-baseline gap-2 bg-inset px-4 py-2 text-xs font-medium sm:px-6">
        <span>{t("invitations")}</span>
        <span className="tabular-nums text-muted-foreground">{shown.length}</span>
      </li>
      {shown.map((row) => (
        <li key={row.invitationId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6">
          <Tile icon={SHARED_KINDS[row.kind].icon} tint={SHARED_KINDS[row.kind].tint} className="size-8 self-start" />
          {/* The name is read whole: on a phone the buttons go under it. */}
          <div className="flex min-w-0 flex-1 basis-52 flex-col gap-1">
            <span dir="auto" className="text-sm font-semibold [overflow-wrap:anywhere]">{row.name}</span>
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1.5"><IdentityAvatar name={row.by.name} imageUrl={row.by.imageUrl} className="size-4" /><span>{t(`sharedOne.${row.kind}`, { name: row.by.name })}</span></span>
              <GuestChips from={row.from} role={row.role} votes={row.kind === "screening"} />
              {/* As its email says: a finished screening takes votes once it is reopened. */}
              {row.kind === "screening" && row.role === "editor" && row.finished ? <span>{t("finishedVote")}</span> : null}
            </span>
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="icon-sm" variant="ghost" className="size-7" aria-label={t("decline", { name: row.name })} disabled={answering !== null} onClick={() => answer(row, false)}><X /></Button>
              </TooltipTrigger>
              <TooltipContent>{t("decline", { name: row.name })}</TooltipContent>
            </Tooltip>
            {/* A text button: it leaves with the row once the invitation is answered, and a tooltip would go with it. */}
            <Button size="sm" className="h-7 px-2.5" disabled={answering !== null} onClick={() => answer(row, true)}><Check />{t("accept")}</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
