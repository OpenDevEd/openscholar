import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createProxiedAddressFetch,
  createProxiedPublicFetch,
  DomainEgressRefused,
  DomainEgressUnavailable,
  readOwnProxyAddresses,
  readSafeDomainAddresses,
} from "./domainEgress";

const TARGET = "cname.openscholar.test";
const TARGET_ADDRESSES = ["188.114.96.6", "188.114.97.6"];
const TARGET_V6 = ["2606:4700::6810:85e5"];
const HOST = "evidence.example.org";

type World = {
  cname?: string;
  a?: string[];
  aaaa?: string[];
  targetV6?: string[];
  /** The host owns its zone, so it can carry no alias. */
  apex?: boolean;
  offline?: boolean;
};

function createFetch(world: World): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL) => {
    if (world.offline) throw new Error("offline");
    const url = new URL(String(input));
    const name = url.searchParams.get("name")!;
    const type = url.searchParams.get("type")!;
    if (name === TARGET) {
      const family = type === "A" ? TARGET_ADDRESSES : (world.targetV6 ?? []);
      return Response.json({
        Status: 0,
        Answer: family.map((data) => ({
          name,
          type: type === "A" ? 1 : 28,
          data,
        })),
      });
    }
    if (type === "SOA") {
      return Response.json({
        Status: 0,
        Answer: world.apex
          ? [{ name, type: 6, data: "ns1.example.org. hostmaster. 1 2 3 4 5" }]
          : [],
      });
    }
    const answer: unknown[] = [];
    if (type === "A") {
      if (world.cname) {
        answer.push({ name, type: 5, data: `${world.cname}.` });
      }
      for (const data of world.a ?? []) answer.push({ name, type: 1, data });
    } else {
      for (const data of world.aaaa ?? []) answer.push({ name, type: 28, data });
    }
    return Response.json(
      answer.length > 0 ? { Status: 0, Answer: answer } : { Status: 0 },
    );
  }) as unknown as typeof fetch;
}

describe("readSafeDomainAddresses", () => {
  beforeEach(() => {
    vi.stubEnv("EL_CUSTOM_DOMAIN_TARGET", TARGET);
    vi.stubEnv("EL_CUSTOM_DOMAIN_APEX_IPV4", "203.0.113.80");
  });

  it("returns the addresses a domain that reaches us answers with", async () => {
    await expect(
      readSafeDomainAddresses({
        host: HOST,
        fetchImpl: createFetch({ cname: TARGET, a: TARGET_ADDRESSES }),
      }),
    ).resolves.toEqual(TARGET_ADDRESSES);
  });

  it("compares each address family against the target's own family", async () => {
    // A flattened apex on a target that answers both families: IPv4 matches
    // the target's IPv4 and IPv6 matches its IPv6, never a mixture.
    await expect(
      readSafeDomainAddresses({
        host: HOST,
        fetchImpl: createFetch({
          a: TARGET_ADDRESSES,
          aaaa: TARGET_V6,
          targetV6: TARGET_V6,
          apex: true,
        }),
      }),
    ).resolves.toEqual([...TARGET_ADDRESSES, ...TARGET_V6]);
  });

  it("accepts the configured load-balancer address for an apex", async () => {
    await expect(
      readSafeDomainAddresses({
        host: HOST,
        fetchImpl: createFetch({ a: ["203.0.113.80"], apex: true }),
      }),
    ).resolves.toEqual(["203.0.113.80"]);
  });

  it("refuses a domain that answers an address inside our own network", async () => {
    await expect(
      readSafeDomainAddresses({
        host: HOST,
        fetchImpl: createFetch({ cname: TARGET, a: ["127.0.0.1"] }),
      }),
    ).rejects.toBeInstanceOf(DomainEgressRefused);
  });

  it("refuses an unrelated address in the second family", async () => {
    // A correct IPv4 record beside an IPv6 record pointing somewhere else
    // must not put that other address on the list we connect to.
    await expect(
      readSafeDomainAddresses({
        host: HOST,
        fetchImpl: createFetch({
          cname: TARGET,
          a: TARGET_ADDRESSES,
          aaaa: ["2001:db8::1"],
          targetV6: TARGET_V6,
        }),
      }),
    ).rejects.toBeInstanceOf(DomainEgressRefused);
  });

  it("refuses a private address hidden in the second address family", async () => {
    await expect(
      readSafeDomainAddresses({
        host: HOST,
        fetchImpl: createFetch({
          cname: TARGET,
          a: TARGET_ADDRESSES,
          // A loopback address written in hexadecimal inside IPv6.
          aaaa: ["::ffff:7f00:1"],
        }),
      }),
    ).rejects.toBeInstanceOf(DomainEgressRefused);
  });

  it("refuses a domain that no longer points at us", async () => {
    await expect(
      readSafeDomainAddresses({
        host: HOST,
        fetchImpl: createFetch({ a: ["203.0.113.9"] }),
      }),
    ).rejects.toBeInstanceOf(DomainEgressRefused);
  });

  it("says nothing about a domain it could not read at all", async () => {
    // A resolver that is down is not an answer about the domain, so it must
    // not read as "that domain is wrong".
    await expect(
      readSafeDomainAddresses({ host: HOST, fetchImpl: createFetch({ offline: true }) }),
    ).rejects.toBeInstanceOf(DomainEgressUnavailable);
  });
});

describe("readOwnProxyAddresses", () => {
  beforeEach(() => {
    vi.stubEnv("EL_CUSTOM_DOMAIN_TARGET", TARGET);
  });

  it("reaches our own proxy even when the customer's domain no longer exists", async () => {
    const fetchImpl = createFetch({ targetV6: TARGET_V6 });
    await expect(readOwnProxyAddresses(fetchImpl)).resolves.toEqual([
      ...TARGET_ADDRESSES,
      ...TARGET_V6,
    ]);
    // Only the platform's own name is asked about.
    const asked = vi
      .mocked(fetchImpl)
      .mock.calls.map(([input]) => new URL(String(input)).searchParams.get("name"));
    expect(new Set(asked)).toEqual(new Set([TARGET]));
  });

  it("says so when the proxy's name cannot be read", async () => {
    await expect(
      readOwnProxyAddresses(createFetch({ offline: true })),
    ).rejects.toBeInstanceOf(DomainEgressUnavailable);
  });
});

describe("an address another proxy serves", () => {
  const address = { host: "portal.example.edu", secret: "s".repeat(40) };
  const platformOrigin = "https://portal-lib.libraries.example.test";

  it("is reached at the platform address, as that proxy reaches it", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const client = createProxiedAddressFetch({
      address,
      platformOrigin,
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        seen.push({ url: String(input), init });
        return new Response(null, {
          status: 307,
          headers: { location: `https://${address.host}/api/admin/sign-in` },
        });
      }) as typeof fetch,
    });

    const response = await client(`https://${address.host}/admin?tab=1`, {
      headers: { accept: "text/html" },
    });

    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe(`${platformOrigin}/admin?tab=1`);
    const headers = new Headers(seen[0]!.init?.headers);
    expect(headers.get("x-origin-secret")).toBe(address.secret);
    expect(headers.get("x-public-host")).toBe(address.host);
    expect(headers.get("accept")).toBe("text/html");
    // The answer is the library's own, never the page a redirect leads to.
    expect(seen[0]!.init?.redirect).toBe("manual");
    expect(response.status).toBe(307);
  });

  it("carries the secret to no other address", async () => {
    const fetchImpl = vi.fn(async () => new Response("ok"));
    const client = createProxiedAddressFetch({
      address,
      platformOrigin,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client("https://elsewhere.example.org/admin")).rejects.toThrow(
      DomainEgressRefused,
    );
    await expect(client(`http://${address.host}/admin`)).rejects.toThrow(
      DomainEgressRefused,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("is asked through the other proxy, whose own errors are no answer", async () => {
    let status = 200;
    const seen: string[] = [];
    const client = createProxiedPublicFetch({
      address,
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        seen.push(String(input));
        expect(new Headers(init?.headers).has("x-origin-secret")).toBe(false);
        return new Response("body", { status });
      }) as typeof fetch,
    });

    expect((await client(`https://${address.host}/api/library-config/health`)).status).toBe(200);
    expect(seen).toEqual([`https://${address.host}/api/library-config/health`]);
    status = 404;
    expect((await client(`https://${address.host}/x`)).status).toBe(404);
    for (status of [429, 502, 503]) {
      await expect(client(`https://${address.host}/x`)).rejects.toThrow(
        DomainEgressUnavailable,
      );
    }
  });
});
