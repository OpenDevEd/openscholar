import { preloadedQueryResult } from "convex/nextjs";
import { publicFlags } from "@/lib/public-settings";
import { SEARCH_SOURCE_FLAG, sourceFromFlag, type SearchSource } from "./source";

// Searches on their own check at least every ten seconds. A fresh page read
// updates the same snapshot sooner.
const KEPT_MS = 10_000;
let known: SearchSource = "openalex";

/**
 * The source a request from the browser reads: the one the page says, so results are never kept under the wrong source
 * in the moments after a switch; the site's when it says none or something else.
 */
export const chosenSource = async (given: unknown): Promise<SearchSource> => (given === "openalex" || given === "openscholar" ? given : await activeSearchSource());

/** The source the site's searches read. When Convex can't say, the last one it said, and OpenAlex before it has said any. */
export async function activeSearchSource(): Promise<SearchSource> {
  try {
    const flags = preloadedQueryResult(await publicFlags(KEPT_MS));
    known = sourceFromFlag(flags.page.find((flag) => flag.key === SEARCH_SOURCE_FLAG)?.enabled);
  } catch (error) {
    console.error("[search source] couldn't read the active source", error);
  }
  return known;
}
