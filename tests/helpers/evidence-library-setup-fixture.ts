import { creatableWorkspace, seedFeatureUser } from "../../convex/organizationFeatures.test-support";
import { ensureWorkspace } from "../../convex/workspaces/create";
import { grantPlanFeaturesForTest } from "../../convex/billing/billing.test-support";
import { EVIDENCE_LIBRARIES_FEATURE } from "../../lib/billing/plans";
import { convexTest } from "convex-test";
import type { Id } from "../../convex/_generated/dataModel";
import type { QueryCtx } from "../../convex/_generated/server";
import { api, internal } from "../../convex/_generated/api";

export const TEST_RUNTIME_IMAGE = `ghcr.io/opendeved/evidence-library-runtime@sha256:${"e".repeat(64)}`;
import schema from "../../convex/schema";
import { TEST_AI_MODELS } from "../../lib/evidence-libraries/configuration/test-models";

const modules = import.meta.glob("/convex/**/*.ts");

// Turns a { sectionKey: payload } record into the rows the save mutation takes.
export function toSectionRows<T extends Record<string, unknown>>(sections: T) {
  return Object.entries(sections).map(([sectionKey, payload]) => ({
    sectionKey: sectionKey as keyof T & string,
    payload,
  }));
}

export const essentialSetupSections = {
  identity: {
    name: "Climate Evidence",
    shortName: "Climate",
    baseUrl: "https://climate-evidence-lib.libraries.example.test",
    assets: {
      logoDark: "https://assets.example.test/logo.svg",
      favicon: "https://assets.example.test/favicon.ico",
    },
  },
  theme: { colors: { accent: "#005A9C", tertiary: "#F2A900" } },
  localization: { locales: ["en-GB"], defaultLocale: "en-GB" },
  footer: { poweredBy: true },
};

type TestClient = Pick<ReturnType<typeof convexTest>, "mutation" | "query" | "run">;

// Reserves the first address our database has free for this name, the way
// the address action does without the Coolify and HTTP checks.
export async function reserveLibraryAddressByName(
  as: TestClient,
  name: string,
  workspaceId?: Id<"workspaces">,
) {
  const selectedWorkspaceId = workspaceId ?? (await creatableWorkspace(as));
  const state = await as.query(
    internal.evidenceLibraries.queries.readAddressCandidates,
    { name, workspaceId: selectedWorkspaceId },
  );
  const candidate =
    state.status === "candidates" ? state.candidates[0] : undefined;
  if (!candidate) throw new Error(`No address is free for ${name}`);
  return await reserveLibraryAddress(as, { name, workspaceId: selectedWorkspaceId, ...candidate });
}

// Reserves an address the way the address action does, without the Coolify
// and HTTP checks that only the action can run.
async function reserveLibraryAddress(
  as: TestClient,
  args: { name: string; publicAddress: string; slug: string; workspaceId: Id<"workspaces"> },
) {
  const reserved = await as.mutation(
    internal.evidenceLibraries.mutations.reserveAddress,
    args,
  );
  if (reserved.status !== "reserved") {
    throw new Error(`Address ${args.publicAddress} was not reserved`);
  }
  return reserved;
}

// A library the Owner has named but not activated: its setup operation is
// queued and has never started.
export async function createDraftSetupFixture(suffix: string) {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("models", {
      modelId: TEST_AI_MODELS[0]!,
      name: "Test answer model",
      provider: "openai",
      inputPricePerMillion: 1,
      outputPricePerMillion: 2,
      costMarkup: 1.3,
      isServed: true,
      sortOrder: 1,
      syncedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  });
  const clerkOrganizationId = `org_${suffix}`;
  const clerkUserId = `user_${suffix}`;
  const { membershipId, organizationId } = await t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", {
      clerkOrganizationId,
      name: `Team ${suffix}`,
      slug: `team-${suffix}`,
      state: "active",
      clerkCreatedAt: 1,
      clerkUpdatedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    // Evidence Libraries come with the organization's plan (#652).
    await grantPlanFeaturesForTest(ctx, organizationId, [EVIDENCE_LIBRARIES_FEATURE]);
    await seedFeatureUser(ctx, clerkUserId);
    const membershipId = await ctx.db.insert("organizationMemberships", {
      organizationId,
      clerkMembershipId: `orgmem_${suffix}`,
      clerkUserId,
      role: "org:admin",
      state: "active",
      clerkCreatedAt: 1,
      clerkUpdatedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    return { membershipId, organizationId };
  });
  const admin = t.withIdentity({
    subject: clerkUserId,
    o: { id: clerkOrganizationId, rol: "org:admin" },
  });
  const created = await reserveLibraryAddress(admin, {
    workspaceId: await t.run((ctx) => ensureWorkspace(ctx, { kind: "organization", organizationId })),
    name: essentialSetupSections.identity.name,
    publicAddress: essentialSetupSections.identity.baseUrl,
    slug: "climate-evidence",
  });
  return {
    admin,
    clerkOrganizationId,
    clerkUserId,
    created,
    membershipId,
    organizationId,
    t,
  };
}

export async function createActivatedSetupFixture(
  suffix: string,
  // Rows beyond the essentials, for tests that need a setting switched on.
  extraSections: Record<string, unknown> = {},
) {
  const draft = await createDraftSetupFixture(suffix);
  const { admin, created, t } = draft;
  const saved = await admin.mutation(
    api.evidenceLibraries.mutations.saveDraftSections,
    {
      libraryId: created.libraryId,
      sections: toSectionRows({ ...essentialSetupSections, ...extraSections }),
      expectedEditVersion: 0,
    },
  );
  const activated = await admin.mutation(
    api.evidenceLibraries.mutations.activateConfiguration,
    {
      libraryId: created.libraryId,
      expectedEditVersion: saved.editVersion,
    },
  );
  const operation = await t.run((ctx) => ctx.db.get(created.setupOperationId));
  if (!operation?.setupAttemptToken) {
    throw new Error("Activated setup did not start an attempt");
  }
  return {
    ...draft,
    activated,
    attemptToken: operation.setupAttemptToken,
    attemptCount: operation.attemptCount,
  };
}

export async function createDeployedSetupFixture(suffix: string) {
  const fixture = await createActivatedSetupFixture(suffix);
  await fixture.t.mutation(
    internal.evidenceLibraries.databaseSetup.completeDatabaseSetup,
    {
      libraryId: fixture.created.libraryId,
      operationId: fixture.created.setupOperationId,
      attemptToken: fixture.attemptToken,
      attemptCount: fixture.attemptCount,
      encryptedDatabaseUrl: "encrypted-database-url",
      outcome: "created",
      databaseName: `el_${suffix}`,
      loginName: `el_${suffix}_user`,
    },
  );
  await fixture.t.mutation(
    internal.evidenceLibraries.storageSetup.completeStorageSetup,
    {
      libraryId: fixture.created.libraryId,
      operationId: fixture.created.setupOperationId,
      attemptToken: fixture.attemptToken,
      attemptCount: fixture.attemptCount,
      encryptedServiceRoleKey: "encrypted-storage-key",
      outcome: "created",
      privateBucket: `el-private-${suffix}`,
      publicBucket: `el-public-${suffix}`,
    },
  );
  const prepared = await fixture.t.mutation(
    internal.evidenceLibraries.applicationSetup.prepareApplicationSetup,
    {
      libraryId: fixture.created.libraryId,
      operationId: fixture.created.setupOperationId,
      attemptToken: fixture.attemptToken,
      attemptCount: fixture.attemptCount,
      candidateEncryptedSearchKey: "encrypted-search",
      candidateEncryptedAuthenticationSecret: "encrypted-auth",
      candidateEncryptedMachineCredential: "encrypted-machine",
      candidateMachineCredentialDigest: "machine-digest",
      candidateMachineCredentialHint: "els_key...",
      candidateRuntimeCommit: "a".repeat(40),
      candidateRuntimeImage: TEST_RUNTIME_IMAGE,
    },
  );
  await fixture.t.mutation(
    internal.evidenceLibraries.applicationSetup.completeApplicationSetup,
    {
      libraryId: fixture.created.libraryId,
      operationId: fixture.created.setupOperationId,
      attemptToken: fixture.attemptToken,
      attemptCount: fixture.attemptCount,
      outcome: "created",
      applicationId: `coolify-${suffix}`,
      runtimeCommit: prepared.runtimeCommit,
      runtimeImage: prepared.runtimeImage,
      runtimeConfigSha256: "b".repeat(64),
      coolifyConfigHash: "c".repeat(64),
      searchHost: "http://meilisearch:7700",
      searchIndex: "evidence_library",
      storageUrl: "https://storage.example.test",
      storagePrivateBucket: prepared.storagePrivateBucket,
      storagePublicBucket: prepared.storagePublicBucket,
      storageMaxPdfBytes: 52_428_800,
      databaseCredentialId: prepared.databaseCredentialId,
      searchCredentialId: prepared.searchCredentialId,
      storageCredentialId: prepared.storageCredentialId,
      aiProviderKey: { present: false } as const,
    },
  );
  await fixture.t.mutation(
    internal.evidenceLibraries.deploymentSetup.saveDeploymentSetupId,
    {
      libraryId: fixture.created.libraryId,
      operationId: fixture.created.setupOperationId,
      attemptToken: fixture.attemptToken,
      attemptCount: fixture.attemptCount,
      deploymentId: `deployment-${suffix}`,
      outcome: "created",
    },
  );
  await fixture.t.mutation(
    internal.evidenceLibraries.deploymentSetup.completeDeploymentSetup,
    {
      libraryId: fixture.created.libraryId,
      operationId: fixture.created.setupOperationId,
      attemptToken: fixture.attemptToken,
      attemptCount: fixture.attemptCount,
      deploymentId: `deployment-${suffix}`,
      coolifyConfigHash: "d".repeat(64),
    },
  );
  return {
    ...fixture,
    prepared,
    applicationId: `coolify-${suffix}`,
    deploymentId: `deployment-${suffix}`,
  };
}

export async function createReadySetupFixture(suffix: string) {
  const fixture = await createDeployedSetupFixture(suffix);
  await fixture.t.mutation(
    internal.evidenceLibraries.readinessSetup.completeReadinessSetup,
    {
      libraryId: fixture.created.libraryId,
      operationId: fixture.created.setupOperationId,
      attemptToken: fixture.attemptToken,
      attemptCount: fixture.attemptCount,
    },
  );
  return fixture;
}

/**
 * The last check found nothing answering at the library's address, which is the only time an owner is offered a move
 * off it.
 */
export async function stopAnswering(fixture: Awaited<ReturnType<typeof createDeployedSetupFixture>>) {
  await fixture.t.run(async (ctx) => {
    await ctx.db.patch(fixture.created.runtimeBindingId, { addressState: "unreachable", addressCheckedAt: Date.now() });
  });
}

/** The organization whose workspace a library is in. */
export async function organizationOfLibrary(ctx: Pick<QueryCtx, "db">, libraryId: Id<"evidenceLibraries">) {
  const library = (await ctx.db.get("evidenceLibraries", libraryId))!;
  const workspace = (await ctx.db.get("workspaces", library.workspaceId))!;
  if (workspace.kind !== "organization") throw new Error("Not an organization's library");
  return workspace.organizationId;
}

/**
 * Empties the diary a test filled: anything already running is allowed to
 * finish, and anything merely booked is called off.
 *
 * Only work that is still waiting may be called off. Cancelling a job that
 * has already started makes convex-test throw when that job finishes, and a
 * job can start between two of these steps — so this goes round until a pass
 * finds nothing left.
 */
export async function settleScheduledWork(
  fixture: Awaited<ReturnType<typeof createReadySetupFixture>>,
) {
  for (let pass = 0; pass < 20; pass += 1) {
    // One transaction, so nothing can start between reading and calling off.
    const remaining = await fixture.t.run(async (ctx) => {
      const booked = await ctx.db.system
        .query("_scheduled_functions")
        .collect();
      let running = 0;
      for (const job of booked) {
        if (job.state.kind === "pending") {
          await ctx.scheduler.cancel(job._id);
        } else if (job.state.kind === "inProgress") {
          running += 1;
        }
      }
      return running;
    });
    if (remaining === 0) return;
    await fixture.t.finishInProgressScheduledFunctions();
  }
  throw new Error(
    "Scheduled work kept appearing after 20 passes. A test is booking work in a loop.",
  );
}
