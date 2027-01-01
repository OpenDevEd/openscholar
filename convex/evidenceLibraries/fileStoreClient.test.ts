import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../_generated/dataModel";
import { deleteLibraryFiles } from "./fileStoreClient";
import { optionalPlatformFileStore } from "./runtimeActionConfig";
import { createLibraryStorageBucketNames } from "./storageSetupClient";

const LIBRARY = "j575gwm9tffaeghzu0rwqc9g196b09zb" as Id<"evidenceLibraries">;
const FILES = { endpoint: "https://r2.example.test", accessKeyId: "key", secretAccessKey: "secret", publicBucket: "shared-public", privateBucket: "shared-private", publicUrl: "https://files.example.test" };

/** An R2 that lists two files at a time, and keeps what it is asked to delete when `stuck`. */
function r2(held: string[], stuck = false) {
  const files = new Set(held);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const bucket = url.pathname.slice(1);
    if (request.method === "GET") {
      const page = [...files].filter((file) => file.startsWith(`${bucket}/${url.searchParams.get("prefix")}`)).slice(0, 2);
      return new Response(`<ListBucketResult>${page.map((file) => `<Contents><Key>${file.slice(bucket.length + 1)}</Key></Contents>`).join("")}</ListBucketResult>`);
    }
    if (request.method !== "POST" || !url.searchParams.has("delete")) return new Response("", { status: 400 });
    if (!stuck) for (const [, key] of (await request.text()).matchAll(/<Key>([^<]+)<\/Key>/g)) files.delete(`${bucket}/${key}`);
    return new Response("<DeleteResult></DeleteResult>");
  });
  return files;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a deleted community's files in R2", () => {
  const { privateBucket, publicBucket } = createLibraryStorageBucketNames(LIBRARY);

  it("are all removed from both shared buckets, and no other community's", async () => {
    const others = ["shared-public/el-public-other/a.pdf", `shared-public/${publicBucket}0/a.pdf`];
    const files = r2([...others, ...["a", "b", "c", "d", "e"].map((name) => `shared-public/${publicBucket}/sources/${name}.pdf`), `shared-private/${privateBucket}/draft&amp;1.pdf`]);
    const onBatch = vi.fn(async () => {});

    expect(await deleteLibraryFiles({ files: FILES, libraryId: LIBRARY, onBatch })).toEqual({ deleted: 6 });
    expect([...files]).toEqual(others);
    expect(onBatch.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it("stop the deletion when R2 keeps them, instead of asking forever", async () => {
    r2([`shared-public/${publicBucket}/a.pdf`], true);
    await expect(deleteLibraryFiles({ files: FILES, libraryId: LIBRARY, onBatch: async () => {} })).rejects.toMatchObject({ code: "STORAGE_REQUEST_FAILED" });
  });
});

describe("the settings that name the R2 buckets", () => {
  const settings = { EL_FILES_ENDPOINT: FILES.endpoint, EL_FILES_ACCESS_KEY_ID: "key", EL_FILES_SECRET_ACCESS_KEY: "secret", EL_FILES_PUBLIC_BUCKET: "shared-public", EL_FILES_PRIVATE_BUCKET: "shared-private", EL_FILES_URL: FILES.publicUrl };
  const read = (given: Partial<typeof settings>) => {
    for (const name of Object.keys(settings) as (keyof typeof settings)[]) vi.stubEnv(name, given[name] ?? "");
    return optionalPlatformFileStore((message) => new Error(message));
  };

  it("are all read or none, and a missing one is named", () => {
    expect(read({})).toBeUndefined();
    expect(read(settings)).toEqual(FILES);
    expect(() => read({ ...settings, EL_FILES_URL: undefined })).toThrow("EL_FILES_URL");
  });
});
