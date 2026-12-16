/**
 * The gate every request to a customer's domain goes through.
 *
 * A custom domain's records belong to its owner, who can repoint them at any
 * moment. This module resolves the name, refuses anything that is not a
 * public internet address reached through our own CNAME target, and hands
 * back the exact addresses that passed. The Node half
 * (`domainEgressNode.ts`) then connects only to those addresses, so the name
 * cannot resolve to something else between the check and the request.
 */

import {
  classifyTarget,
  DnsLookupError,
  readsAsApex,
  isPublicInternetAddress,
  lookupHost,
  readAgreedAnswer,
  type DnsAnswer,
  type DnsRecordType,
} from "./dnsClient";
import {
  PROXIED_HOST_HEADER,
  PROXIED_SECRET_HEADER,
  readCustomDomainApexIpv4,
  readCustomDomainTarget,
  type ProxiedAddress,
} from "./domainConfig";

/** The domain answered something we will not connect to. A real answer. */
export class DomainEgressRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainEgressRefused";
  }
}

/** The domain could not be read at all. Not an answer about the domain. */
export class DomainEgressUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainEgressUnavailable";
  }
}

function requireProxiedUrl(resource: RequestInfo | URL, host: string): URL {
  const url = new URL(String(resource));
  if (url.protocol !== "https:" || url.hostname !== host || url.port) {
    throw new DomainEgressRefused("Refusing to fetch another address");
  }
  return url;
}

/**
 * Reaches a community under an address another proxy serves for it, the way
 * that proxy does: at the community's platform address, with the secret and
 * the public name our proxy's route for it trusts. It works whatever the
 * other proxy is doing, as a pinned client does for a domain of ours. Both
 * names are ours, so this is ordinary `fetch`; a redirect comes back as it
 * was sent, as the pinned clients return one.
 */
export function createProxiedAddressFetch(input: {
  address: ProxiedAddress;
  platformOrigin: string;
  fetchImpl?: typeof fetch;
}): typeof fetch {
  const platform = new URL(input.platformOrigin);
  return (async (resource: RequestInfo | URL, init?: RequestInit) => {
    const url = requireProxiedUrl(resource, input.address.host);
    const headers = new Headers(init?.headers);
    headers.set(PROXIED_SECRET_HEADER, input.address.secret);
    headers.set(PROXIED_HOST_HEADER, input.address.host);
    return await (input.fetchImpl ?? fetch)(
      new URL(`${url.pathname}${url.search}`, platform.origin),
      { ...init, headers, redirect: "manual" },
    );
  }) as typeof fetch;
}

/**
 * Asks a proxied address the way a visitor reaches it, through the other
 * proxy: the only proof that proxy still forwards to this community. An error
 * of the other proxy's own says nothing about whose address it is, so it
 * counts as no answer, never as another site's.
 */
export function createProxiedPublicFetch(input: {
  address: ProxiedAddress;
  fetchImpl?: typeof fetch;
}): typeof fetch {
  return (async (resource: RequestInfo | URL, init?: RequestInit) => {
    const url = requireProxiedUrl(resource, input.address.host);
    const response = await (input.fetchImpl ?? fetch)(url, {
      ...init,
      redirect: "manual",
    });
    if (response.status >= 500 || response.status === 429) {
      void response.body?.cancel().catch(() => undefined);
      throw new DomainEgressUnavailable("The proxied address could not answer");
    }
    return response;
  }) as typeof fetch;
}

/** The addresses of one family, as both resolvers agree on them. */
async function readFamily(
  fetchImpl: typeof fetch,
  host: string,
  type: Extract<DnsRecordType, "A" | "AAAA">,
): Promise<{ answers: DnsAnswer[]; addresses: string[] }> {
  const answers = await lookupHost(fetchImpl, host, type);
  const addresses = readAgreedAnswer(answers, (answer) =>
    answer.addresses.slice().sort().join(","),
  )
    .split(",")
    .filter(Boolean);
  return { answers, addresses };
}

/**
 * The addresses of our own proxy: what the CNAME target every custom domain
 * points at resolves to. Only ours, so nothing a customer writes can move it.
 */
export async function readOwnProxyAddresses(
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const target = readCustomDomainTarget();
  let families: string[][];
  try {
    families = await Promise.all([
      readFamily(fetchImpl, target, "A").then((read) => read.addresses),
      readFamily(fetchImpl, target, "AAAA").then((read) => read.addresses),
    ]);
  } catch (error) {
    if (error instanceof DnsLookupError) {
      throw new DomainEgressUnavailable("The platform proxy could not be read");
    }
    throw error;
  }
  const addresses = families.flat().filter(isPublicInternetAddress);
  if (addresses.length === 0) {
    throw new DomainEgressUnavailable("The platform proxy answers no address");
  }
  return addresses;
}

/**
 * The addresses we will connect to for this host, or a refusal.
 *
 * Each address family is compared against the target's own answer for the
 * same family: a flattened apex on a dual-stack target answers IPv4 with the
 * target's IPv4 and IPv6 with its IPv6, never a mixture.
 */
export async function readSafeDomainAddresses(input: {
  host: string;
  fetchImpl?: typeof fetch;
}): Promise<string[]> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const target = readCustomDomainTarget();
  let a: { answers: DnsAnswer[]; addresses: string[] };
  let aaaa: { answers: DnsAnswer[]; addresses: string[] };
  let targetA: string[];
  let targetAaaa: string[];
  let isApex: boolean;
  try {
    const soa = lookupHost(fetchImpl, input.host, "SOA");
    [a, aaaa, targetA, targetAaaa, isApex] = await Promise.all([
      readFamily(fetchImpl, input.host, "A"),
      readFamily(fetchImpl, input.host, "AAAA"),
      readFamily(fetchImpl, target, "A").then((read) => read.addresses),
      readFamily(fetchImpl, target, "AAAA").then((read) => read.addresses),
      soa.then((answers) => readsAsApex(answers, input.host)),
    ]);
  } catch (error) {
    if (error instanceof DnsLookupError) {
      throw new DomainEgressUnavailable("That domain could not be read");
    }
    throw error;
  }

  // Every family that answers at all has to reach us. A correct address
  // record beside an unrelated one in the other family would otherwise put
  // that unrelated address on the list we connect to.
  const families = [
    { answers: a.answers, addresses: a.addresses, targetAddresses: targetA },
    {
      answers: aaaa.answers,
      addresses: aaaa.addresses,
      targetAddresses: targetAaaa,
    },
  ].filter((family) => family.addresses.length > 0);
  if (families.length === 0) {
    throw new DomainEgressRefused("That domain answers no address");
  }
  for (const family of families) {
    const reading = readAgreedAnswer(family.answers, (answer) =>
      classifyTarget(answer, {
        target,
        targetAddresses: family.targetAddresses,
        isApex,
        apexAddresses: isApex ? [readCustomDomainApexIpv4()] : [],
      }),
    );
    if (reading !== "pointing") {
      throw new DomainEgressRefused("That domain no longer points at us");
    }
  }

  const addresses = families.flatMap((family) => family.addresses);
  for (const address of addresses) {
    if (!isPublicInternetAddress(address)) {
      throw new DomainEgressRefused(
        "That domain answers an address that is not on the public internet",
      );
    }
  }
  return addresses;
}
