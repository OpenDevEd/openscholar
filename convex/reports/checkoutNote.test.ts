import { describe, expect, it } from "vitest";
import { checkoutNote } from "./checkoutNote";

// Stripe's checkout renders its custom text as Markdown (a link, bold): a report's title must reach it as plain text,
// so an author can't put a link beside the Pay button that another admin of the workspace then sees.
describe("the note on Stripe's checkout", () => {
  const title = "Water [pay here](https://example.com) and [more]( https://example.org) **now** __too__ ~~gone~~ `code`";
  const note = checkoutNote("en-GB", "R100123", title);

  it("carries no Markdown a reader would see as a link or emphasis", () => {
    expect(note).not.toMatch(/\]\s*\(/);
    expect(note).not.toMatch(/\*\*|__|~~|`[^\u2060]/);
  });

  it("still reads as the title was written", () => {
    expect(note.replaceAll("\u2060", "")).toContain(title);
    expect(note).toContain("R100123");
  });
});
