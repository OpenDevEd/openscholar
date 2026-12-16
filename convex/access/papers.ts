/**
 * change_papers for a connection: one change made to every paper of a set, which is read on
 * the server in the set's own order, as the built-in assistant's change_papers reads it
 * (assistant/paperChanges.ts). Apart from ./bulk.ts, which the endpoint loads on every call:
 * reading a set loads the search.
 */
import { v } from "convex/values";
import { z } from "zod";
import { changeOf, changePapersSchema, papersOf } from "../assistant/paperChanges";
import { createError } from "../lib/errors";
import { internalAction } from "../lib/functions";
import { runBulk } from "./bulk";

export const change = internalAction({
  args: { call: v.id("accessCalls"), userId: v.id("users"), workspaceId: v.id("workspaces"), input: v.string(), requestId: v.string() },
  returns: v.any(),
  handler: async (ctx, { input, requestId, ...who }) => {
    const parsed = changePapersSchema().safeParse(JSON.parse(input));
    if (!parsed.success) throw createError("VALIDATION_ERROR", `The arguments don't fit: ${z.prettifyError(parsed.error).slice(0, 1_000)}`);
    const papers = await papersOf(ctx, who, parsed.data);
    if (!papers.length) throw createError("CONFLICT", "That set holds no papers, so nothing was changed.");
    const { path, items } = changeOf(parsed.data, papers);
    return { papers: papers.length, ...(await runBulk(ctx, who, path, items, requestId)) };
  },
});
