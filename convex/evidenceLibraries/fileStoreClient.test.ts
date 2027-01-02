import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../_generated/dataModel";
import { FILE_STORE, FILE_STORE_SETTINGS, stubFileStore } from "../../tests/helpers/file-store";
import { createLibraryStorageBucketNames, deleteLibraryFiles, storeLibraryUpload } from "./fileStoreClient";
import { requirePlatformFileStore } from "./runtimeActionConfig";

const LIBRARY = "j575gwm9tffaeghzu0rwqc9g196b09zb" as Id<"evidenceLibraries">;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("a community's folders keep the names its files are already under", () => {
  const hash = "96c09962b1fc5032ff50befaa97051678bace52006d73ea2";
  expect(createLibraryStorageBucketNames(LIBRARY)).toEqual({ privateBucket: `el-private-${hash}`, publicBucket: `el-public-${hash}` });
});

describe("a deleted community's files in R2", () => {
  const { privateBucket, publicBucket } = createLibraryStorageBucketNames(LIBRARY);

  it("are all removed, its uploaded logos too, and no other community's", async () => {
    const others = ["shared-public/el-public-other/a.pdf", "shared-public/openscholar/platform/logo.svg", "shared-public/openscholar/evidence-libraries/other/image-12345678.png", `shared-public/${publicBucket}0/a.pdf`];
    const files = stubFileStore([...others, ...["a", "b", "c", "d", "e"].map((name) => `shared-public/${publicBucket}/sources/${name}.pdf`), `shared-private/${privateBucket}/draft&amp;1.pdf`, `shared-public/openscholar/evidence-libraries/${LIBRARY}/image-12345678.png`]);
    const onBatch = vi.fn(async () => {});

    expect(await deleteLibraryFiles({ files: FILE_STORE, libraryId: LIBRARY, onBatch })).toEqual({ deleted: 7 });
    expect([...files.keys()]).toEqual(others);
    expect(onBatch.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it("stop the deletion when R2 keeps them, instead of asking forever", async () => {
    stubFileStore([`shared-public/${publicBucket}/a.pdf`], true);
    await expect(deleteLibraryFiles({ files: FILE_STORE, libraryId: LIBRARY, onBatch: async () => {} })).rejects.toMatchObject({ code: "STORAGE_REQUEST_FAILED" });
  });
});

describe("an uploaded logo", () => {
  const upload = (last: number) => storeLibraryUpload({ files: FILE_STORE, libraryId: LIBRARY, kind: "image", extension: "png", contentType: "image/png", bytes: new Uint8Array([last]).buffer });

  it("has an address of its own for its content, which browsers and the runtime may keep for good", async () => {
    const files = stubFileStore();
    const first = await upload(1);
    expect((await upload(1)).url).toBe(first.url);
    expect((await upload(2)).url).not.toBe(first.url);
    expect(files.size).toBe(2);
    expect(new URL(first.url).origin).toBe(FILE_STORE.publicUrl);
    const stored = files.get(`shared-public${new URL(first.url).pathname}`);
    expect(stored?.get("content-type")).toBe("image/png");
    expect(stored?.get("cache-control")).toBe("public, max-age=31536000, immutable");
  });

  it("is refused as a storage error when R2 refuses it", async () => {
    vi.stubGlobal("fetch", async () => new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 }));
    await expect(upload(1)).rejects.toMatchObject({ code: "STORAGE_REQUEST_FAILED", status: 403 });
  });
});

describe("the settings that name the R2 buckets", () => {
  const read = (given: Partial<typeof FILE_STORE_SETTINGS>) => {
    for (const name of Object.keys(FILE_STORE_SETTINGS) as (keyof typeof FILE_STORE_SETTINGS)[]) vi.stubEnv(name, given[name] ?? "");
    return requirePlatformFileStore((message) => new Error(message));
  };

  it("are all needed, and a missing one is named", () => {
    expect(read(FILE_STORE_SETTINGS)).toEqual(FILE_STORE);
    expect(() => read({ ...FILE_STORE_SETTINGS, EL_FILES_URL: undefined })).toThrow("EL_FILES_URL");
  });
});
