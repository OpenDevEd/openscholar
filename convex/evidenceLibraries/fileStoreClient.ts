"use node";

import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";
import type { PlatformFileStore } from "../../lib/evidence-libraries/configuration/assembly";
import {
  createEvidenceLibraryUploadKey,
  evidenceLibraryUploadPrefix,
  evidenceLibraryUploadUrl,
  EVIDENCE_LIBRARY_UPLOAD_FOLDER,
  type EvidenceLibraryUploadKind,
} from "../../lib/evidence-libraries/configuration/uploads";
import type { Id } from "../_generated/dataModel";
import { createLibraryStorageBucketNames, StorageSetupError } from "./storageSetupClient";

const REQUEST_TIMEOUT_MS = 30_000;
/** One year, immutable. New content gets a new hash, so files never go stale. */
const CACHE_CONTROL = "public, max-age=31536000, immutable";

/** Asks R2 something about a path in one of its buckets, and returns its answer; throws when it refuses. */
function fileStoreRequests(files: PlatformFileStore) {
  const client = new AwsClient({ accessKeyId: files.accessKeyId, secretAccessKey: files.secretAccessKey, service: "s3", region: "auto" });
  return async (path: string, init?: RequestInit) => {
    let response: Response;
    try {
      response = await client.fetch(`${files.endpoint}/${path}`, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      throw new StorageSetupError("STORAGE_UNAVAILABLE", "The file store could not be reached");
    }
    const text = await response.text();
    // R2, like S3, can answer 200 with an error in its body.
    if (!response.ok || text.includes("<Error>")) throw new StorageSetupError("STORAGE_REQUEST_FAILED", "The file store rejected the request", response.status);
    return text;
  };
}

const uploadPath = (files: PlatformFileStore, key: string) => `${files.publicBucket}/${EVIDENCE_LIBRARY_UPLOAD_FOLDER}/${key}`;

/**
 * Writes an already-checked file (see `checkEvidenceLibraryUploadContent`)
 * under the library prefix and returns its public URL.
 */
export async function storeLibraryUpload(input: {
  files: PlatformFileStore;
  libraryId: string;
  kind: Exclude<EvidenceLibraryUploadKind, "legal">;
  extension: string;
  contentType: string;
  bytes: ArrayBuffer;
}): Promise<{ bytes: number; contentType: string; key: string; url: string }> {
  const key = createEvidenceLibraryUploadKey({
    libraryId: input.libraryId,
    kind: input.kind,
    contentHashHex: createHash("sha256").update(Buffer.from(input.bytes)).digest("hex"),
    extension: input.extension,
  });
  await fileStoreRequests(input.files)(uploadPath(input.files, key), {
    method: "PUT",
    headers: { "Cache-Control": CACHE_CONTROL, "Content-Type": input.contentType },
    body: input.bytes,
  });
  return {
    bytes: input.bytes.byteLength,
    contentType: input.contentType,
    key,
    url: evidenceLibraryUploadUrl({ publicUrl: input.files.publicUrl, key }),
  };
}

export async function deleteLibraryUpload({ files, key }: { files: PlatformFileStore; key: string }): Promise<void> {
  await fileStoreRequests(files)(uploadPath(files, key), { method: "DELETE" });
}

/**
 * Removes every file a community keeps in R2, a page of a thousand at a time: its PDFs and covers, in a folder of its
 * own in each shared bucket, and the logos and pictures its team uploaded. Used at teardown. A community that never had
 * a file there has nothing to remove.
 */
export async function deleteLibraryFiles({
  files,
  libraryId,
  onBatch,
}: {
  files: PlatformFileStore;
  libraryId: Id<"evidenceLibraries">;
  /** Called before each page is deleted, so the caller keeps hold of the teardown while it works. */
  onBatch: () => Promise<void>;
}): Promise<{ deleted: number }> {
  const ask = fileStoreRequests(files);
  const folders = createLibraryStorageBucketNames(libraryId);
  let deleted = 0;
  for (const [bucket, folder] of [
    [files.privateBucket, `${folders.privateBucket}/`],
    [files.publicBucket, `${folders.publicBucket}/`],
    [files.publicBucket, `${EVIDENCE_LIBRARY_UPLOAD_FOLDER}/${evidenceLibraryUploadPrefix(libraryId)}`],
  ] as const) {
    let previous: string | undefined;
    // A page is deleted before the next is read, so every read starts at the first file still there.
    for (;;) {
      await onBatch();
      const page = await ask(`${bucket}?${new URLSearchParams({ "list-type": "2", prefix: folder })}`);
      // Kept as the XML writes them: they go back in XML.
      const keys = Array.from(page.matchAll(/<Key>([^<]+)<\/Key>/g), (match) => match[1]!);
      if (keys.length === 0) break;
      if (keys[0] === previous) throw new StorageSetupError("STORAGE_REQUEST_FAILED", "The file store kept files it was asked to delete");
      previous = keys[0];
      const body = `<Delete><Quiet>true</Quiet>${keys.map((key) => `<Object><Key>${key}</Key></Object>`).join("")}</Delete>`;
      await ask(`${bucket}?delete`, { method: "POST", body, headers: { "Content-Type": "application/xml", "Content-MD5": createHash("md5").update(body).digest("base64") } });
      deleted += keys.length;
    }
  }
  return { deleted };
}
