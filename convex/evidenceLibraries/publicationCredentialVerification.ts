"use node";

import { buildPublicationConfiguration } from "../../lib/evidence-libraries/configuration/publication";
import { DOCID_OPTIONS_MAX, type CustomCrossref, type PublicationSecrets, type PublicationSettings } from "./publicationValidators";
import { isZenodoLicence } from "../../lib/zenodo-licences";
import { DocidApiClient } from "@opendeved/doi-sync-core";

const timeout = () => AbortSignal.timeout(15_000);
// zenodo.org answers 403 with an HTML page to Node fetch's default `node` User-Agent; its sandbox does not.
export const userAgent = "Openscholar (https://openscholar.ai)";

export async function verifyCrossrefCredentials(
  loginId: string,
  password: string,
  sandbox: boolean,
) {
  const url = new URL(
    "/servlet/login",
    sandbox ? "https://test.crossref.org" : "https://doi.crossref.org",
  );
  const separator = Math.max(
    loginId.lastIndexOf("/"),
    loginId.lastIndexOf(":"),
  );
  url.searchParams.set(
    "usr",
    separator > -1 ? loginId.slice(0, separator) : loginId,
  );
  url.searchParams.set("pwd", password);
  if (separator > -1)
    url.searchParams.set("role", loginId.slice(separator + 1));
  // Crossref's login servlet authenticates the deposit role, unlike its public metadata API.
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": userAgent },
    signal: timeout(),
    redirect: "error",
  });
  const data = await response.json().catch(() => null);
  if (
    !response.ok ||
    data?.authenticated !== true ||
    data?.authorised !== true
  ) {
    console.error("Publishing credential verification rejected", {
      provider: "crossref",
      operation: "login",
      sandbox,
      status: response.status,
      authenticated: data?.authenticated,
      authorised: data?.authorised,
    });
    throw new Error(
      "Crossref could not verify this login and deposit role. Check the credentials and try again.",
    );
  }
}

/**
 * Who Crossref registered a DOI prefix to, in Crossref's own words: what a deposit names as its registrant, so nobody
 * types it. Throws when Crossref has no such prefix, which would otherwise only show when the first deposit fails.
 */
async function crossrefRegistrant(prefix: string) {
  if (!/^10\.\d{4,9}$/.test(prefix)) throw new Error("A DOI prefix looks like 10.12345. Check the prefix and try again.");
  const response = await fetch(`https://api.crossref.org/prefixes/${prefix}`, {
    headers: { Accept: "application/json", "User-Agent": userAgent },
    signal: timeout(),
    redirect: "error",
  });
  if (response.status === 404) throw new Error(`Crossref has no DOI prefix ${prefix}. Check the prefix and try again.`);
  const name = response.ok ? (await response.json().catch(() => null))?.message?.name : null;
  if (typeof name !== "string" || !name.trim()) {
    console.error("Publishing credential verification rejected", { provider: "crossref", operation: "prefix", prefix, status: response.status });
    throw new Error("Crossref could not look up this DOI prefix. Nothing was saved. Try again.");
  }
  return name.trim();
}

/** Checks a Zenodo token can deposit, and answers the Zenodo account it is of, when Zenodo says. */
export async function verifyZenodoCredentials(token: string, sandbox: boolean): Promise<string | undefined> {
  const base = sandbox ? "https://sandbox.zenodo.org" : "https://zenodo.org";
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    "User-Agent": userAgent,
  };
  // An empty private draft verifies deposit:write without uploading or publishing anything.
  const created = await fetch(`${base}/api/deposit/depositions`, {
    method: "POST",
    headers,
    body: "{}",
    signal: timeout(),
    redirect: "error",
  });
  if (created.status !== 201) {
    const contentType = created.headers.get("content-type") ?? "";
    const body = await created.text();
    console.error("Publishing credential verification rejected", {
      provider: "zenodo",
      operation: "create-draft",
      sandbox,
      status: created.status,
      contentType,
      response: body.slice(0, 500),
    });
    if (created.status === 429)
      throw new Error(
        "Zenodo is rate limiting requests. Try again later. Nothing was saved.",
      );
    if (contentType.includes("text/html"))
      throw new Error(
        "Zenodo blocked the verification request. Try again later. Nothing was saved.",
      );
    throw new Error(
      "Zenodo could not create a draft. Check the token has deposit:write permission.",
    );
  }
  const draft = await created.json();
  if (!Number.isSafeInteger(draft.id) || draft.id < 1)
    throw new Error("Zenodo returned an invalid draft response. Try again.");
  const url = `${base}/api/deposit/depositions/${draft.id}`;
  try {
    // Edit requires deposit:actions. A new draft cannot enter the published-record edit
    // state, so authorized requests return 400. No publish request is ever made.
    const action = await fetch(`${url}/actions/edit`, {
      method: "POST",
      headers,
      signal: timeout(),
      redirect: "error",
    });
    const data = await action.json().catch(() => null);
    if (
      !(
        action.status === 201 ||
        (action.status === 400 && data?.status === 400)
      )
    )
      throw new Error(
        "Zenodo could not verify deposit:actions permission. Enable it on the token and try again.",
      );
  } finally {
    const removed = await fetch(url, {
      method: "DELETE",
      headers,
      signal: timeout(),
      redirect: "error",
    });
    if (removed.status !== 204)
      throw new Error(
        `Zenodo could not remove verification draft ${draft.id}. Remove it in Zenodo and try again.`,
      );
  }
  // The draft names the account that made it.
  return draft.owner === undefined || draft.owner === null ? undefined : String(draft.owner);
}

function sandboxValue(name: string) {
  const value = process.env[`EL_${name}`]?.trim();
  if (!value)
    throw new Error(
      "The Openscholar sandbox is not configured for this provider yet.",
    );
  return value;
}

/**
 * The registrar settings and credentials a form asks to save, as they are kept, once Zenodo and Crossref have both
 * accepted them: a community's (./publicationProviderActions.ts) or Openscholar Reports' own
 * (../reports/publicationActions.ts). A sandbox account is the platform's. A custom one keeps the secret it had
 * when none is typed. Throws, saving nothing, when a provider refuses.
 */
/** The own accounts kept so far: as stored, or, from before they were kept apart, the ones in use if they were custom. */
/** DOCiD's API: its demo for the sandbox, or DOCiD itself. */
const docidEndpoint = (sandbox: boolean) => (sandbox ? "https://docid-demo.africapidalliance.org" : "https://docid.africapidalliance.org");
export const docidClient = (sandbox: boolean) =>
  new DocidApiClient({ endpoint: docidEndpoint(sandbox), fetch: (url, init) => fetch(url, { ...init, headers: { ...init.headers, "User-Agent": userAgent }, signal: AbortSignal.timeout(20_000) }) });


/**
 * Signs in to DOCiD and reads the lists its deposits take ids from. The resource types are only the ones the account
 * may use: DOCiD filters them by its category, and an account it hasn't allowed any gets none.
 */
export async function docidLists(email: string, password: string, sandbox: boolean) {
  return readDocidLists((await docidClient(sandbox).signIn({ email, password })).token, sandbox);
}

/** The lists `docidLists` reads, for an account already signed in. */
export async function readDocidLists(token: string, sandbox: boolean) {
  const read = async (list: string, name: string) => {
    const response = await fetch(`${docidEndpoint(sandbox)}/api/v1/publications/get-list-${list}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": userAgent }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`DOCiD answered ${response.status} when asked for its ${list.replaceAll("-", " ")}.`);
    const rows = (await response.json()) as Array<Record<string, unknown>>;
    return rows.flatMap((row) => (typeof row.id === "number" && typeof row[name] === "string" ? [{ id: row.id, name: (row[name] as string).trim() }] : [])).slice(0, DOCID_OPTIONS_MAX);
  };
  const [resourceTypes, publicationTypes, funderTypes] = await Promise.all([read("resource-types", "resource_type"), read("publication-types", "publication_type_name"), read("funder-types", "funder_type_name")]);
  return { resourceTypes, publicationTypes, funderTypes };
}

export type KeptCustom = { crossref?: CustomCrossref; docidEmail?: string; credentials: PublicationSecrets };
const CUSTOM_CROSSREF = ["prefix", "depositorName", "email", "registrant"] as const;

export async function verifiedPublication(
  asked: { settings: PublicationSettings; credentials: PublicationSecrets },
  kept: { settings?: PublicationSettings | null; credentials: PublicationSecrets; custom?: KeptCustom },
  { namespace }: { /** The DOI namespace when none is typed. */ namespace: string },
): Promise<{ settings: PublicationSettings; credentials: PublicationSecrets; custom: KeptCustom; /** The Zenodo account the token is of, where one was verified and Zenodo said. */ zenodoOwner: string | undefined }> {
  const settings = structuredClone(asked.settings);
  for (const key of [
    "prefix",
    "suffixNamespace",
    "depositorName",
    "email",
    "registrant",
  ] as const)
    settings.crossref[key] = settings.crossref[key].trim();
  settings.zenodo.license = settings.zenodo.license.trim().toLowerCase();
  // Zenodo refuses a deposit under any other licence, so one outside its list is refused here, before anything is saved.
  if (settings.zenodo.mode !== "off" && !isZenodoLicence(settings.zenodo.license))
    throw new Error("Zenodo doesn't take this licence. Pick one from the list.");
  settings.crossref.suffixNamespace ||= namespace;
  // The own accounts stay kept through a spell on the sandbox: switching back takes them up again, and anything typed
  // replaces them.
  const stored: KeptCustom = kept.custom ?? {
    ...(kept.settings?.crossref.mode === "custom" && { crossref: Object.fromEntries(CUSTOM_CROSSREF.map((key) => [key, kept.settings!.crossref[key]])) as CustomCrossref }),
    credentials: {
      ...(kept.settings?.zenodo.mode === "custom" && { zenodoToken: kept.credentials.zenodoToken }),
      ...(kept.settings?.crossref.mode === "custom" && { crossrefLoginId: kept.credentials.crossrefLoginId, crossrefPassword: kept.credentials.crossrefPassword }),
    },
  };
  // DOCiD's own account, from before it was kept apart, is the one in use if it was custom.
  const ownDocid = kept.settings?.docid?.mode === "custom" && !stored.docidEmail ? { email: kept.settings.docid.email, password: kept.credentials.docidPassword } : null;
  const before: KeptCustom = ownDocid ? { ...stored, docidEmail: ownDocid.email, credentials: { ...stored.credentials, docidPassword: ownDocid.password } } : stored;
  const custom: KeptCustom = { ...(before.crossref && { crossref: before.crossref }), ...(before.docidEmail && { docidEmail: before.docidEmail }), credentials: { ...before.credentials } };
  const credentials: PublicationSecrets = {};
  if (settings.zenodo.mode === "sandbox")
    credentials.zenodoToken = sandboxValue("ZENODO_SANDBOX_TOKEN");
  if (settings.zenodo.mode === "custom")
    custom.credentials.zenodoToken = credentials.zenodoToken =
      asked.credentials.zenodoToken?.trim() || before.credentials.zenodoToken;
  if (settings.crossref.mode === "sandbox") {
    credentials.crossrefLoginId = sandboxValue("CROSSREF_SANDBOX_LOGIN_ID");
    credentials.crossrefPassword = sandboxValue("CROSSREF_SANDBOX_PASSWORD");
    settings.crossref.prefix = sandboxValue("CROSSREF_SANDBOX_PREFIX");
    settings.crossref.depositorName = sandboxValue(
      "CROSSREF_SANDBOX_DEPOSITOR_NAME",
    );
    settings.crossref.email = sandboxValue("CROSSREF_SANDBOX_EMAIL");
    settings.crossref.registrant = sandboxValue("CROSSREF_SANDBOX_REGISTRANT");
  }
  if (settings.crossref.mode === "custom") {
    for (const key of CUSTOM_CROSSREF) settings.crossref[key] ||= before.crossref?.[key] ?? "";
    if (settings.crossref.prefix) settings.crossref.registrant = await crossrefRegistrant(settings.crossref.prefix);
    custom.crossref = Object.fromEntries(CUSTOM_CROSSREF.map((key) => [key, settings.crossref[key]])) as CustomCrossref;
    custom.credentials.crossrefLoginId = credentials.crossrefLoginId =
      asked.credentials.crossrefLoginId?.trim() || before.credentials.crossrefLoginId;
    custom.credentials.crossrefPassword = credentials.crossrefPassword =
      asked.credentials.crossrefPassword || before.credentials.crossrefPassword;
  }
  if (settings.docid?.mode === "sandbox") {
    settings.docid.email = sandboxValue("DOCID_SANDBOX_EMAIL");
    credentials.docidPassword = sandboxValue("DOCID_SANDBOX_PASSWORD");
  }
  if (settings.docid?.mode === "custom") {
    custom.docidEmail = settings.docid.email = settings.docid.email.trim() || before.docidEmail || "";
    custom.credentials.docidPassword = credentials.docidPassword = asked.credentials.docidPassword || before.credentials.docidPassword;
  }
  // Switching a registrar off forgets its own account too: off is how an admin removes stored credentials.
  if (settings.zenodo.mode === "off") delete custom.credentials.zenodoToken;
  if (!settings.docid || settings.docid.mode === "off") {
    delete custom.credentials.docidPassword;
    delete custom.docidEmail;
  }
  if (settings.crossref.mode === "off") {
    delete custom.credentials.crossrefLoginId;
    delete custom.credentials.crossrefPassword;
    delete custom.crossref;
  }
  buildPublicationConfiguration(settings, credentials);
  // Its own account is checked when it is connected, and each time its token is renewed (zenodo/connectionActions.ts).
  const zenodoOwner =
    settings.zenodo.mode !== "off" && settings.zenodo.mode !== "own"
      ? await verifyZenodoCredentials(credentials.zenodoToken!, settings.zenodo.mode === "sandbox")
      : undefined;
  if (settings.crossref.mode !== "off")
    await verifyCrossrefCredentials(
      credentials.crossrefLoginId!,
      credentials.crossrefPassword!,
      settings.crossref.mode === "sandbox",
    );
  if (settings.docid && settings.docid.mode !== "off") {
    const { email } = settings.docid;
    if (!email || !credentials.docidPassword) throw new Error("Give the email and password of the DOCiD account.");
    // Signing in checks the account; its lists are kept, as each deposit finds its types in them.
    settings.docid.options = await docidLists(email, credentials.docidPassword, settings.docid.mode === "sandbox");
  }
  return { settings, credentials, custom, zenodoOwner };
}

/** What a refused save tells the form: the provider's own words, or that it took too long. */
export function publicationRefusal(error: unknown) {
  if (error instanceof Error && error.name === "TimeoutError")
    return "The provider took too long to respond. Nothing was saved. Try again.";
  return error instanceof Error
    ? error.message
    : "Credentials could not be verified. Nothing was saved.";
}
