import { topicLevelOf } from "../openalex/vocabulary";
import type { TopicNode } from "./contract";
import tree from "./openalex-topics.json";

export type Area = (typeof tree)[number];
export const areas: readonly Area[] = tree;

const byId = new Map<string, Area>();
const children = new Map<string | null, Area[]>();
for (const area of areas) {
  byId.set(area.id, area);
  const siblings = children.get(area.parent);
  if (siblings) siblings.push(area);
  else children.set(area.parent, [area]);
}

export function areaById(id: string) {
  return byId.get(id);
}

export function childrenOf(parent: string | null): readonly Area[] {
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
    childCount: children.get(area.id)?.length ?? 0,
  };
}

/** Both the directory and the stored search index match ancestor names and the area's ID. */
export function topicSearchText(node: TopicNode) {
  return `${node.path.join(" ")} ${node.id}`;
}
