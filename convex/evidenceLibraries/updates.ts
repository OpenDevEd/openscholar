import { internal } from "../_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
  query,
  type ActionCtx,
  type QueryCtx,
} from "../lib/functions";
import { actingArg, sessionAction, sessionQuery, signedInAs } from "../lib/userActions";
import type { Doc } from "../_generated/dataModel";
import { v } from "convex/values";
import { createError } from "../lib/errors";
import { EVIDENCE_LIBRARY_CONFIG_PROVENANCE } from "../../lib/evidence-libraries/configuration/contract";
import {
  readEvidenceLibraryAccess,
  requireEvidenceLibraryAccess,
} from "./access";
import { probeEvidenceLibraryAddress } from "./readinessClient";
import {
  fetchRuntimeRelease,
  isFreshRuntimeRelease,
  RELEASE_CHECK_WITHDRAWN,
  RuntimeReleaseError,
  runtimeIncludesCommit,
} from "./runtimeReleases";
import {
  evidenceLibraryAddressStateValidator,
  runtimeContractSupportValidator,
  runtimeReleaseChangesValidator,
  runtimeReleasesValidator,
} from "./validators";

const CONTRACT_COMMIT = EVIDENCE_LIBRARY_CONFIG_PROVENANCE.commit;

const runtimeUpdateStateValidator = v.object({
  running: v.string(),
  latest: v.string(),
  latestImage: v.string(),
  changes: runtimeReleaseChangesValidator,
  releases: runtimeReleasesValidator,
  checkedAt: v.number(),
  contractSupport: v.optional(runtimeContractSupportValidator),
});

type RuntimeUpdateState = {
  running: string;
  latest: string;
  latestImage: string;
  changes: { sha: string; message: string }[];
  releases: { commit: string; summary: string; notes: string[] }[];
  checkedAt: number;
  contractSupport?: { commit: string; running: boolean; latest: boolean };
};

export const readRunningRelease = internalQuery({
  args: { libraryId: v.id("evidenceLibraries"), ...actingArg },
  returns: v.object({
    running: v.string(),
    bindingId: v.id("evidenceLibraryRuntimeBindings"),
    address: v.string(),
    cached: v.union(v.null(), runtimeUpdateStateValidator),
  }),
  handler: async (ctx, args) => {
    const access = await requireEvidenceLibraryAccess(
      await signedInAs(ctx, args.actingAs),
      args.libraryId,
      "manage",
    );
    const binding = access.library.runtimeBindingId
      ? await ctx.db.get(access.library.runtimeBindingId)
      : null;
    if (
      !binding ||
      binding.libraryId !== args.libraryId ||
      !("runtimeCommit" in binding)
    ) {
      throw createError("CONFLICT", "This community is not running yet");
    }
    const running = binding.runtimeCommit;
    return {
      running,
      bindingId: binding._id,
      address: binding.canonicalBaseUrl ?? binding.targetBaseUrl,
      cached: await storedRelease(ctx, running),
    };
  },
});

/** The last check's answer for software `running`, as it was stored; null before the first, or for a row from before releases were kept. */
async function storedRelease(ctx: QueryCtx, running: string): Promise<RuntimeUpdateState | null> {
  const cached = await ctx.db
    .query("evidenceLibraryRuntimeReleases")
    .withIndex("by_running", (query) => query.eq("running", running))
    .first();
  return cached &&
    typeof cached.latestImage === "string" &&
    cached.releases !== undefined
    ? {
        running,
        latest: cached.latest,
        latestImage: cached.latestImage,
        changes: cached.changes,
        releases: cached.releases,
        checkedAt: cached.checkedAt,
        ...(cached.contractSupport
          ? { contractSupport: cached.contractSupport }
          : {}),
      }
    : null;
}

/**
 * What the last software check said about what the library runs, for the Versions summary to show at its full size
 * from the first frame while the page checks again; null for a library not running yet, or never checked.
 */
export const lastCheck = query({
  args: { libraryId: v.id("evidenceLibraries") },
  returns: v.union(v.null(), runtimeUpdateStateValidator),
  handler: async (ctx, args) => {
    const access = await requireEvidenceLibraryAccess(ctx, args.libraryId, "manage");
    const binding = access.library.runtimeBindingId ? await ctx.db.get(access.library.runtimeBindingId) : null;
    if (!binding || binding.libraryId !== args.libraryId || !("runtimeCommit" in binding)) return null;
    return await storedRelease(ctx, binding.runtimeCommit);
  },
});

export const saveRuntimeRelease = internalMutation({
  args: runtimeUpdateStateValidator,
  returns: v.null(),
  handler: async (ctx, args) => {
    // Two cold checks can race here. Reading the first row and patching it
    // keeps the later reads deterministic even if a second row exists.
    const existing = await ctx.db
      .query("evidenceLibraryRuntimeReleases")
      .withIndex("by_running", (query) => query.eq("running", args.running))
      .first();
    if (existing) {
      // Replaced whole, so a contract answer never outlives the release it
      // was about.
      await ctx.db.replace(existing._id, args);
    } else {
      await ctx.db.insert("evidenceLibraryRuntimeReleases", args);
    }
    return null;
  },
});

async function refreshRuntimeRelease(
  ctx: ActionCtx,
  running: string,
  fallback?: RuntimeUpdateState,
): Promise<RuntimeUpdateState> {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    // The owner sees a plain message; the setup detail stays in the log.
    console.error("GITHUB_TOKEN is not configured on this deployment");
    throw createError("INVALID_DATA", "Updates cannot be checked right now.");
  }
  let release;
  try {
    release = await fetchRuntimeRelease({ running, token });
  } catch (error) {
    if (error instanceof RuntimeReleaseError) {
      if (error.code === "RUNTIME_IMAGE_UNAVAILABLE" && fallback) {
        const checkedFallback = { ...fallback, checkedAt: Date.now() };
        await ctx.runMutation(
          internal.evidenceLibraries.updates.saveRuntimeRelease,
          checkedFallback,
        );
        return checkedFallback;
      }
      throw createError("INVALID_DATA", error.message, { reason: error.code });
    }
    throw error;
  }
  const contractSupport = await readContractSupport(
    running,
    release.latest,
    token,
  );
  const state = {
    running,
    latest: release.latest,
    latestImage: release.image,
    changes: release.changes,
    releases: release.releases,
    checkedAt: Date.now(),
    ...(contractSupport ? { contractSupport } : {}),
  };
  await ctx.runMutation(
    internal.evidenceLibraries.updates.saveRuntimeRelease,
    state,
  );
  return state;
}

/**
 * Whether the running software, and failing that the latest release, read
 * OpenScholar's configuration contract. Unknown when GitHub cannot say; the
 * update check itself still answers.
 */
async function readContractSupport(
  running: string,
  latest: string,
  token: string,
): Promise<RuntimeUpdateState["contractSupport"]> {
  try {
    const reads = (runtime: string) =>
      runtimeIncludesCommit({ runtime, commit: CONTRACT_COMMIT, token });
    const runningReads = await reads(running);
    return {
      commit: CONTRACT_COMMIT,
      running: runningReads,
      // Only asked when the running software is too old: it names the release
      // a publish would move the library to.
      latest:
        runningReads || latest === running ? runningReads : await reads(latest),
    };
  } catch (error) {
    if (!(error instanceof RuntimeReleaseError)) throw error;
    console.error("[evidence-library] contract support check failed", {
      code: error.code,
    });
    return undefined;
  }
}

export type PublishRuntime =
  | { kind: "current" }
  | { kind: "unreleased" }
  | {
      kind: "update";
      runtimeUpdate: {
        from: string;
        to: string;
        fromImage: string;
        toImage: string;
      };
    };

/** Known support for the pinned configuration contract on the running image. */
export async function readRunningContractSupport(
  ctx: QueryCtx,
  library: Doc<"evidenceLibraries">,
): Promise<boolean | null> {
  const binding = library.runtimeBindingId
    ? await ctx.db.get(
        "evidenceLibraryRuntimeBindings",
        library.runtimeBindingId,
      )
    : null;
  if (
    !binding ||
    binding.libraryId !== library._id ||
    binding.state !== "ready"
  )
    return null;
  const release = await ctx.db
    .query("evidenceLibraryRuntimeReleases")
    .withIndex("by_running", (query) =>
      query.eq("running", binding.runtimeCommit),
    )
    .first();
  return release?.contractSupport?.commit === CONTRACT_COMMIT
    ? release.contractSupport.running
    : null;
}

/**
 * What a publish needs from the library's software. Software older than
 * OpenScholar's configuration contract refuses the fields it does not know,
 * so the publish moves the library to the latest release in the same step.
 * When the release row has not been checked against this contract, the
 * publish goes ahead on the software the library runs.
 */
export async function readPublishRuntime(
  ctx: QueryCtx,
  library: Doc<"evidenceLibraries">,
): Promise<PublishRuntime> {
  const binding = library.runtimeBindingId
    ? await ctx.db.get(
        "evidenceLibraryRuntimeBindings",
        library.runtimeBindingId,
      )
    : null;
  if (
    !binding ||
    binding.libraryId !== library._id ||
    binding.state !== "ready"
  ) {
    return { kind: "current" };
  }
  const release = await ctx.db
    .query("evidenceLibraryRuntimeReleases")
    .withIndex("by_running", (query) =>
      query.eq("running", binding.runtimeCommit),
    )
    .first();
  const support = release?.contractSupport;
  if (!release || support?.commit !== CONTRACT_COMMIT || support.running) {
    return { kind: "current" };
  }
  // A withdrawn check may name a release that was just pulled back. Its answer
  // comes when the configuration page next opens, or "Check again".
  if (
    !support.latest ||
    release.latest === binding.runtimeCommit ||
    release.checkedAt === RELEASE_CHECK_WITHDRAWN
  ) {
    return { kind: "unreleased" };
  }
  return {
    kind: "update",
    runtimeUpdate: {
      from: binding.runtimeCommit,
      to: release.latest,
      fromImage: binding.runtimeImage,
      toImage: release.latestImage,
    },
  };
}

/**
 * readPublishRuntime for a publish or restore about to be queued: refused
 * while the release that can read the configuration is still going out.
 */
export async function requirePublishRuntime(
  ctx: QueryCtx,
  library: Doc<"evidenceLibraries">,
): Promise<Exclude<PublishRuntime, { kind: "unreleased" }>> {
  const runtime = await readPublishRuntime(ctx, library);
  if (runtime.kind === "unreleased") {
    throw createError(
      "CONFLICT",
      "These changes need Evidence Community software that is still being released. Try again in a few minutes.",
    );
  }
  return runtime;
}

/** For the publish dialog: whether publishing also updates the software. */
export const publishRuntime = query({
  args: { libraryId: v.id("evidenceLibraries") },
  returns: v.union(
    v.literal("current"),
    v.literal("update"),
    v.literal("unreleased"),
  ),
  handler: async (ctx, args) => {
    const access = await readEvidenceLibraryAccess(
      ctx,
      args.libraryId,
      "manage",
    );
    if (!access || access.library.state !== "active") return "current";
    return (await readPublishRuntime(ctx, access.library)).kind;
  },
});

export const saveAddressState = internalMutation({
  args: {
    bindingId: v.id("evidenceLibraryRuntimeBindings"),
    // The address that was asked. A move can land while the check runs, and
    // an answer about the old address must not be written to the new one.
    askedAddress: v.string(),
    addressState: evidenceLibraryAddressStateValidator,
    checkedAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const binding = await ctx.db.get(
      "evidenceLibraryRuntimeBindings",
      args.bindingId,
    );
    if (
      !binding ||
      (binding.canonicalBaseUrl ?? binding.targetBaseUrl) !== args.askedAddress
    ) {
      return null;
    }
    // `updatedAt` stays as it is: a running publish compares it against the
    // binding it started from.
    await ctx.db.patch(args.bindingId, {
      addressState: args.addressState,
      addressCheckedAt: args.checkedAt,
    });
    return null;
  },
});

// Asks one library address who serves it and stores the answer. Runs on its
// own so a dead address never holds up the page.
export const checkAddress = internalAction({
  args: {
    bindingId: v.id("evidenceLibraryRuntimeBindings"),
    address: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const address = await probeEvidenceLibraryAddress({
      targetBaseUrl: args.address,
    });
    await ctx.runMutation(internal.evidenceLibraries.updates.saveAddressState, {
      bindingId: args.bindingId,
      askedAddress: args.address,
      addressState: address.state,
      checkedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Called when the configuration page opens. Answers from the release row when
 * it is under ten minutes old, unless the owner explicitly refreshes. The
 * address check is started here but never waited for; its answer reaches the
 * page through the binding row.
 */
export const { browser: check, delegated: checkForAccess } = sessionAction({
  connection: {
    path: "evidenceLibraries/updates:check",
    description:
      "Checks whether a running Evidence Community's software has a newer release, for an owner: `running` is the release it runs and `latest` the newest one, each a commit, the same when it is up to date. `releases` says what each release between them brings, in a summary and notes, and `changes` lists their commits. " +
      "An answer under ten minutes old is given again unless `refresh` is true. evidenceLibraries/versions:startRuntimeUpdate moves the community to `latest`, and takes this check first. It also starts a check of the community's address, whose answer evidenceLibraries/updates:getAddressNotice reads.",
  },
  args: {
    libraryId: v.id("evidenceLibraries"),
    refresh: v.optional(v.boolean()),
  },
  returns: runtimeUpdateStateValidator,
  handler: async (ctx, args, acting): Promise<RuntimeUpdateState> => {
    const state = await ctx.runQuery(
      internal.evidenceLibraries.updates.readRunningRelease,
      { libraryId: args.libraryId, ...acting },
    );
    await ctx.scheduler.runAfter(
      0,
      internal.evidenceLibraries.updates.checkAddress,
      { address: state.address, bindingId: state.bindingId },
    );
    // A row checked against another contract, or before contracts were
    // checked, cannot tell a publish what it needs, so GitHub is asked again.
    // So is one where no release reads the contract yet: the owner was told
    // to try again in a few minutes, and the release may be out by then.
    const support = state.cached?.contractSupport;
    if (
      !args.refresh &&
      state.cached &&
      isFreshRuntimeRelease(state.cached.checkedAt, Date.now()) &&
      support?.commit === CONTRACT_COMMIT &&
      (support.running || support.latest)
    ) {
      return state.cached;
    }
    return await refreshRuntimeRelease(
      ctx,
      state.running,
      state.cached ?? undefined,
    );
  },
});

/**
 * What the pages have to say about addresses. A library that is still setting
 * up reports the address it came from, so the owner sees why the address next
 * to it is not the one they reserved. A live library reports the address it
 * runs on and who last answered there, when that was not this library.
 */
const addressNoticeValidator = v.object({
  libraryId: v.id("evidenceLibraries"),
  address: v.string(),
  movedFrom: v.union(v.string(), v.null()),
  addressState: v.union(evidenceLibraryAddressStateValidator, v.null()),
});

/** What there is to say about one library's address, or null when it's as reserved and answers as ours. */
async function addressNoticeOf(ctx: QueryCtx, library: Doc<"evidenceLibraries">) {
  const binding = library.runtimeBindingId ? await ctx.db.get("evidenceLibraryRuntimeBindings", library.runtimeBindingId) : null;
  const address = binding?.canonicalBaseUrl ?? binding?.targetBaseUrl ?? "";
  if (library.state === "active") {
    const addressState = binding?.addressState;
    return addressState && addressState !== "ours" ? { libraryId: library._id, address, movedFrom: null, addressState } : null;
  }
  if (!library.setupOperationId) return null;
  const operation = await ctx.db.get("evidenceLibraryConfigOperations", library.setupOperationId);
  const movedFrom = operation?.addressMove?.from;
  return movedFrom ? { libraryId: library._id, address, movedFrom, addressState: null } : null;
}

/** One library's address notice, for its Versions section; null when there is none. */
export const { browser: getAddressNotice, delegated: getAddressNoticeForAccess } = sessionQuery({
  connection: {
    path: "evidenceLibraries/updates:getAddressNotice",
    description:
      "Says what is wrong with an Evidence Community's address, or null when nothing is. For a running one, `addressState` is what the last check found answering at `address`: not-ours (another site) or unreachable (nothing). evidenceLibraries/updates:check runs that check. " +
      "evidenceLibraries/addressActions:moveLibraryAddress moves it to a free address, or where `address` is one of its own domains, evidenceLibraries/versions:setDomainPrimary sends it back to the one Openscholar gave it. For one still being launched, `movedFrom` is the address it reserved and couldn't keep, so `address` is where it will answer.",
  },
  args: { libraryId: v.id("evidenceLibraries") },
  returns: v.union(addressNoticeValidator, v.null()),
  handler: async (ctx, args) => addressNoticeOf(ctx, (await requireEvidenceLibraryAccess(ctx, args.libraryId, "read")).library),
});

// Maintenance entry point: refresh the release row for one running commit
// without a signed-in owner (used to check a deployment from the CLI).
export const refresh = internalAction({
  args: { running: v.string() },
  returns: runtimeUpdateStateValidator,
  handler: async (ctx, args): Promise<RuntimeUpdateState> =>
    await refreshRuntimeRelease(ctx, args.running),
});
