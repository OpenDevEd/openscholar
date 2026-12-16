"use node";

// Saves the Zenodo and Crossref accounts Openscholar Reports registers with, from the form a community's settings
// use, once both have accepted them. One rule of a community's is lifted: Crossref may be on without Zenodo,
// because Openscholar decides whether its reports are archived there.
import { ConvexError, v } from "convex/values";
import { action, internalAction, type ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { forConnections, type Acted } from "../lib/userActions";
import { SAVE_REPORT_ACCOUNTS } from "../admins/connectionListings";
import { internal } from "../_generated/api";
import { refuseApps } from "../lib/auth";
import { decrypt, encrypt } from "../lib/crypto";
import { createError } from "../lib/errors";
import { publicationRefusal, verifiedPublication } from "../evidenceLibraries/publicationCredentialVerification";
import { publicationSecretsValidator, publicationSettingsValidator, type PublicationSecrets, type PublicationSettings } from "../evidenceLibraries/publicationValidators";
import { keptAccounts } from "../../lib/reports/identifiers";
import { DEFAULT_NAMESPACE } from "../../lib/reports/settings";
import { CHANGED } from "./publication";

type Asked = { workspace?: Id<"workspaces">; settings: PublicationSettings; credentials: PublicationSecrets; expectedUpdatedAt: number | null };

/** Verifies the accounts with their registrars and saves them, for the admin signed in or the one a connection acts for. */
async function saveAccounts(ctx: ActionCtx, args: Asked, acting: Acted): Promise<null> {
  const scope = { ...(args.workspace && { workspace: args.workspace }) };
  const kept = await ctx.runQuery(internal.reports.publication.prepare, { ...scope, ...acting });
  if (kept.savedAt !== args.expectedUpdatedAt) throw createError("CONFLICT", CHANGED);
  const encryptionKey = process.env.ENCRYPTION_KEY;
  if (!encryptionKey) throw createError("API_KEY_ENCRYPTION_KEY_MISSING", "Credential storage is not configured.");
  try {
    const asked = structuredClone(args.settings);
    // Zenodo can archive under the Crossref DOI only while Crossref is on.
    if (asked.crossref.mode === "off") asked.zenodo.defaultIdentifierPolicy = "mint-zenodo";
    asked.crossref.suffixNamespace = asked.crossref.suffixNamespace.trim().toLowerCase();
    const previous: PublicationSecrets = kept.encryptedCredentials ? JSON.parse(decrypt(kept.encryptedCredentials, encryptionKey)) : {};
    const keptCustom = kept.encryptedCustomCredentials ? { ...(kept.customAccounts?.crossref && { crossref: kept.customAccounts.crossref }), ...(kept.customAccounts?.docidEmail && { docidEmail: kept.customAccounts.docidEmail }), credentials: JSON.parse(decrypt(kept.encryptedCustomCredentials, encryptionKey)) as PublicationSecrets } : undefined;
    const { settings, credentials, custom, zenodoOwner } = await verifiedPublication({ settings: asked, credentials: args.credentials }, { settings: kept.settings, credentials: previous, ...(keptCustom && { custom: keptCustom }) }, { namespace: DEFAULT_NAMESPACE });
    // What the reports already signed under the accounts saved before keep of them.
    const signedUnder = kept.signedUnder && keptAccounts({ publication: kept.signedUnder.publication, credentials: kept.signedUnder.encryptedCredentials ? JSON.parse(decrypt(kept.signedUnder.encryptedCredentials, encryptionKey)) : {}, zenodoOwner: kept.signedUnder.zenodoOwner }, { publication: settings, credentials, zenodoOwner });
    await ctx.runMutation(internal.reports.publication.saveVerified, {
      ...scope,
      ...acting,
      ...(zenodoOwner && { zenodoOwner }),
      expectedAccountsId: kept.signedUnder?.id ?? null,
      ...(signedUnder && { signedUnder: { publication: signedUnder.publication, encryptedCredentials: encrypt(JSON.stringify(signedUnder.credentials), encryptionKey), ...(signedUnder.zenodoOwner && { zenodoOwner: signedUnder.zenodoOwner }) } }),
      settings,
      encryptedCredentials: encrypt(JSON.stringify(credentials), encryptionKey),
      customAccounts: { crossref: custom.crossref ?? null, zenodoToken: !!custom.credentials.zenodoToken, crossrefLogin: !!custom.credentials.crossrefLoginId, ...(custom.docidEmail && { docidEmail: custom.docidEmail }), ...(custom.credentials.docidPassword && { docidPassword: true }) },
      encryptedCustomCredentials: encrypt(JSON.stringify(custom.credentials), encryptionKey),
      expectedUpdatedAt: args.expectedUpdatedAt,
    });
    return null;
  } catch (error) {
    if (error instanceof ConvexError) throw error;
    throw createError("VALIDATION_ERROR", publicationRefusal(error));
  }
}

export const save = action({
  args: { /** The workspace whose own accounts these are; without, the series'. */ workspace: v.optional(v.id("workspaces")), settings: publicationSettingsValidator, credentials: publicationSecretsValidator, expectedUpdatedAt: v.union(v.null(), v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await refuseApps(ctx);
    return await saveAccounts(ctx, args, {});
  },
});

/**
 * The same save for an admin's connection, which gives no secret: a token, login or password is typed on the page,
 * never to an agent, so the ones already kept are verified again with what it changed.
 */
export const saveForAccess = forConnections(
  SAVE_REPORT_ACCOUNTS.connection,
  internalAction({
    args: { ...SAVE_REPORT_ACCOUNTS.args, userId: v.id("users"), workspaceId: v.id("workspaces") },
    returns: v.null(),
    handler: async (ctx, { userId, workspaceId: _workspaceId, ...args }) => await saveAccounts(ctx, { ...args, credentials: {} }, { actingAs: userId }),
  }),
);
