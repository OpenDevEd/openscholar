"use node";

import type { ZenodoApiClient } from "@opendeved/doi-sync-core";

// Zenodo can escape text in its HTML descriptions. Only accept the returned spelling
// when it decodes to the same text, including the link to the report.
const textOf = (html: string) => html.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** Read back an acknowledged publication. The package compares the fields it wrote, including
 * the external DOI and file access. File transfer has its own checkpoint, so only metadata drift matters here. */
export async function verifyPublication(client: ZenodoApiClient, recordId: string, input: Parameters<ZenodoApiClient["recordPayload"]>[0] & { token: string }) {
  const { token } = input;
  const snapshot = await client.readRecordSnapshot({ token, recordId });
  const identifiers = snapshot?.identifiers;
  if (!snapshot || identifiers?.latestRecordId !== recordId || !identifiers.versionDoi || (input.metadata.doi && identifiers.versionDoi.toLowerCase() !== input.metadata.doi.toLowerCase())) {
    throw new Error("Zenodo hasn't confirmed the record ID and DOI.");
  }
  // Zenodo converts curly double quotes in references to straight ones (R100039).
  const references = input.metadata.references?.map((text) => text.replace(/[“”]/gu, '"'));
  const payload = await client.recordPayload({ ...input, metadata: { ...input.metadata, references } });
  const written = payload.metadata.description;
  const shown = snapshot.metadata.description;
  const expectedPayload = typeof written === "string" && typeof shown === "string" && textOf(written) === textOf(shown)
    ? { ...payload, metadata: { ...payload.metadata, description: shown } }
    : payload;
  const state = await client.verifyPublishedState({ token, recordId, expectedPayload, files: [] });
  if (state.status === "missing") throw new Error("The published Zenodo record isn't available yet.");
  if (state.status === "drifted" && state.metadataReasons.length) throw new Error(`Zenodo hasn't confirmed ${state.metadataReasons.join(", ")}.`);
  return identifiers;
}
