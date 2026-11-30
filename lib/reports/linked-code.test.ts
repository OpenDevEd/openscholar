import { describe, expect, it } from "vitest";
import { linkedCode } from "./linked-code";

const url = (path: string) => new URL(path, "https://discover.openscholar.ai");

describe("linkedCode", () => {
  it("keeps the code a Publish link carries, in a person's workspace or an organisation's", () => {
    expect(linkedCode(url("/publish?report=new&code=AFEW26"), undefined)).toEqual({ keep: "AFEW26" });
    expect(linkedCode(url("/o/acme/publish?code=AFEW26"), "OLD")).toEqual({ keep: "AFEW26" });
  });

  it("puts the kept code back in a Publish address without one, keeping the rest of the address", () => {
    expect(linkedCode(url("/publish?report=new"), "AFEW26")).toEqual({ back: url("/publish?report=new&code=AFEW26") });
  });

  it("does nothing when the address already has the kept code, so the redirect never loops", () => {
    expect(linkedCode(url("/publish?code=AFEW26"), "AFEW26")).toBeNull();
  });

  it("leaves other pages and an address with no code and nothing kept alone", () => {
    expect(linkedCode(url("/library?code=AFEW26"), "AFEW26")).toBeNull();
    expect(linkedCode(url("/publish/agreements/x"), "AFEW26")).toBeNull();
    expect(linkedCode(url("/publish"), undefined)).toBeNull();
  });

  it("never keeps a code longer than any we take", () => {
    expect(linkedCode(url(`/publish?code=${"x".repeat(101)}`), undefined)).toBeNull();
  });
});
