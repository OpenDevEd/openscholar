import { topicLevelOf } from "../openalex/vocabulary";
import type { TopicNode } from "./contract";
import tree from "./openalex-topics.json";

export type Area = (typeof tree.areas)[number];
export const broadAreas: readonly Area[] = tree.areas;
const byId = new Map<string, Area>();
const children = new Map<string | null, Area[]>();
let topics: Area[] | undefined;

function index(area: Area) {
  byId.set(area.id, area);
  const siblings = children.get(area.parent);
  if (siblings) siblings.push(area);
  else children.set(area.parent, [area]);
}
for (const area of broadAreas) index(area);

// The picker opens on broad areas alone. Keep the topics grouped by subfield until a topic is needed.
export function topicAreas(): readonly Area[] {
  if (topics) return topics;
  const list: Area[] = [];
  const subfields: Record<string, Record<string, string>> = tree.topics;
  for (const [parent, names] of Object.entries(subfields)) {
    for (const id in names) {
      const area = { id, name: names[id], parent };
      list.push(area);
      index(area);
    }
  }
  topics = list;
  return topics;
}

let catalog: readonly Area[] | undefined;
/** Keep the original ID order for the stored catalog's seed batches. */
export function allAreas(): readonly Area[] {
  return catalog ??= broadAreas.concat(topicAreas().slice().sort((a, b) => a.id.localeCompare(b.id)));
}

export function areaById(id: string) {
  if (!topics && !byId.has(id)) topicAreas();
  return byId.get(id);
}

export function childrenOf(parent: string | null): readonly Area[] {
  if (!topics && parent && Object.prototype.hasOwnProperty.call(tree.topics, parent)) topicAreas();
  return children.get(parent) ?? [];
}

/** The catalog and its stored copy use the same complete path, including the area itself. */
export function lineage(area: Area): Area[] {
  const path = [area];
  while (area.parent) {
    const parent = byId.get(area.parent);
    if (!parent) throw new Error(`Missing OpenAlex catalog parent ${area.parent}`);
    path.push(parent);
    area = parent;
  }
  return path.reverse();
}

export function areaNode(area: Area, path = lineage(area)): TopicNode {
  return {
    id: area.id,
    name: area.name,
    parent: area.parent,
    level: topicLevelOf(area.id),
    path: path.map((node) => node.name),
    childCount: childrenOf(area.id).length,
  };
}

/** Both the directory and the stored search index match ancestor names and the area's ID. */
export function topicSearchText(node: TopicNode) {
  return `${node.path.join(" ")} ${node.id}`;
}
