/// <reference types="vite/client" />
import { afterEach, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import { createReadySetupFixture } from "../../tests/helpers/evidence-library-setup-fixture";

afterEach(() => vi.unstubAllEnvs());

it("forgets a community's Supabase address and key and the release that needs them, and nothing else of it", async () => {
  vi.stubEnv("EVIDENCE_LIBRARY_PLATFORM_DOMAIN", "libraries.example.test");
  const { t, created } = await createReadySetupFixture("supabase");
  const read = () =>
    t.run(async (ctx) => ({
      binding: await ctx.db.get(created.runtimeBindingId),
      credentials: await ctx.db.query("evidenceLibraryCredentials").withIndex("by_libraryId", (query) => query.eq("libraryId", created.libraryId)).collect(),
    }));
  const before = await read();
  await t.run(async (ctx) => {
    const { _id, _creationTime, ...search } = before.credentials.find(({ credentialKey }) => credentialKey === "/services/search/key")!;
    const storageCredentialId = await ctx.db.insert("evidenceLibraryCredentials", { ...search, credentialKey: "/services/storage/serviceRoleKey" });
    await ctx.db.patch(created.runtimeBindingId, { storageUrl: "https://old.example.test", storageCredentialId, previousRuntime: { commit: "b".repeat(40), image: "older" } });
  });
  const kept = await read();
  const run = (dryRun: boolean) => t.mutation(internal.migrations.supabaseStorage.run, { dryRun });

  expect(await run(true)).toEqual({ bindings: 1, credentials: 1 });
  expect(await read()).toEqual(kept);
  expect(await run(false)).toEqual({ bindings: 1, credentials: 1 });
  expect(await read()).toEqual(before);
  expect(await run(false)).toEqual({ bindings: 0, credentials: 0 });
});
