// The organization a person last worked in, kept on their account for a browser that remembers nothing (proxy.ts).
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { setup } from "../reports/reports.test-support";

describe("the workspace a person last worked in", () => {
  it("is kept on their account, back to their own workspace too, and is forgotten once they leave the organization", async () => {
    const { t, author, stranger } = await setup();
    expect(await author.query(api.workspaces.lastUsed.get, {})).toBeNull();
    await author.mutation(api.workspaces.lastUsed.remember, { slug: "lab" });
    expect(await author.query(api.workspaces.lastUsed.get, {})).toBe("lab");
    await author.mutation(api.workspaces.lastUsed.remember, { slug: null });
    expect(await author.query(api.workspaces.lastUsed.get, {})).toBeNull();
    // Someone who isn't a member is never sent there, whatever their account says.
    await stranger.mutation(api.workspaces.lastUsed.remember, { slug: "lab" });
    expect(await stranger.query(api.workspaces.lastUsed.get, {})).toBeNull();
    // Nor is someone who left it.
    await author.mutation(api.workspaces.lastUsed.remember, { slug: "lab" });
    await t.run(async (ctx) => {
      const membership = await ctx.db.query("organizationMemberships").filter((q) => q.eq(q.field("clerkUserId"), "author")).first();
      await ctx.db.patch("organizationMemberships", membership!._id, { state: "revoked" });
    });
    expect(await author.query(api.workspaces.lastUsed.get, {})).toBeNull();
  });
});
