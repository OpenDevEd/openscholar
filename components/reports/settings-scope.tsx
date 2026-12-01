"use client";

// The Publishing page's settings on a workspace's own page (Settings > Admin > Workspace publishing): each section
// follows the series or is the workspace's own, and its changes are saved for that workspace (convex/reports/settings.ts).

import { createContext, useContext, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { useTranslations } from "next-intl";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Building2, Layers, UserRound } from "@/components/icons";
import { useFailed } from "@/components/reports/words";
import { Segmented, ZoneScope } from "@/components/settings/parts";
import { SECTIONS, type Section } from "@/lib/reports/settings";

/** The workspace whose settings a page sets, and the sections that are its own. */
export type Scope = { workspace: Id<"workspaces">; kind: "person" | "organization"; own: Section[] };

const ScopeContext = createContext<Scope | null>(null);
export const ScopeProvider = ScopeContext.Provider;
/** The workspace whose settings the page sets; null on the series' own page. */
export const useSettingsScope = () => useContext(ScopeContext);
/** What a settings read or change is given to be the workspace's: its workspace, or nothing on the series' page. */
export const useScopeArgs = (): { workspace?: Id<"workspaces"> } => {
  const scope = useSettingsScope();
  return scope ? { workspace: scope.workspace } : {};
};

/**
 * Switches sections of a workspace's between the series' settings and its own. The switch moves at once and the
 * section's settings follow: a refusal moves it back.
 */
export function useFollow() {
  return useMutation(api.reports.settings.follow).withOptimisticUpdate((store, { workspace, sections, follows }) => {
    const now = store.getQuery(api.reports.settings.admin, { workspace });
    if (now) store.setQuery(api.reports.settings.admin, { workspace }, { ...now, own: SECTIONS.filter((section) => (sections.includes(section) ? !follows : now.own.includes(section))) });
  });
}

/**
 * A section of the Publishing page. On a workspace's page its heading carries the choice between the series'
 * settings and its own; following the series, it shows the series' and takes no input.
 */
export function Scoped({ section, children }: { section: Section; children: ReactNode }) {
  const scope = useSettingsScope();
  const t = useTranslations("settingsAdmin.workspacePublishing");
  const follow = useFollow();
  const failed = useFailed();
  if (!scope) return children;
  const following = !scope.own.includes(section);
  const control = (
    <Segmented
      label={t("whose", { section: t(`sections.${section}`) })}
      value={following ? "series" : "own"}
      onChange={(next) => void follow({ workspace: scope.workspace, sections: [section], follows: next === "series" }).catch(failed)}
      options={[
        { id: "series" as const, label: t("series"), icon: Layers },
        { id: "own" as const, label: t("own"), icon: scope.kind === "organization" ? Building2 : UserRound },
      ]}
    />
  );
  return <ZoneScope.Provider value={{ control, following }}>{children}</ZoneScope.Provider>;
}
