"use client";

// Sends a file from the browser straight to R2 (convex/files/uploads.ts): one request, or parts of `partBytes` a few at
// a time for a large file. A part that fails is sent again on its own. Progress is told as bytes sent.
import { useAction } from "convex/react";
import { createContext, useCallback, useContext } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

export type UploadPurpose = "report-pdf" | "report-cover" | "report-supplement";

/** Parts on their way at once. */
const PARALLEL = 4;
/** Tries a part gets before the upload is given up. */
const TRIES = 3;

/** PUTs `body` to a signed address, telling how much of it has gone. Gives the ETag R2 answered with. */
function put(url: string, body: Blob, contentType: string, onSent: (bytes: number) => void, signal?: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    if (contentType) request.setRequestHeader("Content-Type", contentType);
    request.upload.onprogress = (event) => onSent(event.loaded);
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve(request.getResponseHeader("ETag") ?? "") : reject(new Error(`The upload was refused (${request.status}).`)));
    request.onerror = () => reject(new Error("The upload was interrupted."));
    request.onabort = () => reject(new DOMException("The upload was stopped.", "AbortError"));
    signal?.addEventListener("abort", () => request.abort(), { once: true });
    request.send(body);
  });
}

async function tried<T>(run: () => Promise<T>, signal?: AbortSignal) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (signal?.aborted || attempt >= TRIES) throw error;
      await new Promise((wait) => setTimeout(wait, 1000 * attempt));
    }
  }
}

export type Upload = (file: File | Blob, purpose: UploadPurpose, options?: { name?: string; onProgress?: (sent: number, total: number) => void; signal?: AbortSignal }) => Promise<Id<"storedFiles">>;

/**
 * A page that keeps nothing (the publish mock) gives its own uploader here, and the address a file it took opens at:
 * its files stay in the browser.
 */
export const UploadsElsewhere = createContext<{ upload: Upload; addressOf: (file: string) => string | undefined } | null>(null);

/** Where a file the page itself holds opens, on a page that keeps its own. */
export const useHeldAddress = () => useContext(UploadsElsewhere)?.addressOf;

/** The uploader: sends `file` as `purpose` and gives the id it is kept under, once R2 holds all of it. */
export function useUpload(): Upload {
  const elsewhere = useContext(UploadsElsewhere);
  const start = useAction(api.files.uploads.start);
  const finish = useAction(api.files.uploads.finish);
  const send: Upload = useCallback(
    async (file: File | Blob, purpose: UploadPurpose, { name, onProgress, signal }: { name?: string; onProgress?: (sent: number, total: number) => void; signal?: AbortSignal } = {}): Promise<Id<"storedFiles">> => {
      const contentType = file.type || "application/octet-stream";
      const filename = name ?? ("name" in file ? file.name : "file");
      const target = await start({ purpose, name: filename, contentType, bytes: file.size });
      if (target.url) {
        await tried(() => put(target.url!, file, contentType, (sent) => onProgress?.(sent, file.size), signal), signal);
        await finish({ fileId: target.fileId });
        return target.fileId;
      }
      const parts = target.parts ?? [];
      const size = target.partBytes ?? file.size;
      const sent = new Array<number>(parts.length).fill(0);
      const etags = new Array<string>(parts.length);
      let next = 0;
      const worker = async () => {
        while (next < parts.length) {
          const at = next++;
          const body = file.slice(at * size, Math.min(file.size, (at + 1) * size));
          etags[at] = await tried(
            () =>
              put(parts[at]!, body, "", (bytes) => {
                sent[at] = bytes;
                onProgress?.(sent.reduce((sum, one) => sum + one, 0), file.size);
              }, signal),
            signal,
          );
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, parts.length) }, worker));
      await finish({ fileId: target.fileId, etags });
      return target.fileId;
    },
    [start, finish],
  );
  return elsewhere?.upload ?? send;
}
