import { vi } from "vitest";

/** The R2 settings `stubFileStore` gives, as `requirePlatformFileStore` reads them. */
export const FILE_STORE = { endpoint: "https://r2.example.test", accessKeyId: "key", secretAccessKey: "secret", publicBucket: "shared-public", privateBucket: "shared-private", publicUrl: "https://files.example.test" };

export const FILE_STORE_SETTINGS = {
  EL_FILES_ENDPOINT: FILE_STORE.endpoint,
  EL_FILES_ACCESS_KEY_ID: FILE_STORE.accessKeyId,
  EL_FILES_SECRET_ACCESS_KEY: FILE_STORE.secretAccessKey,
  EL_FILES_PUBLIC_BUCKET: FILE_STORE.publicBucket,
  EL_FILES_PRIVATE_BUCKET: FILE_STORE.privateBucket,
  EL_FILES_URL: FILE_STORE.publicUrl,
};

/**
 * An R2 that holds `held`, each file as `bucket/key`, with the headers it was stored with. It lists two files at a time,
 * and keeps what it is asked to delete when `stuck`. The caller unstubs the settings and `fetch`.
 */
export function stubFileStore(held: string[] = [], stuck = false) {
  for (const [name, value] of Object.entries(FILE_STORE_SETTINGS)) vi.stubEnv(name, value);
  const files = new Map<string, Headers>(held.map((file) => [file, new Headers()]));
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== FILE_STORE.endpoint) return new Response("", { status: 500 });
    const path = url.pathname.slice(1);
    if (request.method === "GET") {
      const page = [...files.keys()].filter((file) => file.startsWith(`${path}/${url.searchParams.get("prefix")}`)).slice(0, 2);
      return new Response(`<ListBucketResult>${page.map((file) => `<Contents><Key>${file.slice(path.length + 1)}</Key></Contents>`).join("")}</ListBucketResult>`);
    }
    if (request.method === "PUT") files.set(path, request.headers);
    else if (request.method === "DELETE") files.delete(path);
    else if (!url.searchParams.has("delete")) return new Response("", { status: 400 });
    else if (!stuck) for (const [, key] of (await request.text()).matchAll(/<Key>([^<]+)<\/Key>/g)) files.delete(`${path}/${key}`);
    return new Response("");
  });
  return files;
}
