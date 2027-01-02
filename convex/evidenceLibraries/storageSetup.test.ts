/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import { createActivatedSetupFixture } from "../../tests/helpers/evidence-library-setup-fixture";
import { stubFileStore } from "../../tests/helpers/file-store";
import { createLibraryStorageBucketNames } from "./fileStoreClient";

async function atStorageStep(suffix: string) {
  const fixture = await createActivatedSetupFixture(suffix);
  const attempt = {
    libraryId: fixture.created.libraryId,
    operationId: fixture.created.setupOperationId,
    attemptToken: fixture.attemptToken,
    attemptCount: fixture.attemptCount,
  };
  await fixture.t.mutation(internal.evidenceLibraries.databaseSetup.completeDatabaseSetup, {
    ...attempt,
    encryptedDatabaseUrl: "encrypted-database-url",
    outcome: "created",
    databaseName: "el_storage",
    loginName: "el_storage_user",
  });
  return { ...fixture, attempt, setUp: () => fixture.t.action(internal.evidenceLibraries.storageSetupActions.runStorageSetup, attempt), operation: () => fixture.t.run((ctx) => ctx.db.get(attempt.operationId)) };
}

describe("Evidence Library storage setup", () => {
  beforeEach(() => {
    vi.stubEnv("EVIDENCE_LIBRARY_PLATFORM_DOMAIN", "libraries.example.test");
    vi.stubEnv("ENCRYPTION_KEY", "22".repeat(32));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("names the community's folders once R2 answers, and queues the application once", async () => {
    stubFileStore();
    const fixture = await atStorageStep("storage-completion");
    expect(await fixture.setUp()).toEqual({ nextStep: "application", status: "running" });
    expect(await fixture.operation()).toMatchObject({ stage: "application", setupReceipts: { storage: createLibraryStorageBucketNames(fixture.attempt.libraryId) } });
    await expect(
      fixture.t.mutation(internal.evidenceLibraries.storageSetup.completeStorageSetup, { ...fixture.attempt, outcome: "matched", privateBucket: "el-private-123", publicBucket: "el-public-123" }),
    ).rejects.toThrow(/running application/);
    const scheduled = await fixture.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.filter(({ name }) => name.includes("runApplicationSetup"))).toHaveLength(1);
  });

  it("stops the setup at this step when R2 refuses, before anything is deployed", async () => {
    stubFileStore();
    vi.stubGlobal("fetch", async () => new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 }));
    const fixture = await atStorageStep("storage-refused");
    expect(await fixture.setUp()).toEqual({ status: "failed" });
    expect(await fixture.operation()).toMatchObject({ status: "failed", stage: "storage", error: { code: "STORAGE_REQUEST_FAILED", stage: "storage" } });
  });
});
