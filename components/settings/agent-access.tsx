"use client";

import { useState, useRef } from "react";
import { useNow, useTranslations } from "next-intl";
import { useQueryState } from "nuqs";
import { copyText } from "@/components/copy-text";
import { Check, ChevronRight, Copy, Plus, RefreshCw } from "@/components/icons";
import { Enter, LIST, Zone } from "@/components/settings/parts";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AVATARS_FADE_IN } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import { maxConnections, usedThisMonth, agentLinks, expiryDays, helperBehind, offered, permissionIds, permissions, permissionPresets, presetFor, standing, type Permission } from "@/lib/agent-access";
import { useWorkspaces } from "@/components/workspaces/parts";
import { WorkspacePicker } from "@/components/workspaces/workspace-picker";
import { useWorkspace } from "@/lib/workspaces/url";
import { AgentMark, preloadAgents } from "./agent-mark";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useProtectedPaginatedQuery, useProtectedQuery } from "@/lib/auth/use-auth-query";
import { getErrorMessage } from "@/lib/toast/use-app-toast";
import { useAppToast } from "@/lib/toast";

type Access = FunctionReturnType<typeof api.access.grants.list>["page"][number];
type Workspace = Id<"workspaces">;
function useScopeLabel() {
  const { byId } = useWorkspaces();
  return (ids: Workspace[] | null) => {
    if (!ids) return "All workspaces";
    if (ids.length !== 1) return ids.length + " workspaces";
    const row = byId.get(ids[0]);
    return row?.kind === "personal" ? "Personal" : row?.name ?? "Selected workspace";
  };
}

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
// `allow` is a permission a refused call asked for: its link opens the connection with it switched on, unsaved.
type Panel = { kind: "key" } | { kind: "manage"; entry: Access; allow?: Permission } | { kind: "agent"; code: string };
export default function AgentAccess() {
  preloadAgents();
  const tToast = useTranslations("toast");
  const read = useProtectedPaginatedQuery(api.access.grants.list, {}, { initialNumItems: maxConnections });
  const entries = read.status === "LoadingFirstPage" ? undefined : read.results;
  const label = useScopeLabel();
  const workspace = useWorkspace();
  const [setup, setSetup] = useQueryState("setup");
  const { data: requester } = useProtectedQuery(api.access.grants.request, setup ? { code: setup } : "skip");
  const { list } = useWorkspaces();
  // Site administration is offered to Openscholar's admins alone. The settings sidebar reads the same answer, so it is here with the page.
  const { data: admin } = useProtectedQuery(api.admins.queries.amI, {});
  const offer = offered(permissionIds, admin === true);
  const [connection, setConnection] = useQueryState("connection");
  const [allow, setAllow] = useQueryState("allow");
  const linked = connection ? entries?.find((e) => e.id === connection) : undefined;
  const [localPanel, setPanel] = useState<Exclude<Panel, { kind: "agent" }> | null>(null);
  const panel: Panel | null = setup
    ? { kind: "agent", code: setup }
    : localPanel ?? (linked ? { kind: "manage", entry: linked, allow: offer.find((p) => p === allow) } : null);
  const ready = Boolean(entries && workspace && list && admin !== undefined);
  const close = () => {
    if (setup) void setSetup(null);
    if (connection) void setConnection(null);
    if (allow) void setAllow(null);
    setPanel(null);
  };
  return (
    <Enter ready={ready}>
      {/* The empty rows reserve their own height, including wrapped text on phones. */}
      <div className="@container/access space-y-8">
        {(["agent", "key"] as const).map((kind) => {
          const keys = kind === "key";
          const rows = (entries ?? []).filter((e) => Boolean(e.prefix) === keys);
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
              <AutoHeight>{rows.length ? (
                <ul className={LIST}>
                  {rows.map((e) => (
                    <li key={e.id}>
                      <button
                        className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset"
                        onClick={() => setPanel({ kind: "manage", entry: e })}
                      >
                        <AgentMark id={e.client?.icon ?? ""} isKey={keys} />
                        <span className="grid min-w-0 flex-1 grid-cols-1 gap-x-3 @min-[25rem]/access:grid-cols-[minmax(0,1fr)_auto]">
                          <span>
                            <span className="block truncate text-sm font-medium">{e.name}{e.client?.device && " on " + e.client.device}</span>
                            <span className="block text-xs text-muted-foreground">
                              {label(e.workspaces)}
                              {keys ? <span className="ms-2 inline-block font-mono">{e.prefix}…</span> : ` (${presetFor(e.permissions.map(p => permissions[p]))})`}
                            </span>
                          </span>
                          <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground @min-[25rem]/access:block @min-[25rem]/access:w-40 @min-[25rem]/access:text-right">
                            <span className="block @min-[25rem]/access:text-foreground">{e.requests.toLocaleString("en-US")} {e.requests === 1 ? "call" : "calls"}</span>
                            {e.lastUsed ? new Date(e.lastUsed).toLocaleString() : "Never used"}
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 self-center text-muted-foreground" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="grid min-h-[4.875rem] place-items-center rounded-2xl border border-dashed px-6 py-4 text-center text-sm text-muted-foreground @min-[25rem]/access:min-h-[4.125rem]">
                  {keys ? "No personal keys. Create one for a script." : "Copy the prompt and paste it into your agent to connect."}
                </p>
              )}</AutoHeight>
            </Zone>
          );
        })}
        <Dialog
          open={ready && panel !== null && (panel.kind !== "agent" || requester !== undefined)}
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <DialogContent aria-describedby={undefined}>
            {workspace && entries && panel && <AccessPanel key={setup ?? (panel.kind === "manage" ? panel.entry.id : panel.kind)} panel={panel} requester={requester} entries={entries} defaultWorkspace={workspace} offer={offer} close={close} />}
          </DialogContent>
        </Dialog>
      </div>
    </Enter>
  );
}
type PanelProps = { panel: Panel; defaultWorkspace: Workspace; /** The permissions this person may give a connection. */ offer: Permission[]; close: () => void };
type Requester = FunctionReturnType<typeof api.access.grants.request>;
function AccessPanel({ requester, entries, ...props }: PanelProps & { requester: Requester | undefined; entries: Access[] }) {
  const label = useScopeLabel();
  const [submitted, setSubmitted] = useState<Access["client"]>();
  const [approved, setApproved] = useState<Access["id"]>();
  const grant = approved ?? (requester && "grant" in requester ? requester.grant : undefined);
  if (grant) {
    const entry = entries.find(e => e.id === grant);
    if (!entry) return <DialogHeader><DialogTitle>This connection is no longer active</DialogTitle></DialogHeader>;
    return (
      <>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere" aria-live="polite">
            {entry.lastUsed ? `${entry.name} connected` : `Connecting ${entry.name}…`}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm">
          {entry.lastUsed
            ? `${entry.name} has access to ${label(entry.workspaces)}. Return to your conversation to continue.`
            : "Access approved. Return to your chat so your agent can finish connecting."}
        </p>
        <DialogFooter><Button className="min-w-20" onClick={props.close}>{entry.lastUsed ? "Done" : "Close"}</Button></DialogFooter>
      </>
    );
  }
  const client = submitted ?? (requester && "name" in requester ? requester : undefined);
  if (props.panel.kind === "agent" && !client) {
    return (
      <DialogHeader>
        <DialogTitle>This setup link is no longer active</DialogTitle>
        <p className="text-sm">Check your connected agents below. If your agent is missing, ask it for a new link.</p>
      </DialogHeader>
    );
  }
  return <AccessForm {...props} requester={client} onSubmit={setSubmitted} onApprove={setApproved} />;
}
function AccessForm({ panel, defaultWorkspace, offer, close, requester, onSubmit, onApprove }: PanelProps & { requester?: Access["client"]; onSubmit: (request?: Access["client"]) => void; onApprove: (id: Access["id"]) => void }) {
  const now = useNow({ updateInterval: 60_000 });
  const label = useScopeLabel();
  const current = panel.kind === "manage" ? panel.entry : null;
  const issue = useAction(api.access.keys.issue);
  const save = useMutation(api.access.grants.save);
  const revoke = useMutation(api.access.grants.revoke);
  const decide = useMutation(api.access.grants.decide);
  const toast = useAppToast();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const isKey = panel.kind === "key" || Boolean(current?.prefix);
  const [name, setName] = useState(current?.name ?? requester?.name ?? "");
  const [selected, setSelected] = useState(current?.workspaces ?? [defaultWorkspace]);
  const [allWorkspaces, setAllWorkspaces] = useState(current?.workspaces === null);
  const [expiry, setExpiry] = useState(durations[0]);
  const asked = panel.kind === "manage" && panel.allow && !panel.entry.permissions.includes(panel.allow) ? panel.allow : undefined;
  const [allowed, setAllowed] = useState<string[]>(current ? [...current.permissions, ...(asked ? [asked] : [])].map(p => permissions[p]) : permissionPresets["Read only"]);
  const [limit, setLimit] = useState(current?.monthlyCredits?.toString() ?? "");
  const [step, setStep] = useState<"edit" | "remove" | "rotate" | "done" | "denied" | "approved">("edit");
  const [secret, setSecret] = useState("");
  const [copy, setCopy] = useState("Copy key");
  const preset = presetFor(allowed);
  const spends = allowed.includes(permissions.spend);
  const verb = isKey ? "Revoke" : "Disconnect";
  const saveAccess = async (decline = false) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const fields = {
        name: name.trim(), workspaces: allWorkspaces ? null : selected,
        permissions: offer.filter(p => allowed.includes(permissions[p])),
        ...(spends && limit && { monthlyCredits: Number(limit) }),
      };
      if (panel.kind === "agent") {
        onSubmit(requester);
        const grant = await decide({ code: panel.code, fields: decline ? null : fields });
        if (grant) onApprove(grant);
        // During rollout the previous backend returns null for both decisions.
        else setStep(decline ? "denied" : "approved");
      } else if (current && step !== "rotate") {
        if (step === "remove") await revoke({ id: current.id });
        else await save({ id: current.id, fields });
        close();
      } else {
        setSecret(await issue({ request: current ? { rotate: current.id } : { fields, days: expiryDays[durations.indexOf(expiry)] } }));
        setStep("done");
      }
    } catch (error) {
      onSubmit();
      toast.error(getErrorMessage(error, "Could not update access. Try again."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (step === "denied" || step === "approved")
    return (
      <>
        <DialogHeader>
          <DialogTitle>{step === "denied" ? "Access declined" : "Access approved"}</DialogTitle>
        </DialogHeader>
        <p className="text-sm">{step === "denied" ? "No new connection was made. You can return to your chat." : "Return to your chat so your agent can finish connecting."}</p>
        <DialogFooter>
          <Button onClick={close}>Done</Button>
        </DialogFooter>
      </>
    );
  if (step === "done")
    return (
      <>
        <DialogHeader>
          <DialogTitle className="px-3 wrap-anywhere sm:ps-0">
            Copy your API key
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm">This key is shown only once. Store it somewhere secure.</p>
        <code className="select-all rounded-xl bg-muted p-4 text-sm break-all">{secret}</code>
        <DialogFooter>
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
            : `Access to ${label(current.workspaces)} will stop immediately.`}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setStep("edit")}>
            Back
          </Button>
          {step === "remove" ? (
            <Button
              variant="destructive"
              disabled={busy} onClick={() => saveAccess()}
            >
              {verb}
            </Button>
          ) : (
            <Button disabled={busy} onClick={() => saveAccess()}>Rotate key</Button>
          )}
        </DialogFooter>
      </>
    );
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-3 pe-4 text-start wrap-anywhere">
          {requester && <AgentMark id={requester.icon ?? ""} />}
          {current ? name : isKey ? "Create a personal API key" : `${name} requests access`}
        </DialogTitle>
      </DialogHeader>
      {current ? (
        <div className="flex items-center gap-3 text-sm">
          <AgentMark id={current.client?.icon ?? ""} isKey={isKey} />
          <div>
            {label(current.workspaces)}
            <p className="text-xs text-muted-foreground">
              {current.requests.toLocaleString("en-US")} calls.{current.expires && ` Expires ${new Date(current.expires).toLocaleDateString()}.`} {usedThisMonth(current, now)} credits used or held this month.
            </p>
            {!isKey && helperBehind(current.helper) && <p className="text-xs text-muted-foreground">Its setup helper is out of date. Ask the agent to update Openscholar.</p>}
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
        <p className="text-sm text-muted-foreground">{requester?.device && <>Device {requester.device}. </>}The agent provided its own name and icon. Only allow access if your agent shows code <strong className="font-mono">{panel.kind === "agent" && panel.code}</strong>.</p>
      )}
      {asked && <p className="text-sm">{name} asked for permission to {permissions[asked][0].toLowerCase() + permissions[asked].slice(1)}. It is switched on below. Save changes to allow it.</p>}
      {current && <label className="grid gap-1.5 text-sm">Name<Input value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>}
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
          {allWorkspaces ? <p className="text-sm text-muted-foreground">Includes workspaces you join later.</p> : <ScrollArea shades className="max-h-32 [@media(min-height:960px)]:max-h-48">
            <WorkspacePicker value={selected} onChange={id => setSelected(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])} />
          </ScrollArea>}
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
          {offer.map((id) => {
            const p = permissions[id];
            return (
              <label key={id} className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  {p}
                  {standing[id] && <span className="block text-xs text-muted-foreground">{standing[id]}</span>}
                </span>
                <Switch
                  aria-label={p}
                  className="mt-px self-start"
                  checked={allowed.includes(p)}
                  onCheckedChange={(on) => setAllowed((old) => (on ? [...old, p] : old.filter((x) => x !== p)))}
                />
              </label>
            );
          })}
        </div>
      </fieldset>
      {spends && (
        <label className="grid gap-1.5 text-sm">
          {allWorkspaces ? "Shared monthly credit limit" : "Monthly credit limit"}
          <Input type="number" placeholder="No limit" min={1} step={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </label>
      )}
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
          <Button variant="outline" onClick={() => (isKey ? close() : saveAccess(true))}>
            {isKey ? "Cancel" : "Decline"}
          </Button>
        )}
        <Button
          disabled={busy || (!allWorkspaces && !selected.length) || !name.trim() || !allowed.length || (spends && limit !== "" && (!Number.isSafeInteger(+limit) || +limit < 1))}
          onClick={() => saveAccess()}
        >
          {current ? "Save changes" : isKey ? "Create key" : "Allow access"}
        </Button>
      </DialogFooter>
    </>
  );
}
