import { usedThisMonth } from "../../lib/agent-access";
import { operations, paysReadings } from "../../lib/access-operations";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { createError } from "../lib/errors";

export const month = () => new Date(Date.now()).toISOString().slice(0, 7);

export const chargeDescription = (description: string, connection?: string) => connection ? description + " (" + connection + ")" : description;

export async function chargedBy(ctx: Pick<QueryCtx, "db">, id?: Id<"accessCalls">) {
  if (!id) return;
  const call = await ctx.db.get("accessCalls", id);
  if (call) return (await ctx.db.get("accessGrants", call.grant))?.name;
}

// Reserve before a model call or job starts. Concurrent requests across workspaces
// serialize on the grant. Only release a hold against the month that took it.
export async function adjust(ctx: MutationCtx, id: Id<"accessCalls">, amount: number, reservedIn?: string) {
  const call = await ctx.db.get("accessCalls", id);
  const grant = call && await ctx.db.get("accessGrants", call.grant);
  if (!call || !grant || !Number.isFinite(amount)) throw createError("FORBIDDEN", "Unknown reservation.");
  // Revoking a credential blocks new calls. An already accepted screening
  // continues under its original per-call ceiling and the monthly limit.
  const running = !call.failed && call.result !== undefined && paysReadings(operations.get(call.operation)?.policy);
  if (amount > 0 && !running && (grant.revoked !== undefined || (grant.expires && grant.expires <= Date.now()) || !grant.permissions.includes("spend") || (grant.workspaces && (!call.workspace || !grant.workspaces.includes(call.workspace))))) {
    throw createError("AI_INSUFFICIENT_CREDITS", "This connection can no longer spend credits.");
  }
  const current = month();
  const used = usedThisMonth(grant, new Date(Date.now()));
  const credits = (call.credits ?? 0) + amount;
  if (amount > 0 && (call.maximum === undefined || credits > call.maximum || (grant.monthlyCredits !== undefined && used + amount > grant.monthlyCredits))) {
    throw createError("AI_INSUFFICIENT_CREDITS", "This would exceed the request or connection credit limit.");
  }
  await ctx.db.patch("accessCalls", id, { credits, month: current });
  if (!reservedIn || reservedIn === current) await ctx.db.patch("accessGrants", grant._id, { month: current, used: Math.max(0, used + amount) });
  return current;
}
