import { createHash } from "node:crypto";
import type { TestConvex } from "convex-test";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type schema from "../schema";
import type { StoragePurpose } from "./validators";

/** A file's SHA-256 in hex, as a connection says it before it sends the file. */
export const sha256Of = async (file: Blob) => createHash("sha256").update(new Uint8Array(await file.arrayBuffer())).digest("hex");

/** A file as a connection's upload leaves it: said first by its checksum and size (./uploads.ts `startForAccess`), then its bytes in storage. */
export async function sentBy(t: TestConvex<typeof schema>, userId: Id<"users">, purpose: StoragePurpose, file: Blob) {
  await t.mutation(internal.files.sent.expect, { userId, purpose, sha256: await sha256Of(file), bytes: file.size });
  return await t.run((ctx) => ctx.storage.store(file));
}
