"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Id } from "@/convex/_generated/dataModel";
import { permissionPresets } from "@/lib/agent-preview";
import { useWorkspaces, type WorkspaceRow } from "@/components/workspaces/parts";
import { workspaceHref } from "@/lib/workspaces/paths";

export type Access = {
  id: string;
  name: string;
  workspace: Id<"workspaces">;
  // A change in access must not move a pending request to another workspace.
  requestedIn?: Id<"workspaces">;
  allWorkspaces?: boolean;
  permissions: string[];
  requests: number;
  lastUsed: string;
  prefix?: string;
  expiry?: string;
  limit?: string;
};

export const tasks = {
  screen: {
    route: "screening",
    actor: "claude",
    title: "Screen 24 abstracts",
    subject: "Peer tutoring in primary schools",
    details: [
      ["Source", "24 papers in the tutoring collection"],
      ["Include", "Randomized trials in primary schools"],
      ["Outcome", "A measured change in mathematics scores"],
      ["Decision", "Both criteria must pass. Keep uncertain papers for review."],
    ],
    permissions: permissionPresets.Screening,
    credits: 12,
    approve: "Approve screening",
    result: "Screened 24 abstracts. Six met both criteria and two need your review.",
  },
  extract: {
    route: "extraction",
    actor: "key",
    title: "Extract data from 3 papers",
    subject: "Tutoring trials pilot",
    details: [
      ["Source", "3 included studies, abstracts only"],
      ["Fields", "Sample size, intervention and effect size"],
      ["Evidence", "Keep the source passage for each value. Flag missing data."],
    ],
    permissions: permissionPresets.Extraction,
    credits: 6,
    approve: "Approve extraction",
    result: "Extracted 8 of 9 values. One study did not report an effect size.",
  },
  report: {
    route: "publish",
    actor: "cursor",
    title: "Submit a report for review",
    subject: "Does peer tutoring improve maths outcomes?",
    details: [
      ["Manuscript", "tutoring-review.pdf, 18 pages"],
      ["Byline", "Maya Chen and Sam Ellis"],
      ["Licence", "CC BY 4.0"],
      ["Checks", "Agreement signed by the author. PDF and byline checked."],
      ["Next step", "Send to an editor. Publication and payment still need separate approval."],
    ],
    permissions: permissionPresets.Publishing,
    credits: 0,
    approve: "Approve submission",
    result: "Sent for editorial review. The report is private and no payment was made.",
  },
  pilot: {
    route: "screening",
    actor: "codex",
    title: "Screen a 4-paper pilot",
    subject: "Peer tutoring in secondary schools",
    details: [
      ["Source", "4 abstracts from your tutoring search"],
      ["Include", "Secondary school students who received peer tutoring"],
      ["Decision", "Mark uncertain results for manual review."],
    ],
    permissions: permissionPresets.Screening,
    credits: 2,
    approve: "Approve pilot",
    result: "Screened 4 abstracts. Three matched and one needs your review.",
  },
} as const;
export type Task = keyof typeof tasks;
const taskIds = Object.keys(tasks) as Task[];
export const taskLink = (id: Task) => "/" + tasks[id].route + "?" + (id === "report" ? "view=reports&" : "") + "agent=" + id;
export const workspaceName = (row: WorkspaceRow) => (row.kind === "personal" ? "Personal" : row.name);

type Event = {
  name: string;
  actor: string;
  workspace: Access["workspace"];
  allWorkspaces?: boolean;
  summary: string;
  when: string;
  task?: Task;
  approved?: boolean;
  credits?: number;
  kind?: "screening" | "extraction";
};
type Samples = { entries: Access[]; events: Event[] };
function initial(workspace: Access["workspace"]): Samples {
  const entries = [
    { id: "claude", name: "Claude Code", workspace, permissions: [...tasks.screen.permissions], limit: "100", requests: 248, lastUsed: "12 minutes ago" },
    { id: "cursor", name: "Cursor", workspace, permissions: [...tasks.report.permissions], requests: 36, lastUsed: "Yesterday" },
    {
      id: "key",
      name: "Weekly literature search",
      workspace,
      permissions: [...tasks.extract.permissions],
      limit: "50",
      requests: 1240,
      lastUsed: "2 hours ago",
      prefix: "os_demo_37bf",
      expiry: "In 27 days",
    },
  ];
  return {
    entries,
    events: [
      {
        actor: "claude",
        name: entries[0].name,
        workspace,
        summary: "Screened 18 abstracts for the literacy review",
        when: "12 minutes ago",
        credits: 9,
        kind: "screening",
      },
      { actor: "key", name: entries[2].name, workspace, summary: "Extracted sample sizes from 5 trials", when: "2 hours ago", credits: 5, kind: "extraction" },
    ],
  };
}

// One tab's walkthrough, scoped by the person's own workspace. Never store a key secret.
type Store = { accounts: Record<string, Samples>; put: (id: string, next: Samples) => void };
const useSamples = create<Store>()(
  persist(
    (set) => ({
      accounts: {},
      put: (id, next) => set(({ accounts }) => ({ accounts: { ...accounts, [id]: next } })),
    }),
    { name: "agent-preview:1", storage: createJSONStorage(() => sessionStorage) },
  ),
);

export function useAgentSamples() {
  const { list, byId } = useWorkspaces();
  const personal = list?.find((w) => w.kind === "personal")?.workspaceId;
  const { accounts, put } = useSamples();
  if (!personal) return null;
  const { entries, events } = accounts[personal] ?? initial(personal);
  const access = (id: Task) => entries.find((e) => e.id === tasks[id].actor);
  const requestedIn = (entry: Access) => entry.requestedIn ?? entry.workspace;
  const decision = (id: Task) => events.find((e) => e.task === id);
  const spent = (id: string, workspace: Access["workspace"]) => {
    const all = entries.find((e) => e.id === id)?.allWorkspaces;
    return events.reduce((sum, e) => sum + (e.actor === id && (all || e.workspace === workspace) ? (e.credits ?? 0) : 0), 0);
  };
  const pending = taskIds.filter((id) => access(id) && !decision(id));
  function save(entry: Access, summary: string, remove = false) {
    const { id: actor, name, workspace } = entry;
    const rest = entries.filter((e) => e.id !== actor);
    // Reconnecting starts another pilot. Keep the earlier charge without linking it to the new request.
    const past = actor === tasks.pilot.actor && !remove && !access("pilot") ? events.map((e) => (e.task === "pilot" ? { ...e, task: undefined } : e)) : events;
    put(personal!, {
      entries: remove ? rest : [{ ...entry, requestedIn: requestedIn(entries.find((e) => e.id === actor) ?? entry) }, ...rest],
      events: [{ name, workspace, actor, summary, allWorkspaces: entry.allWorkspaces, when: "Just now" }, ...past],
    });
  }
  function decide(id: Task, approved: boolean) {
    const entry = access(id);
    if (!entry || decision(id)) return;
    const task = tasks[id];
    const { id: actor, name } = entry;
    const workspace = requestedIn(entry);
    const event: Event = {
      name,
      actor,
      workspace,
      task: id,
      approved,
      when: "Just now",
      summary: approved ? task.result : "Declined request to " + task.title.toLowerCase(),
      ...(approved && task.route !== "publish" ? { credits: task.credits, kind: task.route } : {}),
    };
    put(personal!, {
      entries: entries.map((e) => (e.id === actor && approved ? { ...e, requests: e.requests + 1, lastUsed: "Just now" } : e)),
      events: [event, ...events],
    });
  }
  return {
    entries,
    events,
    pending,
    requestedIn,
    access,
    decision,
    spent,
    save,
    decide,
    reset: () => put(personal, initial(personal)),
    href: (workspace: Access["workspace"], path: string) => workspaceHref(byId.get(workspace)?.slug, path),
    label: (workspace: Access["workspace"]) => (byId.has(workspace) ? workspaceName(byId.get(workspace)!) : "Workspace unavailable"),
  };
}
