import { describe, expect, it } from "vitest";
import { DEFAULT_IDENTIFIERS, citedOf, clampChoose, keptAccounts, pickProblem, settingsProblem, withAccounts, withNeeded, type Identifiers, type SignedAccounts } from "./identifiers";
import { printedOf, providersOf } from "./report";

const settings = (patch: Partial<Record<"crossref" | "zenodo" | "docid", Identifiers["services"]["crossref"]["mode"]>>, rest: Partial<Identifiers> = {}): Identifiers => ({
  ...DEFAULT_IDENTIFIERS,
  ...rest,
  services: {
    crossref: { mode: patch.crossref ?? "required", price: 0 },
    zenodo: { mode: patch.zenodo ?? "required", price: 0 },
    docid: { mode: patch.docid ?? "off", price: 5 },
  },
});

describe("identifier services", () => {
  it("gives every report both identifiers when both are always used", () => {
    const both = settings({ docid: "required" });
    expect(settingsProblem(both)).toBeNull();
    expect(withNeeded(both, [])).toEqual(["crossref", "zenodo", "docid"]);
    expect(citedOf(both, [])).toBe("crossref");
  });

  it("lets an author pick exactly one of Crossref and DOCiD, printing the DOCiD only when it is minted at signing", () => {
    const either = settings({ crossref: "optional", docid: "optional" }, { choose: { min: 1, max: 1 }, docidAtSigning: true });
    expect(settingsProblem(either)).toBeNull();
    expect(pickProblem(either, ["docid"])).toBeNull();
    expect(citedOf(either, ["docid"])).toBe("docid");
    expect(pickProblem(either, ["crossref", "docid"])).toBe("tooMany");
    expect(pickProblem(either, [])).toBe("tooFew");
    // Without minting at signing, picking only DOCiD would leave the byline nothing to print.
    expect(settingsProblem({ ...either, docidAtSigning: false })).toBe("nothingPrinted");
  });

  it("keeps Zenodo with every Crossref DOI", () => {
    const optional = settings({ crossref: "optional", zenodo: "optional", docid: "required" }, { docidAtSigning: true });
    expect(withNeeded(optional, ["crossref"])).toEqual(["crossref", "zenodo", "docid"]);
  });

  it("refuses a pick rule no author could meet", () => {
    const optional = settings({ crossref: "required", docid: "optional" });
    expect(settingsProblem({ ...optional, choose: { min: 0.5, max: 0.5 } })).toBe("rule");
    expect(settingsProblem({ ...optional, choose: { min: 2, max: 2 } })).toBe("rule");
  });

  it("keeps the pick rule possible as a service moves from the author's pick to always", () => {
    const either = settings({ crossref: "optional", docid: "optional" }, { choose: { min: 1, max: 1 }, docidAtSigning: true });
    const moved = clampChoose({ ...either, services: { ...either.services, crossref: { mode: "required", price: 0 } } }, either);
    expect(moved.choose).toEqual({ min: 1, max: 1 });
    const any = settings({ crossref: "required", docid: "optional" });
    expect(clampChoose({ ...any, services: { ...any.services, docid: { mode: "required", price: 5 } } }, any).choose).toEqual({ min: 0, max: 0 });
  });

  it("switches off a service whose account is off, or DOCiD's until it may file reports", () => {
    const docid = (resourceTypes: Array<{ id: number; name: string }>) => withAccounts(settings({ docid: "required" }), { crossref: { mode: "custom" }, zenodo: { mode: "custom" }, docid: { mode: "custom", options: { resourceTypes } } }).services.docid.mode;
    expect(docid([{ id: 18, name: "PhD Thesis" }])).toBe("off");
    expect(docid([{ id: 21, name: "Manuscripts" }])).toBe("required");
    const off = withAccounts(settings({ docid: "required" }), { crossref: { mode: "custom" }, zenodo: { mode: "custom" } });
    expect(off.services.docid.mode).toBe("off");
  });

  it("registers DOCiD last, so its deposit carries the DOI already registered", () => {
    expect(providersOf({ crossref: true, zenodo: true, policy: "reuse-crossref", docid: true })).toEqual(["crossref", "zenodo", "docid"]);
    expect(providersOf({ crossref: false, zenodo: false, policy: "mint-zenodo", docid: true })).toEqual(["docid"]);
  });

  it("prints a report's DOCiD where it cites it, and nothing until DOCiD has minted it", () => {
    const route = { crossref: false, zenodo: false, policy: "mint-zenodo" as const, docid: true, cited: "docid" as const };
    expect(printedOf({ doi: "", registration: route })).toBeNull();
    expect(printedOf({ doi: "", registration: route, registrations: { docid: { state: "none", handle: "20.500.14351/abc123" } } })?.url).toBe("https://hdl.handle.net/20.500.14351/abc123");
    expect(printedOf({ doi: "10.53832/x", registration: { ...route, crossref: true, cited: "crossref" } })?.url).toBe("https://doi.org/10.53832/x");
  });
});

describe("the registrar accounts reports signed earlier keep, once others are saved", () => {
  const accounts = (crossref: { mode: "off" | "sandbox" | "custom"; prefix: string }, zenodo: "off" | "sandbox" | "custom", secrets: SignedAccounts["credentials"]): SignedAccounts => ({
    publication: { crossref: { ...crossref, suffixNamespace: "", depositorName: "d", email: "d@test.local", registrant: "r" }, zenodo: { mode: zenodo, license: "cc-by-4.0", defaultIdentifierPolicy: "reuse-crossref" } },
    credentials: secrets,
  });
  const was = accounts({ mode: "custom", prefix: "10.53832" }, "custom", { crossrefLoginId: "ode", crossrefPassword: "old", zenodoToken: "old token" });

  it("take a password or a token made again for the same accounts", () => {
    const now = accounts({ mode: "custom", prefix: "10.53832" }, "custom", { crossrefLoginId: "ode", crossrefPassword: "new", zenodoToken: "new token" });
    expect(keptAccounts(was, now)).toEqual(now);
  });

  it("stay with a registrar that was switched off, so a withdrawal still reaches it", () => {
    const kept = keptAccounts(was, accounts({ mode: "off", prefix: "" }, "custom", { zenodoToken: "new token" }));
    expect(kept?.publication.crossref).toMatchObject({ mode: "custom", prefix: "10.53832" });
    expect(kept?.credentials).toEqual({ crossrefLoginId: "ode", crossrefPassword: "old", zenodoToken: "new token" });
  });

  it("are not another Zenodo account's, told by the account each token is of", () => {
    const token = (zenodoToken: string, zenodoOwner?: string) => ({ ...accounts({ mode: "custom", prefix: "10.53832" }, "custom", { zenodoToken }), zenodoOwner });
    expect(keptAccounts(token("old", "57512"), token("another person's", "90210"))).toBeNull();
    expect(keptAccounts(token("old", "57512"), token("made again", "57512"))?.credentials.zenodoToken).toBe("made again");
    // Accounts saved before Zenodo's was kept count as the same.
    expect(keptAccounts(token("old"), token("new", "57512"))).toMatchObject({ zenodoOwner: "57512", credentials: { zenodoToken: "new" } });
  });

  it("are not another prefix's account, nor the other Crossref system's: a DOI stays with the account it was reserved with", () => {
    expect(keptAccounts(was, accounts({ mode: "custom", prefix: "10.99999" }, "custom", {}))).toBeNull();
    expect(keptAccounts(was, accounts({ mode: "sandbox", prefix: "10.53832" }, "custom", {}))).toBeNull();
  });
});
