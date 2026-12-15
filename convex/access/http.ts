import { digestOpaqueToken as hash } from "../lib/opaqueTokenDigest";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { injected, operations } from "../../lib/access-operations";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { httpAction, type ActionCtx } from "../lib/functions";
import { requireAppUrl } from "../lib/env";
import { createError } from "../lib/errors";
import { retryOnConflict } from "../lib/retryOnConflict";
import { interval, lifetime } from "./grants";

const response = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const invalid = (message: string) => createError("VALIDATION_ERROR", message);
const random = () => crypto.randomUUID().replaceAll("-", "");

const problem = (body: unknown, status: number) => ({ body, status });
function failure(error: unknown) {
  if (error instanceof ConvexError && record(error.data)) {
    const { code, kind, message, retryAt } = error.data;
    return problem({ error: code ?? kind, message, retryAt }, kind === "RateLimited" ? 429 : code === "UNAUTHENTICATED" ? 401 : code === "FORBIDDEN" ? 403 : code === "CONFLICT" ? 409 : 400);
  }
  if (error instanceof SyntaxError || /ArgumentValidationError|does not match validator|not a valid ID/.test(String(error))) return problem({ error: "invalid_arguments" }, 400);
  return problem({ error: "request_failed" }, 500);
}

function endpoint(handle: (ctx: ActionCtx, body: Record<string, unknown>, request: Request) => Promise<Response>) {
  return httpAction(async (ctx, request) => {
    try {
      const text = await request.text();
      if (text.length > 512000) return response({ error: "request_too_large" }, 413);
      const input: unknown = JSON.parse(text);
      if (!record(input)) throw invalid("Supply a JSON object.");
      return await handle(ctx, input, request);
    } catch (error) {
      const reply = failure(error);
      return response(reply.body, reply.status);
    }
  });
}

const clientKey = (request: Request) => hash(request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || request.headers.get("cf-connecting-ip") || "unknown");
// The code the browser sees can't redeem a credential. Only the installation
// holds device_code. The signed-in decision and one-time exchange are atomic.
export const device = endpoint(async (ctx, { name, icon, device }, request) => {
  if (typeof name !== "string" || (icon !== undefined && typeof icon !== "string") || (device !== undefined && typeof device !== "string")) throw invalid("Supply a name and optional device and icon.");
  const device_code = random() + random();
  const code = random().slice(0, 12).toUpperCase();
  const link = new URL("/settings/connections", requireAppUrl());
  link.searchParams.set("setup", code);
  const input = { source: await clientKey(request), client: { name, device, icon }, code, deviceHash: await hash(device_code) };
  await retryOnConflict(() => ctx.runMutation(internal.access.grants.begin, input));
  return response({ device_code, user_code: code, verification_uri_complete: link.href, expires_in: lifetime, interval });
});
export const token = endpoint(async (ctx, { device_code, nonce }, request) => {
  if (typeof device_code !== "string") throw invalid("Supply the private device code.");
  if (nonce !== undefined && (typeof nonce !== "string" || !/^[a-f0-9]{64}$/.test(nonce))) throw invalid("Invalid exchange nonce.");
  // Only the same private pair can recover a lost reply. Neither secret is stored
  // on the server. Clients without a nonce still get a one-shot exchange.
  const access_token = "os_agent_" + (nonce ? await hash(`agent-v1:${device_code}:${nonce}`) : random() + random());
  const input = { source: await clientKey(request), deviceHash: await hash(device_code), digest: await hash(access_token) };
  const result = await retryOnConflict(() => ctx.runMutation(internal.access.grants.exchange, input));
  return result === "ok" ? response({ access_token, token_type: "Bearer" }) : response({ error: result }, 400);
});

export const call = endpoint(async (ctx, body, request) => {
  const bearer = request.headers.get("Authorization")?.match(/^Bearer (os_(?:key|agent)_[a-zA-Z0-9_-]+)$/i)?.[1];
  if (!bearer) return response({ error: "unauthorized" }, 401);
  const { operation, requestId, maxCredits, args = {} } = body;
  if (typeof operation !== "string" || !record(args) || Object.keys(args).some(k => injected.has(k))) throw invalid("Check operation and args.");
  const entry = operations.get(operation);
  if (!entry && operation !== "workspaces") throw invalid("Unknown operation.");
  if (entry?.write && (typeof requestId !== "string" || !/^[\w.-]{1,128}$/.test(requestId))) throw invalid("Supply a requestId for this change.");
  const workspaceId = body.workspaceId as Id<"workspaces">;
  const extraction = entry?.policy === "extract";
  const screening = entry?.policy === "modelReview";
  const readsModels = screening && Array.isArray(args.models) && args.models.length > 0;
  const resume = entry?.policy === "resume";
  if ((extraction || resume || readsModels) && (typeof maxCredits !== "number" || !Number.isSafeInteger(maxCredits) || maxCredits <= 0)) throw invalid("Supply maxCredits for this job.");
  const auth = {
    digest: await hash(bearer), operation, workspaceId,
    ...(entry?.write && { requestId: String(requestId), fingerprint: await hash(JSON.stringify(body)) }),
    ...(operation.startsWith("screening/") && typeof args.jobId === "string" && { screening: args.jobId as Id<"screeningJobs"> }),
    ...(operation.startsWith("reports/") && typeof args.key === "string" && { report: args.key }),
    ...(typeof maxCredits === "number" && { maximum: maxCredits }),
    readsModels, organize: screening && record(args.saveTo) && args.saveTo.kind !== "none",
    charge: entry?.policy === "activate" && args.expect !== 0 && args.otherCard !== true,
  };
  // Concurrent calls share one rate-limit bucket. Retry only a transaction
  // Convex refused before commit, never the action or the external payment.
  const access = await retryOnConflict(() => ctx.runMutation(internal.access.calls.authorize, auth));
  if ("replay" in access) {
    const replay = JSON.parse(access.replay);
    return access.failed ? response(replay.body, replay.status) : response({ result: replay });
  }
  const { userId, grant } = access;
  const call = "call" in access ? access.call : undefined;
  if (!entry) {
    const paginationOpts = { cursor: typeof args.cursor === "string" ? args.cursor : null, numItems: 20 };
    const result = await ctx.runQuery(internal.access.calls.workspaces, { grant, paginationOpts });
    return response({ result: { ...result, userId, name: access.name, permissions: access.permissions, monthlyCredits: access.monthlyCredits, used: access.used } });
  }
  const input = { ...args, userId, workspaceId };
  let reservation: { amount: number; reservedIn: string } | undefined;
  let result: unknown;
  // A delegated organize grant covers edits to shared collections. The built-in
  // chat asks first because it has no such grant.
  const organized = entry.write && entry.needs.includes("organize") ? { approved: true } : {};
  try {
    if (extraction && call) {
      const amount: number = await ctx.runQuery(makeFunctionReference<"query">("extraction/start:figure"), input);
      if (!Number.isFinite(amount) || amount <= 0) throw invalid("Check the papers and questions.");
      reservation = { amount, reservedIn: await ctx.runMutation(internal.access.calls.reserve, { call, amount }) };
    }
    switch (entry.method) {
      case "action":
        result = await ctx.runAction(makeFunctionReference<"action">(entry.target), { ...input, ...organized, ...(reservation && { accessCall: call, approvedCredits: reservation.amount, approved: true }) });
        break;
      case "mutation":
        result = await ctx.runMutation(makeFunctionReference<"mutation">(entry.target), { ...input, ...organized, ...((screening || resume) && { accessCall: call }) });
        break;
      case "query":
        result = await ctx.runQuery(makeFunctionReference<"query">(entry.target), input);
    }
  } catch (error) {
    if (call) {
      if (reservation) await ctx.runMutation(internal.access.calls.reserve, { call, amount: -reservation.amount, reservedIn: reservation.reservedIn });
      const reply = failure(error);
      await ctx.runMutation(internal.access.calls.complete, { call, failed: true, result: JSON.stringify(reply) });
      return response(reply.body, reply.status);
    }
    throw error;
  }
  if (call) await ctx.runMutation(internal.access.calls.complete, { call, result: JSON.stringify(result ?? null) });
  return response({ result });
});
