/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../schema";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { organizationWorkspaceOf } from "../workspaces/personal";
import { grantPlanFeaturesForTest } from "../billing/billing.test-support";
import { EVIDENCE_LIBRARIES_FEATURE } from "../../lib/billing/plans";
import { EVIDENCE_LIBRARY_CONFIG_PROVENANCE } from "../../lib/evidence-libraries/configuration/contract";
import { FILE_STORE, stubFileStore } from "../../tests/helpers/file-store";

const modules = import.meta.glob("/convex/**/*.ts");

async function seedLibrary(role: "org:admin" | "org:member") {
  const t = convexTest(schema, modules);
  const libraryId = await t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", {
      clerkOrganizationId: "org_uploads",
      name: "Uploads Team",
      slug: "uploads-team",
      state: "active",
      clerkCreatedAt: 1,
      clerkUpdatedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    await grantPlanFeaturesForTest(ctx, organizationId, [EVIDENCE_LIBRARIES_FEATURE]);
    await ctx.db.insert("organizationMemberships", {
      organizationId,
      clerkMembershipId: "orgmem_uploads",
      clerkUserId: "user_uploads",
      role,
      state: "active",
      clerkCreatedAt: 1,
      clerkUpdatedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    return await ctx.db.insert("evidenceLibraries", {
      workspaceId: await organizationWorkspaceOf(ctx, organizationId),
      name: "Uploads Library",
      slug: "uploads-library",
      state: "provisioning",
      createdByClerkUserId: "user_uploads",
      updatedByClerkUserId: "user_uploads",
      createdAt: 1,
      updatedAt: 1,
    });
  });
  const caller = t.withIdentity({
    subject: "user_uploads",
    o: { id: "org_uploads", rol: role },
  });
  return { caller, libraryId, t };
}

/** Publishes a version whose identity section, once for each of `logos`, shows that logo. */
async function publish(t: Awaited<ReturnType<typeof seedLibrary>>["t"], libraryId: Id<"evidenceLibraries">, revisionNumber: number, logos: string[]) {
  await t.run(async (ctx) => {
    const by = { contractProvenance: EVIDENCE_LIBRARY_CONFIG_PROVENANCE, createdByClerkUserId: "user_uploads", createdAt: revisionNumber };
    const revisionId = await ctx.db.insert("evidenceLibraryConfigRevisions", { libraryId, ownerConfigurationVersion: 1, revisionKey: `r${revisionNumber}`, revisionNumber, basedOnRevisionId: null, rollbackOfRevisionId: null, ...by });
    for (const logoLight of logos) await ctx.db.insert("evidenceLibraryConfigSections", { kind: "revision", libraryId, revisionId, sectionKey: "identity", payload: { assets: { logoLight } }, payloadByteLength: 1, ...by });
  });
}

/** Reads the error data an action threw; convex-test hands it back as JSON text. */
async function errorData(work: Promise<unknown>): Promise<Record<string, unknown>> {
  try {
    await work;
  } catch (error) {
    const data = (error as { data?: unknown }).data;
    return typeof data === "string" ? JSON.parse(data) : (data as Record<string, unknown>);
  }
  throw new Error("expected the action to fail");
}

describe("Evidence Library uploads", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("gives owners an upload URL and refuses members", async () => {
    const owner = await seedLibrary("org:admin");
    const url = await owner.caller.mutation(
      api.evidenceLibraries.uploads.generateUploadUrl,
      { libraryId: owner.libraryId },
    );
    expect(url).toMatch(/^https?:\/\//);

    const member = await seedLibrary("org:member");
    await expect(
      member.caller.mutation(api.evidenceLibraries.uploads.generateUploadUrl, {
        libraryId: member.libraryId,
      }),
    ).rejects.toThrow(/access denied/);
  });

  it("stores an image, returns its public URL and drops the temporary file", async () => {
    const store = stubFileStore();
    const { caller, libraryId, t } = await seedLibrary("org:admin");
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob([png], { type: "image/png" })),
    );

    const result = await caller.action(api.evidenceLibraries.uploadActions.upload, {
      libraryId,
      kind: "image",
      name: "logo.png",
      storageId,
    });

    expect(result).toMatchObject({
      kind: "file",
      bytes: 8,
      contentType: "image/png",
      name: "logo.png",
    });
    if (result.kind !== "file") throw new Error("expected a file result");
    expect(result.url).toMatch(
      new RegExp(
        `^${FILE_STORE.publicUrl}/openscholar/evidence-libraries/${libraryId}/image-[0-9a-f]{8}\\.png$`,
      ),
    );
    expect([...store.keys()]).toEqual([`${FILE_STORE.publicBucket}${new URL(result.url).pathname}`]);
    const temporary = await t.run((ctx) => ctx.storage.get(storageId));
    expect(temporary).toBeNull();
  });

  it("returns legal files as text without storing them", async () => {
    const store = stubFileStore();
    const { caller, libraryId, t } = await seedLibrary("org:admin");
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob(["# Privacy\n\nWe keep little."], { type: "text/markdown" })),
    );

    const result = await caller.action(api.evidenceLibraries.uploadActions.upload, {
      libraryId,
      kind: "legal",
      name: "privacy.md",
      storageId,
    });

    expect(result).toEqual({
      kind: "text",
      bytes: 26,
      name: "privacy.md",
      text: "# Privacy\n\nWe keep little.",
    });
    expect(store.size).toBe(0);
  });

  it("rejects the wrong type with a reason and still drops the temporary file", async () => {
    stubFileStore();
    const { caller, libraryId, t } = await seedLibrary("org:admin");
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob(["gif"], { type: "image/gif" })),
    );

    expect(
      await errorData(
        caller.action(api.evidenceLibraries.uploadActions.upload, {
          libraryId,
          kind: "image",
          name: "logo.gif",
          storageId,
        }),
      ),
    ).toMatchObject({ code: "VALIDATION_ERROR", reason: "type" });
    expect(await t.run((ctx) => ctx.storage.get(storageId))).toBeNull();
  });

  it("rejects a file whose bytes do not match its name", async () => {
    const store = stubFileStore();
    const { caller, libraryId, t } = await seedLibrary("org:admin");
    const svgNamedPng = await t.run((ctx) =>
      ctx.storage.store(
        new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: "image/png" }),
      ),
    );
    expect(
      await errorData(
        caller.action(api.evidenceLibraries.uploadActions.upload, {
          libraryId,
          kind: "image",
          name: "logo.png",
          storageId: svgNamedPng,
        }),
      ),
    ).toMatchObject({ code: "VALIDATION_ERROR", reason: "type" });

    const scriptSvg = await t.run((ctx) =>
      ctx.storage.store(
        new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'], {
          type: "image/svg+xml",
        }),
      ),
    );
    expect(
      await errorData(
        caller.action(api.evidenceLibraries.uploadActions.upload, {
          libraryId,
          kind: "image",
          name: "logo.svg",
          storageId: scriptSvg,
        }),
      ),
    ).toMatchObject({ code: "VALIDATION_ERROR", reason: "type" });
    expect(store.size).toBe(0);
  });

  it("refuses uploads from members and changes nothing at all", async () => {
    const store = stubFileStore();
    const { caller, libraryId, t } = await seedLibrary("org:member");
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob(["x"], { type: "image/png" })),
    );
    await expect(
      caller.action(api.evidenceLibraries.uploadActions.upload, {
        libraryId,
        kind: "image",
        name: "logo.png",
        storageId,
      }),
    ).rejects.toThrow(/access denied/);
    // A refused caller must not cause any write, not even the cleanup delete.
    const stillThere = await t.run(
      async (ctx) => (await ctx.storage.get(storageId)) !== null,
    );
    expect(stillThere).toBe(true);
    expect(store.size).toBe(0);
  });

  it("still drops the temporary file when an allowed upload is rejected", async () => {
    const store = stubFileStore();
    const { caller, libraryId, t } = await seedLibrary("org:admin");
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob(["x"], { type: "text/plain" })),
    );
    await expect(
      caller.action(api.evidenceLibraries.uploadActions.upload, {
        libraryId,
        kind: "image",
        name: "logo.png",
        storageId,
      }),
    ).rejects.toThrow(/VALIDATION_ERROR/);
    const deleted = await t.run(
      async (ctx) => (await ctx.storage.get(storageId)) === null,
    );
    expect(deleted).toBe(true);
    expect(store.size).toBe(0);
  });

  it("removes only files inside the library prefix", async () => {
    const { caller, libraryId } = await seedLibrary("org:admin");
    const ownKey = `openscholar/evidence-libraries/${libraryId}/image-abcdef01.svg`;
    const otherKey = "openscholar/evidence-libraries/otherlibrary000000000000000000000/image-abcdef01.svg";
    const held = (key: string) => `${FILE_STORE.publicBucket}/${key}`;
    const store = stubFileStore([held(ownKey), held(otherKey)]);
    const publicUrl = (key: string) => `${FILE_STORE.publicUrl}/${key}`;

    await caller.action(api.evidenceLibraries.uploadActions.remove, {
      libraryId,
      url: publicUrl(ownKey),
    });
    expect(store.has(held(ownKey))).toBe(false);

    expect(
      await errorData(
        caller.action(api.evidenceLibraries.uploadActions.remove, {
          libraryId,
          url: publicUrl(otherKey),
        }),
      ),
    ).toMatchObject({ code: "FORBIDDEN" });
    expect(store.has(held(otherKey))).toBe(true);
  });

  it("keeps a replaced file while a published version names it, and deletes one only drafts used", async () => {
    const { caller, libraryId, t } = await seedLibrary("org:admin");
    const key = (name: string) => `openscholar/evidence-libraries/${libraryId}/${name}`;
    const held = (name: string) => `${FILE_STORE.publicBucket}/${key(name)}`;
    const address = (name: string) => `${FILE_STORE.publicUrl}/${key(name)}`;
    const names = { live: "image-aaaaaaaa.png", earlier: "image-bbbbbbbb.png", drafted: "image-cccccccc.png", dropped: "image-dddddddd.png" };
    const store = stubFileStore(Object.values(names).map(held));
    // The earlier version was published while files were in Supabase, and still has that address.
    await publish(t, libraryId, 1, [`https://project.supabase.co/storage/v1/object/public/openscholar/${key(names.earlier)}`]);
    await publish(t, libraryId, 2, [address(names.live)]);

    for (const name of [names.live, names.earlier, names.drafted]) await caller.action(api.evidenceLibraries.uploadActions.remove, { libraryId, url: address(name) });
    await t.action(internal.evidenceLibraries.uploadActions.dropStale, { libraryId, urls: [names.live, names.earlier, names.dropped].map(address) });

    expect([...store.keys()]).toEqual([held(names.live), held(names.earlier)]);
  });

  it("finds the version naming a file past the first page of a long history", { tags: ["size"] }, async () => {
    const { caller, libraryId, t } = await seedLibrary("org:admin");
    const key = (name: string) => `openscholar/evidence-libraries/${libraryId}/${name}`;
    const held = (name: string) => `${FILE_STORE.publicBucket}/${key(name)}`;
    const store = stubFileStore([held("image-aaaaaaaa.png"), held("image-cccccccc.png")]);
    await publish(t, libraryId, 1, [...Array<string>(2_100).fill(""), `${FILE_STORE.publicUrl}/${key("image-aaaaaaaa.png")}`]);

    for (const name of ["image-aaaaaaaa.png", "image-cccccccc.png"]) await caller.action(api.evidenceLibraries.uploadActions.remove, { libraryId, url: `${FILE_STORE.publicUrl}/${key(name)}` });

    expect([...store.keys()]).toEqual([held("image-aaaaaaaa.png")]);
  });

  it("gives each upload a file of its own, so deleting a replaced one never takes the same picture uploaded since", async () => {
    const store = stubFileStore();
    const { caller, libraryId, t } = await seedLibrary("org:admin");
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const upload = async () => {
      const storageId = await t.run((ctx) => ctx.storage.store(new Blob([png], { type: "image/png" })));
      const result = await caller.action(api.evidenceLibraries.uploadActions.upload, { libraryId, kind: "image", name: "logo.png", storageId });
      if (result.kind !== "file") throw new Error("expected a file result");
      return result.url;
    };
    const [replaced, current] = [await upload(), await upload()];

    await caller.action(api.evidenceLibraries.uploadActions.remove, { libraryId, url: replaced });

    expect([...store.keys()]).toEqual([`${FILE_STORE.publicBucket}${new URL(current).pathname}`]);
  });
});
