import { createHmac } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";

import { publicLibraryHeaders } from "./library-shield";

afterEach(() => vi.unstubAllEnvs());

// Evidence Community makes the same value in its tests/unit/shield-gate.test.ts: change both together.
test("proves OpenScholar's requests to a community that checks its visitors, once the widget's secret key is set", async () => {
  expect(await publicLibraryHeaders("text/html")).not.toHaveProperty("x-openscholar-server");
  vi.stubEnv("EL_TURNSTILE_SECRET_KEY", "secret-key");
  expect(await publicLibraryHeaders("text/html")).toMatchObject({
    "x-openscholar-server": createHmac("sha256", "secret-key").update("evidence-library-shield-openscholar-v1").digest("base64url"),
  });
});
