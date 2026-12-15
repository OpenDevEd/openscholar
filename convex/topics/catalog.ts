import { v } from "convex/values";
import { searchTerms } from "../lib/searchText";
import { action, internalMutation, internalQuery, type ActionCtx } from "../lib/functions";
import { internal } from "../_generated/api";
import { topicCatalogRequestSchema, type TopicNode } from "../../lib/topics/contract";
import { allAreas, areaNode, lineage, topicSearchText } from "../../lib/topics/tree";
import { CATALOG_REVISION } from "../../lib/topics/catalog";
import { authenticate } from "./auth";
import { createError } from "../lib/errors";
import { requireAppUrl } from "../lib/env";

export const seed = internalMutation({
  args: {offset: v.number()},
  handler: async (ctx, {offset}) => {
    if (!Number.isInteger(offset) || offset < 0) throw createError("VALIDATION_ERROR", "Invalid catalog offset");
    const areas = allAreas();
    for (const node of areas.slice(offset, offset + 100)) {
      const path = lineage(node);
      const record = areaNode(node, path);
      const row = {...record, ancestors: path.slice(0, -1).map(parent => parent.id),
        domainId: path.find(node => node.id.startsWith("domains/"))?.id ?? "", fieldId: path.find(node => node.id.startsWith("fields/"))?.id ?? "", subfieldId: path.find(node => node.id.startsWith("subfields/"))?.id ?? "",
        revision: CATALOG_REVISION, searchText: topicSearchText(record)};
      const existing = await ctx.db.query("topicCatalog").withIndex("by_external_id", q => q.eq("id", node.id)).unique();
      if (!existing) await ctx.db.insert("topicCatalog", row);
      else if (existing.revision !== CATALOG_REVISION) await ctx.db.replace("topicCatalog", existing._id, row);
    }
    const done = offset + 100 >= areas.length;
    if (done) {
      const state = await ctx.db.query("topicCatalogState").withIndex("by_revision", q => q.eq("revision", CATALOG_REVISION)).unique();
      if (!state) await ctx.db.insert("topicCatalogState", {revision: CATALOG_REVISION, complete: true});
    }
    return done;
  },
});
export const ready = internalQuery({args: {}, handler: async ctx => !!await ctx.db.query("topicCatalogState").withIndex("by_revision", q => q.eq("revision", CATALOG_REVISION)).unique()});
export async function ensureCatalog(ctx: ActionCtx): Promise<null> {
  if (await ctx.runQuery(internal.topics.catalog.ready, {})) return null;
  const total = allAreas().length;
  for (let offset = 0; offset < total; offset += 100) await ctx.runMutation(internal.topics.catalog.seed, {offset});
  return null;
}
export const initialize = action({args: {}, returns: v.null(), handler: ensureCatalog});
function output(node: TopicNode): TopicNode {
  return {id: node.id, name: node.name, parent: node.parent, level: node.level, path: node.path, childCount: node.childCount};
}
export const serviceBrowse = internalQuery({
  args: {body: v.string(), credentialDigest: v.string()},
  handler: async (ctx, args) => {
    const input = topicCatalogRequestSchema.parse(JSON.parse(args.body));
    await authenticate(ctx, input.libraryId, args.credentialDigest);
    if (input.ids) {
      const nodes = await Promise.all([...new Set(input.ids)].map(id => ctx.db.query("topicCatalog").withIndex("by_external_id", q => q.eq("id", id)).unique()));
      return {contractVersion: 1 as const, nodes: nodes.flatMap(node => node ? [output(node)] : []), revision: CATALOG_REVISION, nextCursor: null, publicBaseUrl: requireAppUrl()};
    }
    const terms = searchTerms(input.query);
    const request = terms
      ? ctx.db.query("topicCatalog").withSearchIndex("search_text", q => q.search("searchText", terms))
      : ctx.db.query("topicCatalog").withIndex("by_parent_and_name", q => q.eq("parent", input.parent ?? null));
    const page = await request.paginate({cursor: input.cursor, numItems: input.limit});
    return {contractVersion: 1 as const, nodes: page.page.map(output), revision: CATALOG_REVISION, nextCursor: page.isDone ? null : page.continueCursor, publicBaseUrl: requireAppUrl()};
  },
});
