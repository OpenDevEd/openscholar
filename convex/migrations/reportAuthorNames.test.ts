// Details saved before authors said whether each is an organisation, and their names, keep the reading they had.
import { describe, expect, it } from "vitest";
import { personName, type Author } from "../../lib/reports/report";
import { carriedOver } from "./reportAuthorNames";

const author = (name: string, orcid = ""): Author => ({ name, orcid, openalexId: null, affiliations: [], corresponding: false, roles: [] });

describe("an author saved before names were split", () => {
  it("is cited as it was: organisations by their whole name, people by their last word", () => {
    expect(personName(carriedOver(author("World Health Organization")))).toBeNull();
    expect(personName(carriedOver(author("Ministry of Education")))).toBeNull();
    expect(personName(carriedOver(author("Chikondi Banda")))).toEqual({ given: "Chikondi", family: "Banda" });
    expect(personName(carriedOver(author("Plato")))).toEqual({ given: "", family: "Plato" });
    // An ORCID iD was a person's, whatever words the name had.
    expect(personName(carriedOver(author("John Bank", "0000-0002-1825-0097")))).toEqual({ given: "John", family: "Bank" });
  });

  it("is left as it is once it says either", () => {
    const split = { ...author("Iset Medina Vera"), given: "Iset", family: "Medina Vera" };
    expect(carriedOver(split)).toBe(split);
    const body = { ...author("Open Development and Education"), organisation: true };
    expect(carriedOver(body)).toBe(body);
  });
});
