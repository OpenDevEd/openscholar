// Links of the old "Supplement" kind become supplements, named the same wherever they are converted, once.
import { describe, expect, it } from "vitest";
import { blankDetails } from "../../lib/reports/report";
import { linkId, withSupplements } from "./supplementLinks";

describe("a supplement link saved before supplements", () => {
  it("is a supplement by its address, with the same id in the details and the changes over them, and converted once", () => {
    const details = { ...blankDetails("r.pdf", "2026-11-01"), relations: [{ kind: "data" as const, target: "https://data.example.org/x" }, { kind: "supplement" as const, target: " https://osf.io/abcd " }] };
    const converted = withSupplements(details)!;
    expect(converted.relations).toEqual([{ kind: "data", target: "https://data.example.org/x" }]);
    expect(converted.supplements).toEqual([{ id: linkId("https://osf.io/abcd"), title: "https://osf.io/abcd", description: "", url: "https://osf.io/abcd" }]);
    expect(withSupplements({ ...details, title: "Typed over" })!.supplements![0]!.id).toBe(converted.supplements![0]!.id);
    expect(withSupplements(converted)).toBeNull();
    // The same address twice is one supplement; two addresses whose 32-bit hashes meet are still two.
    const twice = withSupplements({ ...details, relations: [...details.relations, { kind: "supplement", target: "https://osf.io/abcd" }] })!;
    expect(twice.supplements).toHaveLength(1);
    expect(linkId("https://example.org/1vkrztu")).not.toBe(linkId("https://example.org/1714yw4"));
  });
});
