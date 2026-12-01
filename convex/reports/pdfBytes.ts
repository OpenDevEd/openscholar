// A report's PDF as the actions that work on it hold it (./reading.ts, ./checks.ts).
import type { ActionCtx } from "../_generated/server";
import { fileBlob } from "../files/read";
import type { FileRef } from "../files/validators";

/**
 * A stored PDF's bytes, read on their own. The Blob they arrive in is let go as soon as they are out of it, so a PDF
 * near the upload limit is held once while it is worked on, not twice. Throws when the file is gone.
 */
export async function storedBytes(ctx: Pick<ActionCtx, "runQuery" | "storage">, file: FileRef) {
  const blob = await fileBlob(ctx, file);
  if (!blob) throw new Error("The report's PDF is gone.");
  return new Uint8Array(await blob.arrayBuffer());
}
