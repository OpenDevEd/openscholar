"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { api } from "@/convex/_generated/api";
import { Building2, ChevronLeft, FileText, RotateCcw, UserRound } from "@/components/icons";
import { AdminPublishingSettings } from "@/components/reports/admin-settings";
import { ScopeProvider, useFollow } from "@/components/reports/settings-scope";
import { useFailed } from "@/components/reports/words";
import { Enter } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import { IdentityAvatar } from "@/components/ui/identity-avatar";
import Link from "@/components/workspace-link";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";

const CHIP = "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs text-muted-foreground";

/**
 * The Publishing page's settings for one workspace's reports. Each section follows the series until it is made the
 * workspace's own, which starts it as the series' is now; after that the series' changes no longer reach it.
 */
export default function WorkspaceSettingsPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("settingsAdmin.workspacePublishing");
  const { data: workspace } = useProtectedQuery(api.reports.settings.workspace, { id });
  const { data: settings } = useProtectedQuery(api.reports.settings.admin, workspace ? { workspace: workspace._id } : "skip");
  const follow = useFollow();
  const failed = useFailed();
  const back = (
    <Button asChild variant="ghost" size="sm" className="-ms-2.5 text-muted-foreground">
      <Link href="/settings/admin/workspace-publishing">
        <ChevronLeft /> {t("title")}
      </Link>
    </Button>
  );

  if (workspace === undefined || (workspace && !settings)) return <Enter ready={false}>{null}</Enter>;
  // An address that names no workspace, or one deleted since.
  if (!workspace || !settings) {
    return (
      <Enter ready>
        <div className="space-y-5">
          {back}
          <p className="rounded-2xl border border-border-subtle px-4 py-10 text-center text-sm text-muted-foreground">{t("missing")}</p>
        </div>
      </Enter>
    );
  }
  const { own } = settings;
  return (
    <div className="space-y-8">
      <Enter ready>
        <div className="space-y-4">
          {back}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <span className="flex min-w-0 flex-1 basis-64 items-center gap-3">
              {workspace.imageUrl ? (
                <IdentityAvatar name={workspace.name} imageUrl={workspace.imageUrl} kind={workspace.kind} className="size-11 self-start" />
              ) : (
                <span className="flex size-11 shrink-0 items-center justify-center self-start rounded-full bg-muted text-muted-foreground">{workspace.kind === "organization" ? <Building2 className="size-5" /> : <UserRound className="size-5" />}</span>
              )}
              <span className="min-w-0 space-y-1">
                <span className="block truncate text-lg font-semibold">{workspace.name}</span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className={CHIP}>
                    {workspace.kind === "organization" ? <Building2 className="size-3.5" /> : <UserRound className="size-3.5" />}
                    {t(workspace.kind === "organization" ? "organization" : "person")}
                  </span>
                  <span className={own.length ? `${CHIP} bg-primary/10 tabular-nums text-primary` : CHIP}>{own.length ? t("ownCount", { count: own.length }) : t("allSeries")}</span>
                </span>
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {own.length ? (
                <Button variant="ghost" size="sm" onClick={() => void follow({ workspace: workspace._id, sections: own, follows: true }).catch(failed)}>
                  <RotateCcw /> {t("reset")}
                </Button>
              ) : null}
              <Button asChild variant="outline" size="sm">
                <Link href={`/settings/admin/publishing?workspace=${workspace._id}`}>
                  <FileText /> {t("submissions")}
                </Link>
              </Button>
            </span>
          </div>
          <p className="text-sm text-pretty text-muted-foreground">{t("intro")}</p>
        </div>
      </Enter>
      <ScopeProvider value={{ workspace: workspace._id, kind: workspace.kind, own }}>
        <AdminPublishingSettings />
      </ScopeProvider>
    </div>
  );
}
