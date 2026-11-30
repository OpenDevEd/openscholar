"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useTranslations } from "next-intl";
import { Library } from "@/components/icons";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/toast/use-app-toast";
import { Segmented } from "@/components/settings/parts";
import { WorkspaceDirectory, type WorkspaceRow } from "@/components/settings/workspace-directory";
import { parseAsStringLiteral, useQueryState } from "nuqs";

/**
 * Which workspaces can create Evidence Communities, switched on one at a time: an organization's,
 * for its admins, or a person's own. Their plans stay as they are, and off only stops new ones.
 */
export default function EvidenceLibraryAccessPage() {
  const t = useTranslations("settingsAdmin.evidenceLibraries");
  const tc = useTranslations("common");
  const [show, setShow] = useQueryState("show", parseAsStringLiteral(["all", "on", "off"] as const).withDefault("all").withOptions({ history: "push" }));
  const set = useMutation(api.organizations.libraryAccess.set);
  const setPerson = useMutation(api.organizations.libraryAccess.setPerson);
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (row: WorkspaceRow, on: boolean) => {
    setBusy(row._id);
    try {
      if (row.kind === "organization") await set({ organizationId: row._id as Id<"organizations">, on });
      else await setPerson({ userId: row._id as Id<"users">, on });
    } catch (error) {
      toast.error(getErrorMessage(error, tc("somethingWentWrong")));
    } finally {
      setBusy(null);
    }
  };

  return (
    <WorkspaceDirectory
      label={t("title")}
      show={show}
      aside={
        <Segmented
          label={t("show")}
          value={show}
          onChange={setShow}
          options={[
            { id: "all" as const, label: t("all") },
            { id: "on" as const, label: t("on") },
            { id: "off" as const, label: t("off") },
          ]}
        />
      }
      trailing={(row) => (
        <>
          {row.libraries > 0 ? (
            <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs tabular-nums text-muted-foreground">
              <Library className="size-3.5" /> {t("libraries", { count: row.libraries })}
            </span>
          ) : null}
          <Switch checked={row.on} disabled={busy === row._id} aria-label={t("switchLabel", { name: row.name })} onCheckedChange={(on) => void toggle(row, on)} />
        </>
      )}
    />
  );
}
