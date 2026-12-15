import "server-only";
import { fetchQuery } from "convex/nextjs";
import { cache } from "react";
import { api } from "@/convex/_generated/api";

// The organization layout and the page check the same membership in this render.
export const organizationWorkspace = cache((token: string, slug: string) =>
  fetchQuery(api.workspaces.queries.bySlug, { slug }, { token })
);

export function pageWorkspace(token: string, slug?: string) {
  // A new account can create its personal workspace and read it again in the same request.
  return slug ? organizationWorkspace(token, slug) : fetchQuery(api.workspaces.queries.personal, {}, { token });
}
