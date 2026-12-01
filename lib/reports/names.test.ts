// A report author's name as registrars and citations take it: whatever the name's customs, never its last word alone.
import { describe, expect, it } from "vitest";
import { givenOf, personName, printedName, withNames } from "./report";

describe("an author's cited name", () => {
  it("takes the given names as what is left once the family name is out, wherever it stands", () => {
    expect(givenOf("Iset Medina Vera", "Medina Vera")).toBe("Iset");
    expect(givenOf("Cesar Rodrigues van der Laan", "van der Laan")).toBe("Cesar Rodrigues");
    expect(givenOf("CIMANUKA MUHINDO Innocent", "CIMANUKA MUHINDO")).toBe("Innocent");
    expect(givenOf("Roperto S. Deluna, Jr.", "Deluna")).toBe("Roperto S. Jr.");
  });

  it("cites a person by their family name, one known by one name by it, and an organisation by none", () => {
    expect(personName({ name: "Iset Medina Vera", given: "Iset", family: "Medina Vera" })).toEqual({ given: "Iset", family: "Medina Vera" });
    expect(personName({ name: "Hidayat", given: "", family: "Hidayat" })).toEqual({ given: "", family: "Hidayat" });
    expect(personName({ name: "Open Development and Education", organisation: true })).toBeNull();
  });

  it("prints a person's name from the given and family names typed, family first where the report printed it so", () => {
    expect(printedName({ name: "Charles", given: "", family: "" }, "Charles ", "Gachoki")).toBe("Charles Gachoki");
    expect(printedName({ name: "Hidayat", given: "", family: "Hidayat" }, "", "Hidayat")).toBe("Hidayat");
    expect(printedName({ name: "Zhang Wei", given: "Wei", family: "Zhang" }, "Wei", "Zhang-Li")).toBe("Zhang-Li Wei");
    expect(printedName({ name: "张伟", given: "伟", family: "张" }, "小伟", "张")).toBe("张小伟");
  });

  it("saves a person typed in, picked from ORCID or signing an unread PDF as the form shows them: by their last word", () => {
    const typed = { name: "Jane Smith", orcid: "", openalexId: null, affiliations: [], corresponding: true, roles: [] };
    expect(personName(withNames(typed))).toEqual({ given: "Jane", family: "Smith" });
    const split = { ...typed, name: "Iset Medina Vera", given: "Iset", family: "Medina Vera" };
    expect(withNames(split)).toBe(split);
  });
});
