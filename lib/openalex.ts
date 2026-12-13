import OpenAlexClient from "@sickrin/openalex-sdk";
import { searchRefusal, worksPage, type WorksPageResult } from "./openalex/read-works";
import { withEncodedValues } from "./openalex/works-url";

/**
 * OpenAlex SDK singleton for searches that still use the SDK.
 *
 * `OPENALEX_API_KEY` raises OpenAlex's daily allowance from 1,000 credits,
 * shared by everything on the server's address, to 2,000,000, and makes a
 * search cost 1 credit instead of 10. `OPENALEX_CONTACT_EMAIL` identifies
 * us to OpenAlex. Both are passed explicitly rather than left to the SDK's
 * own environment defaults, which read a different email variable.
 */
const sdk = new OpenAlexClient(
  process.env.OPENALEX_CONTACT_EMAIL ?? null,
  process.env.OPENALEX_API_KEY ?? null,
);

/** A search or a numbered page from an older author tab. Only keep public
 * response details on failure. The SDK error includes the authenticated URL. */
export async function fetchNumberedWorks(parameters: Parameters<typeof sdk.works>[0]): Promise<WorksPageResult> {
  try {
    const data = await sdk.works(withEncodedValues(parameters ?? {}));
    return { ok: true, data: { ...data, results: worksPage(data, "sdk").results } };
  } catch (error) {
    const response = (error as { response?: { status: number; data?: unknown } })?.response;
    return searchRefusal("openalex", response?.status ?? null, response?.data);
  }
}
