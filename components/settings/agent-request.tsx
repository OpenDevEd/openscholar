"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryState } from "nuqs";
import { ArrowRight, History } from "@/components/icons";
import { ActivityPanel } from "@/components/workspaces/activity";
import { useWorkspace } from "@/lib/workspaces/url";
import { useWorkspaceHref } from "@/lib/workspaces/href";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AutoHeight } from "@/components/ui/auto-height";
import { AgentMark } from "./agent-mark";
import { type Task, tasks, taskLink, useAgentSamples } from "./agent-samples";

const billing = "/settings/billing?agent=usage";
const connections = "/settings/connections";

export function SampleActivity({ task }: { task?: Task }) {
  const [open, setOpen] = useState(false);
  const samples = useAgentSamples();
  if (!samples) return null;
  const rows = samples.events.filter((e) => !task || task === e.task);
  const entry = task && samples.access(task);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <History />
        Activity
      </Button>
      <ActivityPanel name={task ? tasks[task].subject : "Agents and personal keys"} open={open} onOpenChange={setOpen}>
        <ScrollArea shades className="min-h-0 flex-1">
          <div className="px-5 py-4">
            <h3 className="text-xs font-medium text-muted-foreground">Preview activity</h3>
            <ol className="mt-2 divide-y divide-border-subtle">
              {rows.map((e, i) => (
                <li key={i} className="space-y-1 py-3 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <strong className="font-medium wrap-anywhere">{e.name}</strong>
                    <span className="shrink-0 text-xs text-muted-foreground">{e.when}</span>
                  </div>
                  <p>{e.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    {e.allWorkspaces ? "All workspaces" : samples.label(e.workspace)}
                    {e.approved && ", approved by you"}
                  </p>
                  <div className="flex flex-wrap gap-4 text-xs font-medium text-primary">
                    {e.task && !task && (
                      <Link prefetch={false} href={samples.href(e.workspace, taskLink(e.task))}>
                        View decision
                      </Link>
                    )}
                    {!!e.credits && (
                      <Link href={samples.href(e.workspace, billing)}>
                        {e.credits} credits <ArrowRight className="inline size-3" />
                      </Link>
                    )}
                  </div>
                </li>
              ))}
              {task && entry && (
                <li className="py-3 text-sm">
                  {entry.name} requested approval to {tasks[task].title.toLowerCase()}.
                </li>
              )}
            </ol>
          </div>
        </ScrollArea>
      </ActivityPanel>
    </>
  );
}

// A link from Connections brings a single sample into the actual page for that work.
export function AgentRequest({ route }: { route: (typeof tasks)[Task]["route"] }) {
  const [agent] = useQueryState("agent");
  if (!agent || !Object.hasOwn(tasks, agent) || tasks[agent as Task].route !== route) return null;
  return (
    <AutoHeight>
      <Review key={agent} id={agent as Task} />
    </AutoHeight>
  );
}

function Review({ id }: { id: Task }) {
  const [open, setOpen] = useState(true);
  const workspace = useWorkspace();
  const href = useWorkspaceHref();
  const samples = useAgentSamples();
  if (!samples || !workspace) return null;
  const task = tasks[id];
  const decision = samples.decision(id);
  const entry = samples.access(id);
  if ((decision?.workspace ?? (entry && samples.requestedIn(entry))) !== workspace)
    return (
      <p className="border-b p-4 text-sm">
        This request is unavailable in this workspace.{" "}
        <Link className="underline" href={href(connections)}>
          Check Connections
        </Link>
      </p>
    );
  const missing = task.permissions.filter((p) => !entry?.permissions.includes(p));
  const remaining = Math.max(0, Number(entry?.limit ?? 0) - samples.spent(task.actor, workspace));
  const blocked = !entry?.allWorkspaces && entry?.workspace !== workspace ? "This workspace is outside the granted access." : missing.length ? "Missing access — " + missing.join(", ") : remaining < task.credits ? "This exceeds the monthly credit limit." : "";
  const status = decision ? (decision.approved ? "Approved" : "Declined") : "Approval requested";
  const title = decision ? (decision.approved ? "Request approved" : "Request declined") : task.title;
  const actor = decision?.name ?? entry!.name;
  return (
    <div className="flex flex-wrap items-start gap-3 border-b border-border-subtle bg-primary/5 p-4 sm:px-6">
      <AgentMark name={actor} isKey={task.actor === "key"} />
      <div className="min-w-40 flex-1 text-sm">
        <p className="font-medium">{task.title}</p>
        <p className="text-xs text-muted-foreground">
          {status} in preview for {actor}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SampleActivity task={id} />
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          {decision ? "View decision" : "Review request"}
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className="gap-5">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div className="flex items-start gap-3">
            <AgentMark name={actor} isKey={task.actor === "key"} />
            <div className="min-w-0 text-sm">
              <p className="font-medium wrap-anywhere">{actor}</p>
              <p className="text-xs text-muted-foreground">
                {task.actor === "key" ? "Personal API key" : "Connected agent"} in {samples.label(workspace)}
              </p>
            </div>
          </div>
          <section className="space-y-3 rounded-xl border border-border-subtle p-4 text-sm">
            <h3 className="font-medium">{task.subject}</h3>
            {decision ? (
              <p role="status">{decision.approved ? decision.summary : "The request stopped here. No work ran and no credits were used."}</p>
            ) : (
              <dl className="space-y-3">
                {task.details.map(([key, value]) => (
                  <div key={key} className="grid gap-0.5 sm:grid-cols-[6rem_1fr] sm:gap-3">
                    <dt className="text-muted-foreground">{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {task.credits > 0 && (!decision || decision.approved) && (
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border-subtle pt-3">
                <span>{decision ? "Sample charge" : "Estimated cost"}</span>
                <strong className="font-medium">{task.credits} credits</strong>
                {!decision && (
                  <p className="w-full text-xs text-muted-foreground">
                    {remaining} of {entry?.limit ?? 0} credits left this month{entry?.allWorkspaces && " across all workspaces"}
                  </p>
                )}
              </div>
            )}
          </section>
          {blocked && !decision && <p className="text-sm text-destructive">{blocked} Update access in Connections to continue.</p>}
          <p className="text-xs text-muted-foreground">Preview only. Your work and balance stay unchanged.</p>
          <DialogFooter>
            {decision ? (
              <>
                {!!decision.credits && (
                  <Button asChild variant="outline">
                    <Link href={href(billing)}>View charge</Link>
                  </Button>
                )}
                <Button asChild>
                  <Link href={href(connections)}>Back to Connections</Link>
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => samples.decide(id, false)}>
                  Decline
                </Button>
                {blocked ? (
                  <Button asChild>
                    <Link href={href(connections)}>Manage access</Link>
                  </Button>
                ) : (
                  <Button onClick={() => samples.decide(id, true)}>{task.approve}</Button>
                )}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
