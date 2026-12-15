import { preloadQuery } from "convex/nextjs";
import { NewExtraction } from "@/components/extraction/new-extraction";
import { api } from "@/convex/_generated/api";
import { SubscriptionStateProvider } from "@/lib/auth/use-subscription-state";
import { pageToken } from "@/lib/auth/server";
import { organizationWorkspace } from "@/lib/workspaces/server";

export default async function NewExtractionPage({ params }: { params: Promise<{ slug?: string }> }) {
  // The papers the workspace's plan takes in one extraction, there on the first frame: an
  // organization's under /o/<slug>, the person's own elsewhere.
  const token = await pageToken();
  const { slug } = await params;
  const workspaceId = slug && token ? await organizationWorkspace(token, slug) : null;
  // The models the job runs on read the workspace's plan, as the screening page's do.
  return (
    <SubscriptionStateProvider>
      <NewExtraction preloadedLimits={await preloadQuery(api.billing.accounts.myLimits, workspaceId ? { workspaceId } : {}, { token })} />
    </SubscriptionStateProvider>
  );
}
