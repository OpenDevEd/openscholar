"use client";

import { useTranslations } from "next-intl";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { ChevronRight, FileX, Hash } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/settings/parts";
import { WorkspaceDirectory } from "@/components/settings/workspace-directory";
import { activeOf, keepRow, numberingOf, ownSections, useMockStore } from "@/components/reports/settings-scope";
import Link from "@/components/workspace-link";
import { api } from "@/convex/_generated/api";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";

const CHIP = "hidden h-6 shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs text-muted-foreground sm:inline-flex";

/**
 * Every organization and person's own workspace, for OpenScholar's admins: each opens the Publishing page's settings
 * for that workspace's reports, where every section follows the series or is the workspace's own.
 */
export default function WorkspacePublishingPage() {
  const t = useTranslations("settingsAdmin.workspacePublishing");
  const [show, setShow] = useQueryState("show", parseAsStringLiteral(["all", "own"] as const).withDefault("all").withOptions({ history: "push" }));
  const store = useMockStore();
  const seriesNamespace = useProtectedQuery(api.reports.settings.admin, {}).data?.publication.crossref.suffixNamespace;
  // MOCK: built, the lists read which workspaces have settings of their own (`show: "own"`).
  const own = Object.values(store.workspaces).filter((kept) => ownSections(kept.own).length > 0);

  return (
    <WorkspaceDirectory
      label={t("title")}
      only={show === "own" ? own.map((kept) => kept.row) : undefined}
      empty={{ organizations: t("noOrganizations"), people: t("noPeople") }}
      aside={
        <Segmented
          label={t("show")}
          value={show}
          onChange={setShow}
          options={[
            { id: "all" as const, label: t("all") },
            { id: "own" as const, label: t("ownSettings") },
          ]}
        />
      }
      trailing={(row) => {
        const kept = activeOf(store.workspaces[row._id]?.own);
        const sections = ownSections(kept);
        // A namespace the workspace chose: the series', copied with its Series section, is not one.
        const namespace = kept?.series?.namespace && kept.series.namespace !== seriesNamespace ? kept.series.namespace : null;
        const numbered = kept?.series?.numbering === "numbered";
        return (
          <>
            {namespace ? (
              <span className={`${CHIP} min-w-0 max-w-48 font-mono`}>
                <Hash className="size-3.5 shrink-0" />
                <span className="truncate">{namespace}</span>
                {numbered && numberingOf(namespace).count ? <span className="shrink-0 font-sans tabular-nums">{t("dois", { count: numberingOf(namespace).count })}</span> : null}
              </span>
            ) : null}
            {kept?.series?.bylineOff ? (
              <span className={CHIP}>
                <FileX className="size-3.5" /> {t("noByline")}
              </span>
            ) : null}
            {sections.length ? <span className={`${CHIP} bg-primary/10 tabular-nums text-primary`}>{t("ownCount", { count: sections.length })}</span> : null}
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href={`/settings/admin/workspace-publishing/${row._id}`} aria-label={t("openLabel", { name: row.name })} onClick={() => keepRow(row)}>
                {t("open")} <ChevronRight />
              </Link>
            </Button>
          </>
        );
      }}
    />
  );
}
