/// <reference types="vite/client" />
import {convexTest} from "convex-test";
import {expect, it, vi} from "vitest";
import schema from "../schema";
import {api} from "../_generated/api";

// Seeding all ~4,800 real nodes takes 30s in CI. The domains plus the Computer
// Science field keep real parents and still span several 100-node seed chunks.
vi.mock("../../lib/topics/openalex-topics.json", async importOriginal => {
  const {areas, topics} = (await importOriginal<{default: typeof import("../../lib/topics/openalex-topics.json")}>()).default;
  const byId = new Map(areas.map(node => [node.id, node]));
  const inComputerScience = (id: string | null): boolean => id === "fields/17" || (!!id && inComputerScience(byId.get(id)?.parent ?? null));
  return {default: {
    areas: areas.filter(node => node.id.startsWith("domains/") || inComputerScience(node.id)),
    topics: Object.fromEntries(Object.entries(topics).filter(([id]) => inComputerScience(id))),
  }};
});
const modules = import.meta.glob("/convex/**/*.ts");

it("seeds every node across its 100-node chunks, with levels and ancestors", async () => {
  const t = convexTest(schema, modules);
  const previous = await t.run(ctx => ctx.db.insert("topicCatalog", {
    id: "T12260", name: "Previous name", parent: null, level: "topic", path: [], ancestors: [], childCount: 0,
    revision: "previous", searchText: "Previous name", domainId: "", fieldId: "", subfieldId: "",
  }));
  await t.action(api.topics.catalog.initialize, {});
  const rows = await t.run(ctx => ctx.db.query("topicCatalog").collect());
  const {default: tree} = await import("../../lib/topics/openalex-topics.json");
  const size = tree.areas.length + Object.values(tree.topics).reduce((sum, names) => sum + Object.keys(names).length, 0);
  expect(rows).toHaveLength(size);
  expect(size).toBeGreaterThan(200);
  expect(rows.filter(row => row.level === "domain")).toHaveLength(4);
  expect(rows.find(row => row._id === previous)).toMatchObject({
    id: "T12260", level: "topic", ancestors: ["domains/3", "fields/17", "subfields/1702"],
    searchText: "Physical Sciences Computer Science Artificial Intelligence Educational Technology and Pedagogy T12260",
  });
});
