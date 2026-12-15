// CSL assets are trusted generated syntax trees. Remove the numbering node,
// including its punctuation, rather than stripping digits from rendered text.
type StyleNode = { name: string; attrs: Record<string, string>; children: (StyleNode | string)[] };

export function withoutCitationNumbers(style: unknown): unknown {
  let removed = false;
  const bibliographies: StyleNode[] = [];
  // The processor edits its input. Give it a fresh tree as we leave out the numbers.
  function copy(node: StyleNode): StyleNode {
    const next: StyleNode = { name: node.name, attrs: { ...node.attrs }, children: [] };
    if (node.name === "bibliography") bibliographies.push(next);
    for (const child of node.children) {
      if (typeof child === "string") next.children.push(child);
      else if (child.attrs.variable === "citation-number" && ["text", "number", "label"].includes(child.name)) removed = true;
      else next.children.push(copy(child));
    }
    return next;
  }
  const tree = copy(style as StyleNode);
  if (removed) for (const node of bibliographies) delete node.attrs["second-field-align"];
  return tree;
}
