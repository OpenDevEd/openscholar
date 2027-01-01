"use node";

import { createHash } from "node:crypto";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalAction, type ActionCtx } from "../_generated/server";
import { v } from "convex/values";
import {
  featuresAiEnabled,
  selectedAiModelIds,
} from "../../lib/evidence-libraries/configuration/ai";
import type { AssembledEvidenceLibraryConfiguration } from "../../lib/evidence-libraries/configuration/assembly";
import { ConfigurationAssemblyError } from "../../lib/evidence-libraries/configuration/assembly-error";
import { decrypt, encrypt } from "../lib/crypto";
import {
  CoolifyClientError,
  createCoolifyClient,
  requireMatchingCoolifyDeployment,
  type CoolifyConfigurationUpdateResult,
  type CoolifyDeployment,
} from "./coolifyClient";
import { readProxiedAddress } from "./domainConfig";
import {
  createProxiedAddressFetch,
  createProxiedPublicFetch,
  DomainEgressRefused,
  DomainEgressUnavailable,
} from "./domainEgress";
import { openOwnProxyClient, openPinnedDomainClient } from "./domainEgressNode";
import {
  activateLibraryRuntimeConfiguration,
  changeLibraryRuntimeRoute,
  handOffLibraryRuntime,
  isRetryableReadinessError,
  probeEvidenceLibraryAddress,
  readActiveConfigurationUpdatedAt,
  ReadinessClientError,
  requireLibraryRuntimePublicReady,
  requireLibraryRuntimeRouteReady,
  requireLibraryRuntimeServicesReady,
  restoreLibraryRuntimeConfiguration,
  type LibraryRuntimeRouteInput,
} from "./readinessClient";
import {
  optionalPlatformBrandAssets,
  communitiesAnnounceToIndexNow,
  optionalPlatformEmbeddingKey,
  optionalPlatformFileStore,
  optionalPlatformMailService,
  optionalPlatformTurnstile,
  PlatformEmbeddingKeyMissingError,
  requirePlatformEmbeddingKey,
  requireRuntimeEnvironment,
  requireRuntimeHttpsOrigin,
} from "./runtimeActionConfig";
import {
  assembleEvidenceLibraryRuntimePayload,
} from "./runtimeConfiguration";
import { isRuntimeImageReference } from "./runtimeImageRegistry";
import {
  reconcileLibraryBuckets,
  StorageSetupError,
} from "./storageSetupClient";
import type { RuntimeImageReference } from "./runtimeImageRegistry";
import { ClerkApiError } from "../lib/clerk";
import {
  isRetryableOAuthClientError,
  OAuthClientBusyError,
  syncLibraryOAuthClientFor,
  syncLibrarySignIn,
  type LibrarySignIn,
} from "./oauthClientSync";

/**
 * Once a deployment has landed, only the addresses it answers on keep a
 * sign-in callback. A failure leaves extra callbacks, which the next
 * deployment removes, so it does not undo a deployment that worked.
 */
function namesCurrentOAuthClient(runtimeConfigJson: string, signIn: LibrarySignIn, encryptionKey: string) {
  const oauth = (
    JSON.parse(runtimeConfigJson) as {
      authentication?: { openScholar?: { oauth?: { clientId?: string; clientSecret?: string } } };
    }
  ).authentication?.openScholar?.oauth;
  return (
    oauth?.clientId === signIn.oauth.clientId &&
    oauth.clientSecret === decrypt(signIn.oauth.encryptedClientSecret, encryptionKey)
  );
}

async function narrowLibraryOAuthCallbacks(
  ctx: ActionCtx,
  libraryId: Id<"evidenceLibraries">,
  target: { targetBaseUrl: string; customDomains: string[] },
) {
  try {
    await syncLibraryOAuthClientFor(ctx, {
      libraryId,
      origins: [target.targetBaseUrl, ...target.customDomains],
      mode: "exact",
    });
  } catch (error) {
    console.error("[evidence-library] could not remove old sign-in callbacks", {
      libraryId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const invalidConfiguration = (message: string) =>
  new CoolifyClientError("INVALID_CONFIGURATION_DEPLOYMENT_CONFIG", message);

function requireTargetRuntimeImage(
  value: string | undefined,
): RuntimeImageReference {
  if (!isRuntimeImageReference(value)) {
    throw invalidConfiguration(
      "The saved Evidence Community runtime image is missing or invalid",
    );
  }
  return value;
}

type ConfigurationDeploymentActionResult =
  | { status: "failed" }
  | { pollCount: number; status: "running" }
  | { status: "succeeded" };

type ConfigurationDeploymentTarget = NonNullable<
  Doc<"evidenceLibraryConfigOperations">["configurationDeploymentTarget"]
>;

/**
 * The client that reads a running library at its own address, or nothing for
 * a platform address, which is ours.
 *
 * The address may be a customer's domain, whose records they can repoint at
 * any moment, so every request to one goes through our own proxy under that
 * name: it reaches this library whatever the records say. A domain behind
 * another proxy, or one whose records were deleted, must not fail a
 * deployment that has already happened.
 */
/** A lookup of the new address failed before anything changed, so the deployment can wait and try again. */
class DomainLookupPending extends Error {
  constructor() {
    super("The domain's records could not be read");
    this.name = "DomainLookupPending";
  }
}

/**
 * Reads the new address's records before anything changes. A lookup can fail for a while after the records are
 * created, so that failure waits like other short outages; one after the library took the change must roll back.
 * An address another proxy serves has no records of ours: it is asked through that proxy, as visitors reach it.
 */
async function openDomainBeforeChange(host: string) {
  const proxied = readProxiedAddress(host);
  if (proxied) return createProxiedPublicFetch({ address: proxied });
  try {
    return await openPinnedDomainClient({ host });
  } catch (error) {
    if (error instanceof DomainEgressUnavailable) {
      console.warn("[evidence-library] the new address's records could not be read; waiting to try again", { host, error });
      throw new DomainLookupPending();
    }
    throw error;
  }
}

/**
 * Reaches the running library under an address it answers on, whatever that
 * address's records or the proxy in front of it are doing now: through our
 * own proxy for a domain it holds, and at the platform address for one
 * another proxy serves.
 */
async function openLibraryHostClient(input: {
  host: string;
  /** The library's platform address, where a proxied address is reached. */
  platformOrigin: string;
}): Promise<typeof fetch> {
  const proxied = readProxiedAddress(input.host);
  return proxied
    ? createProxiedAddressFetch({
        address: proxied,
        platformOrigin: input.platformOrigin,
      })
    : await openOwnProxyClient({ host: input.host });
}

async function openLibraryAddressClient(readiness: {
  targetBaseUrl: string;
  platformBaseUrl: string;
}): Promise<typeof fetch | undefined> {
  return readiness.targetBaseUrl === readiness.platformBaseUrl
    ? undefined
    : await openLibraryHostClient({
        host: new URL(readiness.targetBaseUrl).hostname,
        platformOrigin: readiness.platformBaseUrl,
      });
}

/**
 * Once the site takes a new address it redirects everything else there, so
 * that address has to answer as this library first, with the revision it runs
 * now or the one being published.
 */
async function requireAnswersAsLibrary(input: {
  origin: string;
  fetchImpl: typeof fetch;
  revisionKeys: readonly string[];
}) {
  const answer = await probeEvidenceLibraryAddress({
    targetBaseUrl: input.origin,
    fetchImpl: input.fetchImpl,
  });
  if (
    answer.state !== "ours" ||
    answer.revision === null ||
    !input.revisionKeys.includes(answer.revision)
  ) {
    throw new ReadinessClientError(
      "CONFIGURATION_ACTIVATION_FAILED",
      "The new address does not answer as this community",
    );
  }
}

export const runConfigurationDeployment = internalAction({
  args: {
    libraryId: v.id("evidenceLibraries"),
    operationId: v.id("evidenceLibraryConfigOperations"),
    attemptToken: v.string(),
    attemptCount: v.number(),
  },
  returns: v.union(
    v.object({ status: v.literal("failed") }),
    v.object({ pollCount: v.number(), status: v.literal("running") }),
    v.object({ status: v.literal("succeeded") }),
  ),
  handler: async (ctx, args): Promise<ConfigurationDeploymentActionResult> => {
    let protectionRoute: LibraryRuntimeRouteInput | undefined;
    let restoreDirectConfiguration: (() => Promise<void>) | undefined;
    try {
      const encryptionKey = requireRuntimeEnvironment(
        "ENCRYPTION_KEY",
        invalidConfiguration,
      );
      let prepared = await ctx.runMutation(
        internal.evidenceLibraries.configurationDeployment
          .prepareConfigurationDeployment,
        args,
      );
      const coolify = prepared.requiresDeployment
        ? createCoolifyClient({
            origin: requireRuntimeEnvironment(
              "EL_COOLIFY_URL",
              invalidConfiguration,
            ),
            token: requireRuntimeEnvironment(
              "EL_COOLIFY_TOKEN",
              invalidConfiguration,
            ),
          })
        : null;

      let target: ConfigurationDeploymentTarget;
      const savedDeployment =
        prepared.state === "saved" ? prepared.deployment : undefined;
      const runtimeUpdate = prepared.runtimeUpdate;
      if (prepared.state === "new") {
        // Refuse an incomplete AI deployment before the continuity route or
        // the application is changed.
        requirePlatformEmbeddingKey(
          prepared.sections.some(
            (row) =>
              row.sectionKey === "features" && featuresAiEnabled(row.payload),
          ),
        );
        // Buckets keep the policy they were created with. A deployment brings
        // them to the current one first, so new software can store new file
        // types, such as JPEG covers.
        if (prepared.requiresDeployment) {
          await reconcileLibraryBuckets({
            storageUrl: prepared.storage.url,
            serviceRoleKey: decrypt(
              prepared.storage.encryptedServiceRoleKey,
              encryptionKey,
            ),
            privateBucket: prepared.storage.privateBucket,
            publicBucket: prepared.storage.publicBucket,
            maxPdfBytes: prepared.storage.maxPdfBytes,
          });
        }
      }
      const verifierUrl = requireRuntimeHttpsOrigin(
        "EL_RUNTIME_VERIFIER_URL",
        invalidConfiguration,
      );
      const verifierToken = requireRuntimeEnvironment(
        "EL_RUNTIME_VERIFIER_TOKEN",
        invalidConfiguration,
      );
      const pendingTarget =
        prepared.state === "saved"
          ? prepared.target
          : {
              customDomains: prepared.customDomains,
              targetBaseUrl: prepared.targetBaseUrl,
            };
      const platformOrigins = [
        ...new Set([
          prepared.continuity.platformOrigin,
          pendingTarget.targetBaseUrl,
        ]),
      ];
      const platformOriginSet = new Set(platformOrigins);
      const customOrigins = [
        ...new Set([
          ...prepared.continuity.customOrigins,
          ...pendingTarget.customDomains,
        ]),
      ].filter((origin) => !platformOriginSet.has(origin));
      // Sign-in has to keep working on the old address and start working on
      // the new one before any traffic moves, so both get callbacks now.
      const signIn = await syncLibrarySignIn(ctx, {
        libraryId: args.libraryId,
        origins: [...platformOrigins, ...customOrigins],
        mode: "include",
      });
      // Only a deployment puts traffic behind the guard, so only a deployment
      // puts it back there when it fails. A direct activation never does:
      // no later direct activation would ever take it down again.
      protectionRoute = prepared.requiresDeployment
        ? {
            applicationUuid: prepared.continuity.applicationId,
            customOrigins,
            platformOrigins,
            revisionKey: prepared.continuity.revisionKey,
            runtimeCommit: prepared.continuity.runtimeCommit,
            runtimeImage: prepared.continuity.runtimeImage,
            verifierToken,
            verifierUrl,
          }
        : undefined;
      if (protectionRoute && !savedDeployment) {
        await changeLibraryRuntimeRoute("protection", protectionRoute);
        await requireLibraryRuntimeRouteReady(
          protectionRoute,
          prepared.continuity.platformOrigin,
        );
      }
      if (prepared.state === "saved") {
        target = prepared.target;
      } else {
        // A software update that failed late leaves the application on the
        // release it staged, which only the next update finishes. A deployment
        // without one would be refused as a hosting conflict the owner cannot
        // act on, so say what to do, before anything changes.
        if (prepared.requiresDeployment && !runtimeUpdate && coolify) {
          const staged = await coolify
            .readBoundApplication({
              applicationUuid: prepared.applicationId,
              libraryId: args.libraryId,
              publicDomain:
                prepared.addressMove && !prepared.addressMove.applied
                  ? prepared.addressMove.from
                  : prepared.targetBaseUrl,
              customDomains: prepared.customDomains,
            })
            // A conflict here is the strict read's to report. Anything else,
            // such as Coolify not answering, must stop the deployment before
            // it changes an address it could not check.
            .catch((error: unknown) => {
              if (
                error instanceof CoolifyClientError &&
                error.code === "COOLIFY_APPLICATION_CONFLICT"
              ) {
                return null;
              }
              throw error;
            });
          if (
            staged &&
            staged.runtimeCommit !== prepared.runtimeCommit &&
            (await ctx.runQuery(
              internal.evidenceLibraries.configurationDeployment
                .isFailedRuntimeTarget,
              {
                libraryId: args.libraryId,
                runtimeCommit: staged.runtimeCommit,
                runtimeImage: staged.runtimeImage,
                updateOnly: true,
              },
            ))
          ) {
            throw new ReadinessClientError(
              "SOFTWARE_UPDATE_UNFINISHED",
              "A software update did not finish. Update the software, then activate again.",
            );
          }
        }
        // A move changes Coolify's domain first. Only when the application
        // answers on the new address do the records take it, so a failure
        // here leaves the library on the address it has.
        if (prepared.addressMove && !prepared.addressMove.applied) {
          if (!coolify)
            throw invalidConfiguration("Deployment client is missing");
          await coolify.setApplicationDomain({
            applicationUuid: prepared.applicationId,
            libraryId: args.libraryId,
            currentPublicDomain: prepared.addressMove.from,
            nextPublicDomain: prepared.addressMove.to,
            customDomains: prepared.customDomains,
          });
        }
        if (prepared.requiresDeployment) {
          if (!coolify)
            throw invalidConfiguration("Deployment client is missing");
          const application = await coolify.readBoundApplication({
            applicationUuid: prepared.applicationId,
            libraryId: args.libraryId,
            publicDomain: prepared.targetBaseUrl,
            customDomains: prepared.customDomains,
            ...(runtimeUpdate
              ? {}
              : {
                  runtimeCommit: prepared.runtimeCommit,
                  runtimeImage: prepared.runtimeImage,
                }),
          });
          const runningRuntimeImage = application.runtimeImage;
          const runsUpdateSource =
            runtimeUpdate !== undefined &&
            application.runtimeCommit === runtimeUpdate.from &&
            runningRuntimeImage === runtimeUpdate.fromImage;
          const runsUpdateTarget =
            runtimeUpdate !== undefined &&
            application.runtimeCommit === runtimeUpdate.to &&
            runningRuntimeImage === runtimeUpdate.toImage;
          const runsFailedTarget =
            runtimeUpdate !== undefined &&
            !runsUpdateSource &&
            !runsUpdateTarget &&
            (await ctx.runQuery(
              internal.evidenceLibraries.configurationDeployment
                .isFailedRuntimeTarget,
              {
                libraryId: args.libraryId,
                runtimeCommit: application.runtimeCommit,
                runtimeImage: runningRuntimeImage,
              },
            ));
          if (
            runtimeUpdate &&
            !runsUpdateSource &&
            !runsUpdateTarget &&
            !runsFailedTarget
          ) {
            throw new CoolifyClientError(
              "COOLIFY_APPLICATION_CONFLICT",
              "The bound deployment runs unexpected software",
            );
          }
        }
        const sections = Object.fromEntries(
          prepared.sections.map((row) => [row.sectionKey, row.payload]),
        );
        const modelCatalog = await ctx.runQuery(
          internal.models.queries.resolveEvidenceLibrarySelection,
          { modelIds: selectedAiModelIds(sections.ai) },
        );
        const team = await ctx.runQuery(
          internal.evidenceLibraries.queries.readLibraryTeamForAssembly,
          { libraryId: args.libraryId },
        );
        // After a rollback the runtime's clock decides what counts as newer.
        const liveOrigin = new URL(prepared.continuity.liveOrigin).origin;
        const rolledBackTo = prepared.rolledBack
          ? await readActiveConfigurationUpdatedAt({
              baseUrl: liveOrigin,
              ...(liveOrigin === new URL(prepared.targetBaseUrl).origin
                ? {}
                : {
                    fetchImpl: await openLibraryHostClient({
                      host: new URL(liveOrigin).hostname,
                      platformOrigin: prepared.targetBaseUrl,
                    }),
                  }),
            })
          : 0;
        const payload = assembleEvidenceLibraryRuntimePayload({
          assembledAt: Math.max(Date.now(), rolledBackTo + 1),
          encryptionKey,
          libraryId: args.libraryId,
          revision: prepared.revision,
          origins: {
            app: requireRuntimeHttpsOrigin(
              "EL_OPENSCHOLAR_URL",
              invalidConfiguration,
            ),
            convexSite: requireRuntimeHttpsOrigin(
              "EL_CONVEX_SITE_URL",
              invalidConfiguration,
            ),
          },
          sections,
          credentials: prepared.credentials,
          signIn,
          search: prepared.search,
          storage: prepared.storage,
          zoteroTranslationUrl: prepared.zoteroTranslationUrl,
          files: optionalPlatformFileStore(invalidConfiguration),
          turnstile: optionalPlatformTurnstile(invalidConfiguration),
          mail: optionalPlatformMailService(invalidConfiguration),
          brand: optionalPlatformBrandAssets(invalidConfiguration),
          embeddingApiKey: optionalPlatformEmbeddingKey(),
          indexNow: communitiesAnnounceToIndexNow(),
          zoteroGroups: prepared.zoteroGroups,
          aiProviderKey: prepared.aiProviderKey,
          openAlexApiKey: prepared.openAlexApiKey,
          platformOpenAlexApiKey:
            process.env.OPENALEX_API_KEY?.trim() || undefined,
          publicationProviders: prepared.publicationPayload,
          allowedAiModels: modelCatalog.allowedModelIds,
          aiModelMetadata: modelCatalog.modelMetadata,
          aiModelCatalogReady: modelCatalog.catalogReady,
          team,
        });
        target = await ctx.runMutation(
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
              runtimeCommit: prepared.runtimeCommit,
              runtimeImage: prepared.runtimeImage,
              encryptedRuntimeConfig: encrypt(
                payload.runtimeConfigJson,
                encryptionKey,
              ),
              runtimeConfigSha256: payload.runtimeConfigSha256,
            },
          },
        );
      }

      const runtimeConfigJson = decrypt(
        target.encryptedRuntimeConfig,
        encryptionKey,
      );
      const runtimeConfigSha256 = createHash("sha256")
        .update(runtimeConfigJson)
        .digest("hex");
      if (runtimeConfigSha256 !== target.runtimeConfigSha256) {
        throw new CoolifyClientError(
          "CONFIGURATION_TARGET_INVALID",
          "The saved Evidence Community configuration target is invalid",
        );
      }
      // A retry reuses the configuration it saved. If Clerk's application
      // was replaced since, that copy names a client Clerk no longer has.
      if (!namesCurrentOAuthClient(runtimeConfigJson, signIn, encryptionKey)) {
        throw new CoolifyClientError(
          "CONFIGURATION_TARGET_INVALID",
          "Openscholar sign-in for this community changed after this publish was prepared. Publish again.",
        );
      }
      const runtimeImage = requireTargetRuntimeImage(target.runtimeImage);
      const targetRoute = {
        applicationUuid: target.applicationId,
        customOrigins,
        platformOrigins,
        revisionKey: target.revisionKey,
        runtimeCommit: target.runtimeCommit,
        runtimeImage,
        verifierToken,
        verifierUrl,
      };

      if (!prepared.requiresDeployment) {
        const runtimeConfiguration = JSON.parse(
          runtimeConfigJson,
        ) as AssembledEvidenceLibraryConfiguration & {
          identity: { baseUrl: string };
        };
        // The running site answers its configuration only on the address it
        // calls its own, and redirects every other. A change of that address
        // is sent to the old one; once it lands, the site answers on the new
        // one, which is where a restore has to go first. A custom domain is
        // reached through our own proxy, so one whose records were deleted
        // can still be switched away from.
        const platformOrigin = new URL(target.targetBaseUrl).origin;
        const liveOrigin = new URL(prepared.continuity.liveOrigin).origin;
        const nextOrigin = new URL(runtimeConfiguration.identity.baseUrl)
          .origin;
        const machineCredential =
          runtimeConfiguration.authentication.openScholar.machineCredential;
        const configurationInputFor = async (origin: string) => ({
          ...(origin === platformOrigin
            ? {}
            : {
                fetchImpl: await openLibraryHostClient({
                  host: new URL(origin).hostname,
                  platformOrigin,
                }),
              }),
          baseUrl: origin,
          machineCredential,
        });
        const restorePreviousConfiguration = async () => {
          let lastError: unknown;
          for (const origin of new Set([nextOrigin, liveOrigin])) {
            try {
              await restoreLibraryRuntimeConfiguration({
                ...(await configurationInputFor(origin)),
                revisionKey: prepared.continuity.revisionKey,
              });
              return;
            } catch (error) {
              lastError = error;
            }
          }
          throw lastError;
        };
        // Once the site takes a new address it redirects everything else
        // there, so that address has to answer as this library over HTTPS
        // first — a domain can count as working with an expired certificate.
        // Nothing has changed yet if it does not.
        if (nextOrigin !== liveOrigin && nextOrigin !== platformOrigin) {
          await requireAnswersAsLibrary({
            origin: nextOrigin,
            fetchImpl: await openDomainBeforeChange(new URL(nextOrigin).hostname),
            revisionKeys: [prepared.continuity.revisionKey, target.revisionKey],
          });
        }
        restoreDirectConfiguration = restorePreviousConfiguration;
        // A retry after an attempt that landed finds the site already on the
        // new address, so the new one is tried when the old one refuses.
        let activated = false;
        let activationError: unknown;
        for (const origin of new Set([liveOrigin, nextOrigin])) {
          try {
            await activateLibraryRuntimeConfiguration({
              ...(await configurationInputFor(origin)),
              revisionKey: target.revisionKey,
              runtimeConfigJson,
              runtimeConfigSha256: target.runtimeConfigSha256,
            });
            activated = true;
            break;
          } catch (error) {
            // A refusal worth waiting out is the answer, not a reason to try
            // the other address.
            if (isRetryableReadinessError(error)) throw error;
            activationError = error;
          }
        }
        if (!activated) throw activationError;
        await ctx.runMutation(
          internal.evidenceLibraries.configurationDeployment
            .saveConfigurationActivationReceipt,
          args,
        );
        const readiness = await ctx.runMutation(
          internal.evidenceLibraries.configurationDeployment
            .prepareConfigurationActivation,
          args,
        );
        const targetFetchImpl = await openLibraryAddressClient(readiness);
        const readinessInput = {
          ...(targetFetchImpl ? { targetFetchImpl } : {}),
          applicationUuid: readiness.applicationId,
          runtimeCommit: readiness.runtimeCommit,
          runtimeImage: readiness.runtimeImage,
          revisionKey: readiness.revisionKey,
          targetBaseUrl: readiness.targetBaseUrl,
          platformBaseUrl: readiness.platformBaseUrl,
          verifierUrl,
          verifierToken,
        };
        restoreDirectConfiguration = async () => {
          await restorePreviousConfiguration();
          const previousReadiness = {
            ...readinessInput,
            revisionKey: prepared.continuity.revisionKey,
          };
          await requireLibraryRuntimePublicReady(previousReadiness, "native");
        };
        await requireLibraryRuntimeServicesReady(readinessInput);
        await requireLibraryRuntimePublicReady(readinessInput, "native");
        const result = await ctx.runMutation(
          internal.evidenceLibraries.configurationDeployment
            .completeConfigurationDeployment,
          { ...args, checkedAt: Date.now() },
        );
        restoreDirectConfiguration = undefined;
        await narrowLibraryOAuthCallbacks(ctx, args.libraryId, target);
        return result;
      }

      if (!coolify) throw invalidConfiguration("Deployment client is missing");

      let application: CoolifyConfigurationUpdateResult;
      if (savedDeployment) {
        const current = await coolify.requireBoundApplicationConfiguration({
          applicationUuid: target.applicationId,
          libraryId: args.libraryId,
          publicDomain: target.targetBaseUrl,
          customDomains: target.customDomains,
          runtimeCommit: target.runtimeCommit,
          runtimeImage,
          libraryConfigJson: runtimeConfigJson,
        });
        application = {
          applicationUuid: target.applicationId,
          runtimeCommit: target.runtimeCommit,
          runtimeImage,
          runtimeConfigSha256: target.runtimeConfigSha256,
          coolifyConfigHash: current.coolifyConfigHash,
        };
      } else {
        // A deployment that moves the library onto a custom address needs
        // that address to point at us before anything changes: afterwards it
        // is read through our own proxy, which answers whatever its records say.
        const nextOrigin = new URL(
          (JSON.parse(runtimeConfigJson) as { identity: { baseUrl: string } })
            .identity.baseUrl,
        ).origin;
        if (
          nextOrigin !== new URL(prepared.continuity.liveOrigin).origin &&
          nextOrigin !== new URL(target.targetBaseUrl).origin
        ) {
          const nextHost = new URL(nextOrigin).hostname;
          const beforeChange = await openDomainBeforeChange(nextHost);
          // Our proxy never holds an address another proxy serves, so nothing
          // this deployment does can make it answer: it has to already.
          if (readProxiedAddress(nextHost)) {
            await requireAnswersAsLibrary({
              origin: nextOrigin,
              fetchImpl: beforeChange,
              revisionKeys: [prepared.continuity.revisionKey, target.revisionKey],
            });
          }
        }
        // A runtime update points the app at the new commit first, so the
        // configuration write and the deployment both see that commit.
        if (runtimeUpdate) {
          await coolify.setApplicationCommit({
            applicationUuid: target.applicationId,
            libraryId: args.libraryId,
            publicDomain: target.targetBaseUrl,
            customDomains: target.customDomains,
            runtimeCommit: target.runtimeCommit,
            runtimeImage,
          });
        }
        application = await coolify.updateApplicationConfiguration({
          applicationUuid: target.applicationId,
          libraryId: args.libraryId,
          publicDomain: target.targetBaseUrl,
          customDomains: target.customDomains,
          libraryConfigJson: runtimeConfigJson,
          expectedRuntimeCommit: target.runtimeCommit,
          expectedRuntimeImage: runtimeImage,
        });
        if (
          application.runtimeCommit !== target.runtimeCommit ||
          application.runtimeImage !== runtimeImage ||
          application.runtimeConfigSha256 !== target.runtimeConfigSha256
        ) {
          throw new CoolifyClientError(
            "COOLIFY_DEPLOYMENT_CONFLICT",
            "Coolify did not save the requested Evidence Community configuration",
          );
        }
      }

      let deployment: CoolifyDeployment;
      let deploymentId = savedDeployment?.deploymentId;
      if (deploymentId) {
        deployment = await coolify.readDeployment(deploymentId);
        requireMatchingCoolifyDeployment(deployment, application);
        if (deployment.state === "failed" || deployment.state === "cancelled") {
          if (args.attemptCount < 2) {
            throw new CoolifyClientError(
              "COOLIFY_DEPLOYMENT_FAILED",
              "Coolify could not deploy the Evidence Community",
            );
          }
          const replacedDeploymentId = deploymentId;
          const selected = await coolify.startOrAdoptDeployment({
            applicationUuid: target.applicationId,
            runtimeCommit: target.runtimeCommit,
            coolifyConfigHash: application.coolifyConfigHash,
            notBefore: target.savedAt,
          });
          if (selected.outcome === "adoption-unavailable") {
            throw new CoolifyClientError(
              "COOLIFY_DEPLOYMENT_RECOVERY_UNSAFE",
              "Coolify cannot safely identify the matching deployment",
            );
          }
          deploymentId =
            selected.outcome === "adopted"
              ? selected.deployment.deploymentUuid
              : selected.deploymentUuid;
          await ctx.runMutation(
            internal.evidenceLibraries.configurationDeployment
              .saveConfigurationDeploymentReceipt,
            {
              ...args,
              deploymentId,
              coolifyConfigHash: application.coolifyConfigHash,
              replacesDeploymentId: replacedDeploymentId,
            },
          );
          deployment =
            selected.outcome === "adopted"
              ? selected.deployment
              : await coolify.readDeployment(deploymentId);
        }
      } else {
        const selected = await coolify.startOrAdoptDeployment({
          applicationUuid: target.applicationId,
          runtimeCommit: target.runtimeCommit,
          coolifyConfigHash: application.coolifyConfigHash,
          notBefore: target.savedAt,
        });
        if (selected.outcome === "adoption-unavailable") {
          throw new CoolifyClientError(
            "COOLIFY_DEPLOYMENT_RECOVERY_UNSAFE",
            "Coolify cannot safely identify the matching deployment",
          );
        }
        deploymentId =
          selected.outcome === "adopted"
            ? selected.deployment.deploymentUuid
            : selected.deploymentUuid;
        await ctx.runMutation(
          internal.evidenceLibraries.configurationDeployment
            .saveConfigurationDeploymentReceipt,
          {
            ...args,
            deploymentId,
            coolifyConfigHash: application.coolifyConfigHash,
          },
        );
        deployment =
          selected.outcome === "adopted"
            ? selected.deployment
            : await coolify.readDeployment(deploymentId);
      }

      requireMatchingCoolifyDeployment(deployment, application);
      if (deployment.state === "active") {
        return await ctx.runMutation(
          internal.evidenceLibraries.configurationDeployment
            .scheduleConfigurationDeploymentPoll,
          args,
        );
      }
      if (deployment.state !== "finished") {
        throw new CoolifyClientError(
          "COOLIFY_DEPLOYMENT_FAILED",
          "Coolify could not deploy the Evidence Community",
        );
      }
      const boundApplication =
        await coolify.requireBoundApplicationConfiguration({
          applicationUuid: target.applicationId,
          libraryId: args.libraryId,
          publicDomain: target.targetBaseUrl,
          customDomains: target.customDomains,
          runtimeCommit: target.runtimeCommit,
          runtimeImage,
          libraryConfigJson: runtimeConfigJson,
        });
      await ctx.runMutation(
        internal.evidenceLibraries.configurationDeployment
          .saveConfigurationDeploymentReceipt,
        {
          ...args,
          deploymentId,
          coolifyConfigHash:
            deployment.coolifyConfigHash ?? boundApplication.coolifyConfigHash,
        },
      );

      const readiness = await ctx.runMutation(
        internal.evidenceLibraries.configurationDeployment
          .prepareConfigurationActivation,
        args,
      );
      if (!readiness.deploymentId || !readiness.coolifyConfigHash) {
        throw invalidConfiguration(
          "Evidence Community deployment receipt is incomplete",
        );
      }
      await coolify.requireFinishedDeployment({
        deploymentUuid: readiness.deploymentId,
        runtimeCommit: readiness.runtimeCommit,
        coolifyConfigHash: readiness.coolifyConfigHash,
        allowMissingConfigurationHash: true,
      });
      const targetFetchImpl = await openLibraryAddressClient(readiness);
      const readinessInput = {
        // Only the requests to the library's own address are pinned. The
        // verifier and the platform address are ours, so they use the
        // ordinary client.
        ...(targetFetchImpl ? { targetFetchImpl } : {}),
        applicationUuid: readiness.applicationId,
        runtimeCommit: readiness.runtimeCommit,
        runtimeImage: readiness.runtimeImage,
        revisionKey: readiness.revisionKey,
        targetBaseUrl: readiness.targetBaseUrl,
        platformBaseUrl: readiness.platformBaseUrl,
        verifierUrl,
        verifierToken,
      };
      await handOffLibraryRuntime(targetRoute, readinessInput);
      const completed = await ctx.runMutation(
        internal.evidenceLibraries.configurationDeployment
          .completeConfigurationDeployment,
        { ...args, checkedAt: Date.now() },
      );
      await narrowLibraryOAuthCallbacks(ctx, args.libraryId, target);
      return completed;
    } catch (error) {
      // Coolify goes quiet for a moment while it redeploys an app or reloads
      // its proxy for a new domain, and storage can drop a request. The run is
      // safe to repeat, so an outage waits on the same bounded poll as
      // readiness instead of failing.
      if (
        isRetryableReadinessError(error) ||
        error instanceof DomainLookupPending ||
        (error instanceof CoolifyClientError &&
          error.code === "COOLIFY_UNAVAILABLE") ||
        isRetryableOAuthClientError(error) ||
        (error instanceof StorageSetupError &&
          (error.code === "STORAGE_UNAVAILABLE" ||
            (error.status ?? 0) >= 500))
      ) {
        try {
          const retry = await ctx.runMutation(
            internal.evidenceLibraries.configurationDeployment
              .scheduleConfigurationReadinessPoll,
            args,
          );
          if (retry.status === "running") return retry;
        } catch (retryError) {
          console.error(
            "[evidence-library] failed to schedule configuration readiness retry",
            {
              libraryId: args.libraryId,
              operationId: args.operationId,
              retryError,
            },
          );
        }
      }
      if (restoreDirectConfiguration) {
        await restoreDirectConfiguration().catch((recoveryError: unknown) => {
          console.error(
            "[evidence-library] failed to restore the previous configuration",
            {
              libraryId: args.libraryId,
              operationId: args.operationId,
              recoveryError,
            },
          );
        });
      }
      if (protectionRoute) {
        await changeLibraryRuntimeRoute("protection", protectionRoute).catch(
          (recoveryError: unknown) => {
            console.error(
              "[evidence-library] failed to restore protected traffic",
              {
                libraryId: args.libraryId,
                operationId: args.operationId,
                recoveryError,
              },
            );
          },
        );
      }
      const safeError =
        error instanceof CoolifyClientError ||
        error instanceof ReadinessClientError ||
        error instanceof StorageSetupError ||
        error instanceof PlatformEmbeddingKeyMissingError
          ? { code: error.code, message: error.message }
          : error instanceof ClerkApiError || error instanceof OAuthClientBusyError
            ? {
                code: "OAUTH_CLIENT_SYNC_FAILED",
                message: "Openscholar sign-in could not be prepared for this community",
              }
          : error instanceof DomainEgressRefused
            ? // Written for the owner: it says what is wrong with their domain.
              { code: "DOMAIN_REFUSED", message: error.message }
          : error instanceof DomainLookupPending
            ? { code: "DOMAIN_LOOKUP_UNAVAILABLE", message: "The domain's records could not be read. Try again in a few minutes." }
          : error instanceof ConfigurationAssemblyError
            ? {
                code: "CONFIGURATION_ASSEMBLY_FAILED",
                message:
                  "Evidence Community configuration could not be assembled",
                issues: error.issues.map(({ pointer, message }) => ({
                  pointer,
                  message,
                })),
              }
            : {
                code: "CONFIGURATION_DEPLOYMENT_FAILED",
                message: "Evidence Community configuration could not be deployed",
              };
      if (safeError.code === "CONFIGURATION_DEPLOYMENT_FAILED") {
        console.error("[evidence-library] configuration deployment failed", {
          libraryId: args.libraryId,
          operationId: args.operationId,
          error,
        });
      }
      await ctx.runMutation(
        internal.evidenceLibraries.configurationDeployment
          .failConfigurationDeployment,
        {
          ...args,
          error: safeError,
          ...(restoreDirectConfiguration ? { rolledBack: true } : {}),
        },
      );
      return { status: "failed" as const };
    }
  },
});
