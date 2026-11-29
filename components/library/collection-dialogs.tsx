"use client";

// Making and managing collections (#691): the same two dialogs from the sidebar, each paper's
// Save control and Manage, said for the workspace you're in. In your own a collection is only
// yours; in an organization every member can edit it.

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { create } from "zustand";
import { Check, ChevronDown, Eye, Folder, Lock, Mail, PenLine, Plus, Search, Share2, Trash2, X } from "@/components/icons";
import { IconButton } from "@/components/assistant/parts";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { EASE } from "@/components/settings/model-map";
import { DIVIDED_ROW, LIST, Paged, Segmented, Tile } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TooltipHint } from "@/components/ui/tooltip";
import { MemberFaces, useCurrentWorkspace, useMemberFaces, usePlanOf, WorkspaceTag } from "@/components/workspaces/parts";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useCursorPage } from "@/lib/hooks/use-cursor-page";
import { COLLECTION_UNDO_MS } from "@/lib/library/limits";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { cn } from "@/lib/utils";
import { inWorkspace, useWorkspace, useWorkspaceAction, useWorkspaceMutation } from "@/lib/workspaces/url";
import { parseAsString, useQueryState } from "nuqs";
import { isEmail } from "@/lib/emails/address";

const FOLDER_TINT = "#e8890c";
const DIALOG = "top-[max(1rem,12dvh)] flex max-h-[min(42rem,calc(88dvh-1rem))] max-w-lg translate-y-0 flex-col gap-0 overflow-hidden rounded-2xl p-0";

/** The large folder tile that heads a new or empty collection. */
function FolderTile() {
  return (
    <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `color-mix(in oklab, ${FOLDER_TINT} 18%, var(--background))`, color: FOLDER_TINT }}>
      <Folder className="size-6" />
    </span>
  );
}

/** A paper a new collection can start with, opened from its Save control. */
type StartingPaper = { title: string; add: (collectionId: Id<"collections">) => Promise<void> };
/** Where focus goes as a dialog closes: these open from controls that aren't their trigger, or are gone by then. */
type ReturnFocus = () => HTMLElement | null | undefined;
const restoreFocus = (returnFocus: ReturnFocus | undefined) => (event: Event) => {
  const to = returnFocus?.();
  if (!to?.isConnected) return;
  event.preventDefault();
  to.focus();
};

export function NewCollectionDialog({ open, onOpenChange, paper, onCreated, returnFocus }: { open: boolean; onOpenChange: (open: boolean) => void; paper?: StartingPaper; onCreated?: (collectionId: Id<"collections">) => void; returnFocus?: ReturnFocus }) {
  // Held here, above the form: while the collection is being made and its invitations sent the dialog stays, so what's on its way can't close one opened after it.
  const [creating, setCreating] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => (creating ? undefined : onOpenChange(next))}>
      <DialogContent showCloseButton={false} className={DIALOG} onCloseAutoFocus={restoreFocus(returnFocus)}>
        {/* Inside the content, so the form starts blank each time the dialog opens. Its reads stay up while it's shut (useCollectionDialogsReady). */}
        <NewCollection paper={paper} close={() => onOpenChange(false)} onCreated={onCreated} creating={creating} setCreating={setCreating} />
      </DialogContent>
    </Dialog>
  );
}

function NewCollection({ paper, close, onCreated, creating, setCreating }: { paper?: StartingPaper; close: () => void; onCreated?: (collectionId: Id<"collections">) => void; creating: boolean; setCreating: (creating: boolean) => void }) {
  const t = useTranslations("libraryPage");
  const ts = useTranslations("saveToLibrary");
  const tc = useTranslations("common");
  const workspaceId = useWorkspace();
  const workspace = useCurrentWorkspace();
  const plan = usePlanOf(workspace ?? { kind: "personal", name: "" });
  const tsh = useTranslations("workspaces.share");
  const format = useFormatter();
  const createCollection = useWorkspaceMutation(api.library.collections.createCollection);
  const invite = useWorkspaceAction(api.sharing.invitations.invite);
  const { count, limit, guests: guestLimit } = useCollectionCount();
  const [name, setName] = useState("");
  const [withPaper, setWithPaper] = useState(true);
  // People outside the workspace to invite as it's made (#653): each gets the email the Share dialog sends.
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"viewer" | "editor">("viewer");
  const [invited, setInvited] = useState<Array<{ email: string; role: "viewer" | "editor" }>>([]);
  const trimmed = name.trim();
  // Names aren't unique, so one already taken is pointed out, not refused.
  const search = useDebouncedValue(trimmed, 300);
  const { data: alike } = useProtectedQuery(api.library.collections.listCollections, inWorkspace(workspaceId, search ? { search, paginationOpts: { numItems: 10, cursor: null } } : "skip"));
  const twin = trimmed !== "" && alike?.page.some((c) => c.name.toLowerCase() === trimmed.toLowerCase());
  const org = workspace?.kind === "organization";
  const full = typeof limit === "number" && count !== undefined && count >= limit;
  const reason = full ? t("planAllowsCollections", { plan: plan.name, limit }) : !trimmed ? t("nameTheCollection") : null;
  const guestsFull = typeof guestLimit === "number" && invited.length >= guestLimit;
  const typed = email.trim().toLowerCase();
  // The people it sends to are the ones named when Create was pressed: nothing about them changes after.
  const addGuest = () => {
    if (creating || !isEmail(typed) || invited.some((one) => one.email === typed) || guestsFull) return;
    setInvited([...invited, { email: typed, role }]);
    setEmail("");
  };

  const make = () => {
    if (reason || creating) return;
    setCreating(true);
    createCollection({ name: trimmed })
      .then(async ({ id }) => {
        // The collection is made whatever comes of its invitations: the ones that didn't go are named, to send again from Share.
        const sent = await Promise.allSettled(invited.map((one) => invite({ kind: "collection", id, email: one.email, role: one.role })));
        const failed = invited.filter((_, at) => sent[at]?.status === "rejected").map((one) => one.email);
        if (failed.length) toast.error(t("inviteFailed", { count: failed.length, emails: format.list(failed, { type: "conjunction" }) }));
        // The dialog stays until the paper is in it too, or its own error says it isn't.
        if (paper && withPaper) await paper.add(id);
        setCreating(false);
        close();
        onCreated?.(id);
      })
      .catch((error) => {
        console.error("[Library] Failed to create collection:", error);
        toast.error(ts("collectionError"));
        setCreating(false);
      });
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border/50 px-4 py-3">
        <div className="min-w-0 flex-1">
          <DialogTitle className="text-base">{ts("newCollection")}</DialogTitle>
          <DialogDescription className="sr-only">{t("newCollectionHint")}</DialogDescription>
        </div>
        <IconButton label={tc("close")} icon={<X className="size-4" />} onClick={creating ? undefined : close} />
      </div>
      <ScrollArea shades className="min-h-0 flex-1">
        <form
          className="flex flex-col gap-5 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            make();
          }}
        >
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <FolderTile />
              <input
                // eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens to name the collection
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("collectionNamePlaceholder")}
                aria-label={t("collectionNamePlaceholder")}
                maxLength={120}
                className="h-12 min-w-0 flex-1 rounded-xl border border-border/60 bg-background px-3.5 text-lg font-semibold tracking-tight outline-none placeholder:font-normal placeholder:text-muted-foreground focus:border-primary/40"
              />
            </div>
            <AnimatePresence initial={false}>
              {twin ? (
                <motion.div key="twin" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: EASE }} className="-mt-2 overflow-hidden ps-[3.75rem]">
                  <div className="pt-2">
                    <StatusChip tone="warning" icon={Folder}>
                      {org && workspace ? t("collectionNameTakenIn", { workspace: workspace.name }) : t("collectionNameTaken")}
                    </StatusChip>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <section className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">{t("whoSeesIt")}</p>
            {/* The workspace on its own line, then who's in it and what they can do, so a long name never moves them. */}
            <div className="space-y-2.5 rounded-xl border border-border-subtle p-3">
              {workspace ? (
                <div className="flex min-w-0">
                  <WorkspaceTag workspace={workspace} strong />
                </div>
              ) : null}
              <div className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
                {org ? (
                  <>
                    <MemberFaces workspaceId={workspaceId} label={t("everyoneIn", { workspace: workspace.name })} ring="ring-background" count={workspace.members} />
                    <span className="ms-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                      <PenLine className="size-3.5" /> {t("everyMemberEdits")}
                    </span>
                  </>
                ) : workspace ? (
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <Lock className="size-3.5" /> {t("onlyYou")}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="rounded-xl border border-border-subtle">
              {/* It opens once the plan's limit is read, so the row inside is whole from its first frame. */}
              <button type="button" aria-expanded={inviting} onClick={() => guestLimit !== undefined && setInviting(!inviting)} className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-start text-sm transition-colors hover:bg-muted/60">
                <Share2 className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{org && workspace ? t("inviteOutside", { workspace: workspace.name }) : t("inviteToIt")}</span>
                {invited.length ? <span className="rounded-full bg-primary/10 px-2 text-2xs font-medium tabular-nums text-primary">{invited.length}</span> : null}
                <motion.span animate={{ rotate: inviting ? 180 : 0 }} transition={{ duration: 0.25, ease: EASE }} className="flex">
                  <ChevronDown className="size-4 text-muted-foreground" />
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {inviting ? (
                  <motion.div key="invite" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
                    <div className="space-y-2 px-3 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className={cn("flex h-9 min-w-44 flex-1 items-center gap-2 rounded-lg border border-border/60 bg-background px-2.5 text-sm focus-within:border-primary/40", guestsFull && "opacity-60")}>
                          <Mail className="size-4 shrink-0 text-muted-foreground" />
                          <input
                            value={email}
                            disabled={guestsFull || creating}
                            onChange={(e) => setEmail(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addGuest();
                              }
                            }}
                            placeholder={t("inviteEmail")}
                            aria-label={t("inviteEmailLabel")}
                            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
                          />
                        </label>
                        <Segmented label={t("theirAccess")} value={role} onChange={setRole} options={[{ id: "viewer" as const, label: tsh("view"), icon: Eye }, { id: "editor" as const, label: tsh("edit"), icon: PenLine }]} />
                        <Button type="button" variant="outline" size="sm" className="h-9" disabled={!isEmail(typed) || guestsFull || creating} onClick={addGuest}>
                          {tc("add")}
                        </Button>
                      </div>
                      {invited.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {invited.map((one) => (
                            <span key={one.email} className="inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full bg-muted ps-2.5 pe-1 text-xs">
                              {one.role === "viewer" ? <Eye className="size-3.5 shrink-0 text-muted-foreground" /> : <PenLine className="size-3.5 shrink-0 text-muted-foreground" />}
                              <span className="min-w-0 truncate">{one.email}</span>
                              <button type="button" disabled={creating} aria-label={t("removeGuest", { email: one.email })} onClick={() => setInvited(invited.filter((other) => other.email !== one.email))} className="flex size-5 shrink-0 items-center justify-center rounded-full hover:bg-background">
                                <X className="size-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {typeof guestLimit === "number" ? <p className="text-2xs tabular-nums text-muted-foreground">{t("guestsOfOn", { used: invited.length, limit: guestLimit, plan: plan.name })}</p> : null}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          </section>

          {paper ? (
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border-subtle p-3 transition-colors hover:bg-muted/60">
              <Checkbox checked={withPaper} onCheckedChange={(v) => setWithPaper(v === true)} aria-label={t("startWithPaper")} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted-foreground">{t("startWith")}</span>
                <TooltipHint label={paper.title} onlyWhenClipped>
                  <span className="block truncate text-sm font-medium">{paper.title}</span>
                </TooltipHint>
              </span>
            </label>
          ) : null}
          <button type="submit" hidden />
        </form>
      </ScrollArea>

      <div className="flex flex-wrap items-center gap-3 border-t border-border/50 p-4">
        {/* Its place is kept: from a paper's Save menu the dialog can open before its count is read, and the meter fades in. */}
        <div className="flex min-h-9 min-w-44 items-center">
          <AnimatePresence initial={false}>
            {count !== undefined && limit !== undefined ? (
              <motion.div key="meter" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25, ease: EASE }}>
                <CollectionMeter count={count} limit={limit} plan={plan.name} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <Button variant="ghost" disabled={creating} onClick={close}>
            {tc("cancel")}
          </Button>
          {reason && (full || trimmed) ? (
            <TooltipHint label={reason}>
              <span tabIndex={0} className="rounded-md">
                <Button disabled className="pointer-events-none">
                  <Plus /> {t("createCollection")}
                </Button>
              </span>
            </TooltipHint>
          ) : (
            <Button disabled={!trimmed || creating} onClick={make}>
              <Plus /> {t("createCollection")}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/** Collections made against the plan: a bar while there's a limit, chips when there's none. */
function CollectionMeter({ count, limit, plan }: { count: number; limit: number | null; plan: string }) {
  const t = useTranslations("libraryPage");
  const format = useFormatter();
  if (limit === null) {
    return (
      <span className="flex items-center gap-1.5">
        <StatusChip tone="neutral" icon={Folder}>
          {t("collectionsCount", { count })}
        </StatusChip>
        <StatusChip tone="success" icon={Check}>
          {t("noCollectionLimit", { plan })}
        </StatusChip>
      </span>
    );
  }
  const share = Math.min(1, count / limit);
  return (
    <div className="w-44 space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="flex items-center gap-1.5 font-medium">
          <Folder className="size-3.5 text-muted-foreground" /> {t("collectionsMeter")}
        </span>
        <span className="tabular-nums text-muted-foreground">{t("collectionsOf", { count: format.number(count), limit: format.number(limit) })}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <motion.div className={cn("h-full rounded-full", share >= 1 ? "bg-warning" : "bg-primary")} initial={false} animate={{ width: `${share * 100}%` }} transition={{ duration: 0.4, ease: EASE }} />
      </div>
    </div>
  );
}

/** Collections deleted here, hidden at once: the server deletes one when its Undo's time is up. Kept outside the dialog, so closing it doesn't show one again. */
const useDeleting = create<{ ids: string[] }>(() => ({ ids: [] }));

const MANAGE_PAGE = 8;
/** A row with its divider. */
const MANAGE_ROW_PX = 57;

/** Your collections a page at a time: rename, delete with Undo, and a new one through the dialog. */
/** The workspace's count of collections and its plan's most, as the server holds it to them; null for no limit. */
function useCollectionCount() {
  const workspaceId = useWorkspace();
  const { data: count } = useProtectedQuery(api.library.collections.countCollections, inWorkspace(workspaceId, {}));
  const { data: limits } = useProtectedQuery(api.billing.accounts.myLimits, inWorkspace(workspaceId, {}));
  return { count, limit: limits === undefined ? undefined : (limits?.collections ?? null), guests: limits === undefined ? undefined : (limits?.guests ?? null) };
}

/**
 * Keeps New collection's reads up while it's shut, so it opens with them: its count, its limit and an
 * organization's member faces. Identical reads share one subscription.
 */
export function useCollectionDialogsReady() {
  const workspace = useCurrentWorkspace();
  useCollectionCount();
  useMemberFaces(workspace?.kind === "organization" ? workspace.workspaceId : undefined);
}

/**
 * Manage collections' list, its search and its count. The library page holds it, so the dialog
 * opens on a list already read: one pager, which the dialog borrows.
 */
export function useManageCollections() {
  const workspaceId = useWorkspace();
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim(), 300);
  const { count: total } = useCollectionCount();
  const list = useCursorPage(api.library.collections.listCollections, inWorkspace(workspaceId, { search: search || undefined }), MANAGE_PAGE);
  return { query, setQuery, search, total, list };
}
type Manage = ReturnType<typeof useManageCollections>;

export function ManageCollectionsDialog({ manage, open, onOpenChange, onNew, returnFocus }: { manage: Manage; open: boolean; onOpenChange: (open: boolean) => void; onNew: () => void; returnFocus?: ReturnFocus }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className={DIALOG} onCloseAutoFocus={restoreFocus(returnFocus)}>
        <ManageCollections manage={manage} close={() => onOpenChange(false)} onNew={onNew} />
      </DialogContent>
    </Dialog>
  );
}

function ManageCollections({ manage, close, onNew }: { manage: Manage; close: () => void; onNew: () => void }) {
  const t = useTranslations("libraryPage");
  const ts = useTranslations("saveToLibrary");
  const tc = useTranslations("common");
  const workspaceId = useWorkspace();
  const workspace = useCurrentWorkspace();
  const renameCollection = useWorkspaceMutation(api.library.collections.renameCollection);
  const deleteSoon = useWorkspaceMutation(api.library.collections.deleteSoon);
  const keepCollection = useWorkspaceMutation(api.library.collections.keepCollection);
  const { query, setQuery, search, total, list } = manage;
  // The collection the library shows: deleted, the library goes back to every paper instead of saying it's gone.
  const [shownCollection, setShownCollection] = useQueryState("col", parseAsString);
  const deleting = useDeleting((s) => s.ids);
  const shown = list.items.filter((c) => !deleting.includes(c._id));
  const [editing, setEditing] = useState<Id<"collections"> | null>(null);
  const [draft, setDraft] = useState("");

  const startNew = () => {
    close();
    onNew();
  };
  const rename = (id: Id<"collections">, name: string) => {
    setEditing(id);
    setDraft(name);
  };
  const commit = (was: string) => {
    const name = draft.trim();
    if (editing && name && name !== was) {
      renameCollection({ collectionId: editing, name }).catch((error) => {
        console.error("[Library] Failed to rename collection:", error);
        toast.error(ts("collectionError"));
      });
    }
    setEditing(null);
  };
  const remove = (id: Id<"collections">, name: string) => {
    const show = () => useDeleting.setState((s) => ({ ids: s.ids.filter((x) => x !== id) }));
    const failed = (error: unknown) => {
      console.error("[Library] Failed to delete collection:", error);
      toast.error(t("deleteCollectionError"));
    };
    useDeleting.setState((s) => ({ ids: [...s.ids, id] }));
    if (shownCollection === id) void setShownCollection(null);
    // The server holds the deletion while Undo is open, so leaving the page doesn't cancel it.
    const held = deleteSoon({ collectionId: id });
    held.catch((error) => {
      failed(error);
      show();
    });
    const notice = toast(t("collectionDeleted"), {
      description: t("collectionDeletedPapersStay", { name }),
      duration: COLLECTION_UNDO_MS,
      action: { label: t("undoDelete"), onClick: () => void held.then((deletingAt) => keepCollection({ collectionId: id, deletingAt })).then(show, failed) },
    });
    // A toast stays open while it's pointed at, and the server's wait doesn't: Undo goes when its time is up.
    setTimeout(() => toast.dismiss(notice), COLLECTION_UNDO_MS);
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border/50 px-4 py-3">
        <div className="min-w-0 flex-1">
          <DialogTitle className="text-base">{t("manageCollectionsTitle")}</DialogTitle>
          <DialogDescription className="truncate text-xs">{workspace?.name}</DialogDescription>
        </div>
        <Button size="sm" onClick={startNew}>
          <Plus /> {ts("newCollection")}
        </Button>
        <IconButton label={tc("close")} icon={<X className="size-4" />} onClick={close} />
      </div>
      {total ? (
        <div className="px-4 pt-3">
          <label className="relative block">
            <Search className="absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchCollections")} aria-label={t("searchCollections")} className="h-9 rounded-lg ps-8 text-sm" />
          </label>
        </div>
      ) : null}
      <ScrollArea shades className="min-h-0 flex-1">
        <div className={cn("p-4", list.isLoading && "invisible")}>
          {shown.length || list.hasPages ? (
            <Paged pager={{ list, size: MANAGE_PAGE, total: search ? undefined : total }} rowHeight={MANAGE_ROW_PX} label={t("collectionsNoun")}>
              <ul className={LIST}>
                <AnimatePresence initial={false}>
                  {shown.map((c) => (
                    <motion.li key={c._id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }} className={`overflow-hidden ${DIVIDED_ROW}`}>
                      <div className="flex items-center gap-3 p-2.5">
                        <Tile icon={Folder} tint={FOLDER_TINT} />
                        {editing === c._id ? (
                          <Input
                            // eslint-disable-next-line jsx-a11y/no-autofocus -- renaming starts in the field
                            autoFocus
                            onFocus={(e) => e.currentTarget.select()}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={() => commit(c.name)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commit(c.name);
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                setEditing(null);
                              }
                            }}
                            aria-label={t("newName", { name: c.name })}
                            maxLength={120}
                            className="h-9 flex-1"
                          />
                        ) : (
                          <span className="min-w-0 flex-1" onDoubleClick={() => rename(c._id, c.name)}>
                            <TooltipHint label={c.name} onlyWhenClipped>
                              <span className="block truncate text-sm font-medium">{c.name}</span>
                            </TooltipHint>
                            <span className="block text-xs tabular-nums text-muted-foreground">{t("collectionItemCount", { count: c.itemCount })}</span>
                          </span>
                        )}
                        <IconButton small label={`${t("renameCollection")}: ${c.name}`} icon={<PenLine className="size-3.5" />} onClick={() => rename(c._id, c.name)} />
                        <IconButton small label={`${t("deleteCollection")}: ${c.name}`} icon={<Trash2 className="size-3.5" />} onClick={() => remove(c._id, c.name)} />
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </Paged>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-10 text-center">
              <FolderTile />
              <div className="space-y-1">
                <p className="text-sm font-medium">{search ? t("noCollectionsMatchSearch") : t("emptyCollectionsTitle")}</p>
                {search ? null : <p className="mx-auto max-w-64 text-xs text-muted-foreground">{t("emptyCollectionsDescription")}</p>}
              </div>
              {search ? null : (
                <Button size="sm" onClick={startNew}>
                  <Plus /> {ts("newCollection")}
                </Button>
              )}
            </div>
          )}
        </div>
      </ScrollArea>
    </>
  );
}
