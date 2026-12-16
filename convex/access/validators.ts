import { v, type Infer } from "convex/values";
import { maxWorkspaces, permissionIds } from "../../lib/agent-access";
import { capped } from "../lib/listCaps";

export const client = v.object({ name: v.string(), device: v.optional(v.string()), icon: v.optional(v.string()) });
export const scope = v.object({
  name: v.string(),
  // null means all current and future memberships, never an empty selection.
  workspaces: v.union(v.null(), capped(v.array(v.id("workspaces")), maxWorkspaces)),
  permissions: capped(v.array(v.union(...permissionIds.map((key) => v.literal(key)))), permissionIds.length),
  monthlyCredits: v.optional(v.number()),
});
export type Scope = Infer<typeof scope>;
export const grantFields = {
  ...scope.fields,
  client: v.optional(client),
  prefix: v.optional(v.string()),
  expires: v.optional(v.number()),
  requests: v.number(),
  lastUsed: v.optional(v.number()),
  /** The version of the setup helper its last call came from, where it said. */
  helper: v.optional(v.string()),
  month: v.string(),
  used: v.number(),
};
export const grantView = v.object({ id: v.id("accessGrants"), ...grantFields });
export const secret = { digest: v.string(), prefix: v.string() };
