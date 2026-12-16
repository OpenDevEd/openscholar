import { SECTION_REGISTRY } from "../../lib/evidence-libraries/configuration/section-registry";
import {
  internalMutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "../lib/functions";
import { actingArg, sessionMutation, sessionQuery, signedInAs } from "../lib/userActions";
import type { Doc, Id } from "../_generated/dataModel";
import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { stream } from "convex-helpers/server/stream";
import schema from "../schema";
import { countOf, libraryVersionsOf } from "../lib/listCounts";
import { isVersionOperation } from "./operationKinds";
import { EVIDENCE_LIBRARY_CONFIG_PROVENANCE } from "../../lib/evidence-libraries/configuration/contract";
import { validateOwnerSections } from "../../lib/evidence-libraries/configuration/owner-rules";
import {
  type OwnerConfigurationSnapshot,
} from "../../lib/evidence-libraries/configuration/owner-configuration-migrations";
import { CURRENT_OWNER_CONFIGURATION_VERSION } from "../../lib/evidence-libraries/configuration/owner-configuration-version";
import { isPlatformMailConfigured } from "./platformMail";
import { createError } from "../lib/errors";
import { requireEvidenceLibraryAccess } from "./access";
import {
  claimDomainTransitionRow,
  MAX_EVIDENCE_LIBRARY_DOMAINS,
  requireTransition,
} from "./domains";
import {
  evidenceLibraryAddressCandidateValidator,
  moveIdentityBaseUrl,
  requireFreeEvidenceLibraryAddress,
  requireStoppedAddress,
} from "./addressRecovery";
import { readEvidenceLibraryIdentityNames } from "./setupNaming";
import {
  claimAndScheduleConfigurationDeployment,
  claimAndScheduleInternalConfigurationDeployment,
  isConfigurationDeploymentOperation,
  requireNoActiveConfigurationDeployment,
} from "./configurationDeployment";
import { nextDraftEditVersion } from "./draftVersion";
import {
  queueAddressMoveOperation,
  queueConfigurationDeploymentOperation,
  queueDomainChangeOperation,
  queueInternalRuntimeRollbackOperation,
  queueRuntimeUpdateOperation,
} from "./operations";
import { reissueConfigurationDeploymentOperation } from "./operationState";
import { isFreshRuntimeRelease } from "./runtimeReleases";
import { isRuntimeImageReference } from "./runtimeImageRegistry";
import { requirePublishRuntime } from "./updates";
import { sectionKeyValidator } from "./validators";
import {
  loadDraftConfigurationSnapshot,
  loadRevisionConfigurationSnapshot,
  persistDraftConfigurationSnapshot,
} from "./configurationSnapshot";
import { validateSectionPayload } from "./sectionPayload";
import { changedSectionsValidator } from "./validators";
import { refuseApps } from "../lib/auth";

type RunningBinding = Extract<
  Doc<"evidenceLibraryRuntimeBindings">,
  { state: "ready" }
>;

type CandidateOperation = {
  operationId: Id<"evidenceLibraryConfigOperations">;
  revisionId: Id<"evidenceLibraryConfigRevisions">;
  status: "queued" | "running" | "succeeded" | "failed";
};

type CandidateIntent = {
  libraryId: Id<"evidenceLibraries">;
  /** Who asked, when no signed-in owner is making this call: a rollout an admin started. */
  requestedByClerkUserId?: string;
  sourceRevisionId: Id<"evidenceLibraryConfigRevisions">;
  snapshot: OwnerConfigurationSnapshot;
  forceCandidate?: boolean;
  idempotencyKey: string;
  rollbackOfRevisionId?: Id<"evidenceLibraryConfigRevisions">;
  updateIdentityTo?: string;
  activationEditVersion?: number;
  runtimeUpdate?: {
    from: string;
    to: string;
    fromImage: string;
    toImage: string;
  };
  addressMove?: {
    from: string;
    to: string;
    movedAt: number;
    count: number;
    applied: boolean;
  };
  domainChange?: {
    host: string;
    domainId: Id<"evidenceLibraryDomains">;
    reason: "attach" | "detach" | "canonical";
    address?: string;
    redeploy?: true;
    token: string;
  };
};

async function requireRunning(
  ctx: MutationCtx,
  library: Doc<"evidenceLibraries">,
) {
  const binding = library.runtimeBindingId
    ? await ctx.db.get(library.runtimeBindingId)
    : null;
  if (
    library.state !== "active" ||
    !library.activeRevisionId ||
    !binding ||
    binding.libraryId !== library._id ||
    binding.state !== "ready" ||
    !("runtimeCommit" in binding)
  ) {
    throw createError("CONFLICT", "This community is not running yet");
  }
  return {
    activeRevisionId: library.activeRevisionId,
    binding: binding as RunningBinding,
  };
}

async function requireRunningLibrary(
  ctx: MutationCtx,
  libraryId: Id<"evidenceLibraries">,
) {
  const access = await requireEvidenceLibraryAccess(ctx, libraryId, "manage");
  return { ...access, ...(await requireRunning(ctx, access.library)) };
}

async function findOperationByKey(
  ctx: MutationCtx,
  libraryId: Id<"evidenceLibraries">,
  idempotencyKey: string,
) {
  return await ctx.db
    .query("evidenceLibraryConfigOperations")
    .withIndex("by_libraryId_and_idempotencyKey", (query) =>
      query.eq("libraryId", libraryId).eq("idempotencyKey", idempotencyKey),
    )
    .unique();
}

function snapshotWithIdentityAddress(
  snapshot: OwnerConfigurationSnapshot,
  address: string,
): OwnerConfigurationSnapshot {
  let found = false;
  const sections = snapshot.sections.map((section) => {
    if (section.sectionKey !== "identity") return section;
    found = true;
    if (
      section.payload === null ||
      typeof section.payload !== "object" ||
      Array.isArray(section.payload)
    ) {
      throw createError(
        "INVALID_DATA",
        "Evidence Community identity configuration is invalid",
      );
    }
    return {
      sectionKey: section.sectionKey,
      payload: {
        ...(section.payload as Record<string, unknown>),
        baseUrl: address,
      },
    };
  });
  if (!found) {
    throw createError(
      "INVALID_DATA",
      "Evidence Community identity configuration is missing",
    );
  }
  return {
    ownerConfigurationVersion: CURRENT_OWNER_CONFIGURATION_VERSION,
    sections,
  };
}

function requireValidCurrentSnapshot(
  snapshot: OwnerConfigurationSnapshot,
  expectedBaseUrl: string,
): void {
  const validated = validateOwnerSections(snapshot.sections, {
    expectedBaseUrl,
    requireComplete: true,
    platformMailConfigured: isPlatformMailConfigured(),
  });
  const issue = validated.issues[0];
  if (issue) {
    throw createError(
      "VALIDATION_ERROR",
      `${issue.pointer}: ${issue.message}`,
      { pointer: issue.pointer },
    );
  }
}

async function createCurrentCandidateRevision(
  ctx: MutationCtx,
  args: {
    libraryId: Id<"evidenceLibraries">;
    sourceRevisionId: Id<"evidenceLibraryConfigRevisions">;
    snapshot: OwnerConfigurationSnapshot;
    rollbackOfRevisionId?: Id<"evidenceLibraryConfigRevisions">;
    createdByClerkUserId: string;
  },
) {
  const latestRevision = await ctx.db
    .query("evidenceLibraryConfigRevisions")
    .withIndex("by_libraryId_and_revisionNumber", (query) =>
      query.eq("libraryId", args.libraryId),
    )
    .order("desc")
    .first();
  const revisionNumber = (latestRevision?.revisionNumber ?? 0) + 1;
  const revisionKey = `r${revisionNumber}`;
  const now = Date.now();
  const revisionId = await ctx.db.insert("evidenceLibraryConfigRevisions", {
    libraryId: args.libraryId,
    revisionKey,
    revisionNumber,
    basedOnRevisionId: args.sourceRevisionId,
    rollbackOfRevisionId: args.rollbackOfRevisionId ?? null,
    ownerConfigurationVersion: CURRENT_OWNER_CONFIGURATION_VERSION,
    contractProvenance: EVIDENCE_LIBRARY_CONFIG_PROVENANCE,
    createdByClerkUserId: args.createdByClerkUserId,
    createdAt: now,
  });
  for (const section of args.snapshot.sections) {
    await ctx.db.insert("evidenceLibraryConfigSections", {
      kind: "revision",
      libraryId: args.libraryId,
      revisionId,
      sectionKey: section.sectionKey,
      payload: section.payload,
      payloadByteLength: validateSectionPayload(section.payload),
      contractProvenance: EVIDENCE_LIBRARY_CONFIG_PROVENANCE,
      createdByClerkUserId: args.createdByClerkUserId,
      createdAt: now,
    });
  }
  await ctx.db.patch(args.libraryId, {
    latestRevisionId: revisionId,
    updatedByClerkUserId: args.createdByClerkUserId,
    updatedAt: now,
  });
  return { revisionId, revisionKey, revisionNumber };
}

function assertExistingCandidateOperation(
  operation: Doc<"evidenceLibraryConfigOperations">,
  intent: CandidateIntent,
): void {
  if (
    operation.kind !== "publish" ||
    operation.activationEditVersion !==
      (intent.activationEditVersion ?? undefined) ||
    operation.revisionId === undefined
  ) {
    throw createError(
      "CONFLICT",
      "Operation idempotency key does not match the original command",
    );
  }
  if (
    operation.runtimeUpdate?.from !== intent.runtimeUpdate?.from ||
    operation.runtimeUpdate?.to !== intent.runtimeUpdate?.to
  ) {
    throw createError(
      "CONFLICT",
      "Operation idempotency key does not match the original command",
    );
  }
  if (intent.addressMove) {
    if (
      operation.addressMove?.from !== intent.addressMove.from ||
      operation.addressMove?.to !== intent.addressMove.to ||
      operation.addressMove.count !== intent.addressMove.count
    ) {
      throw createError(
        "CONFLICT",
        "Operation idempotency key does not match the original command",
      );
    }
  } else if (operation.addressMove !== undefined) {
    throw createError(
      "CONFLICT",
      "Operation idempotency key does not match the original command",
    );
  }
  if (intent.domainChange) {
    if (
      operation.domainChange?.domainId !== intent.domainChange.domainId ||
      operation.domainChange.host !== intent.domainChange.host ||
      operation.domainChange.reason !== intent.domainChange.reason ||
      operation.domainChange.address !== intent.domainChange.address ||
      operation.domainChange.token !== intent.domainChange.token
    ) {
      throw createError(
        "CONFLICT",
        "Operation idempotency key does not match the original command",
      );
    }
  } else if (operation.domainChange !== undefined) {
    throw createError(
      "CONFLICT",
      "Operation idempotency key does not match the original command",
    );
  }
}

async function queueCandidateOperation(
  ctx: MutationCtx,
  intent: CandidateIntent,
): Promise<CandidateOperation> {
  // This lookup must happen before candidate creation. A retry therefore
  // reuses the same immutable revision instead of making a second one.
  const existing = await findOperationByKey(
    ctx,
    intent.libraryId,
    intent.idempotencyKey,
  );
  if (existing) {
    assertExistingCandidateOperation(existing, intent);
    await reissueConfigurationDeploymentOperation(ctx, existing);
    return {
      operationId: existing._id,
      revisionId: existing.revisionId!,
      status: existing.status,
    };
  }

  const needsCandidate =
    intent.forceCandidate === true || intent.updateIdentityTo !== undefined;
  const candidate = needsCandidate
    ? await createCurrentCandidateRevision(ctx, {
        libraryId: intent.libraryId,
        sourceRevisionId: intent.sourceRevisionId,
        snapshot: intent.updateIdentityTo
          ? snapshotWithIdentityAddress(
              intent.snapshot,
              intent.updateIdentityTo,
            )
          : intent.snapshot,
        rollbackOfRevisionId: intent.rollbackOfRevisionId,
        createdByClerkUserId:
          intent.requestedByClerkUserId ??
          (await requireEvidenceLibraryAccess(ctx, intent.libraryId, "manage"))
            .clerkUserId,
      })
    : {
        revisionId: intent.sourceRevisionId,
        revisionKey: "",
        revisionNumber: 0,
      };

  const queued = intent.runtimeUpdate
    ? await queueRuntimeUpdateOperation(ctx, {
        libraryId: intent.libraryId,
        idempotencyKey: intent.idempotencyKey,
        revisionId: candidate.revisionId,
        runtimeUpdate: intent.runtimeUpdate,
        requestedByClerkUserId: intent.requestedByClerkUserId,
      })
    : intent.addressMove
      ? await queueAddressMoveOperation(ctx, {
          libraryId: intent.libraryId,
          idempotencyKey: intent.idempotencyKey,
          revisionId: candidate.revisionId,
          addressMove: intent.addressMove,
        })
      : intent.domainChange
        ? await queueDomainChangeOperation(ctx, {
            libraryId: intent.libraryId,
            idempotencyKey: intent.idempotencyKey,
            revisionId: candidate.revisionId,
            domainChange: intent.domainChange,
          })
        : await queueConfigurationDeploymentOperation(ctx, {
            libraryId: intent.libraryId,
            idempotencyKey: intent.idempotencyKey,
            revisionId: candidate.revisionId,
            activationEditVersion: intent.activationEditVersion!,
          });
  return {
    operationId: queued.operationId,
    revisionId: candidate.revisionId,
    status: queued.status,
  };
}

// Publishes the active revision again at the newest Evidence Library
// software. The owner checks for updates first; the fresh release row is
// the only source of the target commit.
/**
 * Section rows a restore deletes from a draft. The schema allows only the registry's
 * sections, one row each, so a draft has no more than there are sections; twice that leaves
 * room for a doubled row of each, which a restore clears too.
 */
const DRAFT_ROWS_REPLACED = SECTION_REGISTRY.length * 2;
/** Publishes read that moved a library onto its current software; past it the restore is refused, not guessed. */
export const RUNTIME_ARRIVALS_READ = 100;

export async function startEvidenceLibraryRuntimeUpdate(
  ctx: MutationCtx,
  args: { libraryId: Id<"evidenceLibraries"> },
) {
  const running = await requireRunningLibrary(ctx, args.libraryId);
  const from = running.binding.runtimeCommit;
  const release = await ctx.db
    .query("evidenceLibraryRuntimeReleases")
    .withIndex("by_running", (query) => query.eq("running", from))
    .first();
  if (
    !release ||
    typeof release.latestImage !== "string" ||
    !isFreshRuntimeRelease(release.checkedAt, Date.now())
  ) {
    throw createError("CONFLICT", "Check for updates before updating");
  }
  if (release.latest === from) {
    throw createError(
      "CONFLICT",
      "This community already runs the latest software",
    );
  }
  const operation = await queueRuntimeMove(ctx, args.libraryId, running, {
    to: release.latest,
    toImage: release.latestImage,
  });
  const started = await claimAndScheduleConfigurationDeployment(ctx, {
    libraryId: args.libraryId,
    operationId: operation.operationId,
  });
  return { ...started, from, to: release.latest };
}

/** The same move for a rollout: an admin picked the release, and may update anyone's community. */
export async function startRolloutRuntimeUpdate(
  ctx: MutationCtx,
  args: {
    library: Doc<"evidenceLibraries">;
    to: string;
    toImage: string;
    requestedByClerkUserId: string;
  },
) {
  const running = await requireRunning(ctx, args.library);
  const operation = await queueRuntimeMove(
    ctx,
    args.library._id,
    running,
    { to: args.to, toImage: args.toImage },
    args.requestedByClerkUserId,
  );
  await claimAndScheduleInternalConfigurationDeployment(ctx, {
    libraryId: args.library._id,
    operationId: operation.operationId,
  });
  return operation.operationId;
}

async function queueRuntimeMove(
  ctx: MutationCtx,
  libraryId: Id<"evidenceLibraries">,
  running: Awaited<ReturnType<typeof requireRunning>>,
  target: { to: string; toImage: string },
  requestedByClerkUserId?: string,
) {
  const from = running.binding.runtimeCommit;
  await requireNoActiveConfigurationDeployment(ctx, libraryId);
  const source = await loadRevisionConfigurationSnapshot(
    ctx,
    running.activeRevisionId,
    { requireComplete: true },
  );
  requireValidCurrentSnapshot(
    source.migration.snapshot,
    running.binding.canonicalBaseUrl ?? running.binding.targetBaseUrl,
  );
  return await queueCandidateOperation(ctx, {
    libraryId,
    requestedByClerkUserId,
    sourceRevisionId: running.activeRevisionId,
    snapshot: source.migration.snapshot,
    forceCandidate:
      source.header.ownerConfigurationVersion !==
      CURRENT_OWNER_CONFIGURATION_VERSION,
    idempotencyKey: `runtime-update:${running.activeRevisionId}:v${CURRENT_OWNER_CONFIGURATION_VERSION}:${from}:${target.to}`,
    runtimeUpdate: {
      from,
      to: target.to,
      fromImage: running.binding.runtimeImage,
      toImage: target.toImage,
    },
  });
}

/**
 * Plans a move of a live library to the next free address. The publish that
 * follows changes Coolify's domain first and only then writes the address to
 * the runtime binding, the draft and the live revision, so a failed move
 * keeps the library on the address it has.
 */
export async function startEvidenceLibraryAddressMove(
  ctx: MutationCtx,
  args: {
    libraryId: Id<"evidenceLibraries">;
    // The address the shared check found free: free in our database, not
    // served by Coolify, and answering nothing on the host itself.
    candidate: { publicAddress: string; slug: string };
  },
) {
  const running = await requireRunningLibrary(ctx, args.libraryId);
  // The last look, in the transaction that writes the move: a check may have found the address answering again.
  requireStoppedAddress(running.binding);
  await requireNoActiveConfigurationDeployment(ctx, args.libraryId);
  const draft = await ctx.db
    .query("evidenceLibraryConfigDrafts")
    .withIndex("by_libraryId", (query) => query.eq("libraryId", args.libraryId))
    .unique();
  if (!draft) {
    throw createError("NOT_FOUND", "Evidence Community draft not found");
  }
  const movedFrom = running.binding.targetBaseUrl;
  const movedTo = await requireFreeEvidenceLibraryAddress(ctx, {
    library: running.library,
    candidate: args.candidate,
  });
  const source = await loadRevisionConfigurationSnapshot(
    ctx,
    running.activeRevisionId,
    { requireComplete: true },
  );
  // A custom domain stays the library's public identity. This operation moves
  // only the platform address that continues to serve and redirect it.
  const identityBaseUrl = running.binding.canonicalBaseUrl ?? movedTo;
  const movedSnapshot = snapshotWithIdentityAddress(
    source.migration.snapshot,
    identityBaseUrl,
  );
  requireValidCurrentSnapshot(movedSnapshot, identityBaseUrl);
  // Nothing is written yet. The records take the new address only once
  // Coolify serves it, so a failed move leaves the library where it is.
  const operation = await queueCandidateOperation(ctx, {
    libraryId: args.libraryId,
    sourceRevisionId: running.activeRevisionId,
    snapshot: source.migration.snapshot,
    forceCandidate: true,
    updateIdentityTo: identityBaseUrl,
    idempotencyKey: `address-move:${running.activeRevisionId}:v${CURRENT_OWNER_CONFIGURATION_VERSION}:${movedFrom}:${movedTo}`,
    addressMove: {
      from: movedFrom,
      to: movedTo,
      movedAt: Date.now(),
      count: 1,
      applied: false,
    },
  });
  const started = await claimAndScheduleConfigurationDeployment(ctx, {
    libraryId: args.libraryId,
    operationId: operation.operationId,
  });
  return { ...started, movedFrom, movedTo };
}

// Brings a previous version back: a current-format candidate carries the
// selected snapshot, while the live revision stays untouched until readiness.
export async function restoreEvidenceLibraryRevision(
  ctx: MutationCtx,
  args: {
    libraryId: Id<"evidenceLibraries">;
    revisionId: Id<"evidenceLibraryConfigRevisions">;
  },
) {
  const running = await requireRunningLibrary(ctx, args.libraryId);
  const source = await ctx.db.get(args.revisionId);
  if (!source || source.libraryId !== args.libraryId) {
    throw createError("NOT_FOUND", "Evidence Community version not found");
  }
  await requireNoActiveConfigurationDeployment(ctx, args.libraryId);
  const draft = await ctx.db
    .query("evidenceLibraryConfigDrafts")
    .withIndex("by_libraryId", (query) => query.eq("libraryId", args.libraryId))
    .unique();
  if (!draft) {
    throw createError("NOT_FOUND", "Evidence Community draft not found");
  }
  const loaded = await loadRevisionConfigurationSnapshot(
    ctx,
    source._id,
    {
      requireComplete: true,
    },
  );
  // A version keeps the address it answered on. Where the community answers is
  // the platform's to say, and may have moved since: the settings come back,
  // at the address it has now.
  const address =
    running.binding.canonicalBaseUrl ?? running.binding.targetBaseUrl;
  const restored = snapshotWithIdentityAddress(
    loaded.migration.snapshot,
    address,
  );
  requireValidCurrentSnapshot(restored, address);
  const idempotencyKey =
    `restore:${running.activeRevisionId}:` +
    `${source._id}:v${CURRENT_OWNER_CONFIGURATION_VERSION}`;
  const existing = await findOperationByKey(
    ctx,
    args.libraryId,
    idempotencyKey,
  );
  if (existing) {
    assertExistingCandidateOperation(existing, {
      libraryId: args.libraryId,
      sourceRevisionId: running.activeRevisionId,
      snapshot: restored,
      idempotencyKey,
      forceCandidate: true,
      rollbackOfRevisionId: source._id,
      activationEditVersion:
        existing.activationEditVersion ?? draft.editVersion,
    });
    await reissueConfigurationDeploymentOperation(ctx, existing);
    const existingRevision = existing.revisionId
      ? await ctx.db.get(existing.revisionId)
      : null;
    if (!existingRevision) {
      throw createError(
        "INVALID_DATA",
        "Restore candidate revision is missing",
      );
    }
    const started = await claimAndScheduleConfigurationDeployment(ctx, {
      libraryId: args.libraryId,
      operationId: existing._id,
    });
    return {
      ...started,
      editVersion: draft.editVersion,
      revisionKey: existingRevision.revisionKey,
      revisionNumber: existingRevision.revisionNumber,
    };
  }

  // The candidate carries the current contract, so it moves the library to
  // software that reads it, as a publish does.
  const publishRuntime = await requirePublishRuntime(ctx, running.library);
  const activationEditVersion = draft.editVersion;
  const editVersion = nextDraftEditVersion(
    draft.editVersion,
    activationEditVersion,
  );
  const now = Date.now();
  const candidate = await createCurrentCandidateRevision(ctx, {
    libraryId: args.libraryId,
    sourceRevisionId: running.activeRevisionId,
    snapshot: restored,
    rollbackOfRevisionId: source._id,
    createdByClerkUserId: running.clerkUserId,
  });
  const draftRows = await ctx.db
    .query("evidenceLibraryConfigSections")
    .withIndex("by_draftId_and_sectionKey", (query) =>
      query.eq("draftId", draft._id),
    )
    .take(DRAFT_ROWS_REPLACED + 1);
  // Every prior row must go, or the restored draft would carry a stale section.
  if (draftRows.length > DRAFT_ROWS_REPLACED) {
    throw new Error(`The draft has more than ${DRAFT_ROWS_REPLACED} section rows; it can't be restored over until the extra rows are removed.`);
  }
  for (const row of draftRows) await ctx.db.delete(row._id);
  for (const section of restored.sections) {
    await ctx.db.insert("evidenceLibraryConfigSections", {
      kind: "draft",
      libraryId: args.libraryId,
      draftId: draft._id,
      sectionKey: section.sectionKey,
      payload: section.payload,
      payloadByteLength: validateSectionPayload(section.payload),
      contractProvenance: EVIDENCE_LIBRARY_CONFIG_PROVENANCE,
      updatedByClerkUserId: running.clerkUserId,
      updatedAt: now,
    });
  }
  await ctx.db.patch(draft._id, {
    baseRevisionId: candidate.revisionId,
    editVersion,
    ownerConfigurationVersion: CURRENT_OWNER_CONFIGURATION_VERSION,
    contractProvenance: EVIDENCE_LIBRARY_CONFIG_PROVENANCE,
    updatedByClerkUserId: running.clerkUserId,
    updatedAt: now,
  });
  // A community is called what its draft names it, as a save keeps it
  // (./mutations.ts): a version comes back with the name it had.
  const identity = restored.sections.find(
    (section) => section.sectionKey === "identity",
  );
  await ctx.db.patch(args.libraryId, {
    latestRevisionId: candidate.revisionId,
    ...(identity
      ? { name: readEvidenceLibraryIdentityNames(identity.payload, "INVALID_DATA").name }
      : {}),
    updatedByClerkUserId: running.clerkUserId,
    updatedAt: now,
  });
  const operation = await queueConfigurationDeploymentOperation(ctx, {
    libraryId: args.libraryId,
    revisionId: candidate.revisionId,
    idempotencyKey,
    activationEditVersion,
    ...(publishRuntime.kind === "update"
      ? { runtimeUpdate: publishRuntime.runtimeUpdate }
      : {}),
  });
  const started = await claimAndScheduleConfigurationDeployment(ctx, {
    libraryId: args.libraryId,
    operationId: operation.operationId,
  });
  return {
    ...started,
    editVersion,
    revisionKey: candidate.revisionKey,
    revisionNumber: candidate.revisionNumber,
  };
}

async function readRequesterName(
  ctx: QueryCtx,
  clerkUserId: string,
  cache: Map<string, string>,
) {
  const cached = cache.get(clerkUserId);
  if (cached) return cached;
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (query) => query.eq("clerkId", clerkUserId))
    .unique();
  const fullName = [user?.firstName, user?.lastName]
    .filter((part) => part?.trim())
    .join(" ")
    .trim();
  const name = fullName || user?.email || clerkUserId;
  cache.set(clerkUserId, name);
  return name;
}

const versionStatusValidator = v.union(
  v.literal("live"),
  v.literal("previous"),
  v.literal("failed"),
  v.literal("deploying"),
);

const versionKindValidator = v.union(v.literal("runtime"), v.literal("config"));

export const versionRowValidator = v.object({
  operationId: v.id("evidenceLibraryConfigOperations"),
  revisionId: v.id("evidenceLibraryConfigRevisions"),
  revisionKey: v.string(),
  revisionNumber: v.number(),
  createdAt: v.number(),
  by: v.string(),
  changedSections: changedSectionsValidator,
  status: versionStatusValidator,
  kind: versionKindValidator,
  runtimeCommit: v.optional(v.string()),
});

/** What a read of versions has looked up so far, so each revision and each person is read once. */
type VersionReads = {
  revisions: Map<Id<"evidenceLibraryConfigRevisions">, Doc<"evidenceLibraryConfigRevisions"> | null>;
  names: Map<string, string>;
};
const versionReads = (): VersionReads => ({ revisions: new Map(), names: new Map() });

/** The revision a version operation ran, or null when the operation isn't a version or its revision is gone. */
async function versionRevision(ctx: QueryCtx, operation: Doc<"evidenceLibraryConfigOperations">, reads: VersionReads) {
  if (!operation.revisionId || !isVersionOperation(operation)) return null;
  let revision = reads.revisions.get(operation.revisionId);
  if (revision === undefined) {
    revision = await ctx.db.get(operation.revisionId);
    reads.revisions.set(operation.revisionId, revision);
  }
  return revision;
}

/** One version as the Versions section lists it. */
async function versionRow(
  ctx: QueryCtx,
  library: Doc<"evidenceLibraries">,
  operation: Doc<"evidenceLibraryConfigOperations">,
  revision: Doc<"evidenceLibraryConfigRevisions">,
  reads: VersionReads,
) {
  const kind: "runtime" | "config" = operation.runtimeUpdate ? "runtime" : "config";
  const status: "live" | "previous" | "failed" | "deploying" =
    operation.status === "failed"
      ? "failed"
      : operation.status === "succeeded"
        ? library.activeDeploymentOperationId === operation._id
          ? "live"
          : "previous"
        : "deploying";
  // Recorded with the version (./operations.ts), so a page of versions reads no configuration.
  const changedSections = kind === "config" ? (operation.changedSections ?? []) : [];
  const runtimeCommit =
    operation.runtimeUpdate?.to ??
    (operation.receipt && "runtimeCommit" in operation.receipt ? operation.receipt.runtimeCommit : undefined);
  return {
    operationId: operation._id,
    revisionId: revision._id,
    revisionKey: revision.revisionKey,
    revisionNumber: revision.revisionNumber,
    createdAt: operation.createdAt,
    by: await readRequesterName(ctx, operation.requestedByClerkUserId, reads.names),
    changedSections,
    status,
    kind,
    ...(runtimeCommit === undefined ? {} : { runtimeCommit }),
  };
}

/**
 * Most versions one page holds, and the operations one read of it passes over looking for them.
 * ponytail: an operation keeps its deployment's encrypted configuration, so its row can be near
 * the 1 MiB a document may hold, and a read may take 16 MiB: 14 rows is what fits. A page that
 * meets more than four operations that aren't versions comes back short, with more to show.
 * Keeping the saved configuration off the operation row would let a read pass over many more.
 */
const VERSIONS_PAGE_MAX = 10;
const VERSION_ROWS_READ = 14;

/** One row per setup, publish or software update, newest first, a page at a time. */
export const { browser: listVersionRows, delegated: listVersionRowsForAccess } = sessionQuery({
  connection: {
    path: "evidenceLibraries/versions:listVersionRows",
    description:
      `Lists an Evidence Community's versions, for an owner, newest first, up to ${VERSIONS_PAGE_MAX} a page: one for its launch and for each time its draft was put live, its software was updated or an earlier version was restored. ` +
      "Each has its `status` (live, previous, failed or deploying), its `kind` (config for settings, runtime for a software update, with `runtimeCommit` the software it runs), when it was made and `by` whom, and the `changedSections` of its settings. " +
      "`revisionId` is the settings it carried: evidenceLibraries/assistant:revision reads them, and evidenceLibraries/versions:restoreRevision brings them back. `operationId` is what evidenceLibraries/configurationDeployment:retryConfigurationDeployment takes for a failed one.",
  },
  args: { libraryId: v.id("evidenceLibraries"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(versionRowValidator),
  handler: async (ctx, args) => {
    const access = await requireEvidenceLibraryAccess(ctx, args.libraryId, "manage");
    const reads = versionReads();
    return await stream(ctx.db, schema)
      .query("evidenceLibraryConfigOperations")
      .withIndex("by_libraryId_and_createdAt", (query) => query.eq("libraryId", args.libraryId))
      .order("desc")
      .filterWith(async (operation) => (await versionRevision(ctx, operation, reads)) !== null)
      .map(async (operation) => versionRow(ctx, access.library, operation, (await versionRevision(ctx, operation, reads))!, reads))
      .paginate({ ...args.paginationOpts, numItems: Math.min(args.paginationOpts.numItems, VERSIONS_PAGE_MAX), maximumRowsRead: VERSION_ROWS_READ });
  },
});

/** How many versions a library has, kept as its operations are recorded (lib/listCounts.ts). */
export const countVersions = query({
  args: { libraryId: v.id("evidenceLibraries") },
  returns: v.number(),
  handler: async (ctx, args) => {
    await requireEvidenceLibraryAccess(ctx, args.libraryId, "manage");
    return await countOf(ctx, libraryVersionsOf(args.libraryId));
  },
});

export const { browser: startRuntimeUpdate, delegated: startRuntimeUpdateForAccess } = sessionMutation({
  connection: {
    path: "evidenceLibraries/versions:startRuntimeUpdate",
    description:
      "Updates a running Evidence Community to the latest release of its software, for an owner, as its Versions section's Update does. evidenceLibraries/updates:check says which release that is and what it changes, and must have run in the last ten minutes: without it, or when the community already runs the latest, this is refused. " +
      "The site is deployed again on the new software, which takes a few minutes, and its settings stay as they are. Returns the release it moves `from` and `to`. It runs on: evidenceLibraries/assistant:draft shows it as `underway`, or `failed` if it fails, when the community stays on the software it had.",
    outsideEffect: true,
  },
  args: { libraryId: v.id("evidenceLibraries") },
  returns: v.object({
    operationId: v.id("evidenceLibraryConfigOperations"),
    revisionId: v.id("evidenceLibraryConfigRevisions"),
    status: v.literal("running"),
    from: v.string(),
    to: v.string(),
  }),
  handler: async (ctx, args): ReturnType<typeof startEvidenceLibraryRuntimeUpdate> => {
    await refuseApps(ctx);
    return await startEvidenceLibraryRuntimeUpdate(ctx, args);
  },
});

export const startRuntimeRollback = internalMutation({
  args: { libraryId: v.id("evidenceLibraries") },
  returns: v.object({
    operationId: v.id("evidenceLibraryConfigOperations"),
    revisionId: v.id("evidenceLibraryConfigRevisions"),
    status: v.literal("running"),
    from: v.string(),
    to: v.string(),
  }),
  handler: async (ctx, args) => {
    const library = await ctx.db.get(args.libraryId);
    const binding = library?.runtimeBindingId
      ? await ctx.db.get(library.runtimeBindingId)
      : null;
    if (
      !library?.activeRevisionId ||
      library.state !== "active" ||
      !binding ||
      binding.libraryId !== args.libraryId ||
      binding.state !== "ready"
    ) {
      throw createError("CONFLICT", "This community is not running yet");
    }
    const previous = binding.previousRuntime;
    if (
      !previous ||
      !/^[a-f0-9]{40}$/u.test(previous.commit) ||
      !isRuntimeImageReference(previous.image)
    ) {
      throw createError(
        "CONFLICT",
        "This community does not have an earlier software release to restore",
      );
    }
    if (
      previous.commit === binding.runtimeCommit &&
      previous.image === binding.runtimeImage
    ) {
      throw createError("CONFLICT", "The earlier software is already live");
    }
    // A publish that also moved the library onto this software did so because
    // the earlier software could not read those settings. Settings restored
    // from before that publish are readable again.
    const arrivals = await ctx.db
      .query("evidenceLibraryConfigOperations")
      .withIndex("by_libraryId_and_failed_runtime", (query) =>
        query
          .eq("libraryId", args.libraryId)
          .eq("status", "succeeded")
          .eq("runtimeUpdate.to", binding.runtimeCommit)
          .eq("runtimeUpdate.toImage", binding.runtimeImage),
      )
      .take(RUNTIME_ARRIVALS_READ + 1);
    const arrival = arrivals.slice(0, RUNTIME_ARRIVALS_READ).find(
      (operation) =>
        operation.activationEditVersion !== undefined &&
        operation.runtimeUpdate?.from === previous.commit,
    );
    // Calling the settings readable on a partial read could put software back under settings it can't read.
    if (!arrival && arrivals.length > RUNTIME_ARRIVALS_READ) {
      throw createError(
        "CONFLICT",
        `This community has moved onto its current software more than ${RUNTIME_ARRIVALS_READ} times, too many to check its settings against the earlier software`,
      );
    }
    const arrivalRevision = arrival?.revisionId
      ? await ctx.db.get(arrival.revisionId)
      : null;
    const live = await ctx.db.get(library.activeRevisionId);
    const restored = live?.rollbackOfRevisionId
      ? await ctx.db.get(live.rollbackOfRevisionId)
      : null;
    if (
      arrivalRevision &&
      !(restored && restored.revisionNumber < arrivalRevision.revisionNumber)
    ) {
      throw createError(
        "CONFLICT",
        "The live settings need the current software; restore settings from before that publish first",
      );
    }
    await requireNoActiveConfigurationDeployment(ctx, args.libraryId);
    const operation = await queueInternalRuntimeRollbackOperation(ctx, {
      libraryId: args.libraryId,
      revisionId: library.activeRevisionId,
      idempotencyKey:
        `runtime-rollback:${library.activeRevisionId}:` +
        `${binding.runtimeCommit}:${binding.runtimeImage}:` +
        `${previous.commit}:${previous.image}`,
      runtimeUpdate: {
        from: binding.runtimeCommit,
        fromImage: binding.runtimeImage,
        to: previous.commit,
        toImage: previous.image,
      },
    });
    const started = await claimAndScheduleInternalConfigurationDeployment(ctx, {
      libraryId: args.libraryId,
      operationId: operation.operationId,
    });
    return {
      ...started,
      from: binding.runtimeCommit,
      to: previous.commit,
    };
  },
});

export const { browser: restoreRevision, delegated: restoreRevisionForAccess } = sessionMutation({
  connection: {
    path: "evidenceLibraries/versions:restoreRevision",
    description:
      "Brings an earlier version of a running Evidence Community's settings back, for an owner: `revisionId` of a version evidenceLibraries/versions:listVersionRows lists. Its settings go live again as a new version, and they replace the draft, so changes in the draft that were never put live are lost. " +
      "The community keeps the address it answers on today, whatever address that version had. The software it runs stays, unless those settings need a newer one, which then comes with it. Returns the new version and the draft's new `editVersion`. It runs on, and evidenceLibraries/assistant:draft shows how it stands.",
    outsideEffect: true,
  },
  args: {
    libraryId: v.id("evidenceLibraries"),
    revisionId: v.id("evidenceLibraryConfigRevisions"),
  },
  returns: v.object({
    operationId: v.id("evidenceLibraryConfigOperations"),
    revisionId: v.id("evidenceLibraryConfigRevisions"),
    status: v.literal("running"),
    editVersion: v.number(),
    revisionKey: v.string(),
    revisionNumber: v.number(),
  }),
  handler: async (ctx, args): ReturnType<typeof restoreEvidenceLibraryRevision> => {
    await refuseApps(ctx);
    return await restoreEvidenceLibraryRevision(ctx, args);
  },
});

export const startAddressMove = internalMutation({
  args: {
    libraryId: v.id("evidenceLibraries"),
    candidate: evidenceLibraryAddressCandidateValidator,
    ...actingArg,
  },
  returns: v.object({
    operationId: v.id("evidenceLibraryConfigOperations"),
    revisionId: v.id("evidenceLibraryConfigRevisions"),
    status: v.literal("running"),
    movedFrom: v.string(),
    movedTo: v.string(),
  }),
  handler: async (caller, { actingAs, ...args }) => await startEvidenceLibraryAddressMove(await signedInAs(caller, actingAs), args),
});

/**
 * Publishes the live revision again. Coolify writes the proxy rules into the
 * container, so a domain only becomes live through a deployment.
 */
export const startDomainDeployment = internalMutation({
  args: {
    libraryId: v.id("evidenceLibraries"),
    domainId: v.id("evidenceLibraryDomains"),
    /** The domain's change count, so one key never names two changes. */
    generation: v.number(),
    /** The lease this change holds, checked again when the deployment ends. */
    token: v.string(),
    host: v.string(),
    reason: v.union(
      v.literal("attach"),
      v.literal("detach"),
      v.literal("canonical"),
    ),
    ...actingArg,
  },
  returns: v.object({
    operationId: v.id("evidenceLibraryConfigOperations"),
    revisionId: v.id("evidenceLibraryConfigRevisions"),
    status: v.literal("running"),
  }),
  handler: async (caller, args) => {
    const ctx = await signedInAs(caller, args.actingAs);
    const running = await requireRunningLibrary(ctx, args.libraryId);
    // Checked before anything is queued or written: an action that was
    // overtaken while it worked must not replace a newer handoff.
    const row = await ctx.db.get("evidenceLibraryDomains", args.domainId);
    if (!row || row.libraryId !== args.libraryId || row.host !== args.host) {
      throw createError("NOT_FOUND", "That domain is no longer there");
    }
    requireTransition(row, args.token);
    if (row.generation !== args.generation) {
      throw createError("CONFLICT", "Another change to that domain is running");
    }
    await requireNoActiveConfigurationDeployment(ctx, args.libraryId);
    const source = await loadRevisionConfigurationSnapshot(
      ctx,
      running.activeRevisionId,
      { requireComplete: true },
    );
    const address =
      args.reason === "canonical" ? `https://${args.host}` : undefined;
    const operationSnapshot = address
      ? snapshotWithIdentityAddress(source.migration.snapshot, address)
      : source.migration.snapshot;
    requireValidCurrentSnapshot(
      operationSnapshot,
      address ??
        running.binding.canonicalBaseUrl ??
        running.binding.targetBaseUrl,
    );
    const idempotencyKey =
      `domain:${running.activeRevisionId}:v${CURRENT_OWNER_CONFIGURATION_VERSION}:` +
      `${args.domainId}:${args.reason}:${args.generation}:${args.host}:${address ?? ""}`;
    const operation = await queueCandidateOperation(ctx, {
      libraryId: args.libraryId,
      sourceRevisionId: running.activeRevisionId,
      snapshot: source.migration.snapshot,
      forceCandidate:
        source.header.ownerConfigurationVersion !==
        CURRENT_OWNER_CONFIGURATION_VERSION,
      updateIdentityTo: address,
      idempotencyKey,
      domainChange: {
        host: args.host,
        domainId: args.domainId,
        reason: args.reason,
        token: args.token,
        ...(address === undefined ? {} : { address }),
      },
    });
    // Written before the worker is booked, and in the same transaction, so
    // there is never a moment when a deployment is running and the domain
    // does not know which change is holding it.
    await ctx.db.patch(args.domainId, {
      pendingDeployment: {
        operationId: operation.operationId,
        token: args.token,
        phase: args.reason,
      },
      deploymentPending: undefined,
      updatedAt: Date.now(),
    });
    return await claimAndScheduleConfigurationDeployment(ctx, {
      libraryId: args.libraryId,
      operationId: operation.operationId,
    });
  },
});

/** Publishes every newly verified host in one proxy deployment. */
export const startDomainDeploymentBatch = internalMutation({
  args: {
    libraryId: v.id("evidenceLibraries"),
    changes: v.array(
      v.object({
        domainId: v.id("evidenceLibraryDomains"),
        generation: v.number(),
        token: v.string(),
        host: v.string(),
      }),
    ),
    ...actingArg,
  },
  returns: v.object({
    operationId: v.id("evidenceLibraryConfigOperations"),
    revisionId: v.id("evidenceLibraryConfigRevisions"),
    status: v.literal("running"),
  }),
  handler: async (caller, args) => {
    const ctx = await signedInAs(caller, args.actingAs);
    if (
      args.changes.length < 1 ||
      args.changes.length > MAX_EVIDENCE_LIBRARY_DOMAINS
    ) {
      throw createError("VALIDATION_ERROR", "Invalid domain deployment batch");
    }
    const running = await requireRunningLibrary(ctx, args.libraryId);
    const ordered = [...args.changes].sort((left, right) =>
      left.host.localeCompare(right.host),
    );
    for (const change of ordered) {
      const row = await ctx.db.get(change.domainId);
      if (
        !row ||
        row.libraryId !== args.libraryId ||
        row.host !== change.host
      ) {
        throw createError("NOT_FOUND", "That domain is no longer there");
      }
      requireTransition(row, change.token);
      if (row.generation !== change.generation) {
        throw createError(
          "CONFLICT",
          "Another change to that domain is running",
        );
      }
    }
    await requireNoActiveConfigurationDeployment(ctx, args.libraryId);
    const source = await loadRevisionConfigurationSnapshot(
      ctx,
      running.activeRevisionId,
      { requireComplete: true },
    );
    requireValidCurrentSnapshot(
      source.migration.snapshot,
      running.binding.canonicalBaseUrl ?? running.binding.targetBaseUrl,
    );
    const signature = ordered
      .map(
        ({ domainId, generation, host }) => `${domainId}:${generation}:${host}`,
      )
      .join(",");
    const anchor = ordered[0]!;
    const operation = await queueCandidateOperation(ctx, {
      libraryId: args.libraryId,
      sourceRevisionId: running.activeRevisionId,
      snapshot: source.migration.snapshot,
      forceCandidate:
        source.header.ownerConfigurationVersion !==
        CURRENT_OWNER_CONFIGURATION_VERSION,
      idempotencyKey:
        `domains:${running.activeRevisionId}:` +
        `v${CURRENT_OWNER_CONFIGURATION_VERSION}:${signature}`,
      domainChange: {
        host: anchor.host,
        domainId: anchor.domainId,
        reason: "attach",
        token: anchor.token,
      },
    });
    const now = Date.now();
    for (const change of ordered) {
      await ctx.db.patch(change.domainId, {
        pendingDeployment: {
          operationId: operation.operationId,
          token: change.token,
          phase: "attach",
        },
        deploymentPending: undefined,
        updatedAt: now,
      });
    }
    return await claimAndScheduleConfigurationDeployment(ctx, {
      libraryId: args.libraryId,
      operationId: operation.operationId,
    });
  },
});

/**
 * Sends the platform address to a custom domain, or back to itself.
 *
 * Nothing is written here. The change travels on the operation and is only
 * written down once the deployment carrying it is live, so a failed
 * deployment never leaves OpenScholar claiming an address the site does not
 * answer on.
 *
 * The library's address is also where people sign in, so everyone signed in
 * is signed out by this. The platform address is never released: it keeps
 * redirecting for ever, because DOI landing pages already registered point
 * at it.
 */
export const { browser: setDomainPrimary, delegated: setDomainPrimaryForAccess } = sessionMutation({
  connection: {
    path: "evidenceLibraries/versions:setDomainPrimary",
    description:
      "Changes straight away which address a running Evidence Community calls its own, for an owner, without waiting for its draft to be put live: with `primary` true the working domain `domainId` becomes its address; with false the community goes back from that domain to the address Openscholar gave it, which is the way out when a main domain has stopped answering (evidenceLibraries/updates:getAddressNotice). " +
      "The community's address is also where its readers sign in, so everyone signed in there is signed out. The address Openscholar gave it keeps redirecting whichever is chosen. To change it with the draft's next version instead, use evidenceLibraries/domains:chooseMainAddress. Returns the `address` it moves to; it runs on, and evidenceLibraries/assistant:draft shows how it stands.",
    outsideEffect: true,
  },
  args: {
    libraryId: v.id("evidenceLibraries"),
    domainId: v.id("evidenceLibraryDomains"),
    primary: v.boolean(),
  },
  returns: v.object({
    operationId: v.id("evidenceLibraryConfigOperations"),
    revisionId: v.id("evidenceLibraryConfigRevisions"),
    status: v.literal("running"),
    address: v.string(),
  }),
  handler: async (ctx, args) => {
    await refuseApps(ctx);
    const running = await requireRunningLibrary(ctx, args.libraryId);
    await requireNoActiveConfigurationDeployment(ctx, args.libraryId);
    const row = await ctx.db.get("evidenceLibraryDomains", args.domainId);
    if (!row || row.libraryId !== args.libraryId) {
      throw createError("NOT_FOUND", "That domain is not on this community");
    }
    // Switching one on needs a working domain. Switching the current one
    // off must always be possible: a domain that stopped working is exactly
    // when an owner needs the platform address back.
    if (args.primary && row.state !== "active") {
      throw createError(
        "CONFLICT",
        "The domain has to be working before it can become the address",
      );
    }
    if (!args.primary && row.role !== "primary") {
      throw createError("CONFLICT", "That domain is not the community's address");
    }
    // The same lease every other change to this domain takes, so becoming
    // the library's address cannot race a check or a removal. It is held
    // until the deployment carrying it settles the row.
    const claimed = await claimDomainTransitionRow(ctx, row, "canonical");
    const address = args.primary
      ? `https://${row.host}`
      : running.binding.targetBaseUrl;
    const source = await loadRevisionConfigurationSnapshot(
      ctx,
      running.activeRevisionId,
      { requireComplete: true },
    );
    const operationSnapshot = snapshotWithIdentityAddress(
      source.migration.snapshot,
      address,
    );
    requireValidCurrentSnapshot(operationSnapshot, address);
    const idempotencyKey =
      `domain:${running.activeRevisionId}:v${CURRENT_OWNER_CONFIGURATION_VERSION}:` +
      `${args.domainId}:canonical:${claimed.generation}:${row.host}:${address}`;
    // The running site takes a new address through the one it answers on
    // now. Only the platform address is always reachable: a custom domain
    // can have lost its records or its certificate while still counting as
    // working, so leaving one goes through a deployment.
    const leaving = (
      await ctx.db
        .query("evidenceLibraryDomains")
        .withIndex("by_libraryId", (index) =>
          index.eq("libraryId", args.libraryId),
        )
        .take(MAX_EVIDENCE_LIBRARY_DOMAINS)
    ).find((entry) => entry.role === "primary");
    const redeploy = leaving !== undefined;
    // The lease is taken now, and held until the deployment carrying this
    // change settles the row.
    await claimed.write();
    const operation = await queueCandidateOperation(ctx, {
      libraryId: args.libraryId,
      sourceRevisionId: running.activeRevisionId,
      snapshot: source.migration.snapshot,
      forceCandidate:
        source.header.ownerConfigurationVersion !==
        CURRENT_OWNER_CONFIGURATION_VERSION,
      updateIdentityTo: address,
      idempotencyKey,
      domainChange: {
        host: row.host,
        domainId: args.domainId,
        reason: "canonical",
        address,
        ...(redeploy ? { redeploy: true as const } : {}),
        token: claimed.token,
      },
    });
    // An address changed straight away replaces whatever the owner had
    // chosen for the next activation.
    const draft = await ctx.db
      .query("evidenceLibraryConfigDrafts")
      .withIndex("by_libraryId", (index) =>
        index.eq("libraryId", args.libraryId),
      )
      .unique();
    if (draft && draft.mainDomainId !== undefined) {
      await ctx.db.patch(draft._id, { mainDomainId: undefined });
    }
    // The deployment is recorded on the domain before the worker is booked,
    // exactly as attaching and removing do, so the change holds it for as
    // long as the deployment runs rather than for an action's lease.
    await ctx.db.patch(args.domainId, {
      pendingDeployment: {
        operationId: operation.operationId,
        token: claimed.token,
        phase: "canonical",
      },
      deploymentPending: undefined,
      updatedAt: Date.now(),
    });
    const started = await claimAndScheduleConfigurationDeployment(ctx, {
      libraryId: args.libraryId,
      operationId: operation.operationId,
    });
    return { ...started, address };
  },
});

/**
 * Writes down the library's new address, once the deployment carrying it is
 * live. `targetBaseUrl` never moves: the platform address keeps redirecting.
 */
export async function applyEvidenceLibraryCanonicalAddress(
  ctx: MutationCtx,
  args: {
    libraryId: Id<"evidenceLibraries">;
    domainId: Id<"evidenceLibraryDomains">;
    address: string;
  },
): Promise<void> {
  const library = await ctx.db.get("evidenceLibraries", args.libraryId);
  const binding = library?.runtimeBindingId
    ? await ctx.db.get(
        "evidenceLibraryRuntimeBindings",
        library.runtimeBindingId,
      )
    : null;
  if (!library || !binding) return;
  const primary = args.address !== binding.targetBaseUrl;
  const draft = await ctx.db
    .query("evidenceLibraryConfigDrafts")
    .withIndex("by_libraryId", (query) => query.eq("libraryId", args.libraryId))
    .unique();
  let draftSnapshot = draft
    ? await loadDraftConfigurationSnapshot(ctx, draft._id, {
        requireComplete: false,
      })
    : null;
  if (draftSnapshot) {
    await persistDraftConfigurationSnapshot(ctx, draftSnapshot);
    draftSnapshot = await loadDraftConfigurationSnapshot(ctx, draft!._id, {
      requireComplete: false,
    });
  }
  const draftIdentity = draftSnapshot?.sections.find(
    (section) => section.sectionKey === "identity",
  );
  await ctx.db.patch(binding._id, {
    canonicalBaseUrl: primary ? args.address : undefined,
    updatedAt: Date.now(),
  });
  await moveIdentityBaseUrl(
    ctx,
    draftIdentity ?? null,
    args.address,
    draftSnapshot?.migration.snapshot.sections.find(
      (section) => section.sectionKey === "identity",
    )?.payload,
  );
  // Only one domain at a time may be the library's address; the others
  // keep sending visitors to it.
  const rows = await ctx.db
    .query("evidenceLibraryDomains")
    .withIndex("by_libraryId", (query) => query.eq("libraryId", args.libraryId))
    .take(MAX_EVIDENCE_LIBRARY_DOMAINS);
  for (const entry of rows) {
    const role =
      primary && entry._id === args.domainId ? "primary" : "redirect";
    if (entry.role !== role) {
      await ctx.db.patch(entry._id, { role, updatedAt: Date.now() });
    }
  }
}

