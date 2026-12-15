"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Id } from "@/convex/_generated/dataModel";
import { permissionPresets } from "@/lib/agent-preview";
import { useWorkspaces } from "@/components/workspaces/parts";

export type Access = {
  id: string;
  name: string;
  workspace: Id<"workspaces">;
  allWorkspaces?: boolean;
  permissions: string[];
  requests: number;
  lastUsed: string;
  prefix?: string;
  expiry?: string;
  limit?: string;
};

function initial(workspace: Access["workspace"]): Access[] {
  return [
    { id: "claude", name: "Claude Code", workspace, permissions: permissionPresets.Screening, limit: "100", requests: 248, lastUsed: "12 minutes ago" },
    { id: "cursor", name: "Cursor", workspace, permissions: permissionPresets.Publishing, requests: 36, lastUsed: "Yesterday" },
    {
      id: "key",
      name: "Weekly literature search",
      workspace,
      permissions: permissionPresets.Extraction,
      limit: "50",
      requests: 1240,
      lastUsed: "2 hours ago",
      prefix: "os_demo_37bf",
      expiry: "In 27 days",
    },
  ];
}

// A tab's sample connections belong to the signed-in person. Only a key prefix is saved.
type Store = { accounts: Record<string, Access[]>; put: (id: string, entries: Access[]) => void };
const useSamples = create<Store>()(
  persist(
    (set) => ({
      accounts: {},
      put: (id, entries) => set(({ accounts }) => ({ accounts: { ...accounts, [id]: entries } })),
    }),
    { name: "connection-preview:1", storage: createJSONStorage(() => sessionStorage) },
  ),
);

export function useAgentSamples() {
  const { list, byId } = useWorkspaces();
  const personal = list?.find((w) => w.kind === "personal")?.workspaceId;
  const { accounts, put } = useSamples();
  if (!personal) return null;
  const entries = accounts[personal] ?? initial(personal);
  const without = (id: string) => entries.filter((e) => e.id !== id);
  return {
    entries,
    save: (entry: Access) => put(personal, [entry, ...without(entry.id)]),
    remove: (entry: Access) => put(personal, without(entry.id)),
    reset: () => put(personal, initial(personal)),
    label: (workspace: Access["workspace"]) => {
      const row = byId.get(workspace);
      return row?.kind === "personal" ? "Personal" : row?.name ?? "Workspace unavailable";
    },
  };
}
