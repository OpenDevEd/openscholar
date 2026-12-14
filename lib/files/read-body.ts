/** Return null when the advertised or streamed body exceeds the byte limit. */
export async function readBodyUpTo(message: Request | Response, maxBytes: number): Promise<Blob | null> {
  const contentLengthHeader = message.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return null;
    }
  }
  if (!message.body) {
    return new Blob([], {
      type: message.headers.get("content-type") ?? undefined,
    });
  }
  const reader = message.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        /* best effort */
      }
      return null;
    }
    chunks.push(value);
  }
  return new Blob(chunks as BlobPart[], {
    type: message.headers.get("content-type") ?? undefined,
  });
}
