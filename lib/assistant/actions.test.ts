import { describe, expect, it } from "vitest";
import { USER_ACTIONS } from "../../convex/lib/userActionRegistry";
import { WORDED, ranked, viewOf } from "./actions";

describe("the words for what the assistant did", () => {
  it("are there for every action it can run, and for none it can't", () => {
    const registered = new Set(USER_ACTIONS.map((action) => action.path));
    // One with no words shows as "Worked in your account", which tells the person nothing.
    expect([...registered].filter((path) => viewOf(path).words === "other")).toEqual([]);
    expect([...WORDED].filter((path) => !registered.has(path.split("#")[0]!))).toEqual([]);
  });

  it("are those of the job done, for the action that changes research records in several ways", () => {
    expect(viewOf("research/records:change", "rating")).toMatchObject({ kind: "paper", words: "rate" });
    expect(viewOf("research/records:change", "createSearch").words).toBe("newSearch");
    // Into a collection and out of it are two things to have done.
    expect(viewOf("library/papers:collect", "in").words).toBe("collectIn");
    expect(viewOf("library/papers:collect", "out").words).toBe("collectOut");
    // A kind it doesn't know reads as a change to a search, not as nothing.
    expect(viewOf("research/records:change", "somethingNew").words).toBe("changeSearch");
  });
});

describe("finding an action by a few words", () => {
  const actions = [
    { path: "screening/screenings:create", description: "Starts a screening of a set of papers. What it includes can be saved to a community once it finishes." },
    { path: "evidenceLibraries/assistant:draft", description: "Reads an Evidence Community's draft settings. Change them with evidenceLibraries/assistant:editDraft." },
    { path: "screening/settings:saveToCommunity", description: "Says where a screening's included papers go." },
    { path: "library/collections:renameCollection", description: "Renames a collection." },
  ];
  const found = (keywords: string) => ranked(actions, keywords).map((action) => action.path);

  it("puts an action about a thing before one that only mentions it, in either number", () => {
    const about = ["screening/settings:saveToCommunity", "evidenceLibraries/assistant:draft", "screening/screenings:create"];
    expect(found("community")).toEqual(about);
    expect(found("communities")).toEqual(about);
    expect(found("zotero")).toEqual([]);
  });

  it("puts an action named outright first, whatever else the words fit", () => {
    expect(found("community screening/screenings:create")[0]).toBe("screening/screenings:create");
  });
});
