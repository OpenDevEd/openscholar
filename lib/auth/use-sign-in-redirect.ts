"use client";

import { useCallback } from "react";
import { useWorkspaceRouter } from "@/lib/workspaces/href";

/** Goes to /sign-in, which brings the person back to this page as it is, its address's query included. */
export function useSignInRedirect() {
  const router = useWorkspaceRouter();

  return useCallback(() => {
    router.push(`/sign-in?redirect_url=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [router]);
}
