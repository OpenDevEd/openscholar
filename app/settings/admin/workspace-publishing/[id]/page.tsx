"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Building2, ChevronLeft, FileText, RotateCcw, UserRound } from "@/components/icons";
import { AdminPublishingSettings } from "@/components/reports/admin-settings";
import { useIntakeAdmin } from "@/components/reports/new-report-settings";
import { ScopeProvider, clearOwn, ownSections, restoreOwn, useMockStore, useScope } from "@/components/reports/settings-scope";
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
  const store = useMockStore();
  const kept = store.workspaces[id];
  const { data: series } = useProtectedQuery(api.reports.settings.admin, {});
  const intake = useIntakeAdmin();
  const scope = useScope(kept?.row ?? { _id: id, name: "", on: false, libraries: 0, kind: "organization" }, series, intake.data?.intake);
  const back = (
    <Button asChild variant="ghost" size="sm" className="-ms-2.5 text-muted-foreground">
      <Link href="/settings/admin/workspace-publishing">
        <ChevronLeft /> {t("title")}
      </Link>
    </Button>
  );

  if (!series || !intake.data) return <Enter ready={false}>{null}</Enter>;
  // MOCK: built, the page reads the workspace by its ID; here it is the row it was opened from.
  if (!kept) {
    return (
      <Enter ready>
        <div className="space-y-5">
          {back}
          <p className="rounded-2xl border border-border-subtle px-4 py-10 text-center text-sm text-muted-foreground">{t("missing")}</p>
        </div>
      </Enter>
    );
  }
  const { row } = kept;
  const own = ownSections(scope.own);
  return (
    <div className="space-y-8">
      <Enter ready>
        <div className="space-y-4">
          {back}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <span className="flex min-w-0 flex-1 basis-64 items-center gap-3">
              {row.imageUrl ? (
                <IdentityAvatar name={row.name} imageUrl={row.imageUrl} kind={row.kind} className="size-11" />
              ) : (
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">{row.kind === "organization" ? <Building2 className="size-5" /> : <UserRound className="size-5" />}</span>
              )}
              <span className="min-w-0 space-y-1">
                <span className="block truncate text-lg font-semibold">{row.name}</span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className={CHIP}>
                    {row.kind === "organization" ? <Building2 className="size-3.5" /> : <UserRound className="size-3.5" />}
                    {t(row.kind === "organization" ? "organization" : "person")}
                  </span>
                  <span className={own.length ? `${CHIP} bg-primary/10 tabular-nums text-primary` : CHIP}>{own.length ? t("ownCount", { count: own.length }) : t("allSeries")}</span>
                </span>
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {own.length ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const before = scope.own;
                    clearOwn(row._id);
                    toast.success(t("cleared"), { action: { label: t("undo"), onClick: () => restoreOwn(row._id, before) } });
                  }}
                >
                  <RotateCcw /> {t("reset")}
                </Button>
              ) : null}
              <Button asChild variant="outline" size="sm">
                <Link href={`/settings/admin/publishing?workspace=${row._id}`}>
                  <FileText /> {t("submissions")}
                </Link>
              </Button>
            </span>
          </div>
          <p className="text-sm text-pretty text-muted-foreground">{t("intro")}</p>
        </div>
      </Enter>
      <ScopeProvider value={scope}>
        <AdminPublishingSettings />
      </ScopeProvider>
    </div>
  );
}
