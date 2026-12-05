"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { useWorkspaceRouter } from "@/lib/workspaces/href";
import { useUser } from "@clerk/nextjs";
import { useAction, useQuery } from "convex/react";
import { useTranslations } from "next-intl";
import Link from "@/components/workspace-link";
import {
  ExternalLink,
  UpgradeIcon,
  Library,
  SettingsIcon,
  PersonIcon,
  SecurityIcon,
  BillingIcon,
  AiIcon,
  ConnectionsIcon,
  SwitchesIcon,
  ModelsIcon,
  AdminsIcon,
  TeamIcon,
  PublishIcon,
  Hash,
} from "@/components/icons";
import { api } from "@/convex/_generated/api";
import { PageWrapper } from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { planIcon } from "@/components/billing/plan-icon";
import { AuthStatePanel } from "@/components/auth/auth-state-panel";
import { useAuthReadiness } from "@/components/providers/convex-provider";
import {
  ConfigurationLayout,
  ConfigurationNavigation,
} from "@/components/evidence-libraries/configuration/configuration-layout";
import { RailGroup, RailLink } from "@/components/evidence-libraries/configuration/navigation-rail";
import { BAR_ACTION, BAR_LABEL, PanelHeader } from "@/components/evidence-libraries/configuration/panel-header";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { AutumnIcon, ClerkIcon } from "@/components/icons/dashboard-icons";
import type { Ico } from "@/components/settings/parts";
import { SubscriptionStateProvider, useSharedSubscriptionState } from "@/lib/auth/use-subscription-state";
import { useFeatureFlagForPlan } from "@/lib/feature-flags/hook";
import { findPlan } from "@/lib/billing/catalog";
import { useAppToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useCurrentWorkspace } from "@/components/workspaces/parts";
import { useWorkspaceSlug } from "@/lib/workspaces/href";
import { bareWorkspacePath } from "@/lib/workspaces/paths";

type Item = { href: string; title: string; icon: Ico; aside?: string; external?: string };

/** The deployment the admin pages change, named from its Convex address. */
function deployment() {
  const host = process.env.NEXT_PUBLIC_CONVEX_URL ? new URL(process.env.NEXT_PUBLIC_CONVEX_URL).host : "";
  if (host === "convex.opendev.space") return { kind: "sharedDev" as const, host };
  if (host.endsWith(".convex.cloud")) return { kind: "production" as const, host };
  return { kind: "other" as const, host };
}

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <SubscriptionStateProvider>
      {/* Session replays show none of the account's text (instrumentation-client.ts). */}
      <div data-ph-mask className="contents">
        <Shell>{children}</Shell>
      </div>
    </SubscriptionStateProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const t = useTranslations("settingsShell");
  const tc = useTranslations("common");
  const tw = useTranslations("workspaces");
  // An organization's settings sit under its address; the rail names them by the path they share with your own.
  const path = bareWorkspacePath(usePathname());
  const inOrganization = useWorkspaceSlug() !== undefined;
  const current = useCurrentWorkspace();
  const router = useWorkspaceRouter();
  const { user } = useUser();
  const { phase, canRunProtectedQueries } = useAuthReadiness();
  const signedIn = phase === "authenticated";
  const isAdmin = useQuery(api.admins.queries.amI, canRunProtectedQueries ? {} : "skip") === true;
  const links = useQuery(api.admins.queries.links, isAdmin ? {} : "skip");
  const subscription = useSharedSubscriptionState();
  const subscriptionsEnabled = useFeatureFlagForPlan("subscriptions.enabled", subscription.planFeatures);
  const creditsEnabled = useFeatureFlagForPlan("credits.enabled", subscription.planFeatures);
  const plan = subscription.resolvedPlan;
  // A plan given by request has no billing of its own to manage, unless a top-up saved a card.
  const byRequest = subscription.catalog && subscription.resolvedPlan ? findPlan(subscription.catalog, subscription.resolvedPlan)?.byRequest : undefined;
  const showUpgrade = (byRequest === true && !subscription.account?.card) || (subscription.onDefaultPlan !== false && !subscription.account?.hasPaid);
  // A workspace on Free can move up: your own is yours to change, and an organization's is its admins'.
  const canUpgrade = subscriptionsEnabled && subscription.catalog !== null && subscription.onDefaultPlan === true && (!inOrganization || current?.role === "admin");
  const hideBilling = !subscriptionsEnabled && !creditsEnabled && showUpgrade && !subscription.isSettling;
  // With subscriptions off, a Free account has no plan worth naming.
  const showPlan = subscriptionsEnabled || subscription.onDefaultPlan === false;
  const planLabel = showPlan ? (plan && subscription.catalog && findPlan(subscription.catalog, plan)?.name) || plan || "" : "";
  const PlanChipIcon = planIcon(plan);
  const env = deployment();

  if (phase === "initializing") {
    return (
      <PageWrapper>
        <AuthStatePanel variant="loading" layout="fullscreen" loadingStyle="spinner" />
      </PageWrapper>
    );
  }

  // Your account's settings, then those of the organization you're in. Your own workspace is just
  // you, so its plan and credits and its AI sit with your account.
  const planItems: Item[] = hideBilling ? [] : [{ href: "/settings/billing", title: tw("planAndCredits"), icon: BillingIcon, aside: planLabel }];
  const aiItem: Item = { href: "/settings/ai", title: tc("ai"), icon: AiIcon };
  const groups: Array<{ label: string; items: Item[] }> = [
    {
      label: t("groups.account"),
      items: signedIn
        ? [
            { href: "/settings", title: t("items.profile"), icon: PersonIcon },
            { href: "/settings/security", title: t("items.security"), icon: SecurityIcon },
            { href: "/settings/connections", title: tc("connections"), icon: ConnectionsIcon },
            ...(inOrganization ? [] : [...planItems, aiItem]),
          ]
        : [aiItem],
    },
    {
      // A space holds the label's line until the organization's name loads.
      label: current?.name ?? "\u00a0",
      items:
        signedIn && inOrganization
          ? [
              { href: "/settings/workspace", title: tw("settings.general"), icon: SettingsIcon },
              { href: "/settings/workspace/members", title: tw("membersHeading"), icon: TeamIcon, aside: current?.members === undefined ? undefined : String(current.members) },
              ...planItems,
              // The organization's preset, which its admins pick (#651).
              aiItem,
            ]
          : [],
    },
    {
      label: t("groups.admin"),
      items: isAdmin
        ? [
            { href: "/settings/admin", title: t("items.switches"), icon: SwitchesIcon },
            { href: "/settings/admin/ai", title: t("items.aiModels"), icon: AiIcon },
            { href: "/settings/admin/models", title: t("items.modelList"), icon: ModelsIcon },
            { href: "/settings/admin/admins", title: t("items.admins"), icon: AdminsIcon },
            { href: "/settings/admin/evidence-communities", title: t("items.evidenceLibraries"), icon: Library },
            { href: "/settings/admin/publishing", title: t("items.publishing"), icon: PublishIcon },
            { href: "/settings/admin/workspace-publishing", title: t("items.workspacePublishing"), icon: Hash },
            { href: "/settings/admin/community-releases", title: t("items.communityReleases"), icon: UpgradeIcon },
            { href: "https://dashboard.clerk.com", title: t("items.users"), icon: ClerkIcon, external: "Clerk" },
            // Its address is read after the page shows, so it comes last: nothing under it to push down.
            ...(links?.autumn ? [{ href: links.autumn, title: t("items.plans"), icon: AutumnIcon, external: "Autumn" }] : []),
          ]
        : [],
      // The row Plans takes is kept until it has its address, so the list is its full height from the first frame. A
      // deployment with no plans to link to keeps the row empty: taken away, it would pull the page up under a narrow window's list.
      keeps: isAdmin && !links?.autumn,
    },
  ].filter((g) => g.items.length > 0);
  // A page under an item, such as one workspace's publishing, keeps that item marked: the longest item it is under.
  const activeHref = groups
    .flatMap((group) => group.items.map((item) => item.href))
    .filter((href) => path === href || path.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <PageWrapper>
      <ConfigurationLayout
        header={
          <PanelHeader
            icon={SettingsIcon}
            image={user?.imageUrl}
            title={user?.fullName || user?.primaryEmailAddress?.emailAddress || tc("settings")}
            titleAside={
              <>
                {user ? <span className="hidden text-sm text-muted-foreground @3xl:inline">{tc("settings")}</span> : null}
                {isAdmin && path.startsWith("/settings/admin") ? (
                  <StatusChip tone={env.kind === "production" ? "danger" : "neutral"}>
                    <span className={BAR_LABEL}>
                      {env.kind === "sharedDev" ? t("sharedDev") : env.kind === "production" ? t("production") : env.host}
                    </span>
                  </StatusChip>
                ) : null}
                {signedIn && planLabel ? (
                  <StatusChip tone={showUpgrade ? "neutral" : "success"}>
                    <PlanChipIcon aria-hidden />
                    <span className={BAR_LABEL}>{t("planChip", { plan: planLabel })}</span>
                  </StatusChip>
                ) : null}
              </>
            }
          >
            {path === "/settings/billing" ? (
              <>
                {/* Both wait for the plan, then fade in: Upgrade stays at the end, so nothing moves when Manage billing joins it. */}
                {!inOrganization && subscription.isReady && !(showUpgrade && subscription.onDefaultPlan) ? (
                  <BillingAction showUpgrade={showUpgrade} subscriptionsEnabled={subscriptionsEnabled} />
                ) : null}
                {canUpgrade ? (
                  <Button asChild size="sm" className={cn(BAR_ACTION, "animate-in fade-in-0 duration-200")}>
                    <Link href="/pricing">
                      <UpgradeIcon />
                      <span className={BAR_LABEL}>{tc("upgrade")}</span>
                    </Link>
                  </Button>
                ) : null}
              </>
            ) : null}
          </PanelHeader>
        }
        navigation={
          <ConfigurationNavigation label={tc("settings")}>
            {groups.map((group) => (
              <RailGroup key={group.label} label={group.label}>
                {group.items.map((item) => (
                  <RailLink
                    key={item.href}
                    href={item.href}
                    icon={item.icon}
                    active={item.href === activeHref}
                    onClick={() => {
                      if (item.external) {
                        window.open(item.href, "_blank", "noopener,noreferrer");
                        return;
                      }
                      // A new page starts at the top, not where the last one was scrolled to.
                      window.scrollTo({ top: 0, behavior: "instant" });
                      router.push(item.href, { scroll: false });
                    }}
                  >
                    <span className="flex-1 truncate">{item.title}</span>
                    {item.aside ? <span className="text-xs font-normal text-muted-foreground">{item.aside}</span> : null}
                    {item.external ? (
                      <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                        {item.external}
                        <ExternalLink className="size-3" aria-hidden />
                      </span>
                    ) : null}
                  </RailLink>
                ))}
                {"keeps" in group && group.keeps ? <div aria-hidden className="h-8" /> : null}
              </RailGroup>
            ))}
          </ConfigurationNavigation>
        }
      >
        {/* Every page fills the window below the header: the card ends 1.5rem above the
            bottom edge (the offset includes the header, 3rem is the card's padding, 2px
            its border; flow-root keeps a page's negative margins inside). */}
        <div className="flow-root min-h-[calc(100dvh-var(--configuration-offset)-5rem-2px)]">{children}</div>
      </ConfigurationLayout>
    </PageWrapper>
  );
}

/** Billing's main action sits in the command bar. */
function BillingAction({ showUpgrade, subscriptionsEnabled }: { showUpgrade: boolean; subscriptionsEnabled: boolean }) {
  const t = useTranslations("billingPage");
  const ts = useTranslations("workspaces.settings");
  const router = useWorkspaceRouter();
  const toast = useAppToast();
  const openPortal = useAction(api.billing.actions.openPortal);
  const [loading, setLoading] = useState(false);
  if (!subscriptionsEnabled && showUpgrade) return null;

  const onClick = async () => {
    if (showUpgrade) {
      router.push("/pricing");
      return;
    }
    setLoading(true);
    try {
      window.location.href = await openPortal({});
    } catch (error) {
      console.error("[settings] billing portal failed", error);
      toast.billing.portalFailed(error);
      setLoading(false);
    }
  };

  return (
    <Button
      data-testid="billing-manage-button"
      variant={showUpgrade ? "default" : "outline"}
      size="sm"
      className={cn(BAR_ACTION, "animate-in fade-in-0 duration-200")}
      disabled={loading}
      onClick={onClick}
    >
      {loading ? <Spinner /> : showUpgrade ? <UpgradeIcon /> : <ExternalLink />}
      <span className={BAR_LABEL}>{showUpgrade ? t("seePlans") : ts("manageBilling")}</span>
    </Button>
  );
}
