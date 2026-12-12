"use client";

import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { inWorkspace, useWorkspace } from "./url";

export type WaitingInvitation = FunctionReturnType<typeof api.sharing.invitations.waiting>["page"][number];

/** The lists and the sidebar share one read. Signed-out visitors have no invitations. */
export function useWaitingInvitations(initial?: WaitingInvitation[]) {
  const read = useProtectedQuery(api.sharing.invitations.waiting, inWorkspace(useWorkspace(), {}));
  return read.isAnonymous ? [] : (read.data?.page ?? initial);
}
