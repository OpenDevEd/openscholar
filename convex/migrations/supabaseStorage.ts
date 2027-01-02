import { v } from "convex/values";
import { internalMutation } from "../lib/functions";
import { MAX_ROLLOUT_COMMUNITIES } from "../lib/listCaps";

/** Where a community's Supabase key was kept among its credentials. */
const SUPABASE_KEY = "/services/storage/serviceRoleKey";

/**
 * Forgets each community's Supabase address and key: its files are in R2. It forgets the release each ran before, too,
 * which refuses a configuration without them, so nobody can put it back. Run it once every community has the release
 * that reads R2 alone. `dryRun` counts and changes nothing. Nothing reads what it removes, so it can run while
 * communities are updated, and again. To undo it, copy just these fields and credentials back from the export taken
 * before it ran, never the whole tables: they change every day.
 *
 *   npx convex run migrations/supabaseStorage:run '{"dryRun": true}'
 *   npx convex run migrations/supabaseStorage:run '{"dryRun": false}'
 */
export const run = internalMutation({
  args: { dryRun: v.boolean() },
  returns: v.object({ bindings: v.number(), credentials: v.number() }),
  handler: async (ctx, { dryRun }) => {
    const all = await ctx.db.query("evidenceLibraryRuntimeBindings").take(MAX_ROLLOUT_COMMUNITIES + 1);
    if (all.length > MAX_ROLLOUT_COMMUNITIES) throw new Error(`There are more than ${MAX_ROLLOUT_COMMUNITIES} communities, too many to read here`);
    const bindings = all.filter((binding) => "storageUrl" in binding || "storageCredentialId" in binding);
    const credentials = (
      await Promise.all(
        all.map(({ libraryId }) =>
          ctx.db
            .query("evidenceLibraryCredentials")
            .withIndex("by_libraryId_and_credentialKey", (query) => query.eq("libraryId", libraryId).eq("credentialKey", SUPABASE_KEY))
            .unique(),
        ),
      )
    ).filter((credential) => credential !== null);
    if (!dryRun) {
      for (const { _id } of bindings) await ctx.db.patch("evidenceLibraryRuntimeBindings", _id, { storageUrl: undefined, storageCredentialId: undefined, previousRuntime: undefined });
      for (const { _id } of credentials) await ctx.db.delete("evidenceLibraryCredentials", _id);
    }
    return { bindings: bindings.length, credentials: credentials.length };
  },
});
