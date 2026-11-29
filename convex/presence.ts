/**
 * Who has an item open (#324, #657): a room per item, which the page or panel with it open keeps
 * the person in with a heartbeat. A chat's room is its ID; any other item's is its workspace and
 * its Activity key. A workspace's whole library, its page with no collection open, has a room too,
 * whose ID is the workspace's. So does a paper someone is reading in focus mode, by its workspace
 * and its key, wherever in the workspace they opened it: papers are public, so anyone in the
 * workspace may join or read it. Only people who can open an item join its room or read who's in
 * it, and a room names people only, never what they're looking at inside the item. Who is in a
 * chat's room is read through the list of chats (./assistant/threads.ts), which checks the reader
 * can open the chat. A report's page on Publish has one too, by the report's key, which tells a reading
 * that finished whether its uploader is still there (./reports/readingState.ts `mailIfAway`).
 */
import { Presence } from "@convex-dev/presence";
import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireFeature } from "./featureFlags/guard";
import { requireAuth } from "./lib/auth";
import { createError } from "./lib/errors";
import { internalMutation, mutation } from "./lib/functions";
import { personName } from "./lib/people";
import { workspaceMutation, workspaceQuery } from "./lib/userActions";
import { itemIn } from "./activity/queries";
import { itemKey, itemKindValidator, type ItemKind } from "./activity/validators";
import { requireThread } from "./assistant/access";
import { PRESENCE_HEARTBEAT_MS } from "../lib/assistant/presence";
import { parsePaperKey } from "../lib/papers/paper-ref";

const presence = new Presence<string, Id<"users">>(components.presence);

/** What a room is for: an item, a workspace's whole library, a paper by its key (lib/papers/paper-ref.ts), or a report being published, by its key. */
type Place = ItemKind | "library" | "paper" | "report";
const placeValidator = v.union(itemKindValidator, v.literal("library"), v.literal("paper"), v.literal("report"));

/** An item's room: its workspace and its key, apart from chats' rooms, which are their IDs. */
const roomOf = (workspaceId: Id<"workspaces">, kind: Place, id: string) =>
  kind === "library" ? `${workspaceId}|library` : kind === "paper" || kind === "report" ? `${workspaceId}|${kind}:${id}` : `${workspaceId}|${itemKey(kind, id)}`;

/** Whether the place is the workspace's: a library is the workspace's own, by its ID, and every paper is any workspace's. */
const placeIn = async (ctx: QueryCtx, workspaceId: Id<"workspaces">, kind: Place, id: string) =>
  kind === "library" ? id === workspaceId
  : kind === "paper" ? parsePaperKey(id) !== null
  : kind === "report" ? (await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", id)).unique())?.workspaceId === workspaceId
  : await itemIn(ctx, workspaceId, kind, id);

/** The most of an item's room one read names; its row shows a few and the tooltip the rest. */
const HERE_READ = 8;

const itemArgs = { kind: placeValidator, id: v.string() };

/** Whether the person can open an item of this kind at all: extractions sit behind their feature, as their pages do. */
async function opens(ctx: QueryCtx, userId: Id<"users">, kind: Place) {
  if (kind !== "extraction") return true;
  try {
    await requireFeature(ctx, "extraction.enabled", userId);
    return true;
  } catch {
    return false;
  }
}

/** Puts the person in an item's room, or keeps them there. Returns what `leave` takes. */
export const heartbeat = workspaceMutation({
  args: { ...itemArgs, sessionId: v.string() },
  returns: v.string(),
  handler: async (ctx, { userId, workspaceId }, { kind, id, sessionId }) => {
    if (!(await opens(ctx, userId, kind)) || !(await placeIn(ctx, workspaceId, kind, id))) throw createError("NOT_FOUND", "That item isn't in this workspace.");
    if (kind === "report") await sawReading(ctx, id, userId);
    return (await presence.heartbeat(ctx, roomOf(workspaceId, kind, id), userId, sessionId, PRESENCE_HEARTBEAT_MS)).sessionToken;
  },
});

/** Puts the session's own user in a chat's room, or keeps them there. Returns what `leave` takes. */
export const chatHeartbeat = mutation({
  args: { threadId: v.id("assistantThreads"), sessionId: v.string() },
  returns: v.string(),
  handler: async (ctx, { threadId, sessionId }) => {
    const userId = (await requireAuth(ctx))._id;
    await requireFeature(ctx, "assistant.enabled", userId);
    await requireThread(ctx, userId, threadId);
    return (await presence.heartbeat(ctx, threadId, userId, sessionId, PRESENCE_HEARTBEAT_MS)).sessionToken;
  },
});

/** Leaves a room at once, when the page or panel closes the item. The token only ever ends the session it was handed out for. */
export const leave = mutation({
  args: { sessionToken: v.string() },
  returns: v.null(),
  handler: async (ctx, { sessionToken }) => await presence.disconnect(ctx, sessionToken),
});

/**
 * The others who have an item open now, first few first, as one page of at most HERE_READ: a room
 * lists people in the order they came, with no cursor to read on from. None for an item the person
 * can't open.
 */
export const here = workspaceQuery({
  args: { ...itemArgs, paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({ userId: v.id("users"), name: v.string(), imageUrl: v.optional(v.string()) })),
  handler: async (ctx, { userId, workspaceId }, { kind, id, paginationOpts }) => {
    const none = { page: [], isDone: true, continueCursor: "" };
    if (!(await opens(ctx, userId, kind)) || !(await placeIn(ctx, workspaceId, kind, id))) return none;
    const wanted = Math.min(paginationOpts.numItems, HERE_READ);
    const people = await presence.listRoom(ctx, roomOf(workspaceId, kind, id), true, wanted + 1);
    const others = people.filter((person) => person.userId !== userId);
    const users = await Promise.all(others.slice(0, wanted).map((person) => ctx.db.get("users", person.userId)));
    const page = users.flatMap((user) => (user ? [{ userId: user._id, name: personName(user) || user.email, ...(user.avatarUrl ? { imageUrl: user.avatarUrl } : {}) }] : []));
    return { page, isDone: others.length <= wanted, continueCursor: "" };
  },
});

/** People one run of `forgetChatRoom` takes out of a deleted chat's room. */
const FORGET_BATCH = 50;

/**
 * Empties a deleted chat's room, a batch of people at a time, then drops the room. It runs on its
 * own, after the chat is gone, so a crowded room can't hold the deletion back.
 */
export const forgetChatRoom = internalMutation({
  args: { threadId: v.id("assistantThreads") },
  returns: v.null(),
  handler: async (ctx, { threadId }) => {
    const people = await presence.listRoom(ctx, threadId, false, FORGET_BATCH);
    for (const person of people) await presence.removeRoomUser(ctx, threadId, person.userId);
    if (people.length === FORGET_BATCH) await ctx.scheduler.runAfter(0, internal.presence.forgetChatRoom, { threadId });
    else await presence.removeRoom(ctx, threadId);
    return null;
  },
});

/** The first `limit` people who have a chat open now. */
export async function chatViewers(ctx: QueryCtx, threadId: Id<"assistantThreads">, limit: number): Promise<Id<"users">[]> {
  return (await presence.listRoom(ctx, threadId, true, limit)).map((viewer) => viewer.userId);
}

/**
 * A report's page beating for whoever uploaded its PDF once its reading has finished shows them its details: they
 * aren't emailed that the details are ready (./reports/readingState.ts `mailIfAway`). The page beats again at once
 * when the reading finishes.
 */
async function sawReading(ctx: MutationCtx, key: string, userId: Id<"users">) {
  const report = await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique();
  const pdf = report?.pdf;
  if (report && pdf?.by === userId && pdf.pages !== undefined && !pdf.seen) await ctx.db.patch("reports", report._id, { pdf: { ...pdf, seen: true } });
}

/** Whether the person has a report's page on Publish open now, in any tab. */
export async function onReport(ctx: QueryCtx, workspaceId: Id<"workspaces">, key: string, userId: Id<"users">): Promise<boolean> {
  return (await presence.listUser(ctx, userId, true, 100)).some((room) => room.roomId === roomOf(workspaceId, "report", key));
}
