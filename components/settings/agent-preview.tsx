"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useQueryState } from "nuqs";
import { copyText } from "@/components/copy-text";
import { Check, ChevronRight, Copy, Plus, RefreshCw } from "@/components/icons";
import { LIST, Zone } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AVATARS_FADE_IN } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import { agentLinks, agents, exampleAgent, permissions, permissionPresets, presetFor } from "@/lib/agent-preview";
import { useWorkspaces } from "@/components/workspaces/parts";
import { WorkspacePicker } from "@/components/workspaces/workspace-picker";
import { useWorkspace } from "@/lib/workspaces/url";
import { AgentMark, preloadAgents } from "./agent-mark";
import { useAgentSamples, type Access } from "./agent-samples";

const durations = ["30 days", "90 days", "1 year"];
const { guide, prompt } = agentLinks();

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
type Panel = { kind: "key" } | { kind: "manage"; entry: Access } | { kind: "agent"; requester: typeof exampleAgent };
export default function ConnectionsPreview() {
  preloadAgents();
  const tToast = useTranslations("toast");
  const samples = useAgentSamples();
  const workspace = useWorkspace();
  const [setup, setSetup] = useQueryState("setup");
  const [localPanel, setPanel] = useState<Exclude<Panel, { kind: "agent" }> | null>(null);
  const requester = setup ? agents.find((a) => a.id === setup) ?? exampleAgent : null;
  const panel: Panel | null = requester ? { kind: "agent", requester } : localPanel;
  // In narrow lists, usage moves below the workspace, adding 12px to each of the three sample rows.
  if (!samples || !workspace)
    return (
      <div className="@container/access">
        <div aria-busy className="h-[24.3125rem] @min-[25rem]/access:h-[22.0625rem]" />
      </div>
    );
  const { entries, label } = samples;
  const close = () => {
    if (requester) void setSetup(null);
    setPanel(null);
  };
  return (
    <div className="@container/access space-y-8">
      {(["agent", "key"] as const).map((kind) => {
        const keys = kind === "key";
        const rows = entries.filter((e) => Boolean(e.prefix) === keys);
        return (
          <Zone
            key={kind}
            label={keys ? "Personal API keys" : "Connected agents"}
            aside={
              keys ? (
                <Button size="sm" className="h-7" onClick={() => setPanel({ kind: "key" })}>
                  <Plus /> Create key
                </Button>
              ) : (
                <div className="flex items-center gap-3 @max-[18rem]/access:gap-2">
                  <a href={guide} className="inline-flex h-7 items-center text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
                    <span className="@max-[21rem]/access:hidden">Setup guide</span>
                    <span className="@min-[21rem]/access:hidden">Docs</span>
                  </a>
                  <Button
                    size="sm"
                    className="h-7 @max-[18rem]/access:text-xs @max-[18rem]/access:has-[>svg]:px-1.5"
                    onClick={() => void copyText(prompt, {
                      copied: "Prompt copied. Paste it into your agent.",
                      failed: tToast("couldntCopy"),
                      select: tToast("copyFailedDescription"),
                    })}
                  >
                    <Copy className="@max-[18rem]/access:hidden" /> Copy prompt
                  </Button>
                </div>
              )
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
                      <AgentMark id={e.agentId ?? e.id} isKey={keys} />
                      <span className="grid min-w-0 flex-1 grid-cols-1 gap-x-3 @min-[25rem]/access:grid-cols-[minmax(0,1fr)_auto]">
                        <span>
                          <span className="block truncate text-sm font-medium">{e.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {e.allWorkspaces ? "All workspaces" : label(e.workspace)}
                            {keys ? <span className="ms-2 inline-block font-mono">{e.prefix}…</span> : ` (${presetFor(e.permissions)})`}
                          </span>
                        </span>
                        <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground @min-[25rem]/access:block @min-[25rem]/access:text-right">
                          <span className="block @min-[25rem]/access:text-foreground">{e.requests.toLocaleString("en-US")} calls</span>
                          {e.lastUsed}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 self-center text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                {keys ? "No personal keys. Create one for a script." : "Copy the prompt and paste it into your agent to connect."}
              </p>
            )}
            <p className="ps-1 text-xs text-muted-foreground">
              {keys ? (
                <>
                  Sample keys cannot grant access.{" "}
                  <button className="cursor-pointer underline underline-offset-2" onClick={samples.reset}>
                    Reset preview
                  </button>
                </>
              ) : (
                "Preview only. Changes stay in this tab."
              )}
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
          {panel && <AccessPanel key={requester?.id ?? panel.kind} panel={panel} defaultWorkspace={workspace} samples={samples} close={close} />}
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
  const requester = panel.kind === "agent" ? panel.requester : null;
  const connected = requester && samples.entries.find((entry) => entry.id === requester.id);
  const isKey = panel.kind === "key" || Boolean(current?.prefix);
  const [name, setName] = useState(current?.name ?? requester?.name ?? "");
  const [workspace, setWorkspace] = useState(current?.workspace ?? defaultWorkspace);
  const [allWorkspaces, setAllWorkspaces] = useState(current?.allWorkspaces ?? false);
  const [expiry, setExpiry] = useState(durations[0]);
  const [allowed, setAllowed] = useState<string[]>(current?.permissions ?? permissionPresets["Read only"]);
  const [limit, setLimit] = useState(current?.limit ?? "100");
  const [step, setStep] = useState<"edit" | "remove" | "rotate" | "done" | "denied">("edit");
  const [secret, setSecret] = useState("");
  const [copy, setCopy] = useState("Copy key");
  const preset = presetFor(allowed);
  const spends = allowed.includes(permissions.spend);
  const verb = isKey ? "Revoke" : "Disconnect";
  const saveAccess = () => {
    const id = requester?.id ?? crypto.randomUUID();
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
    save(entry);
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
        <p className="text-sm">No new connection was made. You can return to your chat.</p>
        <DialogFooter>
          <Button onClick={close}>Done</Button>
        </DialogFooter>
      </>
    );
  if (connected || step === "done")
    return (
      <>
        <DialogHeader>
          <DialogTitle className="px-3 wrap-anywhere sm:ps-0">
            {secret ? "Copy your sample key" : step === "done" ? `${name} connected` : `${name} is already connected`}
          </DialogTitle>
        </DialogHeader>
        {secret ? (
          <>
            <p className="text-sm">This preview key is shown once. It cannot authenticate requests.</p>
            <code className="select-all rounded-xl bg-muted p-4 text-sm break-all">{secret}</code>
          </>
        ) : (
          <p className="text-sm">
            {name} has preview access to {connected?.allWorkspaces ? "all workspaces" : label(connected?.workspace ?? workspace)}.
            Return to your conversation to continue.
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
                samples.remove(current);
                close();
              }}
            >
              {verb}
            </Button>
          ) : (
            <Button onClick={saveAccess}>Rotate key</Button>
          )}
        </DialogFooter>
      </>
    );
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-3 pe-4 text-start wrap-anywhere">
          {requester && <AgentMark id={requester.id} />}
          {current ? name : isKey ? "Create a personal API key" : `${name} requests access`}
        </DialogTitle>
      </DialogHeader>
      {current ? (
        <div className="flex items-center gap-3 text-sm">
          <AgentMark id={current.agentId ?? current.id} isKey={isKey} />
          <div>
            {current.allWorkspaces ? "All workspaces" : label(current.workspace)}
            <p className="text-xs text-muted-foreground">
              {current.requests.toLocaleString("en-US")} calls in 30 days{isKey && `. Expires ${current.expiry?.toLowerCase()}.`}
            </p>
          </div>
        </div>
      ) : isKey ? (
        <>
          <label className="grid gap-1.5 text-sm">
            Key name
            <Input value={name} maxLength={80} placeholder="Weekly literature search" onChange={(e) => setName(e.target.value)} />
          </label>
          <Choice label="Expires after" items={durations} value={expiry} onChange={setExpiry} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">This is a preview. No real access will be granted.</p>
      )}
      <div className={AVATARS_FADE_IN}>
        <Zone
          label="Workspace"
          aside={
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              All workspaces
              <Switch aria-label="All workspaces" checked={allWorkspaces} onCheckedChange={setAllWorkspaces} />
            </label>
          }
        >
          <ScrollArea shades className="max-h-32 [@media(min-height:960px)]:max-h-48">
            <WorkspacePicker value={allWorkspaces ? undefined : workspace} onChange={setWorkspace} disabled={allWorkspaces} />
          </ScrollArea>
        </Zone>
      </div>
      <Choice
        label="Permission preset"
        value={preset}
        items={[...Object.keys(permissionPresets), ...(preset === "Custom" ? ["Custom"] : [])]}
        onChange={(key) => setAllowed(permissionPresets[key])}
      />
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
      {!current && isKey && <p className="text-xs text-muted-foreground">Preview only. No real access will be granted.</p>}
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
          onClick={saveAccess}
        >
          {current ? "Save changes" : isKey ? "Create key" : "Allow access"}
        </Button>
      </DialogFooter>
    </>
  );
}
