"use node";

import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { v } from "convex/values";
import { createError } from "../lib/errors";
import { FileStoreError, prepareLibraryFolders } from "./fileStoreClient";
import { requirePlatformFileStore } from "./runtimeActionConfig";

type StorageSetupActionResult =
  | { status: "failed" }
  | { nextStep: "application"; status: "running" };

export const runStorageSetup = internalAction({
  args: {
    libraryId: v.id("evidenceLibraries"),
    operationId: v.id("evidenceLibraryConfigOperations"),
    attemptToken: v.string(),
    attemptCount: v.number(),
  },
  returns: v.union(
    v.object({ status: v.literal("failed") }),
    v.object({
      nextStep: v.literal("application"),
      status: v.literal("running"),
    }),
  ),
  handler: async (ctx, args): Promise<StorageSetupActionResult> => {
    try {
      const folders = await prepareLibraryFolders({
        files: requirePlatformFileStore((message) => createError("INVALID_DATA", message)),
        libraryId: args.libraryId,
      });
      return await ctx.runMutation(
        internal.evidenceLibraries.storageSetup.completeStorageSetup,
        { ...args, outcome: "matched", ...folders },
      );
    } catch (error) {
      const safeError =
        error instanceof FileStoreError
          ? { code: error.code, message: error.message }
          : {
              code: "STORAGE_SETUP_FAILED",
              message: "Storage setup failed before the file store answered",
            };
      await ctx.runMutation(
        internal.evidenceLibraries.setupOperation.failSetupOperation,
        {
          ...args,
          expectedStage: "storage",
          error: safeError,
        },
      );
      return { status: "failed" as const };
    }
  },
});
