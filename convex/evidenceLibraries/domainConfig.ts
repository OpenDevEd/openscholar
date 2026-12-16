/**
 * Platform settings for custom domains. Read from the environment so the
 * target name is kept outside the domain workflow so infrastructure can move
 * without changing the records owners are shown.
 */

export const CUSTOM_DOMAIN_TARGET_ENV = "EL_CUSTOM_DOMAIN_TARGET";
/** Public load-balancer address used by DNS zones that cannot carry CNAME. */
export const CUSTOM_DOMAIN_APEX_IPV4_ENV = "EL_CUSTOM_DOMAIN_APEX_IPV4";
/** Extra names nobody may claim, beyond the target and the platform domain. */
export const RESERVED_DOMAIN_SUFFIXES_ENV = "EL_RESERVED_DOMAIN_SUFFIXES";

/** The name every custom domain points at. One name for the whole platform. */
export const DEFAULT_CUSTOM_DOMAIN_TARGET = "cname.openscholar.ai";

/** Where the ownership record lives, and what it holds. */
export const VERIFICATION_RECORD_PREFIX = "_openscholar";
export const VERIFICATION_VALUE_PREFIX = "os-verify=";

type Environment = Readonly<Record<string, string | undefined>>;

export function readCustomDomainTarget(env: Environment = process.env): string {
  return (
    env[CUSTOM_DOMAIN_TARGET_ENV]?.trim().toLowerCase().replace(/\.$/u, "") ||
    DEFAULT_CUSTOM_DOMAIN_TARGET
  );
}

export function readCustomDomainApexIpv4(
  env: Environment = process.env,
): string {
  const value = env[CUSTOM_DOMAIN_APEX_IPV4_ENV]?.trim();
  const parts = value?.split(".") ?? [];
  if (
    parts.length !== 4 ||
    parts.some(
      (part) =>
        !/^\d{1,3}$/u.test(part) || Number(part) > 255 || Number(part) < 0,
    )
  ) {
    throw new Error(`${CUSTOM_DOMAIN_APEX_IPV4_ENV} must be an IPv4 address`);
  }
  return value!;
}

/**
 * The platform's own domains. A custom domain may not be one of these or sit
 * beneath one: the CNAME target's registrable domain, and the domain every
 * library's platform address lives on.
 */
export function readReservedDomainSuffixes(
  env: Environment = process.env,
): string[] {
  // Named, never guessed. Taking "the last two labels" of the target would
  // call `co.uk` a domain of ours, and would miss a target whose own domain
  // has more parts. The platform says which names are its own.
  const named = (env[RESERVED_DOMAIN_SUFFIXES_ENV] ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase().replace(/\.$/u, ""))
    .filter(Boolean);
  const platformDomain = env.EVIDENCE_LIBRARY_PLATFORM_DOMAIN?.trim()
    .toLowerCase()
    .replace(/\.$/u, "");
  return [
    readCustomDomainTarget(env),
    ...named,
    ...(platformDomain ? [platformDomain] : []),
  ].filter(Boolean);
}

/** The addresses another proxy serves for a community, each with the secret that proxy sends. */
export const PROXIED_ADDRESSES_ENV = "EL_PROXIED_ADDRESSES";
/** What the other proxy adds to every request it forwards, and our proxy's route for it requires. */
export const PROXIED_SECRET_HEADER = "X-Origin-Secret";
export const PROXIED_HOST_HEADER = "X-Public-Host";

export type ProxiedAddress = { host: string; secret: string };

const PROXIED_SECRET = /^[A-Za-z0-9_-]{32,256}$/u;
const PROXIED_HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;

/**
 * An address somebody else's proxy serves for a community: their DNS and
 * their certificate, with every request forwarded to the community's platform
 * address. Nothing about such a name can be read from its records, and our
 * proxy holds no certificate for it, so it is named here by whoever set the
 * forwarding up, as JSON: `{"library.example.org":"<secret>"}`. A value that
 * does not read names no address, so a slip here never breaks an ordinary
 * domain.
 */
export function readProxiedAddress(
  host: string,
  env: Environment = process.env,
): ProxiedAddress | null {
  const raw = env[PROXIED_ADDRESSES_ENV]?.trim();
  if (!raw) return null;
  let named: unknown;
  try {
    named = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof named !== "object" || named === null || Array.isArray(named)) {
    return null;
  }
  const wanted = host.trim().toLowerCase().replace(/\.$/u, "");
  if (!PROXIED_HOST.test(wanted) || !Object.prototype.hasOwnProperty.call(named, wanted)) return null;
  const secret = (named as Record<string, unknown>)[wanted];
  return typeof secret === "string" && PROXIED_SECRET.test(secret)
    ? { host: wanted, secret }
    : null;
}

/**
 * Whether a claimed host names its library: our proxy serves it there, or
 * another proxy was proven to forward it there. One only claimed, or dropped
 * since, names no library.
 */
export function domainNamesLibrary(
  row: { host: string; attachedAt?: number; activatedAt?: number },
  env: Environment = process.env,
): boolean {
  return (
    row.attachedAt !== undefined ||
    (row.activatedAt !== undefined && readProxiedAddress(row.host, env) !== null)
  );
}

export function verificationRecordName(host: string): string {
  return `${VERIFICATION_RECORD_PREFIX}.${host}`;
}

export function verificationRecordValue(token: string): string {
  return `${VERIFICATION_VALUE_PREFIX}${token}`;
}

export type CustomDomainDnsRecord = {
  type: "A" | "CNAME" | "TXT";
  /** What DNS-provider Name/Host fields expect inside this zone. */
  label: string;
  name: string;
  value: string;
};

function recordLabel(name: string, zone: string): string {
  if (name === zone) return "@";
  const suffix = `.${zone}`;
  return name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
}

/** Exact public DNS instructions for one custom host. */
export function customDomainDnsRecords(input: {
  host: string;
  isApex: boolean;
  verificationHost: string;
  includeVerificationRecord: boolean;
  token: string;
  env?: Environment;
}): CustomDomainDnsRecord[] {
  const records: CustomDomainDnsRecord[] = [
    input.isApex
      ? {
          type: "A",
          label: recordLabel(input.host, input.verificationHost),
          name: input.host,
          value: readCustomDomainApexIpv4(input.env),
        }
      : {
          type: "CNAME",
          label: recordLabel(input.host, input.verificationHost),
          name: input.host,
          value: readCustomDomainTarget(input.env),
        },
  ];
  if (input.includeVerificationRecord) {
    records.push({
      type: "TXT",
      label: VERIFICATION_RECORD_PREFIX,
      name: verificationRecordName(input.verificationHost),
      value: verificationRecordValue(input.token),
    });
  }
  return records;
}
