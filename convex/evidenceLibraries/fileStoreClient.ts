"use node";

import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";
import type { PlatformFileStore } from "../../lib/evidence-libraries/configuration/assembly";
import type { Id } from "../_generated/dataModel";
import { createLibraryStorageBucketNames, StorageSetupError } from "./storageSetupClient";

/**
 * Removes every file a community keeps in R2, where it has a folder in each shared bucket, a page of a thousand at a
 * time. Used at teardown. A community that never had a file there has nothing to remove.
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
  const client = new AwsClient({ accessKeyId: files.accessKeyId, secretAccessKey: files.secretAccessKey, service: "s3", region: "auto" });
  const ask = async (url: string, init?: RequestInit) => {
    const response = await client.fetch(url, init);
    const text = await response.text();
    // R2, like S3, can answer 200 with an error in its body.
    if (!response.ok || text.includes("<Error>")) throw new StorageSetupError("STORAGE_REQUEST_FAILED", "The file store rejected the request", response.status);
    return text;
  };
  const folders = createLibraryStorageBucketNames(libraryId);
  let deleted = 0;
  for (const [bucket, folder] of [
    [files.privateBucket, folders.privateBucket],
    [files.publicBucket, folders.publicBucket],
  ] as const) {
    const address = `${files.endpoint}/${bucket}`;
    let previous: string | undefined;
    // A page is deleted before the next is read, so every read starts at the first file still there.
    for (;;) {
      await onBatch();
      const page = await ask(`${address}?${new URLSearchParams({ "list-type": "2", prefix: `${folder}/` })}`);
      // Kept as the XML writes them: they go back in XML.
      const keys = Array.from(page.matchAll(/<Key>([^<]+)<\/Key>/g), (match) => match[1]!);
      if (keys.length === 0) break;
      if (keys[0] === previous) throw new StorageSetupError("STORAGE_REQUEST_FAILED", "The file store kept files it was asked to delete");
      previous = keys[0];
      const body = `<Delete><Quiet>true</Quiet>${keys.map((key) => `<Object><Key>${key}</Key></Object>`).join("")}</Delete>`;
      await ask(`${address}?delete`, { method: "POST", body, headers: { "Content-Type": "application/xml", "Content-MD5": createHash("md5").update(body).digest("base64") } });
      deleted += keys.length;
    }
  }
  return { deleted };
}
