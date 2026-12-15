import { fetchAction, fetchMutation } from "convex/nextjs";
import { FromLibrary } from "@/components/evidence-libraries/from-library";
import { api } from "@/convex/_generated/api";
import { pageToken } from "@/lib/auth/server";
import { pageWorkspace } from "@/lib/workspaces/server";

// Where an Evidence Library's "Open in OpenScholar" lands (plans/evidence-library-sources): the hand-off read on the
// server as the person opening it, in their own workspace or an organization's under /o/<slug>, so it's there from
// the first frame.
export default async function FromLibraryPage({ params }: { params: Promise<{ id: string; slug?: string }> }) {
  const { id, slug } = await params;
  const token = await pageToken();
  let workspaceId = token ? await pageWorkspace(token, slug) : null;
  // Someone who just made their account from the library's link has no workspace until the app first sets it up.
  if (token && !slug && !workspaceId) {
    await fetchMutation(api.users.mutations.ensureUser, {}, { token });
    workspaceId = await pageWorkspace(token);
  }
  const opened = workspaceId ? await fetchAction(api.evidenceLibraries.handoffs.open, { workspaceId, handoffId: id, records: true }, { token }) : ({ gone: true } as const);
  return <FromLibrary handoffId={id} workspaceId={workspaceId} opened={opened} />;
}
