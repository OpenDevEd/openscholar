import { assert } from "vitest";
/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EVIDENCE_LIBRARY_CONFIG_PROVENANCE } from "../../lib/evidence-libraries/configuration/contract";
import type { FunctionReturnType } from "convex/server";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  createReadySetupFixture as createFixture,
  settleScheduledWork,
  TEST_RUNTIME_IMAGE,
} from "../../tests/helpers/evidence-library-setup-fixture";
import { seedFeatureUser } from "../organizationFeatures.test-support";
import { createLibraryStorageBucketNames } from "./storageSetupClient";
import { readTeardownStep } from "./teardownActions";

// The pinned client opens a real socket, which a test cannot answer. The
// address check it wraps still runs for real; only the connector is stubbed,
// so a refused domain still fails here exactly as it would in production.
vi.mock("./domainEgressNode", async () => {
  const egress = await import("./domainEgress");
  return {
    createPinnedFetch: () => globalThis.fetch,
    openPinnedDomainClient: async (input: { host: string }) => {
      await egress.readSafeDomainAddresses(input);
      return globalThis.fetch;
    },
  };
});
const TARGET = "cname.openscholar.test";
const TARGET_ADDRESSES = ["188.114.96.6", "188.114.97.6"];
const CUSTOM_HOST = "evidence.example.org";
const PLATFORM_HOST = "climate-evidence-lib.libraries.example.test";
const COOLIFY_APPLICATION_UUID = "coolifydomain00000000001";

type Fixture = Awaited<ReturnType<typeof createReadySetupFixture>>;

type World = {
  /** What the customer's zone answers for the A query. */
  cname?: string;
  addresses?: string[];
  missing?: boolean;
  /** What the ownership record holds, if anything. */
  token?: string;
  /** The DNS name that owns the token. */
  tokenName?: string;
  caaIssuers?: string[];
  /** Hosts Coolify already serves for something else. */
  coolifyHosts?: string[];
  /** The health answer the custom domain gives. */
  health?:
    | { revision: string; redirect?: boolean; runtimeCommit?: string }
    | "none"
    | "other";
  resolverDisagrees?: boolean;
  dnsOffline?: boolean;
  coolifyConflict?: boolean;
  coolifyConflictHost?: string;
  coolifyOffline?: boolean;
  /** The Coolify application is already gone, so that step has nothing to do. */
  coolifyApplicationGone?: boolean;
  /** The application container still holds its search volume. */
  volumeInUse?: boolean;
  /** Answer the file store, which only a library being taken apart talks to. */
  emptyFileStore?: boolean;
  /** The host owns its zone, so it can carry no alias. */
  apex?: boolean;
  /** The authoritative zone that owns the host. */
  zoneApex?: string;
  /** A CNAME target zone returned when SOA is queried on the alias itself. */
  soaAliasTarget?: string;
  /** Answer the health probe for every host, not just the custom one. */
  anyHost?: boolean;
  /** What the proxy already serves for this library. */
  serving?: string[];
  /**
   * A runtime verifier that routes custom domains by file. Each set it is
   * handed is recorded here. Left out, the verifier predates that endpoint.
   */
  routesDomains?: string[][];
};

function dnsAnswer(world: World, name: string, type: string, google: boolean) {
  const dot = google ? "." : "";
  if (type === "SOA") {
    const labels = name.split(".");
    const zoneApex =
      world.zoneApex ??
      (world.apex
        ? name
        : labels.slice(Math.max(0, labels.length - 2)).join("."));
    const owner =
      world.soaAliasTarget && name !== zoneApex
        ? world.soaAliasTarget
        : zoneApex;
    return {
      Status: 0,
      Answer: [
        {
          name: `${owner}${dot}`,
          type: 6,
          data: "ns1. hostmaster. 1 2 3 4 5",
        },
      ],
    };
  }
  if (type === "CAA") {
    return {
      Status: 0,
      Answer: (world.caaIssuers ?? []).map((issuer) => ({
        name: `${name}${dot}`,
        type: 257,
        data: `0 issue "${issuer}"`,
      })),
    };
  }
  if (type === "TXT") {
    if (!world.token || (world.tokenName && world.tokenName !== name)) {
      return { Status: 0 };
    }
    return {
      Status: 0,
      Answer: [{ name: `${name}${dot}`, type: 16, data: `"${world.token}"` }],
    };
  }
  if (name === TARGET) {
    return {
      Status: 0,
      Answer: TARGET_ADDRESSES.map((address) => ({
        name: `${name}${dot}`,
        type: 1,
        data: address,
      })),
    };
  }
  if (world.missing) return { Status: 3 };
  const answer: unknown[] = [];
  if (world.cname) {
    answer.push({
      name: `${name}${dot}`,
      type: 5,
      data: `${world.cname}${dot}`,
    });
  }
  // A real resolver returns the whole chain: the alias and the addresses it
  // ends in.
  const addresses =
    world.addresses ?? (world.cname === TARGET ? TARGET_ADDRESSES : []);
  for (const address of addresses) {
    answer.push({ name: `${name}${dot}`, type: 1, data: address });
  }
  // Google is made to read something different when the test asks for it.
  if (google && world.resolverDisagrees) {
    return { Status: 0, Answer: [] };
  }
  return answer.length > 0 ? { Status: 0, Answer: answer } : { Status: 0 };
}

function createWorld(world: World, tag = "openscholar-library-placeholder") {
  const coolifyPatches: unknown[] = [];
  const coolifyCalls: { method: string; url: string }[] = [];
  const volumeCalls: { method: string; body: unknown }[] = [];
  const probedHosts: string[] = [];
  let composeDomains = [
    `https://${PLATFORM_HOST}`,
    ...(world.serving ?? []),
  ].join(",");

  const fetchImpl = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = (init?.method ?? "GET").toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (
        url.hostname === "cloudflare-dns.com" ||
        url.hostname === "dns.google"
      ) {
        if (world.dnsOffline) throw new Error("dns offline");
        return Response.json(
          dnsAnswer(
            world,
            url.searchParams.get("name")!,
            url.searchParams.get("type")!,
            url.hostname === "dns.google",
          ),
        );
      }

      if (url.hostname === "volume-deleter.example.test") {
        volumeCalls.push({ method, body });
        if (world.volumeInUse) {
          return Response.json(
            {
              error: {
                code: "volume_in_use",
                message: "The library volume is still in use.",
              },
            },
            { status: 409 },
          );
        }
        return Response.json({
          applicationUuid: (body as { applicationUuid: string })
            .applicationUuid,
          outcome: "deleted",
        });
      }

      if (url.hostname === "runtime-verifier.example.test") {
        if (url.pathname === "/v1/library-runtime/domains") {
          if (!world.routesDomains) {
            return Response.json({ message: "not found" }, { status: 404 });
          }
          const origins = (body as { customOrigins: string[] }).customOrigins;
          world.routesDomains.push(origins);
          return Response.json({ status: "routed", customOrigins: origins });
        }
        const statuses: Record<string, string> = {
          "/v1/library-runtime/activation": "active",
          "/v1/library-runtime/finalization": "finalized",
          "/v1/library-runtime/maintenance": "maintenance",
          "/v1/library-runtime/protection": "protected",
          "/v1/library-runtime/removal": "removed",
        };
        return Response.json({ status: statuses[url.pathname] ?? "unknown" });
      }

      // A file store with nothing left in it, for the tests that ask for one.
      // Only the four things taking a library apart really does are answered,
      // so anything else shows up as a failure instead of passing quietly.
      if (world.emptyFileStore && url.hostname === "storage.example.test") {
        // Listing this library's uploads: there are none.
        if (
          method === "POST" &&
          url.pathname.startsWith("/storage/v1/object/list/")
        ) {
          return Response.json([]);
        }
        // Deleting uploads, and emptying a bucket: nothing to do either way.
        if (
          (method === "DELETE" &&
            url.pathname.startsWith("/storage/v1/object/")) ||
          (method === "POST" && url.pathname.endsWith("/empty"))
        ) {
          return Response.json({});
        }
        // Reading a bucket: already gone, so the step finishes rather than
        // waiting for it.
        if (
          method === "GET" &&
          url.pathname.startsWith("/storage/v1/bucket/")
        ) {
          return Response.json({ message: "not found" }, { status: 404 });
        }
        if (
          method === "DELETE" &&
          url.pathname.startsWith("/storage/v1/bucket/")
        ) {
          return Response.json({});
        }
        throw new Error(
          `The file store was asked for something unexpected: ${method} ${url.pathname}`,
        );
      }

      if (url.hostname === "coolify.example.test") {
        coolifyCalls.push({ method, url: url.pathname });
        if (world.coolifyOffline) throw new Error("coolify offline");
        if (url.pathname === "/api/v1/applications" && method === "GET") {
          return Response.json(
            (world.coolifyHosts ?? []).map((host) => ({
              fqdn: `https://${host}`,
            })),
          );
        }
        if (url.pathname === "/api/v1/services") return Response.json([]);
        if (method === "PATCH") {
          const patched = body as {
            docker_compose_domains?: { domain: string }[];
          };
          const patchedHosts =
            patched.docker_compose_domains?.[0]?.domain ?? "";
          if (
            world.coolifyConflict ||
            (world.coolifyConflictHost &&
              patchedHosts.split(",").includes(world.coolifyConflictHost))
          ) {
            return Response.json({ message: "taken" }, { status: 409 });
          }
          coolifyPatches.push(body);
          if (patched.docker_compose_domains?.[0]) {
            composeDomains = patched.docker_compose_domains[0].domain;
          }
          return Response.json({ uuid: COOLIFY_APPLICATION_UUID });
        }
        if (url.pathname.endsWith("/tags")) {
          return Response.json([
            { uuid: "tag00000000000000000001", name: tag },
          ]);
        }
        // A library whose running site is already gone. Taking it apart then
        // moves straight on to its files.
        if (world.coolifyApplicationGone) {
          return Response.json({ message: "not found" }, { status: 404 });
        }
        return Response.json(coolifyApplication(composeDomains, tag));
      }

      if (
        url.hostname === CUSTOM_HOST ||
        url.hostname === "example.org" ||
        world.anyHost
      ) {
        probedHosts.push(url.hostname);
        if (world.health === "other") {
          return new Response("<html>someone else</html>", { status: 200 });
        }
        if (!world.health || world.health === "none") {
          return new Response("no available server\n", { status: 503 });
        }
        if (world.health.redirect) {
          return new Response(null, {
            status: 308,
            headers: {
              location: `https://${PLATFORM_HOST}/api/library-config/health`,
              "x-openscholar-route": `${world.health.runtimeCommit ?? "a".repeat(40)}:${world.health.revision}`,
            },
          });
        }
        return Response.json({
          state: "active",
          rejected: null,
          active: { revision: world.health.revision },
        });
      }

      throw new Error(`unexpected request ${url.href}`);
    },
  ) as unknown as typeof fetch;

  return {
    fetchImpl,
    coolifyPatches,
    coolifyCalls,
    probedHosts,
    volumeCalls,
  };
}

function coolifyApplication(composeDomains: string, tag: string) {
  return {
    uuid: COOLIFY_APPLICATION_UUID,
    name: tag,
    config_hash: "1".repeat(64),
    git_repository: "OpenDevEd/evidence-community",
    git_branch: "main",
    git_commit_sha: "a".repeat(40),
    build_pack: "dockercompose",
    ports_exposes: "80",
    fqdn: null,
    docker_compose_location: "/docker/compose.library.yaml",
    docker_compose_domains: JSON.stringify({ web: { domain: composeDomains } }),
    source_type: "App\\Models\\GithubApp",
    source_id: 7,
    environment_id: 17,
    destination: { server: { uuid: "server-1" } },
    settings: {
      is_auto_deploy_enabled: false,
      is_preview_deployments_enabled: false,
      connect_to_docker_network: false,
      inject_build_args_to_dockerfile: false,
      include_source_commit_in_build: false,
      is_container_label_escape_enabled: false,
    },
  };
}

/** Points the fixture's binding at the Coolify application the fake serves. */
async function bindApplication(fixture: Fixture) {
  await fixture.t.run(async (ctx) => {
    const binding = await ctx.db
      .query("evidenceLibraryRuntimeBindings")
      .withIndex("by_libraryId", (query) =>
        query.eq("libraryId", fixture.created.libraryId),
      )
      .unique();
    if (binding) {
      await ctx.db.patch(binding._id, {
        targetRuntimeId: COOLIFY_APPLICATION_UUID,
      });
    }
  });
  return `openscholar-library-${fixture.created.libraryId}`;
}

/** The fixture's owner as a connection's call names them: their account, and the workspace of their community. */
async function connectionOf(fixture: Fixture) {
  return await fixture.t.run(async (ctx) => {
    const user = await ctx.db.query("users").withIndex("by_clerk_id", (query) => query.eq("clerkId", fixture.clerkUserId)).unique();
    const library = await ctx.db.get(fixture.created.libraryId);
    return { userId: user!._id, workspaceId: library!.workspaceId!, libraryId: fixture.created.libraryId };
  });
}

/** Adds a domain as a connection does. A connection's twin is reached by name, so its reference carries no types: the page's function gives the result's. */
async function addAsConnection(fixture: Fixture, who: Awaited<ReturnType<typeof connectionOf>>) {
  return (await fixture.t.action(internal.evidenceLibraries.domainActions.addDomainForAccess, { ...who, host: CUSTOM_HOST })) as FunctionReturnType<typeof api.evidenceLibraries.domainActions.addDomain>;
}

/** Moves a row straight to verified, the way two passing checks would. */
async function markVerified(
  fixture: Fixture,
  domainId: Id<"evidenceLibraryDomains">,
) {
  await fixture.t.run(async (ctx) => {
    await ctx.db.patch(domainId, { state: "verified", updatedAt: Date.now() });
  });
}

async function addDomain(fixture: Fixture, host = CUSTOM_HOST) {
  return await fixture.admin.action(
    api.evidenceLibraries.domainActions.addDomain,
    { libraryId: fixture.created.libraryId, host },
  );
}

async function readTeardownOperationId(fixture: Fixture) {
  return await fixture.t.run(async (ctx) => {
    const operations = await ctx.db
      .query("evidenceLibraryConfigOperations")
      .withIndex("by_libraryId_and_createdAt", (q) =>
        q.eq("libraryId", fixture.created.libraryId),
      )
      .order("desc")
      .collect();
    return operations.find((operation) => operation.kind === "teardown")!._id;
  });
}

async function readRow(
  fixture: Fixture,
  domainId: Id<"evidenceLibraryDomains">,
) {
  return await fixture.t.run(async (ctx) => await ctx.db.get(domainId));
}

/** The arguments the deployment pipeline passes itself for one operation. */
async function deploymentArgs(
  fixture: Fixture,
  operationId: Id<"evidenceLibraryConfigOperations">,
) {
  const operation = await fixture.t.run(async (ctx) => ctx.db.get(operationId));
  return {
    libraryId: fixture.created.libraryId,
    operationId,
    attemptToken: operation?.configurationAttemptToken ?? "",
    attemptCount: operation?.attemptCount ?? 1,
  };
}

/** Saves the target that the deployment action would persist before Coolify. */
async function saveDeploymentTarget(
  fixture: Fixture,
  operationId: Id<"evidenceLibraryConfigOperations">,
) {
  const args = await deploymentArgs(fixture, operationId);
  const prepared = await fixture.t.mutation(
    internal.evidenceLibraries.configurationDeployment
      .prepareConfigurationDeployment,
    args,
  );
  if (prepared.state !== "new") throw new Error("The target is already saved");
  await fixture.t.mutation(
    internal.evidenceLibraries.configurationDeployment
      .saveConfigurationDeploymentTarget,
    {
      ...args,
      source: prepared.source,
      target: {
        applicationId: prepared.applicationId,
        targetBaseUrl: prepared.targetBaseUrl,
        customDomains: prepared.customDomains,
        revisionKey: prepared.revision.key,
        defaultLocale: prepared.defaultLocale,
        // The software the deployment is for: the running one, or the one a
        // software update moves the library to.
        runtimeCommit: prepared.runtimeCommit,
        runtimeImage: prepared.runtimeImage,
        encryptedRuntimeConfig: "encrypted",
        runtimeConfigSha256: "e".repeat(64),
      },
    },
  );
}

/**
 * Finishes a deployment through the pipeline's own completion mutation, so
 * the work that follows a domain change runs through its real hook.
 */
async function runDeploymentCompletion(
  fixture: Fixture,
  operationId: Id<"evidenceLibraryConfigOperations">,
) {
  const receipt = await fixture.t.run(async (ctx) => {
    const operation = await ctx.db.get(operationId);
    if (!operation) return null;
    const library = await ctx.db.get(fixture.created.libraryId);
    const binding = library?.runtimeBindingId
      ? await ctx.db.get(library.runtimeBindingId)
      : null;
    const revision = operation.revisionId
      ? await ctx.db.get(operation.revisionId)
      : null;
    if (!binding || !revision) return null;
    const domains = await ctx.db
      .query("evidenceLibraryDomains")
      .withIndex("by_libraryId", (query) =>
        query.eq("libraryId", fixture.created.libraryId),
      )
      .collect();
    const customDomains = domains
      .filter((domain) => domain.attachedAt !== undefined)
      .map((domain) => `https://${domain.host}`)
      .sort();
    const targetBaseUrl =
      operation.domainChange?.reason === "canonical"
        ? (operation.domainChange.address ?? binding.targetBaseUrl)
        : (operation.addressMove?.to ?? binding.targetBaseUrl);
    // The deployment action saves this before it runs; the test stands in
    // for that one step so the real completion mutation can run.
    const target = operation.configurationDeploymentTarget ?? {
      applicationId: COOLIFY_APPLICATION_UUID,
      aiProviderKey: { present: false as const },
      openAlexApiKey: { present: false as const },
      runtimeBindingId: binding._id,
      targetBaseUrl,
      customDomains,
      revisionKey: revision.revisionKey,
      defaultLocale: "en-GB",
      runtimeCommit: operation.runtimeUpdate
        ? operation.runtimeUpdate.to
        : "runtimeCommit" in binding
          ? binding.runtimeCommit
          : "a".repeat(40),
      runtimeImage:
        operation.runtimeUpdate?.toImage ??
        ("runtimeImage" in binding ? binding.runtimeImage : undefined) ??
        TEST_RUNTIME_IMAGE,
      encryptedRuntimeConfig: "encrypted",
      runtimeConfigSha256: "e".repeat(64),
      savedAt: Date.now(),
    };
    await ctx.db.patch(operationId, {
      configurationDeploymentTarget: target,
      stage: "activating",
      receipt: {
        revisionKey: target.revisionKey,
        targetConfigSha256: target.runtimeConfigSha256,
        runtimeCommit: target.runtimeCommit,
        runtimeImage: target.runtimeImage,
        runtimeReceiptId: "deployment-1",
        coolifyConfigHash: "d".repeat(64),
      },
      updatedAt: Date.now(),
    });
    return {
      attemptToken: operation?.configurationAttemptToken ?? "",
      attemptCount: operation?.attemptCount ?? 1,
    };
  });
  if (!receipt) throw new Error("the deployment has no saved target");
  await fixture.t.mutation(
    internal.evidenceLibraries.configurationDeployment
      .completeConfigurationDeployment,
    {
      libraryId: fixture.created.libraryId,
      operationId,
      attemptToken: receipt.attemptToken,
      attemptCount: receipt.attemptCount,
      checkedAt: Date.now(),
    },
  );
}

/** The deployment a domain is waiting on. */
async function readPendingOperationId(
  fixture: Fixture,
  domainId: Id<"evidenceLibraryDomains">,
) {
  const row = await readRow(fixture, domainId);
  const operationId = row?.pendingDeployment?.operationId;
  if (!operationId) throw new Error("no deployment is owed");
  return operationId;
}

async function readOperations(fixture: Fixture) {
  return await fixture.t.run(
    async (ctx) =>
      await ctx.db
        .query("evidenceLibraryConfigOperations")
        .withIndex("by_libraryId_and_createdAt", (query) =>
          query.eq("libraryId", fixture.created.libraryId),
        )
        .collect(),
  );
}

async function readLiveRevisionKey(fixture: Fixture) {
  return await fixture.t.run(async (ctx) => {
    const library = await ctx.db.get(fixture.created.libraryId);
    const revision = library?.activeRevisionId
      ? await ctx.db.get(library.activeRevisionId)
      : null;
    return revision?.revisionKey ?? "";
  });
}

/** Keeps single-row assertions focused while production checks the whole library. */
async function checkDomain(
  fixture: Fixture,
  domainId: Id<"evidenceLibraryDomains">,
) {
  const checked = await fixture.admin.action(
    api.evidenceLibraries.domainActions.checkDomains,
    { libraryId: fixture.created.libraryId },
  );
  const result = checked.results.find((entry) => entry.domainId === domainId);
  if (result) return { status: "checked" as const, ...result };
  if (
    checked.status === "busy" ||
    checked.status === "check-failed" ||
    checked.status === "rate-limited"
  ) {
    return { status: checked.status };
  }
  const row = await readRow(fixture, domainId);
  return {
    status: checked.status,
    ...(row
      ? {
          state: row.state,
          ...(row.failure ? { failure: row.failure } : {}),
        }
      : {}),
  };
}

/** The address the live revision tells the runtime to call its own. */
async function readIdentityBaseUrl(fixture: Fixture) {
  return await fixture.t.run(async (ctx) => {
    const library = await ctx.db.get(fixture.created.libraryId);
    if (!library?.activeRevisionId) return null;
    const row = await ctx.db
      .query("evidenceLibraryConfigSections")
      .withIndex("by_revisionId_and_sectionKey", (query) =>
        query
          .eq("revisionId", library.activeRevisionId!)
          .eq("sectionKey", "identity"),
      )
      .unique();
    return (row?.payload as { baseUrl?: string } | null)?.baseUrl ?? null;
  });
}

/** Marks the running publish finished so the next one may start. */
async function finishDeployment(fixture: Fixture) {
  await fixture.t.run(async (ctx) => {
    const operations = await ctx.db
      .query("evidenceLibraryConfigOperations")
      .withIndex("by_libraryId_and_createdAt", (query) =>
        query.eq("libraryId", fixture.created.libraryId),
      )
      .collect();
    for (const operation of operations) {
      if (operation.status === "queued" || operation.status === "running") {
        await ctx.db.patch(operation._id, {
          status: "succeeded",
          stage: "completed",
          configurationAttemptToken: undefined,
          configurationLeaseExpiresAt: undefined,
          completedAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
    }
  });
}

/**
 * Every library made by a test in this file, so nothing it booked is still
 * waiting when the test's database goes away.
 *
 * A domain change books work for later — a watchdog, a wake-up, a retry —
 * and convex-test keeps running those after the test ends, which shows up as
 * an error even though every assertion passed.
 */
const openFixtures: Awaited<ReturnType<typeof createFixture>>[] = [];

async function createReadySetupFixture(suffix: string) {
  const fixture = await createFixture(suffix);
  openFixtures.push(fixture);
  return fixture;
}

describe("custom domains", () => {
  beforeEach(() => {
    vi.stubEnv("EVIDENCE_LIBRARY_PLATFORM_DOMAIN", "libraries.example.test");
    vi.stubEnv("EL_CUSTOM_DOMAIN_TARGET", TARGET);
    vi.stubEnv("EL_CUSTOM_DOMAIN_APEX_IPV4", "203.0.113.80");
    vi.stubEnv("EL_COOLIFY_URL", "https://coolify.example.test");
    vi.stubEnv("EL_COOLIFY_TOKEN", "coolify-token");
    vi.stubEnv("EL_ALLOW_DEVELOPMENT_TEARDOWN", "true");
    vi.stubEnv("EL_COOLIFY_ENVIRONMENT", "development");
    vi.stubEnv("EL_COOLIFY_PROJECT_UUID", "project-1");
    vi.stubEnv("EL_COOLIFY_SERVER_UUID", "server-1");
    vi.stubEnv("EL_STORAGE_URL", "https://storage.example.test");
    vi.stubEnv("EL_STORAGE_SERVICE_KEY", "storage-key");
    vi.stubEnv("EL_DATABASE_PROVISIONER_URL", "https://database.example.test");
    vi.stubEnv("EL_DATABASE_PROVISIONER_TOKEN", "database-token");
    vi.stubEnv("EL_VOLUME_DELETER_URL", "https://volume-deleter.example.test");
    vi.stubEnv("EL_VOLUME_DELETER_TOKEN", "volume-deleter-token");
    vi.stubEnv(
      "EL_RUNTIME_VERIFIER_URL",
      "https://runtime-verifier.example.test",
    );
    vi.stubEnv("EL_RUNTIME_VERIFIER_TOKEN", "runtime-verifier-token");
  });

  afterEach(async () => {
    for (const fixture of openFixtures.splice(0)) {
      await settleScheduledWork(fixture);
    }
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("refuses a name that is not a domain and one of our own names", async () => {
    const fixture = await createReadySetupFixture("domain-bad");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);

    await expect(addDomain(fixture, "not a domain")).resolves.toEqual({
      status: "refused",
      reason: "invalid",
    });
    await expect(addDomain(fixture, PLATFORM_HOST)).resolves.toEqual({
      status: "refused",
      reason: "platform-host",
    });
    await expect(addDomain(fixture, TARGET)).resolves.toEqual({
      status: "refused",
      reason: "platform-host",
    });
  });

  it("refuses a host our own servers already serve", async () => {
    const fixture = await createReadySetupFixture("domain-served");
    vi.stubGlobal(
      "fetch",
      createWorld({ coolifyHosts: [CUSTOM_HOST] }).fetchImpl,
    );

    await expect(addDomain(fixture)).resolves.toEqual({
      status: "refused",
      reason: "host-taken",
    });
  });

  it("refuses a host that is already claimed, inside the mutation", async () => {
    const fixture = await createReadySetupFixture("domain-claimed");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    await expect(addDomain(fixture)).resolves.toMatchObject({
      status: "added",
    });

    // The action checked a moment ago; this is the transaction that decides.
    const claimed = await fixture.admin.mutation(
      internal.evidenceLibraries.domains.claimDomainHost,
      {
        libraryId: fixture.created.libraryId,
        host: CUSTOM_HOST,
        isApex: false,
        verificationHost: "example.org",
      },
    );
    expect(claimed).toEqual({ status: "host-taken" });
    await expect(addDomain(fixture)).resolves.toEqual({
      status: "refused",
      reason: "host-taken",
    });
  });

  it("shows the two records the owner has to add", async () => {
    const fixture = await createReadySetupFixture("domain-records");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    await addDomain(fixture);

    const listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.domains[0]).toMatchObject({
      host: CUSTOM_HOST,
      state: "added",
      attached: false,
      records: [
        { type: "CNAME", name: CUSTOM_HOST, value: TARGET },
        {
          type: "TXT",
          name: "_openscholar.example.org",
        },
      ],
    });
    expect(listed.domains[0]!.records[1]!.value).toMatch(
      /^os-verify=[0-9a-f]{32}$/,
    );
  });

  it("shows one zone ownership record for an apex and its www host", async () => {
    const fixture = await createReadySetupFixture("domain-shared-zone-record");
    vi.stubGlobal("fetch", createWorld({ apex: true }).fetchImpl);
    await addDomain(fixture, "example.org");
    vi.stubGlobal("fetch", createWorld({ zoneApex: "example.org" }).fetchImpl);
    await addDomain(fixture, "www.example.org");

    const listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.domains).toHaveLength(2);
    expect(
      listed.domains
        .flatMap((domain) => domain.records)
        .filter((record) => record.type === "TXT"),
    ).toEqual([expect.objectContaining({ name: "_openscholar.example.org" })]);

    const www = listed.domains.find(
      (domain) => domain.host === "www.example.org",
    );
    if (!www) throw new Error("www domain not added");
    const token = (await readRow(fixture, www.domainId))!.verificationToken;
    vi.stubGlobal(
      "fetch",
      createWorld({
        cname: TARGET,
        token: `os-verify=${token}`,
        tokenName: "_openscholar.example.org",
      }).fetchImpl,
    );
    await expect(checkDomain(fixture, www.domainId)).resolves.toMatchObject({
      state: "verified",
    });
  });

  it("does not mistake a CNAME target for the customer's verification zone", async () => {
    const fixture = await createReadySetupFixture("domain-cname-zone");
    vi.stubGlobal(
      "fetch",
      createWorld({
        cname: TARGET,
        zoneApex: "example.org",
        soaAliasTarget: "openscholar.test",
      }).fetchImpl,
    );
    await addDomain(fixture);

    const listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.domains[0]?.records).toContainEqual(
      expect.objectContaining({
        type: "TXT",
        name: "_openscholar.example.org",
      }),
    );
  });

  it("does not offer a public suffix as an ownership record", async () => {
    const fixture = await createReadySetupFixture("domain-public-suffix");
    vi.stubGlobal("fetch", createWorld({ zoneApex: "co.uk" }).fetchImpl);

    await expect(addDomain(fixture, "unregistered.co.uk")).resolves.toEqual({
      status: "refused",
      reason: "check-failed",
    });
    const listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.domains).toEqual([]);
  });

  it("shows an A record and recommends www as soon as an apex is added", async () => {
    const fixture = await createReadySetupFixture("domain-apex-records");
    vi.stubGlobal("fetch", createWorld({ apex: true }).fetchImpl);

    await expect(addDomain(fixture, "example.org")).resolves.toMatchObject({
      status: "added",
      isApex: true,
    });

    const listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.domains[0]).toMatchObject({
      host: "example.org",
      isApex: true,
      suggestedWwwHost: "www.example.org",
      records: [
        { type: "A", name: "example.org", value: "203.0.113.80" },
        { type: "TXT", name: "_openscholar.example.org" },
      ],
    });
  });

  it("reads the records and reports each failure by name", async () => {
    const fixture = await createReadySetupFixture("domain-gates");
    const world = createWorld({});
    vi.stubGlobal("fetch", world.fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    const token = (await readRow(fixture, domainId))!.verificationToken;

    async function check(next: Partial<World>) {
      Object.assign(world, {});
      const replaced = createWorld({ ...next });
      vi.stubGlobal("fetch", replaced.fetchImpl);
      return await checkDomain(fixture, domainId);
    }

    await expect(check({ missing: true })).resolves.toMatchObject({
      state: "failed",
      failure: "no-name",
    });
    await expect(check({ addresses: ["203.0.113.9"] })).resolves.toMatchObject({
      state: "failed",
      failure: "wrong-target",
    });
    await expect(check({ cname: TARGET })).resolves.toMatchObject({
      state: "pointing",
    });
    await expect(
      check({ cname: TARGET, token: "os-verify=wrong" }),
    ).resolves.toMatchObject({ state: "failed", failure: "token-mismatch" });
    await expect(
      check({
        cname: TARGET,
        token: `os-verify=${token}`,
        caaIssuers: ["amazon.com"],
      }),
    ).resolves.toMatchObject({ state: "failed", failure: "caa-blocked" });
    await expect(
      check({
        cname: TARGET,
        token: `os-verify=${token}`,
        tokenName: "_openscholar.example.org",
        caaIssuers: ["letsencrypt.org"],
      }),
    ).resolves.toMatchObject({ state: "verified" });
  });

  it("passes the top of a zone that answers with the configured apex address", async () => {
    const fixture = await createReadySetupFixture("domain-apex");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture, "example.org");
    if (added.status !== "added") throw new Error("not added");
    const token = (await readRow(fixture, added.domainId))!.verificationToken;

    vi.stubGlobal(
      "fetch",
      createWorld({
        addresses: ["203.0.113.80"],
        token: `os-verify=${token}`,
        apex: true,
      }).fetchImpl,
    );
    await expect(checkDomain(fixture, added.domainId)).resolves.toMatchObject({
      state: "verified",
    });
  });

  it("refuses an apex before claiming it when its platform target is missing", async () => {
    const fixture = await createReadySetupFixture("domain-apex-config-missing");
    vi.stubEnv("EL_CUSTOM_DOMAIN_APEX_IPV4", "");
    vi.stubGlobal("fetch", createWorld({ apex: true }).fetchImpl);

    await expect(addDomain(fixture, "example.org")).resolves.toEqual({
      status: "refused",
      reason: "check-failed",
    });
    const listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.domains).toEqual([]);
  });

  it("leaves the domain exactly as it was when the check could not run", async () => {
    const fixture = await createReadySetupFixture("domain-offline");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    const token = (await readRow(fixture, domainId))!.verificationToken;

    // One check that did run, so the row holds a real answer.
    vi.stubGlobal(
      "fetch",
      createWorld({ cname: TARGET, token: `os-verify=${token}` }).fetchImpl,
    );
    await checkDomain(fixture, domainId);
    const before = await readRow(fixture, domainId);
    expect(before?.state).toBe("verified");

    for (const broken of [
      { dnsOffline: true },
      { resolverDisagrees: true, cname: TARGET },
    ]) {
      vi.stubGlobal("fetch", createWorld(broken).fetchImpl);
      await expect(checkDomain(fixture, domainId)).resolves.toEqual({
        status: "check-failed",
      });
      const after = await readRow(fixture, domainId);
      expect(after?.state).toBe("verified");
      expect(after?.failure).toBeUndefined();
      expect(after?.checkedAt).toBe(before?.checkedAt);
    }
  });

  it("runs one check at a time for a domain", async () => {
    const fixture = await createReadySetupFixture("domain-lock");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");

    // Another check already holds the domain.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        transition: {
          kind: "remove",
          token: "someone-else",
          expiresAt: Date.now() + 60_000,
        },
        updatedAt: Date.now(),
      });
    });
    await expect(checkDomain(fixture, added.domainId)).resolves.toEqual({
      status: "busy",
    });
  });

  it("stops checking one domain over and over", async () => {
    const fixture = await createReadySetupFixture("domain-limit");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");

    let refused = 0;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const result = await checkDomain(fixture, added.domainId);
      if (result.status === "rate-limited") refused += 1;
    }
    expect(refused).toBeGreaterThan(0);
  });

  it("attaches a verified domain with the platform address first, then publishes", async () => {
    const fixture = await createReadySetupFixture("domain-attach");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);

    const world = createWorld({}, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(checkDomain(fixture, added.domainId)).resolves.toMatchObject({
      state: "verified",
    });

    expect(world.coolifyPatches).toEqual([
      {
        docker_compose_domains: [
          {
            name: "web",
            domain: `https://${PLATFORM_HOST},https://${CUSTOM_HOST}`,
          },
        ],
        instant_deploy: false,
      },
    ]);
    const row = await readRow(fixture, added.domainId);
    expect(row?.attachedAt).toBeTypeOf("number");
    // The proxy only learns about a domain through a deployment.
    const operations = await fixture.t.run(
      async (ctx) =>
        await ctx.db
          .query("evidenceLibraryConfigOperations")
          .withIndex("by_libraryId_and_createdAt", (query) =>
            query.eq("libraryId", fixture.created.libraryId),
          )
          .collect(),
    );
    expect(
      operations.some(
        (operation) => operation.domainChange?.reason === "attach",
      ),
    ).toBe(true);
  });

  it("attaches a verified domain through a route file, with no deployment", async () => {
    const fixture = await createReadySetupFixture("domain-route-attach");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);

    const routes: string[][] = [];
    vi.stubGlobal(
      "fetch",
      createWorld({ routesDomains: routes }, tag).fetchImpl,
    );
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.checkDomains, {
        libraryId: fixture.created.libraryId,
      }),
    ).resolves.toMatchObject({ status: "deploying" });

    expect(routes).toEqual([[`https://${CUSTOM_HOST}`]]);
    const row = await readRow(fixture, added.domainId);
    expect(row?.attachedAt).toBeTypeOf("number");
    expect(row?.deploymentPending).toBeUndefined();
    expect(row?.pendingDeployment).toBeUndefined();
    expect(row?.transition).toBeUndefined();
    const operations = await fixture.t.run(
      async (ctx) =>
        await ctx.db
          .query("evidenceLibraryConfigOperations")
          .withIndex("by_libraryId_and_createdAt", (query) =>
            query.eq("libraryId", fixture.created.libraryId),
          )
          .collect(),
    );
    expect(operations.some((operation) => operation.domainChange)).toBe(false);

    // Proven over HTTPS once the proxy serves it, without another click.
    const revisionKey = await readLiveRevisionKey(fixture);
    vi.stubGlobal(
      "fetch",
      createWorld(
        {
          cname: TARGET,
          health: { revision: revisionKey, redirect: true },
          anyHost: true,
        },
        tag,
      ).fetchImpl,
    );
    await fixture.t.action(
      internal.evidenceLibraries.domainActions.activateDomains,
      {
        libraryId: fixture.created.libraryId,
        domainIds: [added.domainId],
        attempt: 0,
      },
    );
    expect((await readRow(fixture, added.domainId))?.state).toBe("active");
  });

  it("removes a live domain through a route file, with no deployment", async () => {
    const fixture = await createReadySetupFixture("domain-route-remove");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const routes: string[][] = [];
    vi.stubGlobal(
      "fetch",
      createWorld(
        { serving: [`https://${CUSTOM_HOST}`], routesDomains: routes },
        tag,
      ).fetchImpl,
    );
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId: added.domainId,
      }),
    ).resolves.toEqual({ status: "removed" });

    expect(routes).toEqual([[]]);
    expect(await readRow(fixture, added.domainId)).toBeNull();
  });

  // A connection's call carries no session: every step of a domain change is made as the person it names.
  it("adds, attaches and removes a domain for a connection through a route file", async () => {
    const fixture = await createReadySetupFixture("domain-connection-route");
    const who = await connectionOf(fixture);
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addAsConnection(fixture, who);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);

    const routes: string[][] = [];
    vi.stubGlobal("fetch", createWorld({ routesDomains: routes }, tag).fetchImpl);
    await expect(fixture.t.action(internal.evidenceLibraries.domainActions.checkDomainsForAccess, who)).resolves.toMatchObject({ status: "deploying" });
    expect(routes).toEqual([[`https://${CUSTOM_HOST}`]]);
    expect((await readRow(fixture, added.domainId))?.attachedAt).toBeTypeOf("number");
    await expect(fixture.t.query(internal.evidenceLibraries.domains.listDomainsForAccess, who)).resolves.toMatchObject({ domains: [{ domainId: added.domainId, host: CUSTOM_HOST, attached: true }] });

    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, { state: "active", updatedAt: Date.now() });
    });
    const after: string[][] = [];
    vi.stubGlobal("fetch", createWorld({ serving: [`https://${CUSTOM_HOST}`], routesDomains: after }, tag).fetchImpl);
    await expect(fixture.t.action(internal.evidenceLibraries.domainActions.removeDomainForAccess, { ...who, domainId: added.domainId })).resolves.toEqual({ status: "removed" });
    expect(after).toEqual([[]]);
    expect(await readRow(fixture, added.domainId)).toBeNull();
  });

  it("attaches and removes a domain for a connection through deployments, where the proxy takes no route file", async () => {
    const fixture = await createReadySetupFixture("domain-connection-deploy");
    const who = await connectionOf(fixture);
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addAsConnection(fixture, who);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);

    await expect(fixture.t.action(internal.evidenceLibraries.domainActions.checkDomainsForAccess, who)).resolves.toMatchObject({ status: "deploying" });
    const attach = (await readOperations(fixture)).find((operation) => operation.domainChange?.reason === "attach");
    // The deployment is asked for by the person the connection acts for.
    expect(attach?.requestedByClerkUserId).toBe(fixture.clerkUserId);
    await runDeploymentCompletion(fixture, attach!._id);

    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, { state: "active", updatedAt: Date.now() });
    });
    vi.stubGlobal("fetch", createWorld({ serving: [`https://${CUSTOM_HOST}`] }, tag).fetchImpl);
    await expect(fixture.t.action(internal.evidenceLibraries.domainActions.removeDomainForAccess, { ...who, domainId: added.domainId })).resolves.toEqual({ status: "removing" });
    await runDeploymentCompletion(fixture, await readPendingOperationId(fixture, added.domainId));
    expect(await readRow(fixture, added.domainId)).toBeNull();
  });

  it("settles a domain already live, and carries on one that is owed a deployment, for a connection", async () => {
    const fixture = await createReadySetupFixture("domain-connection-owed");
    const who = await connectionOf(fixture);
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addAsConnection(fixture, who);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);
    const owed = () => fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, { state: "verified", attachedAt: Date.now(), deploymentPending: true });
    });

    // The proxy holds it and the site doesn't answer there yet: the deployment it is owed is started.
    await owed();
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    await expect(fixture.t.action(internal.evidenceLibraries.domainActions.checkDomainsForAccess, who)).resolves.toMatchObject({ status: "deploying" });
    await runDeploymentCompletion(fixture, await readPendingOperationId(fixture, added.domainId));

    // The site answers there already: nothing more is deployed.
    await owed();
    const before = (await readOperations(fixture)).length;
    vi.stubGlobal("fetch", createWorld({ cname: TARGET, health: { revision: await readLiveRevisionKey(fixture), redirect: true } }, tag).fetchImpl);
    await expect(fixture.t.action(internal.evidenceLibraries.domainActions.checkDomainsForAccess, who)).resolves.toMatchObject({ status: "checked", results: [{ domainId: added.domainId, state: "active" }] });
    expect((await readOperations(fixture)).length).toBe(before);
  });

  it("refuses a connection acting for someone who isn't an owner of the community", async () => {
    const fixture = await createReadySetupFixture("domain-connection-stranger");
    const who = await connectionOf(fixture);
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    // A member of the organization, who views its community and manages nothing on it.
    const memberId = await fixture.t.run(async (ctx) => {
      const userId = await seedFeatureUser(ctx, "user_domain_member");
      await ctx.db.insert("organizationMemberships", { organizationId: fixture.organizationId, clerkMembershipId: "orgmem_domain_member", clerkUserId: "user_domain_member", role: "org:member", state: "active", clerkCreatedAt: 1, clerkUpdatedAt: 1, createdAt: 1, updatedAt: 1 });
      return userId;
    });
    await expect(fixture.t.action(internal.evidenceLibraries.domainActions.addDomainForAccess, { ...who, userId: memberId, host: CUSTOM_HOST })).rejects.toThrow();
    await expect(fixture.t.query(internal.evidenceLibraries.domains.listDomainsForAccess, { ...who, userId: memberId })).rejects.toThrow();
    expect(await fixture.t.run((ctx) => ctx.db.query("evidenceLibraryDomains").collect())).toHaveLength(0);
  });

  it("writes the route file from the attached records only, one writer at a time", async () => {
    const fixture = await createReadySetupFixture("domain-route-records");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const live = await addDomain(fixture);
    const asked = await addDomain(fixture, "asked.example.org");
    const leaving = await addDomain(fixture, "leaving.example.org");
    const fresh = await addDomain(fixture, "fresh.example.org");
    if (
      live.status !== "added" ||
      asked.status !== "added" ||
      leaving.status !== "added" ||
      fresh.status !== "added"
    ) {
      throw new Error("domains not added");
    }
    await fixture.t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.patch(live.domainId, { state: "active", attachedAt: now });
      // Asked for and never confirmed, or on its way out: neither is served.
      await ctx.db.patch(asked.domainId, { attachIntentAt: now });
      await ctx.db.patch(leaving.domainId, {
        state: "active",
        attachedAt: now,
        removingAt: now,
      });
    });

    const claim = await fixture.admin.mutation(
      internal.evidenceLibraries.domains.claimDomainRoutes,
      { libraryId: fixture.created.libraryId },
    );
    expect(claim).toMatchObject({
      status: "claimed",
      hosts: [`https://${CUSTOM_HOST}`],
    });
    await expect(
      fixture.admin.mutation(
        internal.evidenceLibraries.domains.claimDomainRoutes,
        { libraryId: fixture.created.libraryId },
      ),
    ).resolves.toEqual({ status: "busy" });
    if (claim.status !== "claimed") throw new Error("not claimed");
    await fixture.admin.mutation(
      internal.evidenceLibraries.domains.releaseDomainRoutes,
      { libraryId: fixture.created.libraryId, token: claim.token },
    );
    await expect(
      fixture.admin.mutation(
        internal.evidenceLibraries.domains.claimDomainRoutes,
        { libraryId: fixture.created.libraryId },
      ),
    ).resolves.toMatchObject({ status: "claimed" });
  });

  it("leaves the route file to a configuration deployment that is running", async () => {
    const fixture = await createReadySetupFixture("domain-route-deploying");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        state: "active",
        attachedAt: Date.now(),
      });
    });
    // It writes the same file from its own copy when it finishes.
    await fixture.admin.mutation(
      api.evidenceLibraries.versions.setDomainPrimary,
      {
        libraryId: fixture.created.libraryId,
        domainId: added.domainId,
        primary: true,
      },
    );
    await expect(
      fixture.admin.mutation(
        internal.evidenceLibraries.domains.claimDomainRoutes,
        { libraryId: fixture.created.libraryId },
      ),
    ).resolves.toEqual({ status: "busy" });
  });

  it("finishes a removal through a route file after its old deployment failed", async () => {
    const fixture = await createReadySetupFixture("domain-route-after-failure");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    // An older verifier: the removal goes out on a deployment, which fails.
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).resolves.toEqual({ status: "removing" });
    const operationId = await readPendingOperationId(fixture, domainId);
    const first = await fixture.t.run(async (ctx) => ctx.db.get(operationId));
    await saveDeploymentTarget(fixture, operationId);
    await fixture.t.mutation(
      internal.evidenceLibraries.configurationDeployment
        .failConfigurationDeployment,
      {
        libraryId: fixture.created.libraryId,
        operationId,
        attemptToken: first?.configurationAttemptToken ?? "",
        attemptCount: first?.attemptCount ?? 1,
        error: {
          code: "COOLIFY_UNAVAILABLE",
          message: "the deployment service was unavailable",
        },
      },
    );

    // The verifier can route now: pressing Remove again finishes the job,
    // and the failed deployment on record no longer holds the row.
    const routes: string[][] = [];
    vi.stubGlobal(
      "fetch",
      createWorld({ cname: TARGET, routesDomains: routes }, tag).fetchImpl,
    );
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).resolves.toEqual({ status: "removed" });
    expect(routes).toEqual([[]]);
    expect(await readRow(fixture, domainId)).toBeNull();
  });

  it("checks every domain, publishes once, and activates them without another click", async () => {
    const fixture = await createReadySetupFixture("domain-batch");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const first = await addDomain(fixture);
    const second = await addDomain(fixture, "second.example.org");
    if (first.status !== "added" || second.status !== "added") {
      throw new Error("domains not added");
    }
    await markVerified(fixture, first.domainId);
    await markVerified(fixture, second.domainId);

    const world = createWorld({}, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.checkDomains, {
        libraryId: fixture.created.libraryId,
      }),
    ).resolves.toMatchObject({ status: "deploying" });

    expect(world.coolifyPatches).toHaveLength(1);
    const firstRow = await readRow(fixture, first.domainId);
    const secondRow = await readRow(fixture, second.domainId);
    expect(firstRow?.pendingDeployment?.operationId).toBe(
      secondRow?.pendingDeployment?.operationId,
    );
    const operationId = firstRow?.pendingDeployment?.operationId;
    if (!operationId) throw new Error("batch deployment not queued");

    await runDeploymentCompletion(fixture, operationId);
    const revisionKey = await readLiveRevisionKey(fixture);
    vi.stubGlobal(
      "fetch",
      createWorld(
        {
          cname: TARGET,
          health: { revision: revisionKey, redirect: true },
          anyHost: true,
        },
        tag,
      ).fetchImpl,
    );
    await fixture.t.action(
      internal.evidenceLibraries.domainActions.activateDomains,
      {
        libraryId: fixture.created.libraryId,
        domainIds: [first.domainId, second.domainId],
        attempt: 0,
      },
    );
    const activeFirst = await readRow(fixture, first.domainId);
    expect(activeFirst?.state).toBe("active");
    expect(activeFirst?.activatedAt).toEqual(expect.any(Number));
    expect((await readRow(fixture, second.domainId))?.state).toBe("active");
  });

  it("waits for every domain before publishing any of them", async () => {
    const fixture = await createReadySetupFixture("domain-batch-waits");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const ready = await addDomain(fixture);
    const missing = await addDomain(fixture, "second.example.org");
    if (ready.status !== "added" || missing.status !== "added") {
      throw new Error("domains not added");
    }
    await markVerified(fixture, ready.domainId);

    const world = createWorld({}, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.checkDomains, {
        libraryId: fixture.created.libraryId,
      }),
    ).resolves.toMatchObject({ status: "checked" });

    expect(world.coolifyPatches).toHaveLength(0);
    const readyRow = await readRow(fixture, ready.domainId);
    expect(readyRow?.state).toBe("verified");
    expect(readyRow).not.toHaveProperty("attachedAt");
    expect(readyRow).not.toHaveProperty("pendingDeployment");
    expect(await readRow(fixture, missing.domainId)).toMatchObject({
      state: "failed",
      failure: "no-records",
    });
  });

  it("reconciles a live failed deployment without starting another build", async () => {
    const fixture = await createReadySetupFixture("domain-live-recovery");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("domain not added");
    await markVerified(fixture, added.domainId);
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        attachedAt: Date.now(),
        deploymentPending: true,
      });
    });
    const operationsBefore = (await readOperations(fixture)).length;
    const revisionKey = await readLiveRevisionKey(fixture);
    const world = createWorld(
      {
        cname: TARGET,
        health: { revision: revisionKey, redirect: true },
      },
      tag,
    );
    vi.stubGlobal("fetch", world.fetchImpl);

    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.checkDomains, {
        libraryId: fixture.created.libraryId,
      }),
    ).resolves.toMatchObject({
      status: "checked",
      results: [{ domainId: added.domainId, state: "active" }],
    });

    expect(world.coolifyPatches).toHaveLength(0);
    expect((await readOperations(fixture)).length).toBe(operationsBefore);
    const recovered = await readRow(fixture, added.domainId);
    expect(recovered?.state).toBe("active");
    expect(recovered).not.toHaveProperty("deploymentPending");
    expect(recovered).not.toHaveProperty("pendingDeployment");
  });

  it("retries one transient non-200 before calling the domain taken", async () => {
    const fixture = await createReadySetupFixture("domain-activation-retry");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("domain not added");
    await markVerified(fixture, added.domainId);
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, { attachedAt: Date.now() });
    });
    vi.stubGlobal(
      "fetch",
      createWorld({ cname: TARGET, health: "other" }, tag).fetchImpl,
    );

    await fixture.t.action(
      internal.evidenceLibraries.domainActions.activateDomains,
      {
        libraryId: fixture.created.libraryId,
        domainIds: [added.domainId],
        attempt: 0,
      },
    );
    expect((await readRow(fixture, added.domainId))?.state).toBe("verified");

    await fixture.t.action(
      internal.evidenceLibraries.domainActions.activateDomains,
      {
        libraryId: fixture.created.libraryId,
        domainIds: [added.domainId],
        attempt: 1,
        suspectedTaken: [added.domainId],
      },
    );
    expect(await readRow(fixture, added.domainId)).toMatchObject({
      state: "failed",
      failure: "host-taken",
    });
  });

  it("reports TLS activation that never becomes reachable", async () => {
    const fixture = await createReadySetupFixture("domain-activation-timeout");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("domain not added");
    await markVerified(fixture, added.domainId);
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, { attachedAt: Date.now() });
    });
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);

    await fixture.t.action(
      internal.evidenceLibraries.domainActions.activateDomains,
      {
        libraryId: fixture.created.libraryId,
        domainIds: [added.domainId],
        attempt: 299,
      },
    );
    expect(await readRow(fixture, added.domainId)).toMatchObject({
      state: "failed",
      failure: "tls-timeout",
    });
  });

  it("isolates a taken host without failing the domains that can deploy", async () => {
    const fixture = await createReadySetupFixture("domain-batch-conflict");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const owed = await addDomain(fixture);
    const good = await addDomain(fixture, "second.example.org");
    const taken = await addDomain(fixture, "taken.example.org");
    if (
      owed.status !== "added" ||
      good.status !== "added" ||
      taken.status !== "added"
    ) {
      throw new Error("domains not added");
    }
    await markVerified(fixture, owed.domainId);
    await markVerified(fixture, good.domainId);
    await markVerified(fixture, taken.domainId);
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(owed.domainId, {
        attachedAt: Date.now(),
        deploymentPending: true,
      });
    });

    const world = createWorld(
      {
        cname: TARGET,
        coolifyConflictHost: "https://taken.example.org",
        serving: [`https://${CUSTOM_HOST}`],
      },
      tag,
    );
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.checkDomains, {
        libraryId: fixture.created.libraryId,
      }),
    ).resolves.toMatchObject({ status: "deploying" });

    expect(world.coolifyPatches).toHaveLength(1);
    const owedRow = await readRow(fixture, owed.domainId);
    const goodRow = await readRow(fixture, good.domainId);
    const takenRow = await readRow(fixture, taken.domainId);
    expect(owedRow?.state).toBe("verified");
    expect(owedRow?.pendingDeployment?.operationId).toBe(
      goodRow?.pendingDeployment?.operationId,
    );
    expect(takenRow).toMatchObject({
      state: "failed",
      failure: "host-taken",
    });
    expect(takenRow?.pendingDeployment).toBeUndefined();
  });

  it("waits when any domain in the batch is busy", async () => {
    const fixture = await createReadySetupFixture("domain-batch-busy");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const busy = await addDomain(fixture);
    const available = await addDomain(fixture, "second.example.org");
    if (busy.status !== "added" || available.status !== "added") {
      throw new Error("domains not added");
    }
    await markVerified(fixture, busy.domainId);
    await markVerified(fixture, available.domainId);
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(busy.domainId, {
        transition: {
          kind: "canonical",
          token: "another-change",
          expiresAt: Date.now() + 60_000,
        },
      });
    });

    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.checkDomains, {
        libraryId: fixture.created.libraryId,
      }),
    ).resolves.toMatchObject({ status: "busy" });
    expect(
      (await readRow(fixture, busy.domainId))?.pendingDeployment,
    ).toBeUndefined();
    expect(
      (await readRow(fixture, available.domainId))?.pendingDeployment,
    ).toBeUndefined();
  });

  it("says the domain is taken when another site already serves it in the proxy", async () => {
    const fixture = await createReadySetupFixture("domain-conflict");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);

    vi.stubGlobal(
      "fetch",
      createWorld({ coolifyConflict: true }, tag).fetchImpl,
    );
    await expect(checkDomain(fixture, added.domainId)).resolves.toMatchObject({
      state: "failed",
      failure: "host-taken",
    });
  });

  it("goes live only once our library answers on the domain with its own version", async () => {
    const fixture = await createReadySetupFixture("domain-live");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "verified",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    const revisionKey = await readLiveRevisionKey(fixture);

    async function check(next: World) {
      vi.stubGlobal(
        "fetch",
        createWorld({ cname: TARGET, ...next }, tag).fetchImpl,
      );
      return await checkDomain(fixture, domainId);
    }

    // Nothing answers yet. That is not an answer about the domain, so the
    // check writes nothing rather than pushing the row back.
    await expect(
      check({
        cname: TARGET,
      }),
    ).resolves.toEqual({ status: "check-failed" });
    // Someone else's site answers.
    await expect(check({ health: "other" })).resolves.toMatchObject({
      state: "failed",
      failure: "host-taken",
    });
    // CAA can change after attach. Diagnose that before the TLS probe so a
    // certificate that cannot renew does not look pending for ever.
    await expect(
      check({
        caaIssuers: ["amazon.com"],
        health: { revision: revisionKey },
      }),
    ).resolves.toMatchObject({ state: "failed", failure: "caa-blocked" });
    // A successful HTTPS response with the live revision proves both the
    // Traefik certificate and the route are in place.
    await expect(
      check({
        health: { revision: revisionKey },
      }),
    ).resolves.toMatchObject({ state: "active" });
    const row = await readRow(fixture, domainId);
    expect(row?.activatedAt).toBeTypeOf("number");
  });

  it("takes an address another proxy serves live on its answer alone, and never hands it to ours", async () => {
    vi.stubEnv(
      "EL_PROXIED_ADDRESSES",
      JSON.stringify({ [CUSTOM_HOST]: "s".repeat(40) }),
    );
    const fixture = await createReadySetupFixture("domain-proxied");
    const tag = await bindApplication(fixture);
    const revisionKey = await readLiveRevisionKey(fixture);
    // Its records name the other proxy, which no check of our own accepts,
    // and it carries no ownership record.
    const routesDomains: string[][] = [];
    const worlds: ReturnType<typeof createWorld>[] = [];
    function enter(next: World) {
      const world = createWorld(
        { addresses: ["203.0.113.9"], routesDomains, ...next },
        tag,
      );
      worlds.push(world);
      vi.stubGlobal("fetch", world.fetchImpl);
    }
    enter({});
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;

    const listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.domains[0]).toMatchObject({ proxied: true, records: [] });

    // The other proxy cannot answer for a moment: nothing is written.
    await expect(checkDomain(fixture, domainId)).resolves.toEqual({
      status: "check-failed",
    });
    // It still forwards to someone else's site.
    enter({ health: "other" });
    await expect(checkDomain(fixture, domainId)).resolves.toMatchObject({
      state: "failed",
      failure: "host-taken",
    });
    // It forwards here.
    enter({ health: { revision: revisionKey } });
    await expect(checkDomain(fixture, domainId)).resolves.toMatchObject({
      state: "active",
    });

    const row = await readRow(fixture, domainId);
    expect(row?.attachedAt).toBeUndefined();
    expect(row?.attachIntentAt).toBeUndefined();
    expect(worlds.flatMap((world) => world.coolifyPatches)).toEqual([]);
    expect(routesDomains).toEqual([]);
    // Proven to answer as this library, it names it like a domain of ours.
    await expect(
      fixture.t.query(internal.evidenceLibraries.sources.at, {
        origin: `https://${CUSTOM_HOST}`,
      }),
    ).resolves.toBe(fixture.created.libraryId);

    // A sweep asks it the same way, and says so when it stops forwarding here.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, { checkedAt: 1 });
    });
    enter({ health: "other" });
    await expect(
      fixture.t.action(
        internal.evidenceLibraries.domainActions.sweepWorkingDomains,
        {},
      ),
    ).resolves.toMatchObject({ checked: 1, failed: 1 });
    expect((await readRow(fixture, domainId))?.failure).toBe("host-taken");
  });

  it("never asks a domain that has been repointed inside our own network", async () => {
    const fixture = await createReadySetupFixture("domain-rebind");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    const revisionKey = await readLiveRevisionKey(fixture);

    // The owner has repointed the domain at a private address since it was
    // verified. That is a real answer about the domain, so it stops being
    // active, and nothing is fetched.
    const world = createWorld(
      {
        addresses: ["127.0.0.1"],
        health: { revision: revisionKey },
      },
      tag,
    );
    vi.stubGlobal("fetch", world.fetchImpl);
    await fixture.t.action(
      internal.evidenceLibraries.domainActions.sweepWorkingDomains,
      {},
    );
    expect(world.probedHosts).toEqual([]);
    expect((await readRow(fixture, domainId))?.state).toBe("failed");
  });

  it("takes the domain out of the proxy first and only removes it once the site is live", async () => {
    const fixture = await createReadySetupFixture("domain-remove");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const world = createWorld(
      {
        serving: [`https://${CUSTOM_HOST}`],
      },
      tag,
    );
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).resolves.toEqual({ status: "removing" });

    expect(world.coolifyPatches).toEqual([
      {
        docker_compose_domains: [
          { name: "web", domain: `https://${PLATFORM_HOST}` },
        ],
        instant_deploy: false,
      },
    ]);
    // The row survives until the deployment carrying the proxy change is
    // live, so the UI never reports a removal before the router has applied it.
    const removing = await readRow(fixture, domainId);
    expect(removing?.removingAt).toBeTypeOf("number");
    expect(removing?.attachedAt).toBeUndefined();

    // The deployment completion settles and deletes the row atomically.
    const operationId = await readPendingOperationId(fixture, domainId);
    await runDeploymentCompletion(fixture, operationId);
    expect(await readRow(fixture, domainId)).toBeNull();
  });

  it("removes a domain the proxy never had without redeploying", async () => {
    const fixture = await createReadySetupFixture("domain-remove-early");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");

    const world = createWorld({}, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId: added.domainId,
      }),
    ).resolves.toEqual({ status: "removed" });
    expect(world.coolifyPatches).toEqual([]);
    expect(await readRow(fixture, added.domainId)).toBeNull();
  });

  it("finishes a removal that stopped when the proxy could not be reached", async () => {
    const fixture = await createReadySetupFixture("domain-remove-resume");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    // The first attempt reaches nothing and leaves the domain marked for
    // removal.
    vi.stubGlobal(
      "fetch",
      createWorld({ coolifyOffline: true }, tag).fetchImpl,
    );
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).rejects.toThrow();
    expect((await readRow(fixture, domainId))?.removingAt).toBeTypeOf("number");

    // Pressing again finishes it: the lease was given back, so the second
    // attempt can take it.
    const world = createWorld({ serving: [`https://${CUSTOM_HOST}`] }, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).resolves.toEqual({ status: "removing" });
    expect(world.coolifyPatches).toHaveLength(1);
  });

  it("keeps every receipt when the proxy cannot be reached during a removal", async () => {
    const fixture = await createReadySetupFixture("domain-remove-offline");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const world = createWorld({ coolifyOffline: true }, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).rejects.toThrow();
    // Nothing was thrown away, so a retry finishes the removal.
    const row = await readRow(fixture, domainId);
    expect(row?.attachedAt).toBeTypeOf("number");
  });

  it("refuses to remove the domain the library calls its own, before touching anything", async () => {
    const fixture = await createReadySetupFixture("domain-primary");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    // Attached and live: taking it out of the proxy would take the library
    // offline, so the refusal has to come first.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        role: "primary",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const world = createWorld({ serving: [`https://${CUSTOM_HOST}`] }, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).rejects.toThrow(
      /Send the platform address back to itself before removing this domain/,
    );
    expect(world.coolifyCalls).toEqual([]);
    const row = await readRow(fixture, domainId);
    expect(row?.attachedAt).toBeTypeOf("number");
    expect(row?.removingAt).toBeUndefined();
  });

  it("writes the library's new address only once the deployment carrying it is live", async () => {
    const fixture = await createReadySetupFixture("domain-toggle");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const on = await fixture.admin.mutation(
      api.evidenceLibraries.versions.setDomainPrimary,
      { libraryId: fixture.created.libraryId, domainId, primary: true },
    );
    expect(on.address).toBe(`https://${CUSTOM_HOST}`);

    // The deployment has not finished, so nothing has moved yet. A failed
    // deployment must not leave OpenScholar claiming an address the site
    // does not answer on.
    let listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.canonicalAddress).toBe(`https://${PLATFORM_HOST}`);
    expect(listed.domains[0]!.role).toBe("redirect");
    expect(await readIdentityBaseUrl(fixture)).toBe(`https://${PLATFORM_HOST}`);

    // The deployment carries the new address even though nothing stored has
    // changed, so the site starts answering on it.
    const prepared = await fixture.t.mutation(
      internal.evidenceLibraries.configurationDeployment
        .prepareConfigurationDeployment,
      await deploymentArgs(fixture, on.operationId),
    );
    if (prepared.state !== "new") throw new Error("not a new deployment");
    const identity = prepared.sections.find(
      (row: { sectionKey: string }) => row.sectionKey === "identity",
    );
    expect((identity?.payload as { baseUrl?: string }).baseUrl).toBe(
      `https://${CUSTOM_HOST}`,
    );
    await saveDeploymentTarget(fixture, on.operationId);

    // The real hook: finishing the deployment schedules the last step.
    await runDeploymentCompletion(fixture, on.operationId);
    listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    // The platform address is never released: it keeps redirecting.
    expect(listed.platformAddress).toBe(`https://${PLATFORM_HOST}`);
    expect(listed.canonicalAddress).toBe(`https://${CUSTOM_HOST}`);
    expect(listed.domains[0]!.role).toBe("primary");
    expect(await readIdentityBaseUrl(fixture)).toBe(`https://${CUSTOM_HOST}`);
  });

  it("leaves the library's address alone when the deployment never finishes", async () => {
    const fixture = await createReadySetupFixture("domain-toggle-failed");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const on = await fixture.admin.mutation(
      api.evidenceLibraries.versions.setDomainPrimary,
      { libraryId: fixture.created.libraryId, domainId, primary: true },
    );
    // Readiness never passed, so the operation failed.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(on.operationId, {
        status: "failed",
        error: {
          code: "TEST",
          message: "readiness failed",
          stage: "publishing",
        },
        completedAt: Date.now(),
        configurationAttemptToken: undefined,
        configurationLeaseExpiresAt: undefined,
        updatedAt: Date.now(),
      });
    });

    const listed = await fixture.admin.query(
      api.evidenceLibraries.domains.listDomains,
      { libraryId: fixture.created.libraryId },
    );
    expect(listed.canonicalAddress).toBe(`https://${PLATFORM_HOST}`);
    expect(listed.domains[0]!.role).toBe("redirect");
    expect(await readIdentityBaseUrl(fixture)).toBe(`https://${PLATFORM_HOST}`);
  });

  it("refuses to send the platform address to a domain that is not working yet", async () => {
    const fixture = await createReadySetupFixture("domain-toggle-early");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");

    await expect(
      fixture.admin.mutation(api.evidenceLibraries.versions.setDomainPrimary, {
        libraryId: fixture.created.libraryId,
        domainId: added.domainId,
        primary: true,
      }),
    ).rejects.toThrow(/has to be working before it can become the address/);
  });

  it("stops showing a domain as working when its records point somewhere else", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-repointed");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        checkedAt: 1,
        updatedAt: Date.now(),
      });
    });

    // Repointed at a private address. A sweep must not leave it active.
    vi.stubGlobal(
      "fetch",
      createWorld({ addresses: ["10.0.0.5"], anyHost: true }, tag).fetchImpl,
    );
    await expect(
      fixture.t.action(
        internal.evidenceLibraries.domainActions.sweepWorkingDomains,
        {},
      ),
    ).resolves.toMatchObject({ checked: 1, failed: 1 });
    const swept = await readRow(fixture, domainId);
    expect(swept?.state).toBe("failed");
    expect(swept?.failure).toBe("wrong-target");
  });

  it("stops showing a domain as working once its records go away", async () => {
    const fixture = await createReadySetupFixture("domain-sweep");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        activatedAt: Date.now(),
        checkedAt: 1,
        updatedAt: Date.now(),
      });
    });
    const revisionKey = await readLiveRevisionKey(fixture);

    // The library still answers, and the check time moves forward so the
    // next page starts after it.
    vi.stubGlobal(
      "fetch",
      createWorld(
        {
          cname: TARGET,
          health: { revision: revisionKey },
        },
        tag,
      ).fetchImpl,
    );
    await expect(
      fixture.t.action(
        internal.evidenceLibraries.domainActions.sweepWorkingDomains,
        {},
      ),
    ).resolves.toEqual({ checked: 1, failed: 0, more: false });
    const swept = await readRow(fixture, domainId);
    expect(swept?.state).toBe("active");
    expect(swept?.checkedAt).toBeGreaterThan(1);

    // Someone else answers now.
    vi.stubGlobal(
      "fetch",
      createWorld(
        {
          cname: TARGET,
          health: "other",
        },
        tag,
      ).fetchImpl,
    );
    await expect(
      fixture.t.action(
        internal.evidenceLibraries.domainActions.sweepWorkingDomains,
        {},
      ),
    ).resolves.toEqual({ checked: 1, failed: 1, more: false });
    const failed = await readRow(fixture, domainId);
    expect(failed?.state).toBe("failed");
    expect(failed?.failure).toBe("host-taken");
    // The row keeps its history.
    expect(failed?.activatedAt).toBeTypeOf("number");
  });

  it("walks a long list of working domains to the end, once each", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-page");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const revisionKey = await readLiveRevisionKey(fixture);
    // More domains than one page, every one of them checked at the same
    // moment, so the cursor has nothing but the row order to go on.
    const total = 25;
    await fixture.t.run(async (ctx) => {
      for (let index = 0; index < total; index += 1) {
        await ctx.db.insert("evidenceLibraryDomains", {
          libraryId: fixture.created.libraryId,
          host: `page-${index}.example.org`,
          verificationToken: "token",
          verificationHost: "example.org",
          generation: 0,
          role: "redirect",
          state: "active",
          attachedAt: Date.now(),
          checkedAt: 1,
          createdByClerkUserId: fixture.clerkUserId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
    });

    vi.stubGlobal(
      "fetch",
      createWorld(
        {
          cname: TARGET,
          health: { revision: revisionKey },
          anyHost: true,
        },
        tag,
      ).fetchImpl,
    );

    // Run the sweep the way the scheduler would: page after page, following
    // the cursor it hands on.
    let cursor: Record<string, unknown> = {};
    let seen = 0;
    let pages = 0;
    for (; pages < 10; pages += 1) {
      const result: {
        checked: number;
        more: boolean;
        next?: Record<string, unknown>;
      } = await fixture.t.action(
        internal.evidenceLibraries.domainActions.sweepWorkingDomains,
        cursor as never,
      );
      seen += result.checked;
      if (!result.more || !result.next) break;
      cursor = result.next;
    }
    // Every domain was checked once, and the sweep ended rather than looping.
    expect(seen).toBe(total);
    expect(pages).toBeLessThan(10);
  });

  it("reaches the domains behind a page of ones that cannot answer", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-unavailable");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const revisionKey = await readLiveRevisionKey(fixture);
    // More rows that cannot answer than one page holds, then one that can.
    await fixture.t.run(async (ctx) => {
      for (let index = 0; index < 55; index += 1) {
        await ctx.db.insert("evidenceLibraryDomains", {
          libraryId: fixture.created.libraryId,
          host: `quiet-${index}.example.org`,
          verificationToken: "token",
          verificationHost: "example.org",
          generation: 0,
          role: "redirect",
          state: "active",
          attachedAt: Date.now(),
          checkedAt: 1,
          createdByClerkUserId: fixture.clerkUserId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
      await ctx.db.insert("evidenceLibraryDomains", {
        libraryId: fixture.created.libraryId,
        host: CUSTOM_HOST,
        verificationToken: "token",
        verificationHost: "example.org",
        generation: 0,
        role: "redirect",
        state: "active",
        attachedAt: Date.now(),
        checkedAt: 1,
        createdByClerkUserId: fixture.clerkUserId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    // Only the last one answers; the rest are unreachable, so they cannot be
    // judged.
    vi.stubGlobal(
      "fetch",
      createWorld(
        {
          cname: TARGET,
          health: { revision: revisionKey },
        },
        tag,
      ).fetchImpl,
    );

    let cursor: Record<string, unknown> = {};
    let checked = 0;
    for (let page = 0; page < 10; page += 1) {
      const result: {
        checked: number;
        more: boolean;
        next?: Record<string, unknown>;
      } = await fixture.t.action(
        internal.evidenceLibraries.domainActions.sweepWorkingDomains,
        cursor as never,
      );
      checked += result.checked;
      if (!result.more || !result.next) break;
      cursor = result.next;
    }
    // The one that could answer was reached, behind fifty-five that could not.
    expect(checked).toBe(1);
  });

  it("never gives one sweep the same domain twice", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-cutoff");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const cutoff = Date.now();
    await fixture.t.run(async (ctx) => {
      await ctx.db.insert("evidenceLibraryDomains", {
        libraryId: fixture.created.libraryId,
        host: "swept.example.org",
        verificationToken: "token",
        verificationHost: "example.org",
        generation: 0,
        role: "redirect",
        state: "active",
        attachedAt: Date.now(),
        // Checked after the sweep started: this sweep has already done it.
        checkedAt: cutoff + 1_000,
        createdByClerkUserId: fixture.clerkUserId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    await expect(
      fixture.t
        .query(internal.evidenceLibraries.domains.listWorkingDomains, {
          limit: 20,
          cutoff,
        })
        .then((page) => page.rows),
    ).resolves.toEqual([]);
  });

  it("deletes the library's domains with the library", async () => {
    const fixture = await createReadySetupFixture("domain_teardown");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");

    const requested = await fixture.admin.mutation(
      api.evidenceLibraries.teardown.requestDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        confirmationName: "Climate Evidence",
      },
    );
    // The teardown action needs services this test does not stand up, so the
    // record deletion it drives is run directly, under a real claim.
    const attemptToken = "test-attempt";
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(requested.operationId, {
        status: "running",
        teardownLeaseExpiresAt: Date.now() + 60_000,
        teardownAttemptToken: attemptToken,
      });
    });
    let complete = false;
    for (let batch = 0; batch < 20 && !complete; batch += 1) {
      ({ complete } = await fixture.t.mutation(
        internal.evidenceLibraries.teardown.deleteDevelopmentTeardownBatch,
        {
          libraryId: fixture.created.libraryId,
          operationId: requested.operationId,
          attemptToken,
        },
      ));
    }
    expect(complete).toBe(true);
    // A deleted library keeps no name reserved.
    await expect(readRow(fixture, added.domainId)).resolves.toBeNull();
  });

  it("refuses a teardown write from an attempt that no longer holds it", async () => {
    const fixture = await createReadySetupFixture("domain_teardown_fence");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const requested = await fixture.admin.mutation(
      api.evidenceLibraries.teardown.requestDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        confirmationName: "Climate Evidence",
      },
    );
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(requested.operationId, {
        status: "running",
        teardownLeaseExpiresAt: Date.now() + 60_000,
        teardownAttemptToken: "the-holder",
      });
    });
    // A worker that lost the teardown cannot delete its records.
    await expect(
      fixture.t.mutation(
        internal.evidenceLibraries.teardown.deleteDevelopmentTeardownBatch,
        {
          libraryId: fixture.created.libraryId,
          operationId: requested.operationId,
          attemptToken: "the-replaced-one",
        },
      ),
    ).rejects.toThrow(/Another attempt is running/);
  });

  it("picks a teardown up again when the attempt that held it died", async () => {
    const fixture = await createReadySetupFixture("domain_teardown_lease");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const requested = await fixture.admin.mutation(
      api.evidenceLibraries.teardown.requestDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        confirmationName: "Climate Evidence",
      },
    );
    const first = await fixture.t.mutation(
      internal.evidenceLibraries.teardown.prepareDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        operationId: requested.operationId,
      },
    );
    expect(first.claimed).toBe(true);
    // A second attempt while the first still holds it walks away.
    await expect(
      fixture.t.mutation(
        internal.evidenceLibraries.teardown.prepareDevelopmentTeardown,
        {
          libraryId: fixture.created.libraryId,
          operationId: requested.operationId,
        },
      ),
    ).resolves.toEqual({ claimed: false });
    // Once the claim has expired, the teardown can be finished by another.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(requested.operationId, {
        teardownLeaseExpiresAt: Date.now() - 1,
      });
    });
    await expect(
      fixture.t.mutation(
        internal.evidenceLibraries.teardown.prepareDevelopmentTeardown,
        {
          libraryId: fixture.created.libraryId,
          operationId: requested.operationId,
        },
      ),
    ).resolves.toMatchObject({ claimed: true });
  });
  it("keeps holding the domain while the deployment it started runs", async () => {
    const fixture = await createReadySetupFixture("domain-lease-held");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await markVerified(fixture, domainId);
    await checkDomain(fixture, domainId);

    // The deployment holds the domain now, and it outlives the action that
    // started it: the lease clock is not the only thing that says "busy".
    const row = await readRow(fixture, domainId);
    expect(row?.transition).toBeDefined();
    expect(row?.pendingDeployment).toBeDefined();
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        transition: { ...row!.transition!, expiresAt: Date.now() - 1 },
      });
    });
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).resolves.toEqual({ status: "busy" });
  });

  it("gives the domain back when its deployment fails", async () => {
    const fixture = await createReadySetupFixture("domain-lease-failed");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await markVerified(fixture, domainId);
    await checkDomain(fixture, domainId);
    const operationId = await readPendingOperationId(fixture, domainId);
    const operation = await fixture.t.run(async (ctx) =>
      ctx.db.get(operationId),
    );

    await fixture.t.mutation(
      internal.evidenceLibraries.configurationDeployment
        .failConfigurationDeployment,
      {
        libraryId: fixture.created.libraryId,
        operationId,
        attemptToken: operation?.configurationAttemptToken ?? "",
        attemptCount: operation?.attemptCount ?? 1,
        error: { code: "TEST", message: "the deployment failed" },
      },
    );
    const row = await readRow(fixture, domainId);
    // Free again, so the owner can try instead of waiting a lease out, and
    // the change it still owes is remembered.
    expect(row?.transition).toBeUndefined();
    expect(row?.pendingDeployment).toBeDefined();
  });

  it("refuses to settle a deployment for a change that was overtaken", async () => {
    const fixture = await createReadySetupFixture("domain-lease-overtaken");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await markVerified(fixture, domainId);
    await checkDomain(fixture, domainId);
    const operationId = await readPendingOperationId(fixture, domainId);

    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        transition: {
          kind: "remove",
          token: "someone-else",
          expiresAt: Date.now() + 60_000,
        },
      });
    });
    // Reporting success would leave the row claiming a change that never
    // landed, so the completion fails instead of passing over it.
    await expect(runDeploymentCompletion(fixture, operationId)).rejects.toThrow(
      /took that domain/,
    );
  });

  it("will not make a domain the library's address while it is being removed", async () => {
    const fixture = await createReadySetupFixture("domain-primary-removing");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        state: "active",
        attachedAt: Date.now(),
        removingAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    await expect(
      fixture.admin.mutation(api.evidenceLibraries.versions.setDomainPrimary, {
        libraryId: fixture.created.libraryId,
        domainId: added.domainId,
        primary: true,
      }),
    ).rejects.toThrow(/being removed/);
  });

  it("says nothing about a domain that changed under the sweep", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-fenced");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        generation: 7,
        checkedAt: 1,
        updatedAt: Date.now(),
      });
    });

    // The sweep read one version of the domain; by the time it writes, the
    // domain has moved on, so its answer is out of date.
    await expect(
      fixture.t.mutation(internal.evidenceLibraries.domains.writeSweptDomain, {
        domainId,
        expectedGeneration: 6,
        state: "failed",
        failure: "host-taken",
      }),
    ).resolves.toEqual({ written: false });
    expect((await readRow(fixture, domainId))?.state).toBe("active");

    // The same answer about the domain it actually read does land.
    await expect(
      fixture.t.mutation(internal.evidenceLibraries.domains.writeSweptDomain, {
        domainId,
        expectedGeneration: 7,
        state: "failed",
        failure: "host-taken",
      }),
    ).resolves.toEqual({ written: true });
    expect((await readRow(fixture, domainId))?.state).toBe("failed");
  });

  it("leaves a domain alone while something else is changing it", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-busy");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        state: "active",
        attachedAt: Date.now(),
        checkedAt: 1,
        removingAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    vi.stubGlobal(
      "fetch",
      createWorld({ cname: TARGET, health: "other", anyHost: true }, tag)
        .fetchImpl,
    );
    await expect(
      fixture.t.action(
        internal.evidenceLibraries.domainActions.sweepWorkingDomains,
        {},
      ),
    ).resolves.toMatchObject({ checked: 0 });
    expect((await readRow(fixture, added.domainId))?.state).toBe("active");
  });
  it("holds a canonical change for as long as its deployment runs", async () => {
    const fixture = await createReadySetupFixture("domain-canonical-lease");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    await fixture.admin.mutation(
      api.evidenceLibraries.versions.setDomainPrimary,
      { libraryId: fixture.created.libraryId, domainId, primary: true },
    );
    // The deployment is recorded on the domain, exactly as attaching is, so
    // the two-minute lease is not what holds it.
    const row = await readRow(fixture, domainId);
    expect(row?.pendingDeployment?.phase).toBe("canonical");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        transition: { ...row!.transition!, expiresAt: Date.now() - 1 },
      });
    });
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId,
      }),
    ).resolves.toEqual({ status: "busy" });
  });

  it("stops a worker that lost the domain before it writes anywhere else", async () => {
    const fixture = await createReadySetupFixture("domain-hold-lost");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        transition: {
          kind: "check",
          token: "the-holder",
          expiresAt: Date.now() + 60_000,
        },
      });
    });
    // The proof every outside write is preceded by.
    await expect(
      fixture.t.mutation(
        internal.evidenceLibraries.domains.holdDomainTransition,
        { domainId: added.domainId, token: "the-replaced-one" },
      ),
    ).rejects.toThrow(/Another change/);
    await expect(
      fixture.t.mutation(
        internal.evidenceLibraries.domains.holdDomainTransition,
        { domainId: added.domainId, token: "the-holder" },
      ),
    ).resolves.toBeNull();
  });

  it("lets the sweep look at a domain whose worker died", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-expired");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    const revisionKey = await readLiveRevisionKey(fixture);
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        checkedAt: 1,
        // A check whose worker died. Its lease has run out.
        transition: {
          kind: "check",
          token: "gone",
          expiresAt: Date.now() - 1,
        },
        updatedAt: Date.now(),
      });
    });

    vi.stubGlobal(
      "fetch",
      createWorld(
        {
          cname: TARGET,
          health: { revision: revisionKey },
        },
        tag,
      ).fetchImpl,
    );
    await expect(
      fixture.t.action(
        internal.evidenceLibraries.domainActions.sweepWorkingDomains,
        {},
      ),
    ).resolves.toMatchObject({ checked: 1 });
  });

  it("lets the library be taken back from a domain that stopped working", async () => {
    const fixture = await createReadySetupFixture("domain-primary-off");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    // The library's address, and it has stopped working.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        state: "failed",
        failure: "wrong-target",
        role: "primary",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
      const library = await ctx.db.get(fixture.created.libraryId);
      if (library?.runtimeBindingId) {
        await ctx.db.patch(library.runtimeBindingId, {
          canonicalBaseUrl: `https://${CUSTOM_HOST}`,
        });
      }
    });

    // Switching it off is exactly what an owner needs here, so it is allowed.
    const changed = await fixture.admin.mutation(
      api.evidenceLibraries.versions.setDomainPrimary,
      {
        libraryId: fixture.created.libraryId,
        domainId: added.domainId,
        primary: false,
      },
    );
    expect(changed).toMatchObject({ address: `https://${PLATFORM_HOST}` });

    const operation = await fixture.t.run((ctx) =>
      ctx.db.get(changed.operationId),
    );
    await fixture.t.mutation(
      internal.evidenceLibraries.configurationDeployment
        .failConfigurationDeployment,
      {
        libraryId: fixture.created.libraryId,
        operationId: changed.operationId,
        attemptToken: operation?.configurationAttemptToken ?? "",
        attemptCount: operation?.attemptCount ?? 1,
        error: { code: "TEST", message: "the address change failed" },
      },
    );
    const claimed = await fixture.admin.mutation(
      internal.evidenceLibraries.domains.claimDomainTransitions,
      {
        libraryId: fixture.created.libraryId,
        domainIds: [added.domainId],
      },
    );
    if (claimed.status !== "claimed") throw new Error("domain not claimed");
    const [claim] = claimed.claims;
    await expect(
      fixture.admin.mutation(
        internal.evidenceLibraries.domains.recoverLiveDomain,
        {
          libraryId: fixture.created.libraryId,
          domainId: added.domainId,
          token: claim!.token,
          expectedGeneration: claim!.generation,
        },
      ),
    ).rejects.toThrow(/another change pending/i);
    await fixture.t.mutation(
      internal.evidenceLibraries.domains.releaseDomainTransition,
      { domainId: added.domainId, token: claim!.token },
    );
    expect(await readRow(fixture, added.domainId)).toMatchObject({
      state: "failed",
      role: "primary",
      pendingDeployment: { phase: "canonical" },
    });
  });

  it("marks a publish failed when its worker stops answering", async () => {
    const fixture = await createReadySetupFixture("domain-watchdog");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await markVerified(fixture, domainId);
    await checkDomain(fixture, domainId);
    const operationId = await readPendingOperationId(fixture, domainId);
    const operation = await fixture.t.run(async (ctx) =>
      ctx.db.get(operationId),
    );

    // The worker died, so its lease ran out with nothing to show for it.
    const leaseExpiresAt = Date.now() - 1;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(operationId, {
        configurationLeaseExpiresAt: leaseExpiresAt,
      });
    });
    // A watchdog booked for a deadline the work has since moved past does
    // nothing: only the last renewal's watchdog can act.
    await expect(
      fixture.t.mutation(
        internal.evidenceLibraries.configurationDeployment
          .failExpiredConfigurationDeployment,
        {
          operationId,
          attemptToken: operation?.configurationAttemptToken ?? "",
          leaseExpiresAt: leaseExpiresAt - 1_000,
        },
      ),
    ).resolves.toBe("ignored");
    await expect(
      fixture.t.mutation(
        internal.evidenceLibraries.configurationDeployment
          .failExpiredConfigurationDeployment,
        {
          operationId,
          attemptToken: operation?.configurationAttemptToken ?? "",
          leaseExpiresAt,
        },
      ),
    ).resolves.toBe("failed");
    // The owner can try again, and the domain is free.
    expect((await readRow(fixture, domainId))?.transition).toBeUndefined();
  });
  it("finishes a domain change that failed and was tried again", async () => {
    const fixture = await createReadySetupFixture("domain-retry-success");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await markVerified(fixture, domainId);
    await checkDomain(fixture, domainId);
    const operationId = await readPendingOperationId(fixture, domainId);
    const first = await fixture.t.run(async (ctx) => ctx.db.get(operationId));
    await saveDeploymentTarget(fixture, operationId);

    // The publish fails, which gives the domain back.
    await fixture.t.mutation(
      internal.evidenceLibraries.configurationDeployment
        .failConfigurationDeployment,
      {
        libraryId: fixture.created.libraryId,
        operationId,
        attemptToken: first?.configurationAttemptToken ?? "",
        attemptCount: first?.attemptCount ?? 1,
        error: {
          code: "COOLIFY_UNAVAILABLE",
          message: "the deployment service was unavailable",
        },
      },
    );
    expect((await readRow(fixture, domainId))?.transition).toBeUndefined();

    // Trying again takes the domain afresh and writes the new lease on the
    // operation, so the completion that follows is allowed to finish.
    await fixture.admin.mutation(
      api.evidenceLibraries.configurationDeployment
        .retryConfigurationDeployment,
      { libraryId: fixture.created.libraryId, operationId },
    );
    const retried = await fixture.t.run(async (ctx) => ctx.db.get(operationId));
    const row = await readRow(fixture, domainId);
    expect(retried?.domainChange?.token).toBe(row?.transition?.token);
    expect(row?.pendingDeployment?.operationId).toBe(operationId);

    await runDeploymentCompletion(fixture, operationId);
    // The change landed and the domain is free again.
    const settled = await readRow(fixture, domainId);
    expect(settled?.transition).toBeUndefined();
    expect(settled?.pendingDeployment).toBeUndefined();
  });

  it("refuses a completion for a domain that no longer knows about it", async () => {
    const fixture = await createReadySetupFixture("domain-settle-orphan");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await markVerified(fixture, domainId);
    await checkDomain(fixture, domainId);
    const operationId = await readPendingOperationId(fixture, domainId);

    // The domain has forgotten this deployment. Passing over that would let
    // a stale worker change the library's address anyway.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, { pendingDeployment: undefined });
    });
    await expect(runDeploymentCompletion(fixture, operationId)).rejects.toThrow(
      /took that domain/,
    );
  });

  it("clears the note that the proxy was asked once it answers", async () => {
    const fixture = await createReadySetupFixture("domain-attach-intent");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);
    await checkDomain(fixture, added.domainId);
    // The proxy answered and the receipt was saved, so the note has done
    // its job.
    const row = await readRow(fixture, added.domainId);
    expect(row?.attachIntentAt).toBeUndefined();
    expect(row?.attachedAt).toEqual(expect.any(Number));
  });

  it("takes a host back out of the proxy when only the asking was recorded", async () => {
    const fixture = await createReadySetupFixture("domain-intent-removal");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    // The proxy accepted the host and the action stopped before saving the
    // receipt, so the row says only that it was asked.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        state: "verified",
        attachIntentAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const context = await fixture.admin.query(
      internal.evidenceLibraries.domains.readDomainContext,
      { libraryId: fixture.created.libraryId, domainId: added.domainId },
    );
    // The removal treats it as a host the proxy may hold, so it is taken
    // back out rather than left behind.
    expect(context.domain?.attachIntent).toBe(true);
    // Kept apart from the confirmed list: the proxy may or may not hold it,
    // so a change has to work either way.
    expect(context.attachedHosts).not.toContain(`https://${CUSTOM_HOST}`);
    expect(context.uncertainHosts).toContain(`https://${CUSTOM_HOST}`);
  });

  it("finishes a removal that failed and was tried again", async () => {
    const fixture = await createReadySetupFixture("domain-detach-retry");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ cname: TARGET }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(domainId, {
        state: "active",
        attachedAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const removed = await fixture.admin.action(
      api.evidenceLibraries.domainActions.removeDomain,
      { libraryId: fixture.created.libraryId, domainId },
    );
    expect(removed.status).toBe("removing");
    const operationId = await readPendingOperationId(fixture, domainId);
    const first = await fixture.t.run(async (ctx) => ctx.db.get(operationId));
    await saveDeploymentTarget(fixture, operationId);

    await fixture.t.mutation(
      internal.evidenceLibraries.configurationDeployment
        .failConfigurationDeployment,
      {
        libraryId: fixture.created.libraryId,
        operationId,
        attemptToken: first?.configurationAttemptToken ?? "",
        attemptCount: first?.attemptCount ?? 1,
        error: {
          code: "COOLIFY_UNAVAILABLE",
          message: "the deployment service was unavailable",
        },
      },
    );

    // A removal is what this is, so trying again takes the domain as one.
    // Claiming it as an attach would be refused, because it is on its way out.
    await fixture.admin.mutation(
      api.evidenceLibraries.configurationDeployment
        .retryConfigurationDeployment,
      { libraryId: fixture.created.libraryId, operationId },
    );
    const retried = await fixture.t.run(async (ctx) => ctx.db.get(operationId));
    const row = await readRow(fixture, domainId);
    expect(row?.transition?.kind).toBe("remove");
    expect(retried?.domainChange?.token).toBe(row?.transition?.token);
  });

  it("refuses a handoff from a step that was overtaken", async () => {
    const fixture = await createReadySetupFixture("domain-handoff-overtaken");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        transition: {
          kind: "check",
          token: "the-newer-one",
          expiresAt: Date.now() + 60_000,
        },
        generation: 3,
        updatedAt: Date.now(),
      });
    });

    // An action that was overtaken while it worked must not replace the
    // newer change's handoff.
    await expect(
      fixture.admin.mutation(
        internal.evidenceLibraries.versions.startDomainDeployment,
        {
          libraryId: fixture.created.libraryId,
          domainId: added.domainId,
          generation: 3,
          token: "the-overtaken-one",
          host: CUSTOM_HOST,
          reason: "attach",
        },
      ),
    ).rejects.toThrow(/Another change/);
    expect(
      (await readRow(fixture, added.domainId))?.pendingDeployment,
    ).toBeUndefined();
  });

  it("asks the proxy nothing when it is already holding the host", async () => {
    // The proxy really did accept the host, and the attempt stopped before
    // saving its receipt. There is nothing left to change.
    const fixture = await createReadySetupFixture("domain-intent-held");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        attachIntentAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const world = createWorld({ serving: [`https://${CUSTOM_HOST}`] }, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await checkDomain(fixture, added.domainId);

    // Asked for nothing, because the map is already the one we want.
    expect(world.coolifyPatches).toEqual([]);
    // And the attach is finished properly: the receipt is saved and the note
    // that the proxy was asked has done its job.
    const row = await readRow(fixture, added.domainId);
    expect(row?.attachedAt).toEqual(expect.any(Number));
    expect(row?.attachIntentAt).toBeUndefined();
  });

  it("asks the proxy for the host once when it is not holding it", async () => {
    // The same note, but the proxy never actually took the host. It must be
    // asked for exactly once, not twice.
    const fixture = await createReadySetupFixture("domain-intent-absent");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await markVerified(fixture, added.domainId);
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        attachIntentAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const world = createWorld({}, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await checkDomain(fixture, added.domainId);

    const asked = world.coolifyPatches.at(-1) as
      | { docker_compose_domains?: { domain: string }[] }
      | undefined;
    const hosts = (asked?.docker_compose_domains?.[0]?.domain ?? "")
      .split(",")
      .filter(Boolean);
    expect(hosts.filter((host) => host === `https://${CUSTOM_HOST}`)).toEqual([
      `https://${CUSTOM_HOST}`,
    ]);
    expect(
      (await readRow(fixture, added.domainId))?.attachIntentAt,
    ).toBeUndefined();
  });

  it("still publishes when a host was only ever asked about", async () => {
    // The proxy may never have had it, but the running site still has to be
    // told, so the removal is not treated as already finished.
    const fixture = await createReadySetupFixture("domain-intent-detach");
    const tag = await bindApplication(fixture);
    vi.stubGlobal("fetch", createWorld({ coolifyHosts: [] }, tag).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        state: "verified",
        attachIntentAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId: added.domainId,
      }),
    ).resolves.toMatchObject({ status: "removing" });
    expect(
      (await readRow(fixture, added.domainId))?.pendingDeployment,
    ).toBeDefined();
  });

  it("will not start deleting a library while one of its domains is changing", async () => {
    const fixture = await createReadySetupFixture("domain-teardown-race");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    // An attach paused between taking the domain and saving its receipt.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        transition: {
          kind: "attach",
          token: "still-working",
          expiresAt: Date.now() + 120_000,
        },
        attachIntentAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    await expect(
      fixture.admin.mutation(
        api.evidenceLibraries.teardown.requestDevelopmentTeardown,
        {
          libraryId: fixture.created.libraryId,
          confirmationName: fixture.created.name,
        },
      ),
    ).rejects.toThrow(/still running/);
  });

  it("keeps the newer of two sweeps that ran over the same domain", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-overlap");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const domainId = added.domainId;
    const before = (await readRow(fixture, domainId))!.generation;

    // Two sweeps read the same domain. The first to write moves it on.
    await expect(
      fixture.t.mutation(internal.evidenceLibraries.domains.writeSweptDomain, {
        domainId,
        expectedGeneration: before,
        state: "active",
      }),
    ).resolves.toEqual({ written: true });
    // The second is now out of date and says nothing.
    await expect(
      fixture.t.mutation(internal.evidenceLibraries.domains.writeSweptDomain, {
        domainId,
        expectedGeneration: before,
        state: "failed",
        failure: "host-taken",
      }),
    ).resolves.toEqual({ written: false });
    const row = await readRow(fixture, domainId);
    expect(row?.state).toBe("active");
    expect(row?.generation).toBe(before + 1);
  });

  it("stops every domain path once a library is being deleted", async () => {
    const fixture = await createReadySetupFixture("domain-teardown-boundary");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    const generationBefore = (await readRow(fixture, added.domainId))!
      .generation;
    // A worker whose lease ran out is still holding a token.
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        transition: {
          kind: "check",
          token: "the-expired-worker",
          expiresAt: Date.now() - 1,
        },
        updatedAt: Date.now(),
      });
    });

    // A real deletion request, not a hand-written state.
    await fixture.admin.mutation(
      api.evidenceLibraries.teardown.requestDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        confirmationName: fixture.created.name,
      },
    );

    // The domain moved on, so the token that worker holds names a change
    // that no longer exists.
    const row = await readRow(fixture, added.domainId);
    expect(row?.generation).toBe(generationBefore + 1);
    expect(row?.transition).toBeUndefined();

    // Adding, checking and removing all stop.
    await expect(addDomain(fixture, "second.example.org")).rejects.toThrow(
      /being deleted/,
    );
    await expect(checkDomain(fixture, added.domainId)).rejects.toThrow(
      /being deleted/,
    );
    await expect(
      fixture.admin.action(api.evidenceLibraries.domainActions.removeDomain, {
        libraryId: fixture.created.libraryId,
        domainId: added.domainId,
      }),
    ).rejects.toThrow(/being deleted/);
    // And the worker that was still running cannot keep its place either.
    await expect(
      fixture.t.mutation(
        internal.evidenceLibraries.domains.holdDomainTransition,
        { domainId: added.domainId, token: "the-expired-worker" },
      ),
    ).rejects.toThrow(/being deleted/);
  });

  it("hands a host the proxy was only asked about to the teardown", async () => {
    const fixture = await createReadySetupFixture("domain-teardown-uncertain");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        attachIntentAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    // Through the real preparation the teardown uses, not the helper it
    // happens to call: a host the proxy may hold but never confirmed has to
    // reach it, or it would be left behind.
    await fixture.admin.mutation(
      api.evidenceLibraries.teardown.requestDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        confirmationName: fixture.created.name,
      },
    );
    const prepared = await fixture.t.mutation(
      internal.evidenceLibraries.teardown.prepareDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        operationId: await readTeardownOperationId(fixture),
      },
    );
    expect(prepared.claimed).toBe(true);
    expect(prepared.customDomains).toContain(`https://${CUSTOM_HOST}`);
  });

  it("counts a sweep out once the library is being deleted", async () => {
    const fixture = await createReadySetupFixture("domain-sweep-teardown");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const added = await addDomain(fixture);
    if (added.status !== "added") throw new Error("not added");
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(added.domainId, {
        state: "active",
        attachedAt: Date.now(),
        checkedAt: 1,
        updatedAt: Date.now(),
      });
    });
    await fixture.admin.mutation(
      api.evidenceLibraries.teardown.requestDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        confirmationName: fixture.created.name,
      },
    );
    // Read after the teardown, which moves every domain on. Using the older
    // count would be stopped by the generation check and would never reach
    // the one being tested here.
    const after = await readRow(fixture, added.domainId);

    // The list leaves it out, so a fresh sweep never looks at it.
    const listed = await fixture.t.query(
      internal.evidenceLibraries.domains.listWorkingDomains,
      { limit: 20, cutoff: Date.now() },
    );
    expect(listed.rows.map((row) => row.domainId)).not.toContain(
      added.domainId,
    );
    // And a sweep already holding the old answer cannot write it either.
    await expect(
      fixture.t.mutation(internal.evidenceLibraries.domains.writeSweptDomain, {
        domainId: added.domainId,
        expectedGeneration: after!.generation,
        state: "failed",
        failure: "host-taken",
      }),
    ).resolves.toEqual({ written: false });
    expect((await readRow(fixture, added.domainId))?.state).toBe("active");
  });

  it("waits while the deleted application still holds its data volume", async () => {
    const fixture = await createReadySetupFixture("teardown-volume-in-use");
    const tag = await bindApplication(fixture);
    const worldState: World = {
      coolifyApplicationGone: true,
      volumeInUse: true,
    };
    const world = createWorld(worldState, tag);
    vi.stubGlobal("fetch", world.fetchImpl);
    await fixture.t.run(async (ctx) => {
      const library = await ctx.db.get(fixture.created.libraryId);
      const buckets = createLibraryStorageBucketNames(
        fixture.created.libraryId,
      );
      if (library?.runtimeBindingId) {
        await ctx.db.patch(library.runtimeBindingId, {
          storagePrivateBucket: buckets.privateBucket,
          storagePublicBucket: buckets.publicBucket,
        });
      }
      await ctx.db.patch(fixture.created.libraryId, { state: "disabled" });
    });
    const operationId = await fixture.t.run(async (ctx) =>
      ctx.db.insert("evidenceLibraryConfigOperations", {
        libraryId: fixture.created.libraryId,
        kind: "teardown",
        idempotencyKey: "teardown:volume-in-use",
        status: "queued",
        stage: "coolify",
        attemptCount: 0,
        requestedByClerkUserId: "someone",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    );

    await expect(
      fixture.t.action(
        internal.evidenceLibraries.teardownActions.runDevelopmentTeardown,
        { libraryId: fixture.created.libraryId, operationId },
      ),
    ).resolves.toEqual({ status: "pending" });

    const operation = await fixture.t.run(async (ctx) =>
      ctx.db.get(operationId),
    );
    expect(operation).toMatchObject({
      attemptCount: 1,
      stage: "coolify",
      status: "queued",
      teardownApplicationId: COOLIFY_APPLICATION_UUID,
    });
    expect(world.volumeCalls).toEqual([
      {
        method: "POST",
        body: { applicationUuid: COOLIFY_APPLICATION_UUID },
      },
    ]);

    // Reproduce the crash window this retry protects: Coolify and the setup
    // receipt no longer expose the UUID after the first attempt removed the
    // app. The teardown operation must still carry it into volume cleanup.
    await fixture.t.run(async (ctx) => {
      const library = await ctx.db.get(fixture.created.libraryId);
      if (!library?.runtimeBindingId)
        throw new Error("missing runtime binding");
      const binding = await ctx.db.get(library.runtimeBindingId);
      if (!binding) throw new Error("missing runtime binding");
      const replacement = await ctx.db.insert(
        "evidenceLibraryRuntimeBindings",
        {
          libraryId: fixture.created.libraryId,
          targetBaseUrl: binding.targetBaseUrl,
          state: "pending",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      );
      await ctx.db.patch(fixture.created.libraryId, {
        runtimeBindingId: replacement,
        setupOperationId: undefined,
      });
      await ctx.db.delete(binding._id);
    });
    worldState.volumeInUse = false;
    vi.stubEnv("EL_STORAGE_SERVICE_KEY", "");

    await expect(
      fixture.t.action(
        internal.evidenceLibraries.teardownActions.runDevelopmentTeardown,
        { libraryId: fixture.created.libraryId, operationId },
      ),
    ).resolves.toEqual({ status: "failed" });
    expect(world.volumeCalls).toEqual([
      {
        method: "POST",
        body: { applicationUuid: COOLIFY_APPLICATION_UUID },
      },
      {
        method: "POST",
        body: { applicationUuid: COOLIFY_APPLICATION_UUID },
      },
    ]);
    expect(
      await fixture.t.run(async (ctx) => ctx.db.get(operationId)),
    ).toMatchObject({
      stage: "storage",
      status: "failed",
      teardownApplicationId: COOLIFY_APPLICATION_UUID,
    });
  });

  it("carries the failed part through to the page", async () => {
    // The projection decides what leaves the backend, so a field the page
    // needs has to survive it.
    const fixture = await createReadySetupFixture("teardown-public-step");
    vi.stubGlobal("fetch", createWorld({}).fetchImpl);
    const requested = await fixture.admin.mutation(
      api.evidenceLibraries.teardown.requestDevelopmentTeardown,
      {
        libraryId: fixture.created.libraryId,
        confirmationName: fixture.created.name,
      },
    );
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(requested.operationId, {
        status: "failed",
        teardownFailedStep: "files",
        error: {
          code: "STORAGE_UNAVAILABLE",
          message: "MinIO returned 500 for bucket private-9f2c",
          stage: "storage",
        },
        updatedAt: Date.now(),
      });
    });

    const draft = await fixture.admin.query(
      api.evidenceLibraries.queries.getDraft,
      { libraryId: fixture.created.libraryId },
    );
    assert(draft, "Expected an accessible draft");
    expect(draft.operation?.teardownFailedStep).toBe("files");
  });
  it.each([
    { missing: "EL_COOLIFY_TOKEN", step: "runtime" },
    { missing: "EL_VOLUME_DELETER_TOKEN", step: "runtime" },
    { missing: "EL_STORAGE_SERVICE_KEY", step: "files" },
    { missing: "EL_DATABASE_PROVISIONER_TOKEN", step: "database" },
  ])(
    "says the deletion stopped at $step when it really stops there",
    async ({ missing, step }) => {
      // Driven through the real teardown, failing at the real stage, then
      // read back the way the page reads it.
      const fixture = await createReadySetupFixture(`teardown-${step}`);
      const tag = await bindApplication(fixture);
      // The running site is already gone for the later stages, so the
      // deletion really reaches the step under test.
      vi.stubGlobal(
        "fetch",
        createWorld(
          {
            coolifyApplicationGone:
              step !== "runtime" || missing === "EL_VOLUME_DELETER_TOKEN",
            emptyFileStore: step === "database",
          },
          tag,
        ).fetchImpl,
      );
      await fixture.t.run(async (ctx) => {
        await ctx.db.patch(fixture.created.libraryId, { state: "disabled" });
        // The saved buckets have to be this library's own, or the deletion
        // stops on that instead of reaching the step under test.
        const library = await ctx.db.get(fixture.created.libraryId);
        const buckets = createLibraryStorageBucketNames(
          fixture.created.libraryId,
        );
        if (library?.runtimeBindingId) {
          await ctx.db.patch(library.runtimeBindingId, {
            storagePrivateBucket: buckets.privateBucket,
            storagePublicBucket: buckets.publicBucket,
          });
        }
      });
      const operationId = await fixture.t.run(async (ctx) =>
        ctx.db.insert("evidenceLibraryConfigOperations", {
          libraryId: fixture.created.libraryId,
          kind: "teardown",
          idempotencyKey: `teardown:${step}`,
          status: "queued",
          stage: "queued",
          // Past every wait, so one run settles it.
          attemptCount: 9,
          requestedByClerkUserId: "someone",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }),
      );

      vi.stubEnv(missing, "");
      await expect(
        fixture.t.action(
          internal.evidenceLibraries.teardownActions.runDevelopmentTeardown,
          { libraryId: fixture.created.libraryId, operationId },
        ),
      ).resolves.toEqual({ status: "failed" });

      const { page: overviews } = await fixture.admin.query(
        api.evidenceLibraries.queries.listLibraries,
        { organization: fixture.organizationId, paginationOpts: { cursor: null, numItems: 50 } },
      );
      const row = overviews.find(
        (library) => library._id === fixture.created.libraryId,
      );
      expect(row?.teardownFailedStep).toBe(step);
    },
  );

  it("calls the last step of a deletion the records", () => {
    // The final stage only deletes this library's own rows, so it cannot be
    // made to fail from outside the way the provider steps can. Its mapping
    // is checked where it lives.
    expect(readTeardownStep("convex")).toBe("records");
    // And the earlier stages still map the way the deletions above showed.
    expect(readTeardownStep("coolify")).toBe("runtime");
    expect(readTeardownStep("storage")).toBe("files");
    expect(readTeardownStep("database")).toBe("database");
  });

  describe("addresses chosen in the draft", () => {
    async function makeWorking(
      fixture: Fixture,
      domainId: Id<"evidenceLibraryDomains">,
    ) {
      const generation = await fixture.t.run(async (ctx) => {
        await ctx.db.patch(domainId, {
          state: "verified",
          attachedAt: Date.now(),
        });
        return (await ctx.db.get(domainId))!.generation;
      });
      await fixture.t.mutation(
        internal.evidenceLibraries.domains.writeSweptDomain,
        { domainId, expectedGeneration: generation, state: "active" },
      );
    }

    async function readDraft(fixture: Fixture) {
      const draft = await fixture.admin.query(
        api.evidenceLibraries.queries.getDraft,
        { libraryId: fixture.created.libraryId },
      );
      if (!draft) throw new Error("draft missing");
      return draft;
    }

    async function activateAndComplete(fixture: Fixture) {
      const draft = await readDraft(fixture);
      const activated = await fixture.admin.mutation(
        api.evidenceLibraries.mutations.activateConfiguration,
        {
          libraryId: fixture.created.libraryId,
          expectedEditVersion: draft.draft.editVersion,
        },
      );
      await saveDeploymentTarget(fixture, activated.operationId);
      await runDeploymentCompletion(fixture, activated.operationId);
      return activated;
    }

    it("keeps the software update the settings need when the activation also changes the main address", async () => {
      const fixture = await createReadySetupFixture("draft-address-and-software");
      const tag = await bindApplication(fixture);
      vi.stubGlobal(
        "fetch",
        createWorld(
          { routesDomains: [], serving: [`https://${CUSTOM_HOST}`] },
          tag,
        ).fetchImpl,
      );
      const libraryId = fixture.created.libraryId;
      const added = await addDomain(fixture);
      if (added.status !== "added") throw new Error("not added");
      await makeWorking(fixture, added.domainId);
      // The running software is too old for OpenScholar's settings; the
      // latest release reads them.
      const newerCommit = "b".repeat(40);
      const newerImage = `ghcr.io/opendeved/evidence-library-runtime@sha256:${"c".repeat(64)}`;
      const running = await fixture.t.run(async (ctx) => {
        const library = await ctx.db.get(libraryId);
        const binding = await ctx.db.get(library!.runtimeBindingId!);
        if (!binding || !("runtimeCommit" in binding)) {
          throw new Error("The runtime binding is missing its commit");
        }
        await ctx.db.insert("evidenceLibraryRuntimeReleases", {
          running: binding.runtimeCommit,
          latest: newerCommit,
          latestImage: newerImage,
          changes: [],
          releases: [],
          checkedAt: Date.now(),
          contractSupport: {
            commit: EVIDENCE_LIBRARY_CONFIG_PROVENANCE.commit,
            running: false,
            latest: true,
          },
        });
        return binding.runtimeCommit;
      });

      const draft = await readDraft(fixture);
      const activated = await fixture.admin.mutation(
        api.evidenceLibraries.mutations.activateConfiguration,
        { libraryId, expectedEditVersion: draft.draft.editVersion },
      );
      expect(
        await fixture.t.run((ctx) => ctx.db.get(activated.operationId)),
      ).toMatchObject({
        domainChange: { reason: "canonical", address: `https://${CUSTOM_HOST}` },
        runtimeUpdate: { from: running, to: newerCommit, toImage: newerImage },
      });

      await saveDeploymentTarget(fixture, activated.operationId);
      await runDeploymentCompletion(fixture, activated.operationId);
      const listed = await fixture.admin.query(
        api.evidenceLibraries.domains.listDomains,
        { libraryId },
      );
      expect(listed.canonicalAddress).toBe(`https://${CUSTOM_HOST}`);
      expect(
        await fixture.t.run(async (ctx) => {
          const library = await ctx.db.get(libraryId);
          return await ctx.db.get(library!.runtimeBindingId!);
        }),
      ).toMatchObject({ runtimeCommit: newerCommit });
    });

    it("moves a library from one domain to another through two activations", async () => {
      const fixture = await createReadySetupFixture("draft-addresses");
      const tag = await bindApplication(fixture);
      const secondHost = "second.example.org";
      const routes: string[][] = [];
      vi.stubGlobal(
        "fetch",
        createWorld(
          {
            routesDomains: routes,
            serving: [`https://${CUSTOM_HOST}`, `https://${secondHost}`],
          },
          tag,
        ).fetchImpl,
      );
      const libraryId = fixture.created.libraryId;
      const first = await addDomain(fixture);
      if (first.status !== "added") throw new Error("not added");
      await makeWorking(fixture, first.domainId);

      // The first working domain is proposed as the main address, and only the
      // next activation applies it.
      let listed = await fixture.admin.query(
        api.evidenceLibraries.domains.listDomains,
        { libraryId },
      );
      expect(listed.canonicalAddress).toBe(`https://${PLATFORM_HOST}`);
      expect(listed.mainAddress).toBe(`https://${CUSTOM_HOST}`);
      expect((await readDraft(fixture)).hasUnpublishedChanges).toBe(true);

      await activateAndComplete(fixture);
      listed = await fixture.admin.query(
        api.evidenceLibraries.domains.listDomains,
        { libraryId },
      );
      expect(listed.canonicalAddress).toBe(`https://${CUSTOM_HOST}`);
      expect(listed.domains[0]).toMatchObject({ role: "primary", main: true });
      expect(await readIdentityBaseUrl(fixture)).toBe(`https://${CUSTOM_HOST}`);
      expect((await readDraft(fixture)).hasUnpublishedChanges).toBe(false);

      // A second working domain changes nothing on its own.
      const second = await addDomain(fixture, secondHost);
      if (second.status !== "added") throw new Error("not added");
      await makeWorking(fixture, second.domainId);
      expect((await readDraft(fixture)).hasUnpublishedChanges).toBe(false);

      await fixture.admin.mutation(
        api.evidenceLibraries.domains.chooseMainAddress,
        { libraryId, domainId: second.domainId },
      );
      await fixture.admin.mutation(
        api.evidenceLibraries.domains.stageMainDomainRemoval,
        { libraryId, domainId: first.domainId, remove: true },
      );
      listed = await fixture.admin.query(
        api.evidenceLibraries.domains.listDomains,
        { libraryId },
      );
      expect(listed.mainAddress).toBe(`https://${secondHost}`);
      expect(
        listed.domains.find((row) => row.domainId === first.domainId),
      ).toMatchObject({ role: "primary", removeOnActivate: true });

      await activateAndComplete(fixture);
      listed = await fixture.admin.query(
        api.evidenceLibraries.domains.listDomains,
        { libraryId },
      );
      expect(listed.canonicalAddress).toBe(`https://${secondHost}`);
      expect(await readIdentityBaseUrl(fixture)).toBe(`https://${secondHost}`);

      // The removed domain goes by itself once the library has moved off it:
      // the activation's completion booked the job that takes it away.
      const booked = await fixture.t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).find(
          (job) =>
            job.name.includes("removeStagedDomains") &&
            job.state.kind === "pending",
        ),
      );
      if (!booked) throw new Error("the removal was not booked");
      await fixture.t.action(
        internal.evidenceLibraries.domainActions.removeStagedDomains,
        booked.args[0] as { libraryId: typeof libraryId; stagedBefore: number },
      );
      expect(await readRow(fixture, first.domainId)).toBeNull();
      expect(routes.at(-1)).toEqual([`https://${secondHost}`]);
    });

    it("removes only what is still staged from before the activation", async () => {
      const fixture = await createReadySetupFixture("draft-staged-only");
      const tag = await bindApplication(fixture);
      const routes: string[][] = [];
      vi.stubGlobal(
        "fetch",
        createWorld(
          {
            routesDomains: routes,
            serving: [`https://${CUSTOM_HOST}`, "https://late.example.org"],
          },
          tag,
        ).fetchImpl,
      );
      const libraryId = fixture.created.libraryId;
      const kept = await addDomain(fixture);
      const late = await addDomain(fixture, "late.example.org");
      if (kept.status !== "added" || late.status !== "added") {
        throw new Error("not added");
      }
      const stagedBefore = Date.now();
      await fixture.t.run(async (ctx) => {
        const now = Date.now();
        for (const domainId of [kept.domainId, late.domainId]) {
          await ctx.db.patch(domainId, { state: "active", attachedAt: now });
        }
        // Kept again before the job ran, and staged only after the
        // activation started: neither belongs to it.
        await ctx.db.patch(late.domainId, {
          removeOnActivateAt: stagedBefore + 60_000,
        });
      });
      await fixture.t.action(
        internal.evidenceLibraries.domainActions.removeStagedDomains,
        { libraryId, stagedBefore },
      );
      expect(await readRow(fixture, kept.domainId)).not.toBeNull();
      expect(await readRow(fixture, late.domainId)).not.toBeNull();
      expect(routes).toEqual([]);
    });

    it("leaves staged removals to the owner's next activation", async () => {
      const fixture = await createReadySetupFixture("draft-not-by-others");
      const tag = await bindApplication(fixture);
      vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
      const libraryId = fixture.created.libraryId;
      const main = await addDomain(fixture);
      const old = await addDomain(fixture, "old.example.org");
      if (main.status !== "added" || old.status !== "added") {
        throw new Error("not added");
      }
      await fixture.t.run(async (ctx) => {
        const now = Date.now();
        await ctx.db.patch(main.domainId, { state: "active", attachedAt: now });
        await ctx.db.patch(old.domainId, {
          state: "active",
          attachedAt: now,
          removeOnActivateAt: now - 1,
        });
      });
      // An address switched straight away is not the owner's activation.
      const switched = await fixture.admin.mutation(
        api.evidenceLibraries.versions.setDomainPrimary,
        { libraryId, domainId: main.domainId, primary: true },
      );
      await saveDeploymentTarget(fixture, switched.operationId);
      await runDeploymentCompletion(fixture, switched.operationId);
      const booked = await fixture.t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).some(
          (job) =>
            job.name.includes("removeStagedDomains") &&
            job.state.kind === "pending",
        ),
      );
      expect(booked).toBe(false);
    });

    it("never picks a domain that is being removed as the replacement", async () => {
      const fixture = await createReadySetupFixture("draft-no-removing-pick");
      const tag = await bindApplication(fixture);
      vi.stubGlobal(
        "fetch",
        createWorld(
          { routesDomains: [], serving: [`https://${CUSTOM_HOST}`] },
          tag,
        ).fetchImpl,
      );
      const libraryId = fixture.created.libraryId;
      const current = await addDomain(fixture);
      if (current.status !== "added") throw new Error("not added");
      await makeWorking(fixture, current.domainId);
      await activateAndComplete(fixture);
      const leaving = await addDomain(fixture, "leaving.example.org");
      if (leaving.status !== "added") throw new Error("not added");
      await makeWorking(fixture, leaving.domainId);
      // A removal of it started and stopped halfway.
      await fixture.t.run(async (ctx) =>
        ctx.db.patch(leaving.domainId, { removingAt: Date.now() }),
      );
      await fixture.admin.mutation(
        api.evidenceLibraries.domains.stageMainDomainRemoval,
        { libraryId, domainId: current.domainId, remove: true },
      );
      const listed = await fixture.admin.query(
        api.evidenceLibraries.domains.listDomains,
        { libraryId },
      );
      expect(listed.mainAddress).toBe(`https://${PLATFORM_HOST}`);
    });

    it("goes back to the platform address when the chosen replacement is gone", async () => {
      const fixture = await createReadySetupFixture("draft-choice-gone");
      const tag = await bindApplication(fixture);
      vi.stubGlobal(
        "fetch",
        createWorld(
          { routesDomains: [], serving: [`https://${CUSTOM_HOST}`] },
          tag,
        ).fetchImpl,
      );
      const libraryId = fixture.created.libraryId;
      const current = await addDomain(fixture);
      if (current.status !== "added") throw new Error("not added");
      await makeWorking(fixture, current.domainId);
      await activateAndComplete(fixture);
      const next = await addDomain(fixture, "next.example.org");
      if (next.status !== "added") throw new Error("not added");
      await makeWorking(fixture, next.domainId);
      await fixture.admin.mutation(
        api.evidenceLibraries.domains.stageMainDomainRemoval,
        { libraryId, domainId: current.domainId, remove: true },
      );
      // The replacement the owner chose is removed before they activate.
      await fixture.t.run(async (ctx) => ctx.db.delete(next.domainId));

      const listed = await fixture.admin.query(
        api.evidenceLibraries.domains.listDomains,
        { libraryId },
      );
      expect(listed.mainAddress).toBe(`https://${PLATFORM_HOST}`);
      expect(listed.mainNeedsAttention).toBe(true);
    });

    it("only takes a working domain as the main address", async () => {
      const fixture = await createReadySetupFixture("draft-main-refused");
      const tag = await bindApplication(fixture);
      vi.stubGlobal("fetch", createWorld({}, tag).fetchImpl);
      const added = await addDomain(fixture);
      if (added.status !== "added") throw new Error("not added");
      await expect(
        fixture.admin.mutation(api.evidenceLibraries.domains.chooseMainAddress, {
          libraryId: fixture.created.libraryId,
          domainId: added.domainId,
        }),
      ).rejects.toThrow(/working domain/);
    });
  });
});
