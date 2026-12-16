import { describe, expect, it } from "vitest";
import {
  domainNamesLibrary,
  PROXIED_ADDRESSES_ENV,
  readProxiedAddress,
} from "./domainConfig";

const HOST = "portal.example.edu";
const SECRET = "s".repeat(40);
const named = (value: unknown) => ({
  [PROXIED_ADDRESSES_ENV]:
    typeof value === "string" ? value : JSON.stringify(value),
});

describe("readProxiedAddress", () => {
  it("names the addresses another proxy serves, with that proxy's secret", () => {
    const env = named({ [HOST]: SECRET });
    expect(readProxiedAddress(HOST, env)).toEqual({
      host: HOST,
      secret: SECRET,
    });
    expect(readProxiedAddress(`${HOST.toUpperCase()}.`, env)).toEqual({
      host: HOST,
      secret: SECRET,
    });
    expect(readProxiedAddress("other.example.edu", env)).toBeNull();
  });

  it("names nothing when the setting is missing or does not read", () => {
    expect(readProxiedAddress(HOST, {})).toBeNull();
    expect(readProxiedAddress(HOST, named("{not json"))).toBeNull();
    expect(readProxiedAddress(HOST, named([HOST]))).toBeNull();
    // A secret short enough to guess would let anyone claim to be the proxy.
    expect(readProxiedAddress(HOST, named({ [HOST]: "short" }))).toBeNull();
    expect(readProxiedAddress(HOST, named({ [HOST]: 42 }))).toBeNull();
    // An object's own built-in names are not addresses.
    expect(readProxiedAddress("constructor", named({}))).toBeNull();
  });
});

describe("domainNamesLibrary", () => {
  const env = named({ [HOST]: SECRET });

  it("counts a host our proxy serves", () => {
    expect(domainNamesLibrary({ host: "a.example.org", attachedAt: 1 }, env)).toBe(true);
    expect(domainNamesLibrary({ host: "a.example.org" }, env)).toBe(false);
  });

  it("counts a proxied host only once it has answered as the library", () => {
    expect(domainNamesLibrary({ host: HOST }, env)).toBe(false);
    expect(domainNamesLibrary({ host: HOST, activatedAt: 1 }, env)).toBe(true);
    // Proven once, but no longer named as proxied: an ordinary unattached row.
    expect(domainNamesLibrary({ host: HOST, activatedAt: 1 }, {})).toBe(false);
  });
});
