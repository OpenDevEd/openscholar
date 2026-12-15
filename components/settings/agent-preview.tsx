"use client";

import { useState } from "react";
import { preload } from "react-dom";
import { FadeImage } from "@/components/ui/fade-image";
import { Check, ChevronRight, Copy, ExternalLink, KeyRound, Plus, RefreshCw } from "@/components/icons";
import { LIST, Tile, Zone } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { agents, guide } from "@/lib/agent-preview";
import claude from "@/marketing/public/agents/claude-color.svg";
import codex from "@/marketing/public/agents/codex-color.svg";
import cursor from "@/marketing/public/agents/cursor.svg";
import gemini from "@/marketing/public/agents/gemini-color.svg";
import opencode from "@/marketing/public/agents/opencode.svg";
import openclaw from "@/marketing/public/agents/openclaw-color.svg";

const marks = { "claude-color": claude, "codex-color": codex, cursor, "gemini-color": gemini, opencode, "openclaw-color": openclaw };
const workspaces = ["Personal", "Learning Lab"];
const durations = ["30 days", "90 days", "1 year"];
const permissions = [
  "Search and read papers",
  "Organize saved papers",
  "Run screenings",
  "Extract data",
  "Prepare reports",
  "Publish reports",
  "Spend credits",
];
const standard = permissions.slice(0, 2);
type Access = {
  id: string;
  name: string;
  workspace: string;
  permissions: string[];
  requests: number;
  lastUsed: string;
  prefix?: string;
  expiry?: string;
  limit?: string;
};
const demo: Access[] = [
  {
    id: "claude",
    name: "Claude Code",
    workspace: workspaces[1],
    permissions: [...standard, permissions[2]],
    requests: 248,
    lastUsed: "12 minutes ago",
  },
  { id: "cursor", name: "Cursor", workspace: workspaces[0], permissions: standard, requests: 36, lastUsed: "Yesterday" },
  {
    id: "key",
    name: "Weekly literature search",
    workspace: workspaces[1],
    permissions: standard,
    requests: 1240,
    lastUsed: "2 hours ago",
    prefix: "os_demo_37bf",
    expiry: "In 27 days",
  },
];
function AgentMark({ name }: { name: string }) {
  const mark = agents.find((a) => a.name === name)!.mark as keyof typeof marks;
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-black/10 bg-white shadow-xs">
      <FadeImage src={marks[mark].src} className="size-[26px]" />
    </span>
  );
}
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
            <SelectItem key={s} value={s}>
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
  for (const mark of Object.values(marks)) preload(mark.src, { as: "image" });
  const [entries, setEntries] = useState(demo);
  const [panel, setPanel] = useState<Panel | null>(setup ? { kind: "agent" } : null);
  const [recent, setRecent] = useState<string[]>([]);
  const available = agents.map((a) => a.name).filter((name) => !entries.some((e) => !e.prefix && e.name === name));
  const close = () => setPanel(null);
  return (
    <div className="space-y-8 border-b border-border-subtle pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-medium">Connections</h1>
          <p className="mt-1 text-sm text-muted-foreground">Sample agents and personal keys reset on reload.</p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <a href={guide}>
            Agents and API <ExternalLink />
          </a>
        </Button>
      </div>
      {(["agent", "key"] as const).map((kind) => {
        const keys = kind === "key";
        const rows = entries.filter((e) => Boolean(e.prefix) === keys);
        return (
          <Zone
            key={kind}
            label={keys ? "Personal API keys" : "Connected agents"}
            aside={
              <Button size="sm" className="h-7" disabled={!keys && !available.length} onClick={() => setPanel({ kind })}>
                <Plus />
                {keys ? "Create key" : available.length ? "Connect agent" : "All connected"}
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
                      {keys ? <Tile icon={KeyRound} tint="#8b84e8" /> : <AgentMark name={e.name} />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{e.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {e.workspace}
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
              {keys
                ? "Keys give scripts access to one workspace."
                : "Approve each agent separately. Select an agent to review or remove access."}
            </p>
          </Zone>
        );
      })}
      {recent.length > 0 && (
        <Zone label="Recent activity">
          <ul className={LIST}>
            {recent.map((line, i) => (
              <li key={i} className="break-words px-4 py-3 text-sm">
                {line}
              </li>
            ))}
          </ul>
        </Zone>
      )}
      <Dialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent aria-describedby={undefined}>
          {panel && (
            <AccessPanel
              panel={panel}
              requestingAgent={available[0]}
              close={close}
              save={(entry, event, remove = false) => {
                setEntries((old) =>
                  remove
                    ? old.filter((e) => e.id !== entry.id)
                    : old.some((e) => e.id === entry.id)
                      ? old.map((e) => (e.id === entry.id ? entry : e))
                      : [entry, ...old],
                );
                setRecent((old) => [`${event} ${entry.name} in ${entry.workspace}`, ...old]);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function AccessPanel({
  panel,
  requestingAgent,
  close,
  save,
}: {
  panel: Panel;
  requestingAgent: string;
  close: () => void;
  save: (e: Access, event: string, remove?: boolean) => void;
}) {
  const current = panel.kind === "manage" ? panel.entry : null;
  const isKey = panel.kind === "key" || Boolean(current?.prefix);
  const [name, setName] = useState(current?.name ?? (isKey ? "" : requestingAgent));
  const [workspace, setWorkspace] = useState(current?.workspace ?? workspaces[0]);
  const [expiry, setExpiry] = useState(durations[0]);
  const [allowed, setAllowed] = useState(current?.permissions ?? (isKey ? standard.slice(0, 1) : standard));
  const [limit, setLimit] = useState(current?.limit ?? "100");
  const [step, setStep] = useState<"edit" | "remove" | "rotate" | "done">("edit");
  const [secret, setSecret] = useState("");
  const [copy, setCopy] = useState("Copy key");
  const spends = allowed.includes("Spend credits");
  const verb = isKey ? "Revoke" : "Disconnect";
  const approve = () => {
    const id = crypto.randomUUID();
    const raw = isKey && (!current || step === "rotate") ? "os_demo_" + id : "";
    const entry: Access =
      current && raw
        ? { ...current, prefix: raw.slice(0, 12) }
        : {
            ...(current ?? { id, requests: 0, lastUsed: "Never used" }),
            name: name.trim(),
            workspace,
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
            In this preview, {name} has access to {workspace}. You can review its permissions in Connections.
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
            : `Access to ${workspace} will stop immediately.`}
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
        <DialogTitle className="wrap-anywhere">{current ? name : isKey ? "Create a personal API key" : "Connect an agent"}</DialogTitle>
      </DialogHeader>
      {current ? (
        <div className="flex items-center gap-3 text-sm">
          {isKey ? <Tile icon={KeyRound} tint="#8b84e8" /> : <AgentMark name={name} />}
          <div>
            {workspace}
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
                <strong>{name}</strong> is requesting access to your Openscholar account.
              </p>
            </div>
          )}
          <div className={isKey ? "grid grid-cols-2 gap-3" : ""}>
            <Choice label="Workspace" items={workspaces} value={workspace} onChange={setWorkspace} />
            {isKey && <Choice label="Expires after" items={durations} value={expiry} onChange={setExpiry} />}
          </div>
        </>
      )}
      <fieldset className="min-w-0">
        <legend className="mb-2 text-xs font-medium text-muted-foreground">Permissions</legend>
        <div className={LIST}>
          {permissions.map((p) => (
            <label key={p} className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-sm">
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
          Monthly credit limit
          <Input type="number" min={1} step={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </label>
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
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
        )}
        <Button disabled={!name.trim() || !allowed.length || (spends && (!Number.isSafeInteger(+limit) || +limit < 1))} onClick={approve}>
          {current ? "Save changes" : isKey ? "Create key" : "Allow access"}
        </Button>
      </DialogFooter>
    </>
  );
}
