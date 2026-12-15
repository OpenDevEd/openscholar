"use node";

import { digestOpaqueToken } from "../lib/opaqueTokenDigest";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { action } from "../lib/functions";
import { refuseApps } from "../lib/auth";
import { generateOpaqueToken } from "../lib/opaqueToken";
import { keyRequest } from "./grants";

export const issue = action({
  args: { request: keyRequest }, returns: v.string(),
  handler: async (ctx, { request }): Promise<string> => {
    await refuseApps(ctx);
    const token = generateOpaqueToken("os_key_");
    await ctx.runMutation(internal.access.grants.putKey, {
      request, prefix: token.slice(0, 14), digest: await digestOpaqueToken(token),
    });
    return token;
  },
});
