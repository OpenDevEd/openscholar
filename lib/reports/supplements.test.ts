// A live report keeps a supplement it carried when changes leave it out: listed, removed, never just gone (#1697).
import { describe, expect, it } from "vitest";
import { supplementsOver, type Supplement } from "./report";

const supplement = (id: string, extra: Partial<Supplement> = {}): Supplement => ({ id, title: id, description: "", url: `https://example.org/${id}`, ...extra });

describe("a live report's supplements after its changes", () => {
  it("keeps one the changes left out as removed, and one removed before as it was", () => {
    const had = [supplement("a"), supplement("b"), supplement("c", { removedAt: 1 })];
    const sent = [supplement("a", { title: "A renamed" }), supplement("c"), supplement("d")];
    expect(supplementsOver(had, sent, 5)).toEqual([supplement("a", { title: "A renamed" }), supplement("c", { removedAt: 1 }), supplement("d"), supplement("b", { removedAt: 5 })]);
  });
});
