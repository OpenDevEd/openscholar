"use client";

import { useTranslations } from "next-intl";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { ChevronRight, FileX, Hash } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/settings/parts";
import { WorkspaceDirectory } from "@/components/settings/workspace-directory";
import Link from "@/components/workspace-link";

/**
 * Every organization and person's own workspace, for OpenScholar's admins: each opens the Publishing page's settings
 * for that workspace's reports, where every section follows the series or is the workspace's own.
 */
export default function WorkspacePublishingPage() {
  const t = useTranslations("settingsAdmin.workspacePublishing");
  const [show, setShow] = useQueryState("show", parseAsStringLiteral(["all", "own"] as const).withDefault("all").withOptions({ history: "push" }));

  return (
    <WorkspaceDirectory
      label={t("title")}
      show={show === "own" ? "publishing" : "all"}
      empty={show === "own" ? { organizations: t("noOrganizations"), people: t("noPeople") } : undefined}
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
      trailing={({ name, workspaceId, publishing }) => (
        <>
          {/* A namespace the workspace chose: the series', copied with its Series section, is not one. */}
          {publishing?.namespace ? (
            <Chip icon={Hash} className="min-w-0 max-w-48 shrink font-mono max-sm:hidden">
              <span className="truncate">{publishing.namespace}</span>
              {publishing.dois ? <span className="shrink-0 font-sans tabular-nums">{t("dois", { count: publishing.dois })}</span> : null}
            </Chip>
          ) : null}
          {publishing?.bylineOff ? (
            <Chip icon={FileX} className="max-sm:hidden">
              {t("noByline")}
            </Chip>
          ) : null}
          {/* Its own prices or identifiers leave nothing to pay: the own setting with most to it for its authors. */}
          {publishing?.free ? <Chip className="max-sm:hidden">{t("free")}</Chip> : null}
          {publishing?.own ? <Chip strong>{t("ownCount", { count: publishing.own })}</Chip> : null}
          {workspaceId ? (
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href={`/settings/admin/workspace-publishing/${workspaceId}`} aria-label={t("openLabel", { name })}>
                {t("open")} <ChevronRight />
              </Link>
            </Button>
          ) : null}
        </>
      )}
    />
  );
}
