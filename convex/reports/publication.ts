// The Zenodo and Crossref accounts Openscholar Reports registers with, read and saved for ./publicationActions.ts,
// which verifies them first.
import { withAccounts } from "../../lib/reports/identifiers";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../lib/functions";
import { requireAdminAs } from "../admins/access";
import { actingArg } from "../lib/userActions";
import { createError } from "../lib/errors";
import { keptCustomValidator, publicationSettingsValidator } from "../evidenceLibraries/publicationValidators";
import { editing, reportSettings, settled } from "./settings";
import { scopeValidator } from "./validators";

export const CHANGED = "Publishing settings changed. Reload and try again.";

/** What the accounts are now, the series' or a workspace's own, for an admin about to change them. */
export const prepare = internalQuery({
  args: { workspace: scopeValidator, ...actingArg },
  returns: v.object({ settings: publicationSettingsValidator, encryptedCredentials: v.union(v.string(), v.null()), customAccounts: v.union(keptCustomValidator, v.null()), encryptedCustomCredentials: v.union(v.string(), v.null()), savedAt: v.union(v.number(), v.null()), /** These accounts as the reports signed under them keep them, once one has been. */ signedUnder: v.union(v.null(), v.object({ id: v.id("reportAccounts"), publication: publicationSettingsValidator, encryptedCredentials: v.union(v.string(), v.null()), zenodoOwner: v.optional(v.string()) })) }),
  handler: async (ctx, { workspace, actingAs }) => {
    await requireAdminAs(ctx, actingAs);
    const { registration } = await reportSettings(ctx, workspace);
    return {
      settings: registration.publication,
      encryptedCredentials: registration.encryptedCredentials ?? null,
      customAccounts: registration.customAccounts ?? null,
      encryptedCustomCredentials: registration.encryptedCustomCredentials ?? null,
      savedAt: registration.savedAt ?? null,
      signedUnder: await (async () => {
        const kept = registration.accountsId && (await ctx.db.get("reportAccounts", registration.accountsId));
        return kept ? { id: kept._id, publication: kept.publication, encryptedCredentials: kept.encryptedCredentials ?? null, ...(kept.zenodoOwner && { zenodoOwner: kept.zenodoOwner }) } : null;
      })(),
    };
  },
});

export const saveVerified = internalMutation({
  args: { workspace: scopeValidator, settings: publicationSettingsValidator, encryptedCredentials: v.string(), customAccounts: keptCustomValidator, encryptedCustomCredentials: v.string(), expectedUpdatedAt: v.union(v.null(), v.number()), /** The Zenodo account the token is of, as Zenodo named it. */ zenodoOwner: v.optional(v.string()), /** The accounts row reports were signed under when this save was prepared; none when no report had been. */ expectedAccountsId: v.union(v.null(), v.id("reportAccounts")), /** What the reports already signed under these accounts keep of them (lib/reports/identifiers.ts `keptAccounts`); none when these are other accounts. */ signedUnder: v.optional(v.object({ publication: publicationSettingsValidator, encryptedCredentials: v.string(), zenodoOwner: v.optional(v.string()) })), ...actingArg },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, settings, encryptedCredentials, customAccounts, encryptedCustomCredentials, expectedUpdatedAt, expectedAccountsId, zenodoOwner, signedUnder, actingAs }) => {
    await requireAdminAs(ctx, actingAs);
    const before = await reportSettings(ctx, workspaceId);
    const kept = await editing(ctx, workspaceId, "registration");
    // Another admin saved while this one's accounts were being verified, or the first report was signed under the
    // accounts saved before: what that report keeps of them wasn't reckoned with.
    if ((kept.now.savedAt ?? null) !== expectedUpdatedAt || (kept.now.accountsId ?? null) !== expectedAccountsId) throw createError("CONFLICT", CHANGED);
    // The reports signed under these accounts keep them (`reportAccounts`). Other accounts are for the reports signed
    // from now on, the first of which makes their row (settings.ts `accountsFor`).
    const { accountsId } = kept.now;
    if (signedUnder && accountsId) await ctx.db.patch("reportAccounts", accountsId, signedUnder);
    await kept.save({ publication: settings, encryptedCredentials, customAccounts, encryptedCustomCredentials, savedAt: Date.now(), ...(zenodoOwner && { zenodoOwner }), ...(signedUnder && accountsId && { accountsId }) });
    // A service whose account was switched off here stops being used for reports at once (lib/reports/identifiers.ts):
    // where the identifiers are this scope's own to change. A workspace that follows the series' reads them through its accounts.
    if (!workspaceId || before.own.includes("identifiers")) {
      const identifiers = await editing(ctx, workspaceId, "identifiers");
      await identifiers.save(withAccounts(identifiers.now, settings));
    }
    await settled(ctx, workspaceId, before);
    return null;
  },
});
