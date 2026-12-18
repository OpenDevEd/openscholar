"use server";
import { fetchAction } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { readOpenAlexWorks, readWorkById } from "@/lib/openalex/read-works";
import { topicIdSchema } from "@/lib/topics/contract";
import { ensureTopicCatalog } from "@/lib/topics/ensure-catalog";
import { spendOpenAlexRequests } from "@/lib/openalex/spend-requests";
import { activeSearchSource, chosenSource } from "@/lib/search/active-source";
import { paperSources, readHeld, type SearchSource } from "@/lib/search/source";

export async function readTopic(id: string) {
  topicIdSchema.parse(id);
  // The description is read from the platform's copy of the catalog, so that copy must exist first.
  await ensureTopicCatalog();
  return fetchAction(api.topics.details.get, {id});
}
export async function readTopicWorks(id: string, cursor: string, given?: SearchSource) {
  topicIdSchema.parse(id);
  if (!cursor || cursor.length > 8192) throw new Error("Invalid topic cursor");
  const source = await chosenSource(given);
  return (await spendOpenAlexRequests()) ?? readOpenAlexWorks({filter: {...({topics: {id}}), is_paratext: false, is_retracted: false}, cursor, perPage: 10, sortBy: {field: "cited_by_count", order: "desc"}}, source);
}

/** One work by its ID, as a list's paper: for focus mode on a paper a chat names. Null when no source it is read from has it. */
export async function readWork(id: string) {
  const work = /^(?:https:\/\/(?:openalex\.org|openscholar\.ai)\/)?((?:W|OS)\d+)$/i.exec(id)?.[1]?.toUpperCase();
  if (!work) throw new Error("Invalid work ID");
  const limited = await spendOpenAlexRequests();
  if (limited) return limited;
  return (await readHeld(paperSources(work, await activeSearchSource()), (source) => readWorkById(work, source)))?.paper ?? null;
}
