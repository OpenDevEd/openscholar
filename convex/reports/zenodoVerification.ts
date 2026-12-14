"use node";

import type { ZenodoApiClient } from "@opendeved/doi-sync-core";

/** Read back an acknowledged publication. The package compares the fields it wrote, including
 * the external DOI and file access. File transfer has its own checkpoint, so only metadata drift matters here. */
export async function verifyPublication(client: ZenodoApiClient, recordId: string, input: Parameters<ZenodoApiClient["recordPayload"]>[0] & { token: string }) {
  // Zenodo converts curly double quotes in references to straight ones (R100039).
  const references = input.metadata.references?.map((text) => text.replace(/[“”]/gu, '"'));
  const expectedPayload = await client.recordPayload({ ...input, metadata: { ...input.metadata, references } });
  const state = await client.verifyPublishedState({ token: input.token, recordId, expectedPayload, files: [] });
  if (state.status === "missing") throw new Error("The published Zenodo record isn't available yet.");
  if (state.status === "drifted" && state.metadataReasons.length) throw new Error(`Zenodo hasn't confirmed ${state.metadataReasons.join(", ")}.`);
  const identifiers = await client.readPublishedRecord({ token: input.token, recordId });
  if (identifiers?.latestRecordId !== recordId || !identifiers.versionDoi || (input.metadata.doi && identifiers.versionDoi.toLowerCase() !== input.metadata.doi.toLowerCase())) {
    throw new Error("Zenodo hasn't confirmed the record ID and DOI.");
  }
  return identifiers;
}
