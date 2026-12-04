// When a report's authors' OpenAlex IDs are looked for again, and what the answer writes.
import { describe, expect, it } from "vitest";
import { needsLookup, withIds } from "./authorIdChanges";
import type { Author } from "../../lib/reports/report";

const author = (orcid: string, openalexId: string | null, name = "Jane Smith"): Author => ({ name, orcid, openalexId, affiliations: [], corresponding: false, roles: [] });

describe("a report author's OpenAlex ID", () => {
  it("is looked for when the authors are first read, or an iD is added or changed", () => {
    expect(needsLookup(undefined, [author("0000-0002-1825-0097", null)])).toBe(true);
    expect(needsLookup([author("", null)], [author("0000-0002-1825-0097", null)])).toBe(true);
    expect(needsLookup([author("0000-0002-1825-0097", "A1")], [author("0000-0001-5109-3700", "A1")])).toBe(true);
  });

  it("is looked for again when a form from before it was found saves it empty, but not after the lookup fills it in", () => {
    expect(needsLookup([author("0000-0002-1825-0097", "A1")], [author("0000-0002-1825-0097", null)])).toBe(true);
    expect(needsLookup([author("0000-0002-1825-0097", null)], [author("0000-0002-1825-0097", "A1")])).toBe(false);
    expect(needsLookup([author("0000-0002-1825-0097", "A1")], [author("0000-0002-1825-0097", "A1")])).toBe(false);
  });

  it("follows each iD that was asked, empties it without one, and stays as it is for an iD added since", () => {
    const authors = [author("0000-0002-1825-0097", null), author("", "A9", "Openscholar"), author("0000-0001-5109-3700", "A2")];
    expect(withIds(authors, { "0000-0002-1825-0097": "A1" }).map((a) => a.openalexId)).toEqual(["A1", null, "A2"]);
    expect(withIds(authors, { "0000-0001-5109-3700": null }).map((a) => a.openalexId)).toEqual([null, null, null]);
  });
});
