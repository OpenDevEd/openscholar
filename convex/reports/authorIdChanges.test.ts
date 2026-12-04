// Which OpenAlex ID each of a report's authors carries, whatever a write sent, and when one is looked up.
import { describe, expect, it } from "vitest";
import { keptIds } from "./authorIdChanges";
import type { Author } from "../../lib/reports/report";

const X = "0000-0002-1825-0097";
const Y = "0000-0001-5109-3700";
const author = (orcid: string, openalexId: string | null, name = "Jane Smith"): Author => ({ name, orcid, openalexId, affiliations: [], corresponding: false, roles: [] });
const ids = (...pairs: Array<[string, string | null]>) => pairs.map(([orcid, openalexId]) => ({ orcid, openalexId }));

describe("a report author's OpenAlex ID", () => {
  it("is asked for an iD new to the report, and not again for one the authors already had", () => {
    expect(keptIds([], undefined, [author(X, null)]).ask).toBe(true);
    expect(keptIds([], [author("", null)], [author(X, null)]).ask).toBe(true);
    // Asked before, and OpenAlex couldn't answer: the lookup asks again itself, not every later save.
    expect(keptIds([], [author(X, null)], [author(X, null)]).ask).toBe(false);
    expect(keptIds(ids([X, null]), [author("", null)], [author(X, null)]).ask).toBe(false);
  });

  it("is the one found for the author's iD, whatever a form from before it was found sends", () => {
    expect(keptIds(ids([X, "A1"]), [author(X, "A1")], [author(X, null)]).authors[0]!.openalexId).toBe("A1");
    // The form changed the iD from Y to X but still holds Y's ID.
    expect(keptIds(ids([X, "A2"], [Y, "A1"]), [author(X, "A2")], [author(X, "A1")]).authors[0]!.openalexId).toBe("A2");
    expect(keptIds(ids([Y, "A1"]), [author(Y, "A1")], [author(X, "A1")]).authors[0]!.openalexId).toBeNull();
  });

  it("is none for an author without an iD, and leaves an author already right as they are", () => {
    const right = author(X, "A1");
    const { authors } = keptIds(ids([X, "A1"]), [right], [right, author("", "A9", "Openscholar")]);
    expect(authors[0]).toBe(right);
    expect(authors[1]!.openalexId).toBeNull();
  });
});
