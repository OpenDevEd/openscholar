import { preloadQuery } from "convex/nextjs";
import { NewLibraryForm } from "@/components/evidence-libraries/new-library-form";
import { PageWrapper } from "@/components/PageWrapper";
import { api } from "@/convex/_generated/api";
import { pageToken } from "@/lib/auth/server";
import { pageWorkspace } from "@/lib/workspaces/server";

/** Whether the person may create a community in this workspace arrives with the page, so the form, or why it isn't there, shows from the first frame. */
export default async function NewEvidenceLibraryPage({ params }: { params: Promise<{ slug?: string }> }) {
  const token = await pageToken();
  const { slug } = await params;
  const workspaceId = token ? await pageWorkspace(token, slug) : null;
  const opens = workspaceId ? await preloadQuery(api.organizationFeatures.opens, { workspaceId }, { token }) : undefined;
  return (
    <PageWrapper>
      <NewLibraryForm preloadedOpens={opens} />
    </PageWrapper>
  );
}
