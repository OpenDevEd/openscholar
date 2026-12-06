"use client";

// The workspaces in the rail's account card (#651): the others to switch to, invitations to answer,
// and making an organization. Everything on the site follows the workspace picked here: what you
// make goes into it, and what you run uses its credits and plan.

import { useState } from "react";
import { useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "motion/react";
import { useTranslations } from "next-intl";
import { Loader2, Plus, Share2, Users, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IdentityAvatar } from "@/components/ui/identity-avatar";
import { RoleLabel } from "@/components/ui/identity";
import { Input } from "@/components/ui/input";
import { TooltipHint } from "@/components/ui/tooltip";
import { useAction, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { getErrorMessage } from "@/lib/toast/use-app-toast";
import { showStyledToast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { workspaceHref } from "@/lib/workspaces/href";
import { inWorkspace, useWorkspaceAction } from "@/lib/workspaces/url";
import { Framed, Opening, usePlanOf, useWorkspaces, WorkspaceTile, type WorkspaceLook, type WorkspaceRow } from "./parts";
import { FREE_MEMBERS, INVITES_AT_ONCE } from "@/lib/billing/plans";
import { useSeatBilling } from "@/lib/feature-flags/hook";
import { isEmail } from "@/lib/emails/address";

const ROW = "flex w-full items-center gap-2.5 rounded-lg px-2 text-start transition-colors hover:bg-foreground/[0.045]";

/** What you are in an organization, as an icon and a word, so it reads apart from the plan beside it. */
export function RoleOf({ workspace }: { workspace: WorkspaceRow }) {
  const t = useTranslations("workspaces");
  return (
    <RoleLabel role={workspace.role === "admin" ? "admin" : "member"} className="text-inherit">
      {workspace.role === "admin" ? t("admin") : t("member")}
    </RoleLabel>
  );
}

/**
 * Answers an invitation: joining is Clerk's own, whose client turns the invitation into a
 * membership, which is kept at once; declining takes it back. `answering` is the one being answered.
 */
/** Pages of someone's pending invitations Clerk is read for one to accept: 250, past which it reads as gone. */
const INVITATION_PAGES = 5;
const INVITATION_PAGE = 50;

/** Clerk's own copy of someone's pending invitation, which accepts it, read a page at a time until it turns up. */
async function pendingInClerk(user: NonNullable<ReturnType<typeof useUser>["user"]>, invitationId: string) {
  for (let page = 1; page <= INVITATION_PAGES; page++) {
    const { data, total_count } = await user.getOrganizationInvitations({ status: "pending", initialPage: page, pageSize: INVITATION_PAGE });
    const found = data.find((one) => one.id === invitationId);
    if (found || page * INVITATION_PAGE >= total_count) return found;
  }
}

export function useAnswerInvitation() {
  const t = useTranslations("workspaces");
  const { user } = useUser();
  const decline = useWorkspaceAction(api.organizations.manage.declineInvitation);
  const confirmJoin = useAction(api.organizations.manage.confirmJoin);
  const [answering, setAnswering] = useState<string | null>(null);
  return {
    answering,
    /** Joins, and says whether it did. */
    join: async (invitation: { clerkInvitationId: string; organization: { slug: string } }) => {
      setAnswering(invitation.clerkInvitationId);
      try {
        const clerkInvitation = user ? await pendingInClerk(user, invitation.clerkInvitationId) : undefined;
        if (!clerkInvitation) throw new Error(t("invitationGone"));
        await clerkInvitation.accept();
        await confirmJoin({ slug: invitation.organization.slug });
        return true;
      } catch (error) {
        showStyledToast("error", getErrorMessage(error, t("couldntJoin")));
        return false;
      } finally {
        setAnswering(null);
      }
    },
    /** Declines, and says whether it did. */
    decline: async (invitation: { invitationId: Id<"organizationInvitations">; clerkInvitationId: string }) => {
      setAnswering(invitation.clerkInvitationId);
      try {
        await decline({ invitationId: invitation.invitationId });
        return true;
      } catch (error) {
        showStyledToast("error", getErrorMessage(error, t("couldntDecline")));
        return false;
      } finally {
        setAnswering(null);
      }
    },
  };
}

/**
 * A workspace as the switcher lists it, laid out by the row it is put in: its picture, its name, and under it your
 * address for your own workspace, which is you, or an organization's plan and what you are in it. Wherever one of your
 * workspaces is picked it is drawn this way, so your account never reads as one more organization.
 */
export function WorkspaceLine({ workspace, plan = true }: { workspace: WorkspaceRow; /** Off where a plan's name would be read as something else: "Free" beside what publishing costs. */ plan?: boolean }) {
  const email = useUser().user?.primaryEmailAddress?.emailAddress;
  return (
    <>
      {workspace.kind === "personal" ? (
        <WorkspaceTile workspace={workspace} size="md" />
      ) : (
        <Framed>
          <WorkspaceTile workspace={workspace} size="md" />
        </Framed>
      )}
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-[13px] font-semibold leading-tight">{workspace.name}</span>
        {workspace.kind === "personal" ? (
          <span className="mt-0.5 block h-4 truncate text-[11px] text-muted-foreground">{email}</span>
        ) : (
          <span className="mt-0.5 flex h-4 items-center gap-2 text-[11px] text-muted-foreground">
            {plan ? (
              <span className="font-medium">
                <PlanName workspace={workspace} />
              </span>
            ) : null}
            <RoleOf workspace={workspace} />
          </span>
        )}
      </span>
    </>
  );
}

/**
 * The workspaces to switch to and the invitations to answer, in the account card. `current` is the
 * workspace the card is on, undefined until it is read. `all` is read by the rail, which is always
 * there, so the list is in the card as it opens. `onSwitch` goes to a
 * workspace: the rail does it, so one picked here is the rail's while its pages load.
 */
export function WorkspaceMenu({ current, all, shared, onSwitch, onCreate }: { current: WorkspaceRow | undefined; all: ReturnType<typeof useWorkspaces>; /** How many items others shared with you, shown on your own workspace's row. */ shared?: number; onSwitch: (slug: string | undefined, picked?: WorkspaceRow) => void; onCreate: () => void }) {
  const t = useTranslations("workspaces");
  const tc = useTranslations("common");
  const { data: invitations } = useProtectedQuery(api.organizations.queries.myInvitations, inWorkspace(current?.workspaceId, { paginationOpts: { cursor: null, numItems: 10 } }));
  const { answering, join, decline } = useAnswerInvitation();
  // Listed once the workspace you're in is read: before that it would be among the others, and its row would leave.
  const others = current ? (all.list ?? []).filter((workspace) => workspace.workspaceId !== current.workspaceId) : [];
  // A list that is in the card as it opens is simply there; one read after opens its place.
  const [listed] = useState(others.length > 0);
  return (
    <>
      {/* The workspaces: the others to switch to, then making one. No wrapper around the list: a part that opens is the card's own child. */}
      {/* Its own presence, so the card closing doesn't fold the list as it goes. */}
      <AnimatePresence>
        {others.length ? (
          <Opening key="others" instant={listed}>
            <p className="flex h-6 items-center border-t border-border/60 px-2.5 pt-2 text-[11px] font-medium text-muted-foreground">{t("switchTo")}</p>
            <ul role="listbox" aria-label={t("otherWorkspaces")} className="space-y-px pt-1">
              {others.map((workspace) => (
                <li key={workspace.workspaceId} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onClick={() => onSwitch(workspace.slug, workspace)}
                    className={cn(ROW, "h-11")}
                  >
                    <WorkspaceLine workspace={workspace} />
                    {workspace.kind === "personal" && shared ? (
                      <TooltipHint label={t("sharedWithYou", { count: shared })}>
                        <span className="fade-enter flex shrink-0 items-center gap-1 pe-1 text-[11px] tabular-nums text-muted-foreground">
                          <Share2 aria-hidden className="size-3" />
                          <span aria-hidden>{shared}</span>
                          {/* The row is one button: its name says the count, which the tooltip only shows on hover. */}
                          <span className="sr-only">{t("sharedWithYou", { count: shared })}</span>
                        </span>
                      </TooltipHint>
                    ) : null}
                  </button>
                </li>
              ))}
              {all.more ? (
                <li>
                  <button type="button" disabled={all.loading} onClick={all.loadMore} className={cn(ROW, "h-9 justify-center text-xs font-medium text-muted-foreground disabled:opacity-60")}>
                    {tc("showMore")}
                  </button>
                </li>
              ) : null}
            </ul>
          </Opening>
        ) : null}
      </AnimatePresence>
      {/* The last row of the list, drawn as one of its rows: a new organization is one more workspace. With no list above it, the line that parts the group is its own. */}
      <div className={cn("border-t pb-1 pt-1", others.length ? "border-transparent" : "border-border/60")}>
        <button type="button" onClick={onCreate} className={cn(ROW, "h-11")}>
          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-foreground/20 text-muted-foreground">
            <Plus className="size-4" />
          </span>
          <span className="text-[13px] font-medium">{t("newOrganization")}</span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {(invitations?.page ?? []).map((invitation) => (
          <Opening key={invitation.invitationId}>
            <div className="mt-1 space-y-2 border-t border-border/60 px-2 pb-1 pt-2.5">
              <div className="flex items-center gap-2.5">
                {/* The organization's logo and whoever invited you, as its page shows them. */}
                <WorkspaceTile workspace={{ kind: "organization", name: invitation.organization.name, imageUrl: invitation.organization.imageUrl }} size="md" className="self-start" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold leading-tight">{invitation.organization.name}</span>
                  {invitation.invitedBy ? (
                    <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
                      {t("from")} <IdentityAvatar name={invitation.invitedBy.name} imageUrl={invitation.invitedBy.imageUrl} className="size-4" />{" "}
                      <span className="min-w-0 truncate">{invitation.invitedBy.name}</span>
                      <span className="shrink-0">{t("asRole", { role: invitation.role === "admin" ? t("admin") : t("member") })}</span>
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  disabled={answering !== null}
                  onClick={() => void decline(invitation)}
                >
                  {t("decline")}
                </Button>
                <Button size="sm" className="h-7 text-xs" disabled={answering !== null} onClick={() => void join(invitation).then((joined) => joined && onSwitch(invitation.organization.slug))}>
                  {answering === invitation.clerkInvitationId ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  {t("join")}
                </Button>
              </div>
            </div>
          </Opening>
        ))}
      </AnimatePresence>
    </>
  );
}

/** A workspace's plan by name, where the list says each one's. */
function PlanName({ workspace }: { workspace: WorkspaceLook }) {
  return <>{usePlanOf(workspace).name}</>;
}


export function CreateOrganization({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        {/* Inside the content, so the form starts blank each time. */}
        <NewOrganization close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function NewOrganization({ close }: { close: () => void }) {
  const t = useTranslations("workspaces");
  const tc = useTranslations("common");
  const router = useRouter();
  const create = useWorkspaceAction(api.organizations.manage.create);
  // The new organization is where the person now works: kept on the account, as a switch is (rail.tsx).
  const rememberWorkspace = useMutation(api.workspaces.lastUsed.remember);
  // The invitations go out from the organization just made, not the workspace the page is in.
  const inviteThere = useAction(api.organizations.manage.invite);
  const { name: freePlan } = usePlanOf({ kind: "organization", name: "" });
  const seatBilling = useSeatBilling();
  const [name, setName] = useState("");
  const [draft, setDraft] = useState("");
  const [emails, setEmails] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const seats = 1 + emails.length;
  // Past Free's members, or with seats not on sale past what one request invites.
  const room = seatBilling ? FREE_MEMBERS - 1 : INVITES_AT_ONCE;
  const full = emails.length >= room;
  // Each address in what's typed or pasted becomes its own while there's room; what isn't one, or doesn't fit, is left over.
  const split = (text: string) => {
    const next = [...emails];
    const left: string[] = [];
    for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
      if (next.includes(part)) continue;
      if (isEmail(part) && next.length < room) next.push(part);
      else left.push(part);
    }
    return { next, left };
  };
  // What's left over stays in the box to be seen.
  const take = (text: string) => {
    const { next, left } = split(text);
    if (next.length !== emails.length) setEmails(next);
    setDraft(left.join(" "));
  };
  // What's typed that isn't an email address: said under the box, and the organization waits until it's fixed or removed.
  const notEmails = draft.split(/[\s,;]+/).filter((part) => part && !isEmail(part));
  const done = async () => {
    // An address still typed in the box is invited too.
    const invited = split(draft).next;
    setBusy(true);
    let made: { workspaceId: Id<"workspaces">; slug: string };
    try {
      made = await create({ name: name.trim() });
    } catch (error) {
      showStyledToast("error", getErrorMessage(error, t("couldntCreate")));
      setBusy(false);
      return;
    }
    // It's made: trying again would make another. Invitations that fail are sent again from its Members settings.
    if (invited.length) await inviteThere({ workspaceId: made.workspaceId, emails: invited, role: "member" }).catch((error) => showStyledToast("error", getErrorMessage(error, t("couldntInvite"))));
    close();
    void rememberWorkspace({ slug: made.slug }).catch(() => undefined);
    router.push(workspaceHref(made.slug, "/library"));
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("newOrganization")}</DialogTitle>
        <DialogDescription>{t("newOrganizationShares")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-5">
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t("name")}</span>
          <Input autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder={t("namePlaceholder")} />
        </label>
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t("inviteMembers")}</span>
          <label className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/40">
            {emails.map((email) => (
              <span key={email} className="flex h-7 items-center gap-1 rounded-full bg-muted ps-2.5 pe-1 text-xs">
                {email}
                <button type="button" aria-label={t("removeEmail", { email })} onClick={() => setEmails(emails.filter((e) => e !== email))} className="flex size-5 items-center justify-center rounded-full hover:bg-background">
                  <X className="size-3" />
                </button>
              </span>
            ))}
            <input
              value={draft}
              // At the limit no address can be added, but a wrong entry still has to be fixable.
              disabled={full && notEmails.length === 0}
              // A pasted list has its separators in it already.
              onChange={(e) => (/[\s,;]/.test(e.target.value) ? take(e.target.value) : setDraft(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "," || e.key === " ") {
                  e.preventDefault();
                  take(draft);
                }
              }}
              onBlur={() => take(draft)}
              placeholder={full ? "" : emails.length ? t("addAnother") : t("emailPlaceholder")}
              aria-label={t("emailToInvite")}
              aria-invalid={notEmails.length > 0}
              aria-describedby={notEmails.length ? "new-organization-not-emails" : undefined}
              className="min-w-32 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
            />
          </label>
          {notEmails.length ? <p id="new-organization-not-emails" className="text-xs text-destructive">{t("notEmails", { values: notEmails.slice(0, 3).join(" "), count: notEmails.length })}</p> : null}
        </div>
        {seatBilling ? (
          <div className="space-y-2 rounded-xl bg-inset p-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium">
                <Users className="size-3.5" /> {t("membersHeading")}
              </span>
              <span className="tabular-nums text-muted-foreground">{t("seatsOf", { seats, limit: FREE_MEMBERS, plan: freePlan })}</span>
            </div>
            <div className="flex gap-1">
              {Array.from({ length: FREE_MEMBERS }, (_, i) => (
                <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors", i < seats ? "bg-primary" : "bg-muted")} />
              ))}
            </div>
          </div>
        ) : null}
      </div>
      {/* Pressing a button here leaves the focus where it was: an address still typed would become a chip as its box lost the focus, and the taller field would move the button out from under the press. */}
      <div className="flex justify-end gap-2 pt-1" onMouseDown={(e) => e.preventDefault()}>
        <Button variant="ghost" onClick={close} disabled={busy}>
          {tc("cancel")}
        </Button>
        <Button disabled={!name.trim() || busy || notEmails.length > 0} onClick={() => void done()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {t("createOrganization")}
        </Button>
      </div>
    </>
  );
}
