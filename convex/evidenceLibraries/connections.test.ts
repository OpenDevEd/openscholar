/// <reference types="vite/client" />
// What a connection does for a community that only its pages did before: launching it, its versions and addresses,
// and sharing it with an organization, each through the endpoint a connection calls.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createDraftSetupFixture, createReadySetupFixture, essentialSetupSections, settleScheduledWork, toSectionRows } from "../../tests/helpers/evidence-library-setup-fixture";
import { seedFeatureUser } from "../organizationFeatures.test-support";
import { ensureWorkspace } from "../workspaces/create";

type Fixture = Awaited<ReturnType<typeof createDraftSetupFixture>>;
const opened: Fixture[] = [];

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://openscholar.test");
  vi.stubEnv("EVIDENCE_LIBRARY_PLATFORM_DOMAIN", "libraries.example.test");
});
afterEach(async () => {
  for (const fixture of opened.splice(0)) await settleScheduledWork(fixture as never);
  vi.unstubAllEnvs();
});

/** A connection of the community's owner that holds the communities permission, limited to the workspaces given or to the community's own, and its calls. */
async function connect(fixture: Fixture, limit?: Id<"workspaces">[]) {
  opened.push(fixture);
  const { workspaceId, userId } = await fixture.t.run(async (ctx) => ({
    workspaceId: (await ctx.db.get(fixture.created.libraryId))!.workspaceId!,
    userId: (await ctx.db.query("users").withIndex("by_clerk_id", (query) => query.eq("clerkId", fixture.clerkUserId)).unique())!._id,
  }));
  const token = await fixture.admin.action(api.access.keys.issue, { request: { fields: { name: "Notebook", permissions: ["read", "communities"], workspaces: limit ?? [workspaceId] }, days: 30 } });
  let sent = 0;
  const run = async (operation: string, args: Record<string, unknown>, from: Id<"workspaces"> = workspaceId) => {
    const answer = await fixture.t.fetch("/access", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ operation, workspaceId: from, requestId: `request-${++sent}`, args }) });
    return { status: answer.status, ...(await answer.json()) } as { status: number; result?: Record<string, unknown>; error?: string; message?: string };
  };
  return { run, workspaceId, userId, libraryId: fixture.created.libraryId };
}

/** Another organization the community's owner is an admin of, and its workspace. */
async function secondOrganization(fixture: Fixture, role: "org:admin" | "org:member" = "org:admin") {
  return await fixture.t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", { clerkOrganizationId: "org_second", name: "Second Lab", slug: "second-lab", state: "active", clerkCreatedAt: 1, clerkUpdatedAt: 1, createdAt: 1, updatedAt: 1 });
    await ctx.db.insert("organizationMemberships", { organizationId, clerkMembershipId: "orgmem_second", clerkUserId: fixture.clerkUserId, role, state: "active", clerkCreatedAt: 1, clerkUpdatedAt: 1, createdAt: 1, updatedAt: 1 });
    return { organizationId, workspaceId: await ensureWorkspace(ctx, { kind: "organization", organizationId }) };
  });
}

it("launches a draft community for a connection, and leaves the built-in assistant's first launch to the page", async () => {
  const fixture = await createDraftSetupFixture("connection-launch");
  const { run, workspaceId, userId, libraryId } = await connect(fixture);
  const saved = await fixture.admin.mutation(api.evidenceLibraries.mutations.saveDraftSections, { libraryId, sections: toSectionRows(essentialSetupSections), expectedEditVersion: 0 });
  const live = { libraryId, expectedEditVersion: saved.editVersion };

  // The built-in assistant runs the same action with the person's yes, and is told where a first launch is done.
  await expect(fixture.t.mutation(internal.evidenceLibraries.assistant.putLiveForAssistant, { ...live, userId, workspaceId, approved: true })).rejects.toThrow(/first setup is done on its configuration page/);
  expect((await fixture.t.run((ctx) => ctx.db.get(fixture.created.setupOperationId)))?.status).toBe("queued");
  // Its setup is made queued with the draft, and waits for a launch: a draft never launched reads as nothing underway.
  expect((await run("evidenceLibraries/assistant:draft", { libraryId, sections: ["identity"] })).result).not.toHaveProperty("underway");

  const launched = await run("evidenceLibraries/assistant:putLive", live);
  expect(launched).toMatchObject({ status: 200, result: { kind: "setup", operationId: fixture.created.setupOperationId } });
  const operation = await fixture.t.run((ctx) => ctx.db.get(fixture.created.setupOperationId));
  expect(operation).toMatchObject({ status: "running", revisionId: launched.result!.revisionId, requestedByClerkUserId: fixture.clerkUserId });
  // Its owner reads how the launch stands where they read the draft.
  expect((await run("evidenceLibraries/assistant:draft", { libraryId, sections: ["identity"] })).result).toMatchObject({ state: "provisioning", underway: { kind: "setup", operationId: fixture.created.setupOperationId } });

  // A launch that failed is tried again, and only then.
  expect((await run("evidenceLibraries/mutations:retrySetup", { libraryId })).status).toBe(409);
  await fixture.t.run((ctx) => ctx.db.patch(fixture.created.setupOperationId, { status: "failed", error: { code: "SETUP_FAILED", message: "The database could not be made.", stage: "database" } }));
  expect((await run("evidenceLibraries/assistant:draft", { libraryId, sections: ["identity"] })).result).toMatchObject({ failed: { kind: "setup", retryable: true, operationId: fixture.created.setupOperationId } });
  expect(await run("evidenceLibraries/mutations:retrySetup", { libraryId })).toMatchObject({ status: 200, result: { operationId: fixture.created.setupOperationId, status: "running" } });
});

it("launches a community a connection started, whether it changed the draft by path or not at all", async () => {
  // A draft as it is started: its name, its address and its languages, with none of the rows the page's first Save writes.
  const untouched = await createDraftSetupFixture("connection-launch-untouched");
  const first = await connect(untouched);
  const asStarted = await first.run("evidenceLibraries/assistant:draft", { libraryId: first.libraryId, sections: ["identity"] });
  expect(await first.run("evidenceLibraries/assistant:putLive", { libraryId: first.libraryId, expectedEditVersion: asStarted.result!.editVersion })).toMatchObject({ status: 200, result: { kind: "setup" } });

  const edited = await createDraftSetupFixture("connection-launch-by-path");
  const second = await connect(edited);
  const read = await second.run("evidenceLibraries/assistant:draft", { libraryId: second.libraryId, sections: ["identity"] });
  const change = await second.run("evidenceLibraries/assistant:editDraft", { libraryId: second.libraryId, expectedEditVersion: read.result!.editVersion, changes: [{ sectionKey: "identity", path: ["tagline"], value: "What works in tutoring" }] });
  expect(change).toMatchObject({ status: 200, result: { problems: [] } });
  expect(await second.run("evidenceLibraries/assistant:putLive", { libraryId: second.libraryId, expectedEditVersion: change.result!.editVersion })).toMatchObject({ status: 200, result: { kind: "setup" } });
});

it("moves a community's address for a connection only once it has stopped answering", async () => {
  const fixture = await createReadySetupFixture("connection-address-move");
  const { run, libraryId } = await connect(fixture);

  // The address it leaves stops answering, so one that answers as the community's own is never moved.
  const refused = await run("evidenceLibraries/addressActions:moveLibraryAddress", { libraryId });
  expect(refused).toMatchObject({ status: 409, message: expect.stringMatching(/nothing to move/) });
  expect((await fixture.t.run((ctx) => ctx.db.get(fixture.created.runtimeBindingId)))?.targetBaseUrl).toBe(essentialSetupSections.identity.baseUrl);
});

it("reads a running community's versions and addresses and restores a version for a connection", async () => {
  const fixture = await createReadySetupFixture("connection-versions");
  const { run, libraryId } = await connect(fixture);

  const versions = await run("evidenceLibraries/versions:listVersionRows", { libraryId, paginationOpts: { numItems: 5, cursor: null } });
  expect(versions).toMatchObject({ status: 200, result: { page: [{ status: "live", kind: "config" }] } });
  const [first] = versions.result!.page as Array<{ revisionId: Id<"evidenceLibraryConfigRevisions"> }>;
  expect(await run("evidenceLibraries/domains:listDomains", { libraryId })).toMatchObject({ status: 200, result: { platformAddress: essentialSetupSections.identity.baseUrl, domains: [] } });
  expect(await run("evidenceLibraries/updates:getAddressNotice", { libraryId })).toMatchObject({ status: 200, result: null });

  // Restoring the live version again is a new version on its way live, asked for by the person.
  const restored = await run("evidenceLibraries/versions:restoreRevision", { libraryId, revisionId: first!.revisionId });
  expect(restored).toMatchObject({ status: 200, result: { status: "running" } });
  const operation = await fixture.t.run((ctx) => ctx.db.get(restored.result!.operationId as Id<"evidenceLibraryConfigOperations">));
  expect(operation).toMatchObject({ kind: "publish", requestedByClerkUserId: fixture.clerkUserId });
  expect((await run("evidenceLibraries/assistant:draft", { libraryId, sections: ["identity"] })).result).toMatchObject({ underway: { kind: "publish", operationId: operation!._id } });
});

it("shares a community with an organization its owner is an admin of, for a connection that reaches both", async () => {
  const fixture = await createReadySetupFixture("connection-sharing");
  const second = await secondOrganization(fixture);
  const { run, workspaceId, libraryId } = await connect(fixture);
  const grant = { libraryId, organizationId: second.organizationId, role: "editor" };

  // The organization is in a workspace this connection wasn't given.
  expect((await run("evidenceLibraries/organizationGrants:grant", grant)).status).toBe(403);
  expect(await fixture.t.run((ctx) => ctx.db.query("libraryOrganizationGrants").collect())).toHaveLength(0);

  const both = await connect(fixture, [workspaceId, second.workspaceId]);
  expect((await both.run("evidenceLibraries/organizationGrants:grantable", { libraryId })).result).toMatchObject({ page: [{ organizationId: second.organizationId, name: "Second Lab" }] });
  expect((await both.run("evidenceLibraries/organizationGrants:grant", grant)).status).toBe(200);
  expect((await both.run("evidenceLibraries/assistant:team", { libraryId })).result).toMatchObject({ organizations: [{ organizationId: second.organizationId, role: "editor" }] });
  expect((await both.run("evidenceLibraries/organizationGrants:changeRole", { ...grant, role: "creator" })).status).toBe(200);
  expect(await fixture.t.run((ctx) => ctx.db.query("libraryOrganizationGrants").collect())).toMatchObject([{ organizationId: second.organizationId, role: "creator" }]);
  expect((await both.run("evidenceLibraries/organizationGrants:remove", { libraryId, organizationId: second.organizationId })).status).toBe(200);
  expect(await fixture.t.run((ctx) => ctx.db.query("libraryOrganizationGrants").collect())).toHaveLength(0);
});

it("keeps a connection out of a community in a workspace it wasn't given, and one whose person only views it", async () => {
  const fixture = await createReadySetupFixture("connection-limits");
  const second = await secondOrganization(fixture, "org:member");
  // Limited to the other organization's workspace: the community's own is out of reach from it.
  const elsewhere = await connect(fixture, [second.workspaceId]);
  for (const [operation, args] of [
    ["evidenceLibraries/versions:listVersionRows", { paginationOpts: { numItems: 5, cursor: null } }],
    ["evidenceLibraries/domains:listDomains", {}],
    ["evidenceLibraries/versions:startRuntimeUpdate", {}],
    ["evidenceLibraries/domainActions:addDomain", { host: "evidence.example.org" }],
    ["evidenceLibraries/addressActions:moveLibraryAddress", {}],
  ] as const) {
    expect((await elsewhere.run(operation, { libraryId: fixture.created.libraryId, ...args }, second.workspaceId)).status, operation).toBe(403);
  }

  // A member of the community's organization views it and changes nothing on it.
  const memberId = await fixture.t.run(async (ctx) => {
    const userId = await seedFeatureUser(ctx, "user_connection_member");
    await ctx.db.insert("organizationMemberships", { organizationId: fixture.organizationId, clerkMembershipId: "orgmem_connection_member", clerkUserId: "user_connection_member", role: "org:member", state: "active", clerkCreatedAt: 1, clerkUpdatedAt: 1, createdAt: 1, updatedAt: 1 });
    return userId;
  });
  const who = { userId: memberId, workspaceId: elsewhere.workspaceId, libraryId: fixture.created.libraryId };
  await expect(fixture.t.query(internal.evidenceLibraries.versions.listVersionRowsForAccess, { ...who, paginationOpts: { numItems: 5, cursor: null } })).rejects.toThrow();
  await expect(fixture.t.mutation(internal.evidenceLibraries.versions.startRuntimeUpdateForAccess, who)).rejects.toThrow();
  await expect(fixture.t.mutation(internal.evidenceLibraries.organizationGrants.grantForAccess, { ...who, organizationId: second.organizationId, role: "editor" })).rejects.toThrow();
  await expect(fixture.t.action(internal.evidenceLibraries.addressActions.moveLibraryAddressForAccess, who)).rejects.toThrow();
});
