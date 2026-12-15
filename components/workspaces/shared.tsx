"use client";

// Shared with me (#653): the items people outside your workspaces gave you, and the page an
// invitation's email links to. They sit in your own workspace, and work you run on them uses
// your own credits.

import { EffectList } from "@/components/screening/effects";
import { useOpenInAddress } from "@/components/screening/address";
import { useClerk } from "@clerk/nextjs";
import { ConfirmChange } from "@/components/screening/team";
import { useWords } from "@/components/screening/words";
import { FadeRow } from "@/components/ui/fade-row";
import { useDeferredValue, useState } from "react";
import { useRouter } from "next/navigation";
import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useTranslations } from "next-intl";
import { Building2, CircleCheck, Coins, LogOut, Mail, SearchX, Share2 } from "@/components/icons";
import { CommandCenterFilters } from "@/components/command-center/command-center-toolbar";
import { Entry, EntryAction, EntryAside, ENTRY_OPEN } from "@/components/command-center/entry";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { ListEmpty, ListRowsSkeleton, STALE_ROWS } from "@/components/evidence-libraries/list-controls";
import { LIST, Tile } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import { PersonTag, RoleLabel } from "@/components/ui/identity";
import { IdentityAvatar } from "@/components/ui/identity-avatar";
import { toast } from "sonner";
import { showStyledToast } from "@/components/ui/sonner";
import Link from "@/components/workspace-link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { SharedKind } from "@/convex/sharing/validators";
import { useQueryStates } from "nuqs";
import { searchHistory } from "@/components/screening/address";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useWaitingInvitations, type WaitingInvitation } from "@/lib/workspaces/use-waiting-invitations";
import { SHARED_PAGE, SHARED_PLACE } from "@/lib/sharing";
import { getErrorMessage } from "@/lib/toast/use-app-toast";
import { cn } from "@/lib/utils";
import { inWorkspace, useWorkspace, useWorkspaceAction, useWorkspaceMutation } from "@/lib/workspaces/url";
import { invitationsFor, WaitingInvitations } from "./waiting-invitations";
import { GuestChips, openShared, roleWord, SHARED_KINDS, type From } from "./guest-access";
import { Chip, Gone, Hero, Landing, Point } from "./join";
import { useCurrentWorkspace, WorkspaceTag, WorkspaceTile } from "./parts";

type Sort = "recent" | "name";
type Counts = FunctionReturnType<typeof api.sharing.shared.counts>;

/** `initial` is what the page's route read on the server: the counts, and the first page newest first. */
export function SharedWithMe({ initial }: { initial?: { counts: Counts; rows: SharedItem[]; invitations: WaitingInvitation[] } }) {
  const t = useTranslations("workspaces.shared");
  const workspaceId = useWorkspace();
  const workspace = useCurrentWorkspace();
  // The kind, the order and the search are in the address: Back undoes a change, and coming back keeps them.
  const [{ kind, q: text, sort }, setPlace] = useQueryStates(SHARED_PLACE, { history: "push", scroll: false });
  const setKind = (next: SharedKind | null) => void setPlace({ kind: next });
  const setSort = (next: Sort) => void setPlace({ sort: next === "recent" ? null : next });
  const setText = (next: string) => void setPlace({ q: next || null }, searchHistory(text, next));
  const needle = useDeferredValue(text.trim());
  const counts = useProtectedQuery(api.sharing.shared.counts, inWorkspace(workspaceId, {})).data ?? initial?.counts;
  const { results, status, loadMore } = usePaginatedQuery(api.sharing.shared.list, inWorkspace(workspaceId, { sort, ...(kind ? { kind } : {}), ...(needle ? { text: needle } : {}) }), { initialNumItems: SHARED_PAGE });
  // The rows shown: the view asked for once it's read. Until then, at first the page's own rows; after that, another kind, order or search shows the list loading, or its empty state at once where the counts say the kind has none. Never the last view's rows, nor its empty state, under the new one.
  const loading = status === "LoadingFirstPage";
  const [kept, keep] = useState(initial?.rows);
  if (!loading && kept !== results) keep(results);
  const rows = !loading ? results : kept === initial?.rows ? kept : kind && !needle && counts?.[kind] === 0 ? [] : undefined;
  // The invitations come with the page, from the first frame: the rows never move down for them.
  const invitations = useWaitingInvitations(initial?.invitations);
  const invited = invitationsFor(invitations, kind, needle);
  const kinds = (Object.keys(SHARED_KINDS) as SharedKind[]).filter((one) => counts?.[one]);

  return (
    <LibraryPageShell
      icon={Share2}
      title={t("title")}
      filters={
        <CommandCenterFilters
          sortOptions={[
            { value: "recent", label: t("sortRecent") },
            { value: "name", label: t("sortName") },
          ]}
          currentSort={sort}
          onSortChange={setSort}
          searchFilter={text}
          onSearchChange={setText}
          placeholder={t("search")}
        />
      }
      intro={
        <div className="space-y-3 px-4 py-3">
          <FadeRow scrolls scrollbar="none" className="flex h-8 gap-1.5 pe-8">
            {counts ? (
              <>
                <KindChip on={kind === null} onClick={() => setKind(null)} count={counts.total}>
                  {t("all")}
                </KindChip>
                {kinds.map((one) => {
                  const Icon = SHARED_KINDS[one].icon;
                  return (
                    <KindChip key={one} on={kind === one} onClick={() => setKind(kind === one ? null : one)} count={counts[one]}>
                      <Icon className="size-3.5" style={{ color: SHARED_KINDS[one].tint }} />
                      {t(`kinds.${one}`)}
                    </KindChip>
                  );
                })}
              </>
            ) : null}
          </FadeRow>
          <p className="flex h-6 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {t("runUses")}
            {workspace ? (
              <WorkspaceTag workspace={workspace} size="sm" strong>
                {t("yourCredits")}
              </WorkspaceTag>
            ) : null}
          </p>
        </div>
      }
    >
      <WaitingInvitations rows={invited} />
      {rows?.length ? (
        // Rows of the view before stay, dimmed and still, until the one asked for arrives.
        <div className={cn("divide-y divide-border-subtle", loading && STALE_ROWS)}>
          {rows.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </div>
      ) : !rows ? (
        // As many rows as the kind holds, up to a page, where it is counted.
        <ListRowsSkeleton rows={Math.max(1, Math.min(kind ? (counts?.[kind] ?? SHARED_PAGE) : SHARED_PAGE, SHARED_PAGE))} height={64} label={t("loading")} />
      ) : (
        // Under an invitation, the empty list says how what it shares comes here.
        <ListEmpty icon={needle ? SearchX : Share2}>{invited.length ? t("emptyInvited") : needle ? t("emptySearch") : kind ? t("emptyKind") : t("empty")}</ListEmpty>
      )}
      {status === "CanLoadMore" || status === "LoadingMore" ? (
        <div className="flex justify-center border-t border-border-subtle p-3">
          <Button variant="ghost" size="sm" disabled={status === "LoadingMore"} onClick={() => loadMore(SHARED_PAGE)}>
            {t("more")}
          </Button>
        </div>
      ) : null}
    </LibraryPageShell>
  );
}

function KindChip({ on, onClick, count, children }: { on: boolean; onClick: () => void; count: number; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors",
        on ? "border-primary/40 bg-primary/10 text-primary" : "border-border-subtle text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {children}
      <span className="tabular-nums opacity-70">{count}</span>
    </button>
  );
}

type SharedItem = { kind: SharedKind; id: string; name: string; role: "viewer" | "editor"; at: number; by: { name: string; imageUrl?: string }; from: From; size?: number };

function Row({ item }: { item: SharedItem }) {
  const t = useTranslations("workspaces.shared");
  const words = useWords();
  const frame = useTranslations("screening.frame");
  const leave = useWorkspaceMutation(api.sharing.guests.leave);
  // Leaving can't be undone from here: it asks first, as the screening's own menu does, and the question is a step Back closes.
  const [leaving, setLeaving] = useOpenInAddress("leave", null);
  const asking = leaving === item.id;
  const setAsking = (open: boolean) => setLeaving(open ? item.id : null);
  const kind = SHARED_KINDS[item.kind];
  return (
    <Entry viewMode="list-detail">
      {/* A screening's says what its own menu's Leave says: the votes stay and the papers waiting go to others. */}
      <ConfirmChange open={asking} title={t("leaveTitle", { name: item.name })} confirm={t("leave")} onClose={() => setAsking(false)} onConfirm={() => { setAsking(false); void leave({ id: item.id }).catch((error) => showStyledToast("error", getErrorMessage(error, t("leaveFailed")))); }}>
        <EffectList lines={item.kind === "screening" ? [...(item.role === "editor" ? [t("leaveVotes")] : []), frame("leave.fromList")] : [t("leaveSays")]} />
      </ConfirmChange>
      <Tile icon={kind.icon} tint={kind.tint} className="size-10 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <Link
          href={kind.href(item.id)}
          onClick={(event) => {
            // A click asking for a new tab or window follows the address, which loads a page that opens it there.
            if (!kind.open || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            kind.open(item.id);
          }}
          className={cn(ENTRY_OPEN, "line-clamp-2")}
        >
          {item.name}
        </Link>
        <div className="flex flex-wrap items-center gap-1.5">
          <PersonTag name={item.by.name} imageUrl={item.by.imageUrl} />
          <GuestChips from={item.from} role={item.role} votes={item.kind === "screening"} />
          {/* A kind that keeps no count of what it holds, an author profile, has none to show. */}
          {item.size === undefined ? null : <span className="inline-flex h-6 items-center rounded-full border border-border-subtle px-2.5 text-xs tabular-nums text-muted-foreground">{t(`size.${item.kind}`, { count: item.size })}</span>}
        </div>
      </div>
      <EntryAside className="h-7 self-start" meta={<time>{words.ago(item.at)}</time>}>
        <EntryAction label={t("leave")} icon={LogOut} danger onClick={() => setAsking(true)} />
      </EntryAside>
    </Entry>
  );
}

/** Where an invitation's email links: who shared what, and opening it, which takes the invitation up. */
export function OpenShared({ invitationId }: { invitationId: string }) {
  const t = useTranslations("workspaces.shared");
  const tw = useTranslations("workspaces");
  const ts = useTranslations("workspaces.share");
  const router = useRouter();
  const workspaceId = useWorkspace();
  const personal = useCurrentWorkspace();
  const { data: invitation } = useProtectedQuery(api.sharing.invitations.get, inWorkspace(workspaceId, { invitationId }));
  const respond = useWorkspaceAction(api.sharing.invitations.respond);
  const { signOut } = useClerk();
  const [opening, setOpening] = useState(false);
  if (invitation === undefined) return <Landing />;
  if (invitation === null) {
    return <Gone title={t("goneTitle")} />;
  }
  const open = () => {
    setOpening(true);
    // One taken up already opens as it is; accepting one says what it was to.
    void (invitation.state === "accepted" ? Promise.resolve({ kind: invitation.kind, id: invitation.id }) : respond({ invitationId: invitationId as Id<"itemInvitations">, accept: true })).then(
      (item) => {
        if (item) openShared(item, router.push, { leave: true });
      },
      (error) => {
        setOpening(false);
        showStyledToast("error", getErrorMessage(error, t("openFailed")));
      },
    );
  };
  const decline = () => {
    setOpening(true);
    void respond({ invitationId: invitationId as Id<"itemInvitations">, accept: false }).then(
      () => {
        toast(t("declined", { name: "name" in invitation ? invitation.name : "" }));
        router.replace("/shared");
      },
      (error) => {
        setOpening(false);
        showStyledToast("error", getErrorMessage(error, t("answerFailed")));
      },
    );
  };
  // Sent to another address than this account's own: it says nothing of the item, and opens only if that address is this account's too.
  if (invitation.state === "other") {
    return (
      <Landing hero={<Hero icon={Mail} />} title={t("otherTitle")} chips={<p className="text-sm text-muted-foreground">{t("otherDetail")}</p>}>
        <Button className="w-full" disabled={opening} onClick={open}>
          {t("open")}
        </Button>
        {/* Signed out, they sign in with the address it was sent to and come back to it. */}
        <Button variant="ghost" className="w-full" disabled={opening} onClick={() => void signOut({ redirectUrl: `/sign-in?redirect_url=${encodeURIComponent(`/shared/${invitationId}`)}` })}>
          {t("otherAccount")}
        </Button>
      </Landing>
    );
  }
  const kind = SHARED_KINDS[invitation.kind];
  return (
    <Landing
      hero={<Tile icon={kind.icon} tint={kind.tint} className="size-24 rounded-3xl [&>svg]:size-10" />}
      lead={<Chip lead={<IdentityAvatar name={invitation.by.name} imageUrl={invitation.by.imageUrl} className="size-5" />}>{t(`sharedOne.${invitation.kind}`, { name: invitation.by.name })}</Chip>}
      title={invitation.name}
      chips={
        <>
          {invitation.from.organization ? (
            <Chip>
              <Building2 className="size-3.5 shrink-0" />
              <span className="min-w-0 truncate">{invitation.from.name}</span>
            </Chip>
          ) : null}
          <Chip tone="primary">
            <RoleLabel role={invitation.role === "viewer" ? "view" : "edit"} className="text-primary">
              {ts(roleWord(invitation.role, invitation.kind))}
            </RoleLabel>
          </Chip>
          {invitation.size === undefined ? null : (
            <Chip>
              <span className="tabular-nums">{t(`size.${invitation.kind}`, { count: invitation.size })}</span>
            </Chip>
          )}
        </>
      }
    >
      <ul className={LIST}>
        <Point lead={personal ? <WorkspaceTile workspace={personal} /> : <span className="size-8" />}>{invitation.kind === "screening" ? t("pointOwnScreening") : t("pointOwn")}</Point>
        {/* A screening's reviewers vote for nothing: its models are its workspace's to pay for. */}
        <Point lead={<Tile icon={Coins} tint="#facc15" className="size-8" />}>{invitation.kind === "screening" ? (invitation.role === "editor" ? t("pointScreening", { name: invitation.from.name, models: String(invitation.models) }) : t("pointLooking")) : t("pointCredits")}</Point>
        {invitation.kind === "screening" && invitation.role === "editor" && invitation.finished ? <Point lead={<Tile icon={CircleCheck} tint="#34d399" className="size-8" />}>{t("finishedVote")}</Point> : null}
      </ul>
      <Button className="w-full" disabled={opening} onClick={open}>
        {t("open")}
      </Button>
      {/* One not taken up yet can be turned down here, as from the lists of invitations. */}
      {invitation.state === "accepted" ? null : (
        <Button variant="ghost" className="w-full" disabled={opening} onClick={decline}>
          {t("declineIt")}
        </Button>
      )}
    </Landing>
  );
}
