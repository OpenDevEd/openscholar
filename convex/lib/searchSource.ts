import type { QueryCtx } from "../_generated/server";
import { flagByKey } from "../featureFlags/queries";
import { SEARCH_SOURCE_FLAG, sourceFromFlag, type SearchSource } from "../../lib/search/source";

/** The source the site's searches read, as a site admin last chose it. */
export async function activeSource(ctx: Pick<QueryCtx, "db">): Promise<SearchSource> {
  const flag = await flagByKey(ctx, SEARCH_SOURCE_FLAG);
  return sourceFromFlag(flag?.enabled);
}
