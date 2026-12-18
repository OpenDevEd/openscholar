import type { QueryCtx } from "../_generated/server";
import { flagByKey } from "../featureFlags/queries";
import { SEARCH_SOURCE_FLAG, sourceForRequest, sourceFromFlag, type SearchSource } from "../../lib/search/source";

/** The source the site's searches read, as a site admin last chose it. */
export async function activeSource(ctx: Pick<QueryCtx, "db">): Promise<SearchSource> {
  const flag = await flagByKey(ctx, SEARCH_SOURCE_FLAG);
  return sourceFromFlag(flag?.enabled);
}

/** The source a works request runs on: the active one, or OpenAlex for a request with a filter only it serves. */
export const requestSource = async (ctx: Pick<QueryCtx, "db">, request: { filter?: string; oql?: string }): Promise<SearchSource> =>
  sourceForRequest(request, await activeSource(ctx));
