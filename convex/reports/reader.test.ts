// A scan too large to be given to the reader whole is refused before anything is sent: its bytes as base64 would pass
// what a string can hold, and the author types the details in instead.
import { describe, expect, it } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { catalogue, SCAN_LIMIT } from "./reader";

describe("a report's PDF read whole", () => {
  it("is never sent when it is a scan past what the reader is given", async () => {
    let asked = 0;
    const model = new MockLanguageModelV3({
      doGenerate: async () => {
        asked++;
        throw new Error("not to be asked");
      },
    });
    await expect(catalogue(new Uint8Array(SCAN_LIMIT + 1), "", "scan.pdf", { model, slug: "test/model" })).rejects.toThrow(/no text/);
    // As the reading asks for it: without the file's bytes, which it never reads past the limit, and with no text.
    await expect(catalogue(null, "", "scan.pdf", { model, slug: "test/model" })).rejects.toThrow(/no text/);
    expect(asked).toBe(0);
  });
});
