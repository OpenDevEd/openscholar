"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { api } from "@/convex/_generated/api";
import { ChevronLeft, FileText, RotateCcw } from "@/components/icons";
import { AdminPublishingSettings } from "@/components/reports/admin-settings";
import { ScopeProvider, useFollow } from "@/components/reports/settings-scope";
import { DirectoryTile, KIND_ICON } from "@/components/settings/workspace-directory";
import { useFailed } from "@/components/reports/words";
import { Chip, Enter } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import Link from "@/components/workspace-link";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { stepBack } from "@/lib/url-state/step-back";
import { nothingCosts, offeredOf } from "@/lib/reports/report";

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
      {/* Back to the list as it was left, its filter and search with it, where the list is the page behind this one. */}
      <Link href="/settings/admin/workspace-publishing" onClick={(event) => stepBack((behind) => behind.pathname.endsWith("/settings/admin/workspace-publishing")) && event.preventDefault()}>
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
              <DirectoryTile row={{ ...workspace, workspaceId: workspace._id }} size="lg" className="size-11 self-start" />
              <span className="min-w-0 space-y-1">
                <span className="block truncate text-lg font-semibold">{workspace.name}</span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <Chip icon={KIND_ICON[workspace.kind]}>{t(workspace.kind === "organization" ? "organization" : "person")}</Chip>
                  {/* As its row in the list says: nothing it offers its authors costs anything. */}
                  {nothingCosts(offeredOf(settings)) ? <Chip>{t("free")}</Chip> : null}
                  <Chip strong={own.length > 0}>{own.length ? t("ownCount", { count: own.length }) : t("allSeries")}</Chip>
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
