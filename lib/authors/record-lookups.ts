import "server-only";
import { fetchQuery } from "convex/nextjs";
import { cache } from "react";
import { api } from "@/convex/_generated/api";
import { readPairedRecords, type AuthorView } from "@/lib/openalex/author-record";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";

// The address, the card and the first page of papers share only successful
// answers from this server render. A later page or browser action starts fresh.
export const authorLookups = cache(() => {
  const unlinked = new Set<string>();
  const paired = new Map<string, boolean>();

  async function linkedProfile(ids: string[]) {
    const remaining = ids.filter((id) => !unlinked.has(id));
    if (!remaining.length) return null;
    const profile = await fetchQuery(api.authors.links.profileFor, { ids: remaining });
    if (!profile) for (const id of remaining) unlinked.add(id);
    return profile;
  }

  async function pairedRecords(id: string, view: AuthorView = "card") {
    const records = await readPairedRecords(id, view);
    paired.set(id, records.length > 0);
    return records;
  }

  // An empty result falls back to OpenAlex only for authors our index
  // doesn't pair. Reserve the fallback and any lookups the card hasn't made.
  async function unpairedAuthors(ids: string[]) {
    if (ids.some((id) => paired.get(id))) return false;
    const missing = [...new Set(ids)].filter((id) => !paired.has(id));
    const over = await spendOpenAlexRequests(missing.length + 1);
    if (over) return over;
    return (await Promise.all(missing.map((id) => pairedRecords(id, "names")))).every((records) => !records.length);
  }

  return { linkedProfile, pairedRecords, unpairedAuthors };
});
