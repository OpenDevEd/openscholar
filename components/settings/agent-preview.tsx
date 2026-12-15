"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, ExternalLink, Plus, RefreshCw } from "@/components/icons";
import { LIST, Zone } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AVATARS_FADE_IN } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import { agentLinks, permissions, permissionPresets } from "@/lib/agent-preview";
import Link from "next/link";
import { useWorkspaces } from "@/components/workspaces/parts";
import { WorkspacePicker } from "@/components/workspaces/workspace-picker";
import { useWorkspace } from "@/lib/workspaces/url";
import { AgentMark, preloadAgents } from "./agent-mark";
import { tasks, taskLink, useAgentSamples, type Access } from "./agent-samples";
import { SampleActivity } from "./agent-request";

const durations = ["30 days", "90 days", "1 year"];
const { guide } = agentLinks();
function Choice({ label, value, items, onChange }: { label: string; value: string; items: string[]; onChange: (s: string) => void }) {
  return (
    <div className="grid min-w-0 gap-1.5 text-sm">
      <span>{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((s) => (
            <SelectItem key={s} value={s} disabled={s === "Custom"}>
              {s}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
type Panel = { kind: "key" | "agent" } | { kind: "manage"; entry: Access };
export default function ConnectionsPreview({ setup }: { setup: boolean }) {
  preloadAgents();
  const samples = useAgentSamples();
  const workspace = useWorkspace();
  const [panel, setPanel] = useState<Panel | null>(setup ? { kind: "agent" } : null);
  if (!samples || !workspace) return <div aria-busy className="min-h-[54rem] md:min-h-[46rem]" />;
  const { entries, pending, label, href } = samples;
  const connected = samples.access("pilot");
  const close = () => setPanel(null);
  return (
    <div className="space-y-8 border-b border-border-subtle pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-medium">Connections</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Preview only. Changes stay in this tab.{" "}
            <button className="cursor-pointer underline underline-offset-2" onClick={samples.reset}>
              Reset preview
            </button>
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <a href={guide}>
            Agents and API <ExternalLink />
          </a>
        </Button>
      </div>
      <Zone label="Requests for approval" aside={<SampleActivity />}>
        {pending.length ? (
          <ul className={LIST}>
            {pending.map((id) => {
              const entry = samples.access(id)!;
              const task = tasks[id];
              const target = samples.requestedIn(entry);
              return (
                <li key={id}>
                  <Link prefetch={false} href={href(target, taskLink(id))} className="flex items-start gap-3 px-4 py-3 hover:bg-accent/50">
                    <AgentMark name={entry.name} isKey={!!entry.prefix} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{task.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {entry.name} in {label(target)}
                      </p>
                    </div>
                    <span className="self-center text-xs tabular-nums">{task.credits ? task.credits + " credits" : "No charge"}</span>
                    <ChevronRight className="size-4 self-center text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="ps-1 text-sm text-muted-foreground">All requests reviewed.</p>
        )}
      </Zone>
      {(["agent", "key"] as const).map((kind) => {
        const keys = kind === "key";
        const rows = entries.filter((e) => Boolean(e.prefix) === keys);
        return (
          <Zone
            key={kind}
            label={keys ? "Personal API keys" : "Connected agents"}
            aside={
              <Button size="sm" className="h-7" onClick={() => setPanel(!keys && connected ? { kind: "manage", entry: connected } : { kind })}>
                {(keys || !connected) && <Plus />}
                {keys ? "Create key" : connected ? "Manage Codex" : "Connect Codex"}
              </Button>
            }
          >
            {rows.length ? (
              <ul className={LIST}>
                {rows.map((e) => (
                  <li key={e.id}>
                    <button
                      className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset"
                      onClick={() => setPanel({ kind: "manage", entry: e })}
                    >
                      <AgentMark name={e.name} isKey={keys} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{e.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {e.allWorkspaces ? "All workspaces" : label(e.workspace)}
                          {keys && <span className="ms-2 inline-block font-mono">{e.prefix}…</span>}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs text-muted-foreground">
                        <span className="block text-foreground">{e.requests.toLocaleString("en-US")} calls</span>
                        {e.lastUsed}
                      </span>
                      <ChevronRight className="size-4 shrink-0 self-center text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                {keys ? "No personal keys. Create one for a script." : "No agents connected."}
              </p>
            )}
            <p className="ps-1 text-xs text-muted-foreground">
              {keys ? "Select a key to edit access, rotate it or revoke it." : "Approve each agent separately. Select an agent to review or remove access."}
            </p>
          </Zone>
        );
      })}
      <Dialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent aria-describedby={undefined}>
          {panel && <AccessPanel panel={panel} defaultWorkspace={workspace} samples={samples} close={close} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function AccessPanel({
  panel,
  defaultWorkspace,
  samples,
  close,
}: {
  panel: Panel;
  defaultWorkspace: Access["workspace"];
  samples: NonNullable<ReturnType<typeof useAgentSamples>>;
  close: () => void;
}) {
  const { save, label } = samples;
  const { byId } = useWorkspaces();
  const current = panel.kind === "manage" ? panel.entry : null;
  const isKey = panel.kind === "key" || Boolean(current?.prefix);
  const [name, setName] = useState(current?.name ?? (isKey ? "" : "Codex"));
  const [workspace, setWorkspace] = useState(current?.workspace ?? defaultWorkspace);
  const [allWorkspaces, setAllWorkspaces] = useState(current?.allWorkspaces ?? false);
  const [picking, setPicking] = useState(false);
  const [expiry, setExpiry] = useState(durations[0]);
  const [allowed, setAllowed] = useState<string[]>(current?.permissions ?? (isKey ? [permissions.read] : [...tasks.pilot.permissions]));
  const [limit, setLimit] = useState(current?.limit ?? "100");
  const [step, setStep] = useState<"edit" | "remove" | "rotate" | "done" | "denied">(panel.kind === "agent" && samples.access("pilot") ? "done" : "edit");
  const [secret, setSecret] = useState("");
  const [copy, setCopy] = useState("Copy key");
  const preset =
    Object.keys(permissionPresets).find((key) => {
      const set = permissionPresets[key];
      return set.length === allowed.length && set.every((p) => allowed.includes(p));
    }) ?? "Custom";
  const spends = allowed.includes(permissions.spend);
  const verb = isKey ? "Revoke" : "Disconnect";
  const approve = () => {
    const id = isKey ? crypto.randomUUID() : "codex";
    const raw = isKey && (!current || step === "rotate") ? "os_demo_" + id : "";
    const entry: Access =
      current && raw
        ? { ...current, prefix: raw.slice(0, 12) }
        : {
            ...(current ?? { id, requests: 0, lastUsed: "Never used" }),
            name: name.trim(),
            workspace,
            allWorkspaces,
            permissions: allowed,
            limit: spends ? limit : undefined,
            ...(raw ? { prefix: raw.slice(0, 12), expiry: "In " + expiry, requests: 0, lastUsed: "Never used" } : {}),
          };
    save(entry, current ? (raw ? "Rotated" : "Updated") : isKey ? "Created" : "Connected");
    if (current && !raw) {
      close();
      return;
    }
    setSecret(raw);
    setStep("done");
  };
  if (step === "denied")
    return (
      <>
        <DialogHeader>
          <DialogTitle>Access declined</DialogTitle>
        </DialogHeader>
        <p className="text-sm">Codex has no access. You can return to your conversation or try again here.</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setStep("edit")}>
            Try again
          </Button>
          <Button onClick={close}>Done</Button>
        </DialogFooter>
      </>
    );
  if (step === "done")
    return (
      <>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{secret ? "Copy your sample key" : `${name} connected`}</DialogTitle>
        </DialogHeader>
        {secret ? (
          <>
            <p className="text-sm">This preview key is shown once. It cannot authenticate requests.</p>
            <code className="select-all rounded-xl bg-muted p-4 text-sm break-all">{secret}</code>
          </>
        ) : (
          <p className="text-sm">
            {name} has preview access to {samples.access("pilot")?.allWorkspaces ? "all workspaces" : label(samples.access("pilot")?.workspace ?? workspace)}.
            Return to your conversation or review the pilot here.
          </p>
        )}
        <DialogFooter>
          {secret && (
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(secret);
                  setCopy("Copied");
                } catch {
                  setCopy("Select key above");
                }
              }}
            >
              {copy === "Copied" ? <Check /> : <Copy />}
              {copy}
            </Button>
          )}
          {!secret && (
            <Button asChild variant="outline">
              <Link href={samples.href(samples.requestedIn(samples.access("pilot")!), taskLink("pilot"))}>Review pilot</Link>
            </Button>
          )}
          <Button onClick={close}>Done</Button>
        </DialogFooter>
      </>
    );
  if (current && step !== "edit")
    return (
      <>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">
            {step === "remove" ? verb : "Rotate"} {name}?
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm">
          {step === "rotate"
            ? "The previous key will stop working. The replacement keeps the saved permissions and expiry. Unsaved changes will be discarded."
            : `Access to ${current.allWorkspaces ? "all workspaces" : label(current.workspace)} will stop immediately.`}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setStep("edit")}>
            Back
          </Button>
          {step === "remove" ? (
            <Button
              variant="destructive"
              onClick={() => {
                save(current, isKey ? "Revoked" : "Disconnected", true);
                close();
              }}
            >
              {verb}
            </Button>
          ) : (
            <Button onClick={approve}>Rotate key</Button>
          )}
        </DialogFooter>
      </>
    );
  return (
    <>
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">{current ? name : isKey ? "Create a personal API key" : "Connect Codex"}</DialogTitle>
      </DialogHeader>
      {current ? (
        <div className="flex items-center gap-3 text-sm">
          <AgentMark name={name} isKey={isKey} />
          <div>
            {current.allWorkspaces ? "All workspaces" : label(current.workspace)}
            <p className="text-xs text-muted-foreground">
              {current.requests.toLocaleString("en-US")} calls in 30 days{isKey && `. Expires ${current.expiry?.toLowerCase()}.`}
            </p>
          </div>
        </div>
      ) : (
        <>
          {isKey ? (
            <label className="grid gap-1.5 text-sm">
              Key name
              <Input value={name} maxLength={80} placeholder="Weekly literature search" onChange={(e) => setName(e.target.value)} />
            </label>
          ) : (
            <div className="flex items-center gap-3">
              <AgentMark name={name} />
              <p className="text-sm">
                <strong>{name}</strong> wants to {tasks.pilot.title.toLowerCase()} on peer tutoring. You’ll review the {tasks.pilot.credits}-credit estimate before it runs.
              </p>
            </div>
          )}
          {isKey && <Choice label="Expires after" items={durations} value={expiry} onChange={setExpiry} />}
        </>
      )}
      <div className="space-y-2.5">
        <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
          All workspaces
          <Switch aria-label="All workspaces" checked={allWorkspaces} onCheckedChange={setAllWorkspaces} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid min-w-0 gap-1.5 text-sm">
            <span>Workspace</span>
            <Popover open={picking} onOpenChange={setPicking}>
              <PopoverTrigger asChild>
                <Button aria-label="Workspace" variant="outline" disabled={allWorkspaces} className="w-full min-w-0 justify-between px-3 font-normal">
                  <span className="truncate">{allWorkspaces ? "All workspaces" : label(workspace)}</span>
                  <ChevronDown className="opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" aria-label="Choose workspace" className={`w-80 max-w-[calc(100vw-2rem)] p-1 ${AVATARS_FADE_IN}`}>
                <ScrollArea shades className="max-h-[min(20rem,45dvh)]">
                  <WorkspacePicker
                    value={workspace}
                    detail={(row) => (row.kind === "personal" ? "Personal workspace" : "Organization")}
                    onChange={(id) => {
                      setWorkspace(id);
                      setPicking(false);
                    }}
                  />
                </ScrollArea>
              </PopoverContent>
            </Popover>
          </div>
          <Choice
            label="Permission preset"
            value={preset}
            items={[...Object.keys(permissionPresets), ...(preset === "Custom" ? ["Custom"] : [])]}
            onChange={(key) => { if (key !== "Custom") setAllowed(permissionPresets[key]); }}
          />
        </div>
      </div>
      <fieldset className="min-w-0">
        <legend className="sr-only">Permissions</legend>
        <div className={LIST}>
          {Object.values(permissions).map((p) => (
            <label key={p} className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm">
              {p}
              <Switch
                aria-label={p}
                checked={allowed.includes(p)}
                onCheckedChange={(on) => setAllowed((old) => (on ? [...old, p] : old.filter((x) => x !== p)))}
              />
            </label>
          ))}
        </div>
      </fieldset>
      {spends && (
        <label className="grid gap-1.5 text-sm">
          {allWorkspaces ? "Shared monthly credit limit" : "Monthly credit limit"}
          <Input type="number" min={1} step={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </label>
      )}
      {panel.kind === "agent" && (!tasks.pilot.permissions.every((p) => allowed.includes(p)) || +limit < tasks.pilot.credits) && (
        <p className="text-sm text-muted-foreground">The pilot needs paper access, screening and permission to spend {tasks.pilot.credits} credits.</p>
      )}
      {!current && <p className="text-xs text-muted-foreground">Preview only. No real access will be granted.</p>}
      <DialogFooter className="flex-wrap">
        {current && (
          <Button className="sm:me-auto" variant="ghost" onClick={() => setStep("remove")}>
            {verb}
          </Button>
        )}
        {current && isKey && (
          <Button variant="outline" onClick={() => setStep("rotate")}>
            <RefreshCw /> Rotate key
          </Button>
        )}
        {!current && (
          <Button variant="outline" onClick={() => (isKey ? close() : setStep("denied"))}>
            {isKey ? "Cancel" : "Decline"}
          </Button>
        )}
        <Button
          disabled={(!allWorkspaces && !byId.has(workspace)) || !name.trim() || !allowed.length || (spends && (!Number.isSafeInteger(+limit) || +limit < 1))}
          onClick={approve}
        >
          {current ? "Save changes" : isKey ? "Create key" : "Allow access"}
        </Button>
      </DialogFooter>
    </>
  );
}
