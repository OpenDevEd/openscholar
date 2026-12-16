import { describe, expect, it } from "vitest";
import {
  nextDomainStep,
  readDomainAnswer,
  readDomainRecords,
} from "./domainGates";

describe("readDomainRecords", () => {
  it("verifies when both records are right", () => {
    expect(
      readDomainRecords({ target: "pointing", caa: "ok", token: "match" }),
    ).toEqual({ state: "verified" });
  });

  it("stops at pointing while the ownership record is missing", () => {
    expect(
      readDomainRecords({ target: "pointing", caa: "ok", token: "missing" }),
    ).toEqual({ state: "pointing" });
  });

  it("names a wrong ownership record", () => {
    expect(
      readDomainRecords({ target: "pointing", caa: "ok", token: "mismatch" }),
    ).toEqual({ state: "failed", failure: "token-mismatch" });
  });

  it("names a missing address record before anything else", () => {
    expect(
      readDomainRecords({ target: "no-records", caa: "blocked", token: "match" }),
    ).toEqual({ state: "failed", failure: "no-records" });
  });

  it("tells a domain that does not exist apart from one with no record", () => {
    expect(
      readDomainRecords({ target: "no-name", caa: "ok", token: "missing" }),
    ).toEqual({ state: "failed", failure: "no-name" });
  });

  it("names an address record that points somewhere else", () => {
    expect(
      readDomainRecords({ target: "wrong-target", caa: "ok", token: "match" }),
    ).toEqual({ state: "failed", failure: "wrong-target" });
  });

  it("refuses a domain whose certificate rules block every authority", () => {
    expect(
      readDomainRecords({ target: "pointing", caa: "blocked", token: "match" }),
    ).toEqual({ state: "failed", failure: "caa-blocked" });
  });
});

describe("readDomainAnswer", () => {
  it("activates when our library answers with its live version", () => {
    expect(
      readDomainAnswer({ address: "ours", liveRevision: true }),
    ).toEqual({ state: "active" });
  });

  it("waits while the deployment has not reached the domain", () => {
    expect(
      readDomainAnswer({ address: "unreachable", liveRevision: false }),
    ).toEqual({ state: "verified" });
  });

  it("waits while the library answers an older version", () => {
    expect(
      readDomainAnswer({ address: "ours", liveRevision: false }),
    ).toEqual({ state: "verified" });
  });

  it("fails when another site answers the domain", () => {
    expect(
      readDomainAnswer({ address: "not-ours", liveRevision: false }),
    ).toEqual({ state: "failed", failure: "host-taken" });
  });
});

describe("nextDomainStep", () => {
  it("reads the records until the domain is verified", () => {
    expect(nextDomainStep({ state: "added" })).toBe("records");
    expect(nextDomainStep({ state: "pointing" })).toBe("records");
    expect(nextDomainStep({ state: "failed" })).toBe("records");
  });

  it("attaches a verified domain that the proxy does not serve yet", () => {
    expect(nextDomainStep({ state: "verified" })).toBe("attach");
  });

  it("asks the domain itself once the proxy change is live", () => {
    expect(nextDomainStep({ state: "verified", attachedAt: 1 })).toBe("answer");
    expect(nextDomainStep({ state: "active", attachedAt: 1 })).toBe("answer");
    expect(nextDomainStep({ state: "failed", attachedAt: 1 })).toBe("answer");
  });

  it("finishes the deployment before asking the domain anything", () => {
    // The proxy holds the host but no deployment has applied it. Asking the
    // domain now would wait for a site that was never redeployed.
    expect(
      nextDomainStep({ state: "verified", attachedAt: 1, deploymentPending: true }),
    ).toBe("deploy");
    // The same after a removal wrote the proxy but crashed before queuing.
    expect(
      nextDomainStep({ state: "active", deploymentPending: true, removing: true }),
    ).toBe("deploy");
  });

  it("does nothing to a domain that is being removed", () => {
    expect(nextDomainStep({ state: "active", attachedAt: 1, removing: true })).toBe(
      "blocked",
    );
    expect(nextDomainStep({ state: "verified", removing: true })).toBe("blocked");
  });

  it("only ever asks an address another proxy serves whether it answers", () => {
    // Its records are that proxy's, and ours must never be handed the name.
    for (const state of ["added", "pointing", "verified", "failed"] as const) {
      expect(nextDomainStep({ state, proxied: true })).toBe("answer");
    }
    expect(nextDomainStep({ state: "active", proxied: true, removing: true })).toBe(
      "blocked",
    );
  });
});
