// A live report keeps a supplement it carried when changes leave it out: listed, removed, never just gone (#1697).
import { describe, expect, it } from "vitest";
import { communitySupplements, supplementsOver, type Supplement } from "./report";

const supplement = (id: string, extra: Partial<Supplement> = {}): Supplement => ({ id, title: id, description: "", url: `https://example.org/${id}`, ...extra });

describe("a live report's supplements after its changes", () => {
  it("keeps one the changes left out as removed, and one removed before as it was", () => {
    const had = [supplement("a"), supplement("b"), supplement("c", { removedAt: 1 })];
    const sent = [supplement("a", { title: "A renamed" }), supplement("c"), supplement("d")];
    expect(supplementsOver(had, sent, 5)).toEqual([supplement("a", { title: "A renamed" }), supplement("c", { removedAt: 1 }), supplement("d"), supplement("b", { removedAt: 5 })]);
  });
});

describe("a report's supplements as a community is given them", () => {
  it("are each at a web address: an uploaded one here, a linked one where it is, a bare DOI at doi.org", () => {
    expect(communitySupplements("https://openscholar.test", "R100002", [
      { id: "s1", title: "Data", description: "", file: { name: "survey.csv", type: "text/csv", bytes: 500 } },
      { id: "s2", title: "Code", description: "", url: "10.5281/zenodo.42" },
      { id: "s3", title: "Site", description: "", url: "https://osf.io/abcd" },
    ])).toEqual([
      { id: "s1", title: "Data", description: "", file: { name: "survey.csv", type: "text/csv", bytes: 500 }, url: "https://openscholar.test/papers/R100002/supplements/s1" },
      { id: "s2", title: "Code", description: "", url: "https://doi.org/10.5281/zenodo.42" },
      { id: "s3", title: "Site", description: "", url: "https://osf.io/abcd" },
    ]);
  });
});
