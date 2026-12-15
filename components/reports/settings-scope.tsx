"use client";

// The Publishing page's settings on a workspace's own page (Settings > Admin > Workspace publishing): each section
// follows the series or is the workspace's own, and its changes are saved for that workspace (convex/reports/settings.ts).

import { createContext, useContext, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { useTranslations } from "next-intl";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Layers } from "@/components/icons";
import { useFailed } from "@/components/reports/words";
import { Segmented, ZoneScope } from "@/components/settings/parts";
import { KIND_ICON } from "@/components/settings/workspace-directory";
import type { Section } from "@/lib/reports/settings";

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

/** Whether a section is set on the page it is shown on: the series' own page, or a workspace's page where the section is its own. Following the series, it is only shown. */
export function useOwns(section: Section) {
  const scope = useSettingsScope();
  return !scope || scope.own.includes(section);
}

/** Switches sections of a workspace's between the series' settings and its own. */
export function useFollow() {
  // The switch moves with the server's answer, which brings the section's other values with it: moved at once, it
  // stood on "Series" over the workspace's own values, or on "Own" over the series', until that answer came.
  return useMutation(api.reports.settings.follow);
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
  const following = !useOwns(section);
  if (!scope) return children;
  const control = (
    <Segmented
      label={t("whose", { section, name: t(`sections.${section}`) })}
      wraps
      value={following ? "series" : "own"}
      onChange={(next) => void follow({ workspace: scope.workspace, sections: [section], follows: next === "series" }).catch(failed)}
      options={[
        { id: "series" as const, label: t("series"), icon: Layers },
        { id: "own" as const, label: t("own"), icon: KIND_ICON[scope.kind] },
      ]}
    />
  );
  return <ZoneScope.Provider value={{ control, following, why: t("locked", { own: t("own") }) }}>{children}</ZoneScope.Provider>;
}
