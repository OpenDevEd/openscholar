/**
 * Sharing a community with an organization (#1091): every active member of it, its admins included, has
 * the role it was given, and loses it on leaving the organization or once its owners take it away. An
 * owner shares it straight away with an organization they're an admin of; any other's admin is invited by
 * email (./invitations.ts) and picks which of their organizations gets it on accepting.
 */
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { query, type MutationCtx, type QueryCtx } from "../lib/functions";
import { sessionMutation, sessionQuery } from "../lib/userActions";
import { createError } from "../lib/errors";
import { getCurrentUser } from "../lib/auth";
import { paginationResultValidator } from "convex/server";
import { refuseApps } from "../lib/auth";
import { MAX_ORGANIZATION_GRANTS_PER_LIBRARY } from "../lib/queryBounds";
import { readMemberOrganizations } from "../organizationFeatures";
import { libraryOwner, organizationGrantsOf, readActiveOrganizationMembership, requireEvidenceLibraryAccess } from "./access";

const roleValidator = v.union(v.literal("editor"), v.literal("creator"));
const grantArgs = { libraryId: v.id("evidenceLibraries"), organizationId: v.id("organizations"), role: roleValidator };
const removeArgs = { libraryId: v.id("evidenceLibraries"), organizationId: v.id("organizations") };

const grantOf = (ctx: Pick<MutationCtx, "db">, libraryId: Id<"evidenceLibraries">, organizationId: Id<"organizations">) =>
  ctx.db.query("libraryOrganizationGrants").withIndex("by_library_and_organization", (q) => q.eq("libraryId", libraryId).eq("organizationId", organizationId)).unique();

/**
 * Gives an organization its role in a community: `by` is an admin of it, who shares it from the community or accepts
 * an invitation for it. One it has already stays as its owners last set it. Its own organization owns it already.
 */
export async function giveOrganization(ctx: MutationCtx, library: Doc<"evidenceLibraries">, organizationId: Id<"organizations">, role: "editor" | "creator", by: Doc<"users">) {
  const organization = await ctx.db.get("organizations", organizationId);
  if (organization?.state !== "active" || (await readActiveOrganizationMembership(ctx, organizationId, by.clerkId))?.role !== "org:admin") {
    throw createError("FORBIDDEN", "Only an organization's admins can take a community for it.");
  }
  if ((await libraryOwner(ctx, library))?.organization?._id === organizationId) throw createError("CONFLICT", `${organization.name} owns this community already.`);
  // An older invitation accepted after its owners changed the role doesn't change it back.
  if (await grantOf(ctx, library._id, organizationId)) return;
  if ((await organizationGrantsOf(ctx, library._id)).length >= MAX_ORGANIZATION_GRANTS_PER_LIBRARY) {
    throw createError("VALIDATION_ERROR", `A community can be shared with up to ${MAX_ORGANIZATION_GRANTS_PER_LIBRARY} organizations. Remove one to add another.`);
  }
  await ctx.db.insert("libraryOrganizationGrants", { libraryId: library._id, organizationId, role, grantedBy: by._id, grantedAt: Date.now() });
}

/** Shares a community with an organization its owner is an admin of. */
export const { browser: grant, delegated: grantForAccess } = sessionMutation({
  connection: {
    path: "evidenceLibraries/organizationGrants:grant",
    description:
      "Shares an Evidence Community with a whole organization, for an owner of the community who is an admin of that organization: every active member of it, its admins included, gets `role` on the community and loses it on leaving the organization: editor (reviews and publishes its records and manages its content) or creator (adds and edits records and sends them for review). Neither changes its settings or its team, which are its owners'. " +
      `evidenceLibraries/organizationGrants:grantable lists the organizations it can be shared with this way. A community is shared with up to ${MAX_ORGANIZATION_GRANTS_PER_LIBRARY}. ` +
      "An organization the person isn't an admin of is invited instead, by an email to one of its admins, with evidenceLibraries/invitationActions:inviteOrganization. It answers with nothing: evidenceLibraries/assistant:team shows the organizations a community is shared with.",
    outsideEffect: true,
  },
  args: grantArgs,
  returns: v.null(),
  handler: async (ctx, { libraryId, organizationId, role }) => {
    await refuseApps(ctx);
    const access = await requireEvidenceLibraryAccess(ctx, libraryId, "manage");
    const user = await getCurrentUser(ctx);
    if (!user) throw createError("UNAUTHENTICATED", "Sign in to share this community");
    if (await grantOf(ctx, libraryId, organizationId)) throw createError("CONFLICT", "This organization has access already.");
    await giveOrganization(ctx, access.library, organizationId, role, user);
    return null;
  },
});

/** Changes the role a community gives an organization it's shared with. */
export const { browser: changeRole, delegated: changeRoleForAccess } = sessionMutation({
  connection: {
    path: "evidenceLibraries/organizationGrants:changeRole",
    description: "Changes the role an Evidence Community gives the members of an organization it is shared with, to editor or creator, for an owner of the community. evidenceLibraries/assistant:team lists those organizations.",
    outsideEffect: true,
  },
  args: grantArgs,
  returns: v.null(),
  handler: async (ctx, { libraryId, organizationId, role }) => {
    await refuseApps(ctx);
    await requireEvidenceLibraryAccess(ctx, libraryId, "manage");
    const existing = await grantOf(ctx, libraryId, organizationId);
    if (!existing) throw createError("NOT_FOUND", "This organization has no access.");
    await ctx.db.patch("libraryOrganizationGrants", existing._id, { role });
    return null;
  },
});

/** Stops sharing a community with an organization: its members keep only what they were given themselves. */
export const { browser: remove, delegated: removeForAccess } = sessionMutation({
  connection: {
    path: "evidenceLibraries/organizationGrants:remove",
    description: "Stops sharing an Evidence Community with an organization, for an owner of the community: its members keep only the role each was given themselves, if any. evidenceLibraries/assistant:team lists the organizations it is shared with.",
    outsideEffect: true,
  },
  args: removeArgs,
  returns: v.null(),
  handler: async (ctx, { libraryId, organizationId }) => {
    await refuseApps(ctx);
    await requireEvidenceLibraryAccess(ctx, libraryId, "manage");
    const existing = await grantOf(ctx, libraryId, organizationId);
    if (existing) await ctx.db.delete("libraryOrganizationGrants", existing._id);
    return null;
  },
});

/** The organizations the signed-in person is an admin of, which an invitation for an organization is accepted for. */
export const adminOf = query({
  args: {},
  // One page: a person is in at most MAX_ORGANIZATIONS_PER_PERSON organizations, which reading them enforces.
  returns: paginationResultValidator(v.object({ organizationId: v.id("organizations"), workspaceId: v.union(v.id("workspaces"), v.null()), name: v.string(), imageUrl: v.union(v.string(), v.null()), colour: v.union(v.string(), v.null()) })),
  handler: async (ctx) => {
    const theirs = (await readMemberOrganizations(ctx)).filter(({ membership }) => membership.role === "org:admin");
    return { page: (await Promise.all(theirs.map(({ organization }) => organizationRow(ctx, organization)))).sort((a, b) => a.name.localeCompare(b.name)), isDone: true, continueCursor: "" };
  },
});

/** An organization as a picker draws it, with the workspace the switcher knows it by. */
const organizationRow = async (ctx: QueryCtx, organization: Doc<"organizations">) => ({
  organizationId: organization._id,
  workspaceId: (await ctx.db.query("workspaces").withIndex("by_organizationId", (q) => q.eq("organizationId", organization._id)).unique())?._id ?? null,
  name: organization.name, imageUrl: organization.imageUrl ?? null, colour: organization.colour ?? null,
});

/** The organizations the signed-in owner can share the community with straight away: those they're an admin of that don't own it or have it. */
export const { browser: grantable, delegated: grantableForAccess } = sessionQuery({
  connection: {
    path: "evidenceLibraries/organizationGrants:grantable",
    description: "Lists the organizations an Evidence Community's owner can share it with straight away, with evidenceLibraries/organizationGrants:grant: the ones they're an admin of that neither own it nor have it already. Each by its `organizationId` and name.",
  },
  args: { libraryId: v.id("evidenceLibraries") },
  // One page: a person is in at most MAX_ORGANIZATIONS_PER_PERSON organizations, which reading them enforces.
  returns: paginationResultValidator(v.object({ organizationId: v.id("organizations"), workspaceId: v.union(v.id("workspaces"), v.null()), name: v.string(), imageUrl: v.union(v.string(), v.null()), colour: v.union(v.string(), v.null()) })),
  handler: async (ctx, { libraryId }) => {
    const access = await requireEvidenceLibraryAccess(ctx, libraryId, "manage");
    const granted = new Set((await organizationGrantsOf(ctx, libraryId)).map((row) => row.organizationId));
    const theirs = (await readMemberOrganizations(ctx)).filter(({ membership, organization }) => membership.role === "org:admin" && organization._id !== access.organization?._id && !granted.has(organization._id));
    return { page: (await Promise.all(theirs.map(({ organization }) => organizationRow(ctx, organization)))).sort((a, b) => a.name.localeCompare(b.name)), isDone: true, continueCursor: "" };
  },
});
