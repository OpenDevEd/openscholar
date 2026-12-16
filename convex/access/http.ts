import { digestOpaqueToken as hash } from "../lib/opaqueTokenDigest";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { MANY_MAX, administers, bulkable, injected, isCall, mayHold, noAction, operations, retryKeys, standingYes, toldCall, uploadNeeds, withheld } from "../../lib/access-operations";
import { offered, permissionIds } from "../../lib/agent-access";
import { agentBrief } from "../../lib/agent-brief";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { httpAction, type ActionCtx } from "../lib/functions";
import { createError } from "../lib/errors";
import { retryOnConflict } from "../lib/retryOnConflict";
import { runBulk, undoBulk } from "./bulk";
import { interval, lifetime, settingsUrl } from "./grants";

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
  const link = new URL(settingsUrl());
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

/** Communities, profiles and workspaces one call's arguments may name, which a limited connection's are each checked. */
const NAMED_MAX = 200;
/** Workspaces a brief lists; a connection that reaches more reads the rest with `workspaces`. */
const BRIEF_WORKSPACES = 50;

const strings = (value: unknown) => (typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
/**
 * What a call names that an action checks against the person and not against the workspace it runs in (./calls.ts
 * `homeOf`), wherever in its arguments: a community is named at the top, and inside a screening's source or an
 * extraction's papers too. A move names the community it moves as `id` beside `kind`, and acts from the community's
 * own workspace (workspaces/move.ts `movingFrom`).
 */
const HOME_KEYS = new Set(["libraryId", "libraryIds", "invitationId", "applicationId", "handoffId", "profileId", "organizationId"]);
function namedIn(args: unknown) {
  const found: string[] = [];
  const left = [args];
  while (left.length) {
    const value = left.pop();
    if (Array.isArray(value)) for (const item of value) left.push(item);
    else if (record(value)) for (const [key, inner] of Object.entries(value)) {
      if (HOME_KEYS.has(key) || (key === "id" && value.kind === "community")) found.push(...strings(inner));
      else left.push(inner);
    }
  }
  return found;
}
/** A page request as an action takes it: only where to start and how many. Convex's own fields of it aren't a caller's to set. */
const paged = (args: Record<string, unknown>) =>
  record(args.paginationOpts) ? { ...args, paginationOpts: { numItems: args.paginationOpts.numItems, cursor: typeof args.paginationOpts.cursor === "string" ? args.paginationOpts.cursor : null } } : args;
/**
 * An action's answer with its `undo` as a call to send: the operation and its args, as a bulk change's is. An action
 * names what reverses it by path (lib/assistant/steps.ts `undoOf`). One a connection can't run by name is left out.
 */
function withUndo(result: unknown) {
  if (!record(result) || !record(result.undo) || typeof result.undo.path !== "string") return result;
  const { undo, ...rest } = result;
  const { path, args } = undo as { path: string; args?: unknown };
  return operations.has(path) ? { ...rest, undo: { operation: path, args: args ?? {} } } : rest;
}
/** What Convex says of arguments that don't fit, without its advice to the function's author or the dump of what was sent. */
const misfit = (error: unknown) => {
  const text = String(error instanceof Error ? error.message : error);
  const at = text.indexOf("ArgumentValidationError: ");
  if (at < 0) return undefined;
  const lines = text.slice(at + "ArgumentValidationError: ".length).split("\n");
  const path = lines.find((line) => line.startsWith("Path: "));
  return (lines[0].replace(/\s*Consider wrapping.*$/, "") + (path ? " " + path : "")).slice(0, 400);
};

export const call = endpoint(async (ctx, body, request) => {
  const bearer = request.headers.get("Authorization")?.match(/^Bearer (os_(?:key|agent)_[a-zA-Z0-9_-]+)$/i)?.[1];
  if (!bearer) return response({ error: "unauthorized" }, 401);
  const { operation, requestId, maxCredits, args = {} } = body;
  if (typeof operation !== "string" || !record(args)) throw invalid("Supply the action's name as operation and its arguments as args.");
  const own = isCall(operation) ? operation : undefined;
  const digest = await hash(bearer);
  // Site administration exists only for an admin. To anyone else's call an action of it, named by itself or inside
  // run_many, is a name no action has: it is answered where such a name is, in the same words.
  const about = own === "run_many" && typeof args.name === "string" ? args.name : operation;
  const hidden = administers(operations.get(about)) && !(await ctx.runQuery(internal.access.calls.admin, { digest }));
  const entry = own || hidden ? undefined : operations.get(operation);
  if (!own && !entry) throw invalid(withheld[operation] ? `${operation} isn't run through a connection. ${withheld[operation]}` : noAction(operation));
  const each = own === "run_many" && Array.isArray(args.each) ? args.each.filter(record) : [];
  if (own === "run_many") {
    if (typeof args.name !== "string" || !Array.isArray(args.each) || !args.each.length || each.length !== args.each.length) throw invalid('run_many takes "name", an action\'s name, and "each", one set of arguments for each change.');
    if (each.length > MANY_MAX) throw invalid(`run_many makes up to ${MANY_MAX.toLocaleString("en")} changes in one call.`);
    if (hidden || !bulkable(args.name)) throw invalid(!hidden && operations.has(args.name) ? "run_many runs an action that makes one change and spends nothing. Run this one by its own name, once for each. To save, collect, rate or remove many papers, use change_papers." : noAction(args.name));
  }
  const given = own === "run_many" ? each : [args];
  const set = given.flatMap((one) => Object.keys(one)).find((key) => injected.has(key));
  if (set) throw invalid(`${set} isn't an argument a call sets.`);
  const bulk = own === "run_many" || own === "change_papers";
  const changes = entry?.write || bulk;
  if (changes && (typeof requestId !== "string" || !/^[\w.-]{1,128}$/.test(requestId))) throw invalid("This changes something, so it takes a requestId: an ID of your own, up to 128 letters, digits, dots, hyphens or underscores. The same ID sent again returns the first answer.");
  if (own !== "workspaces" && own !== "brief" && own !== "find" && typeof body.workspaceId !== "string") throw invalid("Name the workspace this runs in: workspaceId, at the top level, as brief lists them.");
  const workspaceId = body.workspaceId as Id<"workspaces">;
  const screening = entry?.policy === "modelReview";
  const readsModels = screening && Array.isArray(args.models) && args.models.length > 0;
  const resume = entry?.policy === "resume";
  const spends = entry?.policy === "spend";
  // A change to a running screening spends only where it has models, and PDFs added to one only where a model reads them: the action says so when it lacks a ceiling (screening/access.ts `payer`, screening/files.ts `add`).
  const readings = mayHold(entry?.policy);
  if ((spends || resume || readsModels || (readings && maxCredits !== undefined)) && (typeof maxCredits !== "number" || !Number.isSafeInteger(maxCredits) || maxCredits <= 0)) throw invalid("This spends credits, so it takes maxCredits at the top level: a positive whole number, the most it may hold.");
  if (entry?.policy === "upload" && (typeof args.purpose !== "string" || !uploadNeeds.has(args.purpose))) throw invalid(`purpose says what the file is: one of ${[...uploadNeeds.keys()].join(", ")}.`);
  const named = [...new Set(namedIn(given))];
  const destinations = [...new Set(given.flatMap((one) => strings(one.to)))];
  if (named.length > NAMED_MAX || destinations.length > NAMED_MAX) throw invalid(`One call names up to ${NAMED_MAX} communities, invitations, applications, profiles or workspaces. Make the rest in further calls.`);
  const helper = request.headers.get("User-Agent")?.match(/^Openscholar-Agent\/([\w.-]{1,32})/)?.[1];
  const auth = {
    digest, operation, workspaceId,
    ...(changes && { requestId: String(requestId), fingerprint: await hash(JSON.stringify(body)) }),
    ...(operation.startsWith("screening/") && typeof args.jobId === "string" && { screening: args.jobId as Id<"screeningJobs"> }),
    ...(operation.startsWith("reports/") && typeof args.key === "string" && { report: args.key }),
    ...(typeof maxCredits === "number" && { maximum: maxCredits }),
    readsModels: readsModels || (readings && maxCredits !== undefined), organize: (screening && record(args.saveTo) && args.saveTo.kind !== "none") || (entry?.policy === "readings" && record(args.change) && (args.change.prune === true || (record(args.change.saveTo) && args.change.saveTo.kind !== "none"))),
    ...(entry?.policy === "upload" && { sends: String(args.purpose) }),
    charge: (entry?.policy === "activate" && args.expect !== 0 && args.otherCard !== true) || (entry?.policy === "seats" && args.addSeat === true),
    ...(own === "run_many" && { of: String(args.name) }),
    ...(own === "undo" && { change: typeof args.change === "string" ? args.change : "" }),
    ...(named.length && { named }), ...(destinations.length && { destinations }), ...(helper && { helper }),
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
  const workspaces = (numItems: number) => ctx.runQuery(internal.access.calls.workspaces, { grant, paginationOpts: { cursor: typeof args.cursor === "string" ? args.cursor : null, numItems } });
  if (own === "workspaces") return response({ result: { ...(await workspaces(20)), userId, name: access.name, permissions: access.permissions, monthlyCredits: access.monthlyCredits, used: access.used } });
  if (own === "brief") {
    const reached = await workspaces(BRIEF_WORKSPACES);
    return response({
      result: {
        brief: agentBrief({ person: access.person, name: access.name, held: access.permissions, monthlyCredits: access.monthlyCredits, used: access.used, settings: settingsUrl(), ...(access.admin && !access.permissions.includes("admin") && { adminAt: settingsUrl({ connection: grant, allow: "admin" }) }), limited: access.limited === true, organizations: reached.page.flatMap((workspace) => (workspace.kind === "organization" && workspace.slug ? [{ name: workspace.name, slug: workspace.slug }] : [])) }),
        workspaces: reached.page,
        ...(reached.isDone ? {} : { moreWorkspaces: { operation: "workspaces", args: { cursor: reached.continueCursor } } }),
        connection: { name: access.name, permissions: access.permissions, monthlyCredits: access.monthlyCredits, used: access.used, ...(access.expires ? { expires: new Date(access.expires).toISOString() } : {}) },
      },
    });
  }
  if (own === "find") {
    const names = strings(args.names);
    return response({ result: await ctx.runQuery(internal.access.catalogue.find, { permissions: access.permissions, ...(access.admin && { admin: true }), ...(typeof args.keywords === "string" ? { keywords: args.keywords } : {}), ...(names.length ? { names } : {}), ...(args.missing === true ? { missing: true } : {}) }) });
  }
  if (own === "undo") return response({ result: await undoBulk(ctx, { call: access.undoes!, userId, workspaceId }) });
  let result: unknown;
  try {
    if (bulk) {
      const who = { call: call!, userId, workspaceId };
      result = own === "run_many" ? await runBulk(ctx, who, String(args.name), each, String(requestId)) : await ctx.runAction(internal.access.papers.change, { ...who, input: JSON.stringify(args), requestId: String(requestId) });
    } else if (entry) {
      const retryKey = retryKeys.get(operation);
      const input = { ...paged(args), ...(retryKey ? { [retryKey]: String(requestId) } : {}), userId, workspaceId };
      // What it holds is what the action estimates now, never more than the call allows. The hold is counted against
      // the connection where it is taken (billing/charge.ts `hold`), and what it doesn't spend is given back there.
      let held: { accessCall: Id<"accessCalls">; approvedCredits: number } | undefined;
      if (spends) {
        const estimate: number = await ctx.runQuery(internal.access.catalogue.estimate, { userId, workspaceId, path: operation, input: JSON.stringify(args) });
        if (estimate > Number(maxCredits)) throw createError("CONFLICT", `This holds up to ${estimate.toLocaleString("en")} credits, more than the maxCredits of ${Number(maxCredits).toLocaleString("en")} it was given.`);
        held = { accessCall: call!, approvedCredits: estimate };
      }
      switch (entry.method) {
        case "action":
          // A connection's permission is the person's standing yes: an action the built-in assistant would stop to ask about runs.
          result = await ctx.runAction(makeFunctionReference<"action">(entry.target), { ...input, ...(entry.twin && standingYes(operation)), ...held, ...(readings && { accessCall: call }) });
          break;
        case "mutation":
          result = await ctx.runMutation(makeFunctionReference<"mutation">(entry.target), { ...input, ...(entry.twin && standingYes(operation)), ...held, ...((screening || resume || readings || toldCall.has(operation)) && { accessCall: call }) });
          break;
        case "query":
          result = await ctx.runQuery(makeFunctionReference<"query">(entry.target), input);
      }
    }
  } catch (error) {
    const reply = failure(error);
    // Arguments that didn't fit come back with what the action takes.
    if (entry && record(reply.body) && reply.body.error === "invalid_arguments") {
      const action = await ctx.runQuery(internal.access.catalogue.describe, { permissions: access.permissions, ...(access.admin && { admin: true }), name: operation }).catch(() => null);
      Object.assign(reply.body, { message: misfit(error) ?? "The arguments don't fit this action.", ...(action && { action }) });
    } else if (own === "change_papers" && record(reply.body) && reply.body.error === "VALIDATION_ERROR") {
      const action = await ctx.runQuery(internal.access.catalogue.describe, { permissions: access.permissions, name: own }).catch(() => null);
      if (action) Object.assign(reply.body, { action });
    }
    if (call && changes) await ctx.runMutation(internal.access.calls.complete, { call, failed: true, result: JSON.stringify(reply) });
    return response(reply.body, reply.status);
  }
  result = withUndo(result);
  if (call && changes) await ctx.runMutation(internal.access.calls.complete, { call, result: JSON.stringify(result ?? null) });
  return response({ result });
});

/**
 * What a connection can run, for anyone to read before they have one: the same catalogue find
 * answers from, as a connection holding every permission would see it. No arguments lists
 * every action in a line; `keywords` or `names` return whole definitions.
 */
export const actions = httpAction(async (ctx, request) => {
  try {
    const source = await clientKey(request);
    await retryOnConflict(() => ctx.runMutation(internal.access.calls.browse, { source }));
    const asked = new URL(request.url).searchParams;
    const names = asked.get("names")?.split(",").filter(Boolean);
    const keywords = asked.get("keywords");
    // As a connection holding every permission anyone is offered would see it: site administration is no part of it.
    const result = await ctx.runQuery(internal.access.catalogue.find, { permissions: offered(permissionIds, false), ...(keywords ? { keywords } : {}), ...(names?.length ? { names } : {}) });
    return Response.json(result, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (error) {
    const reply = failure(error);
    return response(reply.body, reply.status);
  }
});
