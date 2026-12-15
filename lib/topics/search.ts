import { topicLevelOf, type TopicLevel } from "@/lib/openalex/vocabulary";
import type { TopicNode } from "./contract";
import { areaById, areaNode, areas, childrenOf, lineage, topicSearchText, type Area } from "./tree";

/** `path` holds the ancestors' names, broadest first, a repeated name once. */
export type TopicOption = { id: string; name: string; level: TopicLevel; path: string[] };

export function topicName(id: string): string | undefined {
  return areaById(id)?.name;
}

export function catalogNode(id: string): TopicNode | undefined {
  const area = areaById(id);
  return area && areaNode(area);
}

/** The node's ancestors, broadest first. */
export function catalogAncestors(id: string): TopicNode[] {
  const area = areaById(id);
  return area ? lineage(area).slice(0, -1).map((parent) => areaNode(parent)) : [];
}

const byName = (a: Area, b: Area) => a.name.localeCompare(b.name);

/** The areas directly under `parent`, or the domains for null, by name. */
export function catalogChildren(parent: string | null): TopicNode[] {
  return [...childrenOf(parent)].sort(byName).map((child) => areaNode(child));
}

function option(area: Area): TopicOption {
  const path: string[] = [];
  const parent = area.parent && areaById(area.parent);
  if (parent) {
    for (const { name } of lineage(parent)) if (path.at(-1) !== name) path.push(name);
  }
  return { id: area.id, name: area.name, level: topicLevelOf(area.id), path };
}

// Equal matches keep the broader areas first, then alphabetical order.
// Only sort the 4,500 topics once someone types or opens the directory.
let groups: { broad: Area[]; topics: () => Area[] } | undefined;
function byLevel() {
  if (groups) return groups;
  const levels: Record<TopicLevel, Area[]> = { domain: [], field: [], subfield: [], topic: [] };
  for (const area of areas) levels[topicLevelOf(area.id)].push(area);
  const broad = [levels.domain, levels.field, levels.subfield].flatMap((group) => group.sort(byName));
  let sorted: Area[] | undefined;
  groups = { broad, topics: () => sorted ??= levels.topic.sort(byName) };
  return groups;
}

type Entry<T> = { value: T; name: string; text: string; ancestors?: string[] };

// The lists are already in tie-break order. Keep that order within each
// rank without lowercasing and sorting the same matches on every keystroke.
function ranked<T>(
  entries: Entry<T>[],
  query: string,
  { prefer, ancestor, limit }: { prefer: string; ancestor?: string; limit?: number },
) {
  if (!query) {
    const all = ancestor ? entries.filter((entry) => entry.ancestors?.includes(ancestor)) : entries;
    return all.map(({ value }) => value);
  }
  const words = query.split(/\s+/);
  const starts: T[] = [], includes: T[] = [], rest: T[] = [];
  for (const entry of entries) {
    if (ancestor && !entry.ancestors?.includes(ancestor)) continue;
    if (entry.name.startsWith(query)) {
      starts.push(entry.value);
      if (starts.length === limit) return starts;
      continue;
    }
    if (words.length === 1 ? !entry.text.includes(query) : !words.every((word) => entry.text.includes(word))) continue;
    if (entry.name.includes(prefer)) includes.push(entry.value);
    else rest.push(entry.value);
  }
  return starts.concat(includes, rest);
}

let options: Entry<Area>[] | undefined;

/** Finds research areas of every level in our OpenAlex catalog, matching parts of words. */
export function searchTopicCatalog(search: string, limit = 50): TopicOption[] {
  const query = search.trim().toLowerCase();
  const { broad, topics } = byLevel();
  if (!query && limit >= 0 && limit <= broad.length) return broad.slice(0, limit).map(option);
  options ??= [...broad, ...topics()].map((value) => {
    const name = value.name.toLowerCase();
    return { value, name, text: name };
  });
  // Only build the paths for the requested page.
  return ranked(options, query, { prefer: ` ${query}`, limit }).slice(0, limit).map(option);
}

let directory: Entry<TopicNode>[] | undefined;

/** Topics under `ancestor` whose names, their areas' names or ID hold every word; names that start with the search first. */
export function searchCatalogTopics(search: string, ancestor?: string): TopicNode[] {
  const query = search.trim().toLowerCase();
  const { topics } = byLevel();
  directory ??= topics().map((area) => {
    const path = lineage(area);
    const value = areaNode(area, path);
    const text = topicSearchText(value).toLowerCase();
    return { value, name: area.name.toLowerCase(), ancestors: path.map((node) => node.id), text };
  });
  return ranked(directory, query, { prefer: query, ancestor });
}
