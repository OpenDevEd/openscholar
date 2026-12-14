"use node";

// Registers a live report with Crossref and Zenodo, through the package new-el's publication worker deposits a
// community's records with (@opendeved/doi-sync-core), so both make the same deposits. A report goes to its
// registrars in the order its route fixed when its DOI was reserved, and each answer is kept as it comes
// (./registration.ts). Every attempt is logged with what the registrar said, since it is the only record of a refusal.
import { fileBlob, fileBytes } from "../files/read";
import { archiveSupplements, docidSupplements } from "./supplementArchive";
import { verifyPublication } from "./zenodoVerification";
import type { ZenodoHost, ZenodoVerification } from "./validators";
import { v } from "convex/values";
import { CrossrefApiClient, DOCID_MAX_FILE_BYTES, ProviderHttpError, ZenodoApiClient, ZenodoPublishedLookupError, buildDocidDeposit, buildDocidFile, mapCrossrefRecord, type CrossrefDiagnosticResult } from "@opendeved/doi-sync-core";
import { internal } from "../_generated/api";
import { zenodoAccessToken } from "../zenodo/connectionActions";
import { internalAction } from "../_generated/server";
import type { PublicationSecrets } from "../evidenceLibraries/publicationValidators";
import { docidClient, readDocidLists, userAgent } from "../evidenceLibraries/publicationCredentialVerification";
import { decrypt } from "../lib/crypto";
import { requireAppUrl } from "../lib/env";
import { openAlexFetch } from "../../lib/openalex/fetch";
import { openAlexUrl } from "../../lib/openalex/request-url";
import { crossrefLanding, type Metadata } from "../../lib/reports/report";
import { openAlexKey, registrationRecord, rorKey, zenodoRecord, type RegistryIds } from "../../lib/reports/registration-record";
import { rorFacts } from "../../lib/people/identifiers";
import { withdrawalNote } from "../../lib/reports/settings";

/**
 * The key DOCiD knows a report's mint by: its key on this Openscholar, whose address names it, since shared dev and
 * production number their reports alike and may share a DOCiD account. DOCiD answers a repeated key with the Handle
 * it already minted.
 */
const mintKey = (key: string) => `openscholar:${new URL(requireAppUrl()).host}:${key.toLowerCase()}`;

/** OpenAlex couldn't say who a report's funders and institutions are in the Funder Registry and ROR: worth trying again, like a registrar that couldn't be reached. */
class IdsUnread extends Error {}

/** A registrar that couldn't be reached, or answered that it is busy: worth trying again. Anything else is a refusal. */
const unreached = (error: unknown) =>
  error instanceof IdsUnread || (error instanceof ProviderHttpError ? error.retryable : error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError"));

/** Crossref's own words for a refused deposit, or its counts when it gave none. */
const said = (diagnostic: CrossrefDiagnosticResult) =>
  diagnostic.failures?.join(" ") || `${diagnostic.failureCount} of ${diagnostic.recordCount} records failed (${diagnostic.batchStatus ?? diagnostic.status}).`;

/**
 * What OpenAlex knows of a report's funders and institutions: each funder's Funder Registry DOI and ROR, and each
 * institution's ROR. One request each, as a report holds at most 50 funders and its authors' institutions are few.
 */
async function registryIds(m: Metadata): Promise<RegistryIds> {
  const ask = async (entity: "funders" | "institutions", ids: string[]) => {
    if (!ids.length) return [];
    const results: Array<{ id: string; ids?: { doi?: string | null; ror?: string | null } }> = [];
    for (let at = 0; at < ids.length; at += 50) {
      const response = await openAlexFetch(openAlexUrl(entity, { filter: `openalex:${ids.slice(at, at + 50).join("|")}`, select: "id,ids", "per-page": "50" }), { timeoutMs: 12_000 });
      if (!response.ok) throw new IdsUnread(`OpenAlex answered ${response.status} when asked for the report's ${entity}.`);
      results.push(...((await response.json()) as { results: typeof results }).results);
    }
    return results;
  };
  const unique = (ids: Array<string | null>) => [...new Set(ids.flatMap((id) => (id ? [openAlexKey(id)] : [])))];
  const [funders, institutions] = await Promise.all([
    ask("funders", unique(m.funding.map((f) => f.funder.id))),
    ask("institutions", unique(m.authors.flatMap((author) => author.affiliations.map((affiliation) => affiliation.id)))),
  ]);
  // A funder only ROR knows: its Funder Registry ID, which ROR lists as "fundref" where Crossref has the funder.
  const onRor = [...new Set(m.funding.flatMap((f) => (!f.funder.id && f.funder.ror ? (rorKey(f.funder.ror) ?? []) : [])))];
  const rorFunders = Object.fromEntries((await Promise.all(onRor.map(async (ror) => [ror, await rorFacts(ror).then((facts) => facts.fundref).catch((error: unknown) => { throw new IdsUnread(`ROR couldn't say whether funder ${ror} is in the Funder Registry: ${String(error).slice(0, 200)}`); })] as const))).flatMap(([ror, fundref]) => (fundref ? [[ror, `10.13039/${fundref}`]] : [])));
  return {
    rorFunders,
    funders: Object.fromEntries(funders.map((funder) => [openAlexKey(funder.id), { ...(funder.ids?.doi && { doi: funder.ids.doi }), ...(funder.ids?.ror && { ror: funder.ids.ror }) }])),
    institutions: Object.fromEntries(institutions.flatMap((institution) => (institution.ids?.ror ? [[openAlexKey(institution.id), institution.ids.ror]] : []))),
  };
}

export const register = internalAction({
  args: { reportId: v.id("reports"), rev: v.number() },
  returns: v.null(),
  handler: async (ctx, { reportId, rev }) => {
    const job = await ctx.runMutation(internal.reports.registration.begin, { reportId, rev });
    if (!job) return null;
    let secrets: PublicationSecrets = {};
    // What a registrar said, for the log and for a reviewer, with nothing of the accounts in it: a registrar's
    // answer can repeat what it was sent.
    const words = (error: unknown) => {
      const said = error instanceof ProviderHttpError ? `${error.provider} answered ${error.status}: ${error.body.slice(0, 300)}` : String(error);
      return Object.values(secrets).reduce((text, secret) => (secret ? text.replaceAll(secret, "[hidden]") : text), said).slice(0, 500);
    };
    const settle = (provider: "crossref" | "zenodo" | "docid", answer: { verification?: ZenodoVerification; outcome: "done" | "refused" | "unreached"; error?: string; zenodoRecordId?: string; zenodoHost?: ZenodoHost; zenodoDoi?: string; zenodoPublishedAt?: number }) =>
      ctx.runMutation(internal.reports.registration.settle, { reportId, rev, provider, ...answer });
    // The DOI Zenodo gave the report, as it stands after Zenodo's step in this run: DOCiD's deposit carries it.
    let zenodoDoi = job.zenodoDoi;
    // The DOI of the Zenodo record of its uploaded supplements, which its records point at once there is one (#1697),
    // and the one Crossref's record cites: a record made after Crossref was sent the report sends it to Crossref again.
    let supplementsDoi = job.supplementArchive?.conceptDoi ?? job.supplementArchive?.doi;
    let crossrefCites = job.supplementsCited;
    let ids: RegistryIds | undefined;
    try {
      // A report Zenodo already holds is changed there first: a restriction on its file never waits on Crossref.
      for (const provider of job.zenodoRecordId ? [...job.waiting].sort((a, b) => (a === "zenodo" ? -1 : b === "zenodo" ? 1 : 0)) : job.waiting) {
        let verification = provider === "zenodo" ? job.zenodoVerification : undefined;
        let publishing: Pick<ZenodoVerification, "part" | "host"> | undefined;
        try {
          // Inside the attempt, so settings that can't be read are a refusal a reviewer sees, never a report left queued.
          const key = process.env.ENCRYPTION_KEY;
          secrets = job.encryptedCredentials && key ? JSON.parse(decrypt(job.encryptedCredentials, key)) : {};
          const { crossref, zenodo } = job.publication;
          ids ??= await registryIds(job.metadata);
          const recordNow = () => registrationRecord({ ...job, pages: job.pdf?.pages, hasPdf: job.pdf !== null, fileAccess: job.fileAccess, supplementsDoi }, job.metadata, job.series, requireAppUrl(), ids);
          let record = recordNow();
          if (provider === "crossref") {
            if (crossref.mode === "off" || !secrets.crossrefLoginId || !secrets.crossrefPassword) throw new Error("Crossref isn't connected in the publishing settings.");
            // Its DOI leads where its details say: its page, its page with the banner, or its official page. Zenodo keeps the page here.
            const mapped = mapCrossrefRecord({ ...record, landingUrl: crossrefLanding(record.landingUrl, job.metadata) }, job.doi);
            if (!mapped.ok) throw new Error(`Crossref can't take this record: ${mapped.issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ")}`);
            const environment = crossref.mode === "sandbox" ? ("test" as const) : ("production" as const);
            const [loginId, password] = [secrets.crossrefLoginId, secrets.crossrefPassword];
            const client = new CrossrefApiClient();
            // A deposit Crossref already took is only looked for, never sent twice.
            const seen = async () => (await client.verifyPublication({ environment, emailAddress: crossref.email, record: mapped.record })).status === "matched";
            const deposit = (relation?: "delete-all") => {
              const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
              const name = `openscholar-reports-${job.key}-${stamp}${relation ? "-clear" : ""}`;
              return {
                environment,
                loginId,
                password,
                depositorName: crossref.depositorName,
                emailAddress: crossref.email,
                registrant: crossref.registrant,
                batchId: name,
                // Crossref keeps the deposit with the latest timestamp, so a correction replaces what it held.
                timestamp: stamp,
                filename: `${name}.xml`,
                record: mapped.record,
                ...(relation && { relation }),
              };
            };
            let registered = false;
            let taken = job.depositSent;
            // Sent by this action, so with the record as it now stands: one sent by an earlier try may predate the supplements' DOI.
            let sentNow = false;
            if (!taken && mapped.record.relations?.length) {
              // Crossref can't replace a record's links by a redeposit: the ones it holds go first, in a deposit of their own.
              // Asked once, since a corrected record never matches the one Crossref holds until it is sent.
              const held = await new CrossrefApiClient({ poll: { maxAttempts: 1, delayMs: 0 } }).verifyPublication({ environment, emailAddress: crossref.email, record: mapped.record });
              if (held.record?.relations?.length) {
                const cleared = await client.submitPublication(deposit("delete-all"));
                console.info(JSON.stringify({ event: "report-crossref-clear", reportId, key: job.key, held: held.record.relations.length, status: cleared.status }));
                if (cleared.status === "failed") throw new Error(`Crossref refused clearing the report's earlier links: ${said(cleared.diagnostic)}`);
                // Until Crossref shows them gone, the links to send wait: the next try looks again.
                if (cleared.status !== "succeeded") {
                  if (!(await settle(provider, { outcome: "unreached", error: "Crossref is clearing the report's earlier links before the new ones go in." }))) return null;
                  continue;
                }
              }
            }
            if (!taken) {
              const outcome = await client.submitPublication({
                ...deposit(),
                // Kept the moment Crossref has the file, so nothing that fails after this sends it again.
                onSubmitted: async () => void (await ctx.runMutation(internal.reports.registration.noted, { reportId, rev, depositSent: true })),
              });
              console.info(JSON.stringify({ event: "report-crossref-deposit", reportId, key: job.key, status: outcome.status, diagnostic: "diagnostic" in outcome ? outcome.diagnostic : null }));
              if (outcome.status === "failed") throw new Error(`Crossref refused the deposit: ${said(outcome.diagnostic)}`);
              registered = outcome.status === "succeeded";
              taken = true;
              sentNow = true;
            }
            // Its sandbox stops at "taken", and production may not show the record at once: it is looked for, now and on later tries.
            registered ||= await seen();
            console.info(JSON.stringify({ event: "report-crossref-verify", reportId, key: job.key, registered }));
            if (sentNow && supplementsDoi && crossrefCites !== supplementsDoi) {
              crossrefCites = supplementsDoi;
              await ctx.runMutation(internal.reports.registration.supplementsNoted, { reportId, crossrefCites });
            }
            if (!(await settle(provider, registered ? { outcome: "done" } : { outcome: "unreached", error: "Crossref took the deposit and doesn't show the record yet." }))) return null;
          } else if (provider === "zenodo") {
            // In its author's own Zenodo account (#1237), under their name: always zenodo.org, as sandbox.zenodo.org has
            // accounts of its own. A connection Zenodo no longer accepts refuses the report, which waits for them.
            const own = job.archiveOwnerId !== undefined;
            if (!own && (zenodo.mode === "off" || !secrets.zenodoToken)) throw new Error("Zenodo isn't connected in the publishing settings.");
            const token = own ? (await zenodoAccessToken(ctx, job.archiveOwnerId!)).accessToken : secrets.zenodoToken!;
            const endpoint = own || zenodo.mode !== "sandbox" ? "https://zenodo.org" : "https://sandbox.zenodo.org";
            // The copy carries the report's Crossref DOI: one from Crossref's test system (shared dev) is never published as
            // a real record in someone's own account. It leaves a draft there, which they may discard.
            const draftOnly = own && crossref.mode !== "custom";
            const host = new URL(endpoint).host as ZenodoHost;
            if (verification && (draftOnly || verification.host !== host)) throw new Error("The Zenodo account changed before verification.");
            const client = new ZenodoApiClient({
              endpoint,
              // zenodo.org answers 403 to an unknown User-Agent, so every call says who is asking.
              fetch: (url, init) => fetch(url, { ...init, headers: { ...init.headers, "User-Agent": userAgent } }),
            });
            // Its supplements' record first, so the report's own record points at it from the start (a draft-only copy has none).
            if (!draftOnly && verification?.part !== "report") {
              publishing = { part: "supplements", host };
              const archived = await archiveSupplements(ctx, { reportId, key: job.key, client, token, host, record, metadata: job.metadata, held: job.supplementArchive, verifyId: verification?.recordId });
              verification = undefined;
              if (archived && archived !== supplementsDoi) {
                supplementsDoi = archived;
                record = recordNow();
              }
            }
            // Reusing the Crossref DOI, Zenodo archives the file under it; otherwise it gives the copy a DOI of its own.
            const doiPolicy = own || (job.registration.crossref && job.registration.policy === "reuse-crossref") ? ("external-crossref" as const) : ("dual" as const);
            const { landingUrl, doi, ...metadata } = zenodoRecord(record, job.metadata);
            const shared = { token, doiPolicy, metadata: { ...metadata, ...(doiPolicy === "external-crossref" && { doi }) }, resourceUrl: landingUrl };
            if (draftOnly) {
              const blob = job.pdf && (await fileBlob(ctx, job.pdf.file));
              if (!blob) throw new Error("The report's PDF is missing, so there is nothing to archive.");
              // The draft already there takes the report as it now stands (its file and details), one gone is made again,
              // and a new draft's id is kept the moment Zenodo gives it, so a try that fails after never makes another.
              const draft = await client.prepareCreateRecord({
                ...shared,
                ...(job.zenodoDraftId && { draftDepositionId: job.zenodoDraftId }),
                files: [{ key: job.key, filename: `${job.key}.pdf`, contentType: "application/pdf", bytes: new Uint8Array(await blob.arrayBuffer()) }],
                onPreparedDraft: async ({ depositionId }) => {
                  await ctx.runMutation(internal.reports.registration.noted, { reportId, rev, zenodoDraftId: depositionId });
                },
              });
              console.info(JSON.stringify({ event: "report-zenodo-own-draft", reportId, key: job.key, draft: draft.depositionId }));
              if (job.filePending?.zenodo) await ctx.runMutation(internal.reports.registration.noted, { reportId, rev, fileSent: { to: "zenodo", at: job.filePending.at } });
              if (!(await settle(provider, { outcome: "done" }))) return null;
              continue;
            }
            // A record published by a try whose answer never arrived is found under the report's DOI, not made again.
            publishing = { part: "report", host };
            // A lost POST response can leave a submitted deposition behind, even without a Crossref DOI.
            const recovered = !verification && !job.zenodoRecordId && job.zenodoDraftId
              ? await client.readPublishedRecord({ token, recordId: job.zenodoDraftId })
              : null;
            if (recovered && job.zenodoDraftRev === rev) verification = { ...publishing, recordId: recovered.latestRecordId };
            const found = verification?.recordId ?? job.zenodoRecordId ?? recovered?.latestRecordId ?? (doiPolicy === "external-crossref" ? await client.findRecordByDoi({ token, doi }).then((looked) => (looked.status === "found" ? looked.record.identifiers.latestRecordId : undefined)) : undefined);
            // A PDF that replaced the report's is sent in place of the one Zenodo holds, under the same DOI: Zenodo lets
            // a record's files change for 30 days after it published it, which is when the page offers a new PDF.
            // Its file first, kept the moment Zenodo has it so a later try never sends it again; then its details,
            // which a file update leaves as they were.
            if (!verification && found && job.filePending?.zenodo) {
              const replacing = job.pdf && (await fileBytes(ctx, job.pdf.file));
              if (!replacing) throw new Error("The report's new PDF is missing, so Zenodo can't be sent it.");
              const replaced = await client.updateRecordFiles({ ...shared, latestRecordId: found, files: [{ key: job.key, filename: `${job.key}.pdf`, contentType: "application/pdf", bytes: replacing }] });
              await ctx.runMutation(internal.reports.registration.noted, { reportId, rev, fileSent: { to: "zenodo", at: job.filePending.at } });
              console.info(JSON.stringify({ event: "report-zenodo-file-replaced", reportId, key: job.key, record: replaced.latestRecordId, bytes: replacing.length }));
            }
            let identifiers;
            if (verification) {
              identifiers = await verifyPublication(client, verification.recordId, shared);
            } else if (found) {
              identifiers = await client.updateRecordMetadata({ ...shared, latestRecordId: found });
            } else {
              const blob = job.pdf && (await fileBlob(ctx, job.pdf.file));
              if (!blob) throw new Error("The report's PDF is missing, so there is nothing to archive.");
              identifiers = await client.createRecord({
                ...shared,
                ...(job.zenodoDraftId && { draftDepositionId: job.zenodoDraftId }),
                files: [{ key: job.key, filename: `${job.key}.pdf`, contentType: "application/pdf", bytes: new Uint8Array(await blob.arrayBuffer()) }],
                // Kept the moment Zenodo has a draft, so a later failure carries on from it and never makes another.
                onPreparedDraft: async (draft) => void (await ctx.runMutation(internal.reports.registration.noted, { reportId, rev, zenodoDraftId: draft.depositionId })),
              });
            }
            console.info(JSON.stringify({ event: "report-zenodo-archive", reportId, key: job.key, record: identifiers.latestRecordId, doi: identifiers.versionDoi ?? null }));
            // Made with it: a record Zenodo had no copy of takes the new PDF from the start.
            if ((!found || verification) && job.filePending?.zenodo) await ctx.runMutation(internal.reports.registration.noted, { reportId, rev, fileSent: { to: "zenodo", at: job.filePending.at } });
            if (!verification) {
              // Who may get the file, as Zenodo now shows it: a write it answered without taking is tried again, never
              // counted done while a file meant to be private is still public there.
              const wanted = record.fileAccess ? "restricted" : "public";
              const shown = await fetch(`${endpoint}/api/records/${identifiers.latestRecordId}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.inveniordm.v1+json", "User-Agent": userAgent } })
                .then(async (answer) => (answer.ok ? ((await answer.json()) as { access?: { files?: string } }).access?.files : undefined))
                .catch(() => undefined);
              if (shown !== wanted) {
                console.error(JSON.stringify({ event: "report-zenodo-access-mismatch", reportId, key: job.key, record: identifiers.latestRecordId, wanted, shown: shown ?? null }));
                await settle(provider, { outcome: "unreached", zenodoRecordId: identifiers.latestRecordId, zenodoHost: host, ...(shown === undefined && { verification: { part: "report", recordId: identifiers.latestRecordId, host } }), error: `Zenodo shows the file as ${shown ?? "unknown"}, not ${wanted}.` });
                return null;
              }
            }
            zenodoDoi = identifiers.versionDoi ?? zenodoDoi;
            if (!(await settle(provider, { outcome: "done", zenodoRecordId: identifiers.latestRecordId, zenodoHost: host, zenodoPublishedAt: identifiers.publishedAt.getTime(), ...(identifiers.versionDoi && { zenodoDoi: identifiers.versionDoi }) }))) return null;
          } else {
            // DOCiD (plans/identifier-services): the Africa PID Alliance's Handle. Minted, then deposited under it with
            // the DOI the report registered, each kept the moment DOCiD gives it, so a later try carries on and never
            // makes a second. A withdrawn report's record shows a retired page; a reinstated one is restored.
            const docid = job.publication.docid;
            if (!docid || docid.mode === "off" || !secrets.docidPassword || !docid.options) throw new Error("DOCiD isn't connected in the publishing settings.");
            const sandbox = docid.mode === "sandbox";
            // A Handle stays with the DOCiD that minted it: its record is never looked for, changed or retired on the other.
            if (job.docid?.handle && job.docid.sandbox !== undefined && job.docid.sandbox !== sandbox)
              throw new Error(job.docid.sandbox ? "This report's DOCiD was minted on DOCiD's demo, and DOCiD is now set to an account on DOCiD itself." : "This report's DOCiD was minted on DOCiD itself, and DOCiD is now set to its sandbox.");
            const client = docidClient(sandbox);
            const { token, userId } = await client.signIn({ email: docid.email, password: secrets.docidPassword });
            const note = (kept: { docidHandle?: string; docidSandbox?: boolean; docidPublicationId?: number; docidRetired?: boolean; docidDepositTried?: boolean; docidFileHandle?: string }) => ctx.runMutation(internal.reports.registration.noted, { reportId, rev, ...kept });
            const held = { ...(job.docid ?? { state: "queued" as const }) };
            // A deposit sent before whose answer never came is found in the account's records first: it may need
            // retiring, and it is never sent twice.
            if (held.handle && held.publicationId === undefined && held.depositTried) {
              const found = await client.findDeposit({ token, userId, docid: held.handle });
              if (found !== null) {
                await note({ docidPublicationId: found });
                held.publicationId = found;
                console.info(JSON.stringify({ event: "report-docid-deposit-found", reportId, key: job.key, handle: held.handle, record: found }));
              }
            }
            const doi = job.registration.crossref ? job.doi : zenodoDoi;
            if (job.withdrawnAt !== undefined) {
              // Its Handle can't be deleted: its record is retired, and a Handle never deposited has no record to retire.
              if (held.publicationId !== undefined && !held.retired) {
                await client.withdraw({ token, publicationId: held.publicationId, reason: withdrawalNote(job.series) });
                await note({ docidRetired: true });
              }
              console.info(JSON.stringify({ event: "report-docid-retire", reportId, key: job.key, handle: held.handle ?? null, record: held.publicationId ?? null }));
              if (!(await settle(provider, { outcome: "done" }))) return null;
              continue;
            }
            // DOCiD answers a repeated key with the Handle it already minted, so a try that lost its answer mints none.
            let handle = held.handle;
            if (!handle) {
              handle = await client.mint({ token, title: record.title, description: record.abstract ?? record.title, idempotencyKey: mintKey(job.key) });
              await note({ docidHandle: handle, docidSandbox: sandbox });
            }
            // The record Crossref and Zenodo are sent, of the kind its author chose, as Zenodo files it, with its date
            // as the author gave it: DOCiD takes a year or a month alone, where Zenodo needs a whole date.
            const { doi: _, ...sent } = zenodoRecord(record, job.metadata);
            const docidRecord = { ...sent, publicationDate: record.publicationDate, ...(doi && { doi }) };
            // Read now, so a type DOCiD added since the settings were saved is used.
            const lists = () => readDocidLists(token, sandbox);
            // Its file only when anyone may get it: DOCiD shows what it holds to everyone.
            const pdfFile = async (blob: Blob) => ({ filename: `${job.key}.pdf`, contentType: "application/pdf", bytes: new Uint8Array(await blob.arrayBuffer()) });
            if (held.publicationId === undefined) {
              await note({ docidDepositTried: true });
              const openFile = !record.fileAccess && job.pdf ? await fileBlob(ctx, job.pdf.file) : null;
              const poster = job.cover ? await fileBlob(ctx, job.cover) : null;
              // DOCiD keeps each organisation's type, as ROR gives it; one ROR can't say goes without.
              const rors = [...new Set(record.creators.flatMap((creator) => (creator.type === "personal" ? (creator.affiliations?.flatMap((affiliation) => affiliation.ror ?? []) ?? []) : [])))];
              const organizationTypes = Object.fromEntries((await Promise.all(rors.map(async (ror) => [ror, (await rorFacts(ror).catch(() => null))?.type] as const))).flatMap(([ror, type]) => (type ? [[ror, type]] : [])));
              const deposited = await client.deposit({
                token,
                deposit: buildDocidDeposit(docidRecord, {
                  docid: handle,
                  lists: await lists(),
                  organizationTypes,
                  ...(openFile && { file: await pdfFile(openFile) }),
                  ...(poster && { poster: { filename: `${job.key}-cover.png`, contentType: poster.type || "image/png", bytes: new Uint8Array(await poster.arrayBuffer()) } }),
                }),
              });
              // A file the deposit carried is under the record's own Handle.
              await note({ docidPublicationId: deposited.publicationId, ...(openFile && { docidFileHandle: handle }) });
              held.publicationId = deposited.publicationId;
              if (openFile) held.fileHandle = handle;
              console.info(JSON.stringify({ event: "report-docid-deposit", reportId, key: job.key, handle, record: deposited.publicationId, file: openFile !== null }));
            } else {
              // A reinstated report's record comes back, and a corrected one takes its new title, abstract and DOI.
              if (held.retired) {
                await client.reinstate({ token, publicationId: held.publicationId });
                await note({ docidRetired: false });
              }
              await client.update({ token, publicationId: held.publicationId, title: record.title, description: record.abstract ?? record.title, ...(doi && { doi }) });
              console.info(JSON.stringify({ event: "report-docid-update", reportId, key: job.key, handle, record: held.publicationId }));
            }
            // A deposit carries the PDF only if anyone could get it then. Once its embargo ends or its file is opened,
            // the PDF is added to the record, under a Handle of its own, and kept so it is never sent twice. DOCiD takes
            // no added file over 25 MB: the registration says so and is done without it.
            let fileNote: string | undefined;
            // A PDF that replaced the report's takes the old one's place on the record, under its Handle. A record that
            // holds none yet is given it as any other (below).
            let replaced = false;
            if (job.filePending?.docid && !record.fileAccess && job.pdf) {
              const kept = (await client.files({ token, publicationId: held.publicationId })).find((file) => file.handle === held.fileHandle || file.filename === `${job.key}.pdf`);
              if (kept) {
                const bytes = await fileBytes(ctx, job.pdf.file);
                if (!bytes) throw new Error("The report's new PDF is missing, so DOCiD can't be sent it.");
                const answer = await client.replaceFile({ token, publicationId: held.publicationId, fileId: kept.fileId, file: { filename: `${job.key}.pdf`, contentType: "application/pdf", bytes } });
                if (answer.outcome === "too-large") {
                  fileNote = `DOCiD's record keeps the PDF before this one: DOCiD takes files up to ${DOCID_MAX_FILE_BYTES / 1024 / 1024} MB, and this one is ${(bytes.length / 1024 / 1024).toFixed(1)} MB.`;
                  console.error(JSON.stringify({ event: "report-docid-file-too-large", reportId, key: job.key, handle, record: held.publicationId, bytes: bytes.length }));
                } else {
                  if (kept.handle !== held.fileHandle) await note({ docidFileHandle: kept.handle });
                  console.info(JSON.stringify({ event: "report-docid-file-replaced", reportId, key: job.key, handle, record: held.publicationId, file: kept.fileId, fileHandle: kept.handle, bytes: bytes.length }));
                }
                replaced = true;
              }
            }
            if (!replaced && !record.fileAccess && job.pdf && !held.fileHandle) {
              const pdf = await fileBlob(ctx, job.pdf.file);
              if (!pdf) throw new Error("The report's PDF is missing, so DOCiD can't have it.");
              console.info(JSON.stringify({ event: "report-docid-file-add", reportId, key: job.key, handle, record: held.publicationId, bytes: pdf.size }));
              // `held` when DOCiD already has it, from a try whose answer never came or from the deposit.
              const added = await client.addFile({ token, publicationId: held.publicationId, file: buildDocidFile(docidRecord, { lists: await lists(), file: await pdfFile(pdf) }) });
              if (added.outcome === "too-large") {
                fileNote = `DOCiD's record has no PDF: DOCiD takes files up to ${DOCID_MAX_FILE_BYTES / 1024 / 1024} MB, and this one is ${(pdf.size / 1024 / 1024).toFixed(1)} MB.`;
                console.error(JSON.stringify({ event: "report-docid-file-too-large", reportId, key: job.key, handle, record: held.publicationId, bytes: pdf.size }));
              } else {
                await note({ docidFileHandle: added.handle });
                console.info(JSON.stringify({ event: "report-docid-file-added", reportId, key: job.key, handle, record: held.publicationId, outcome: added.outcome, file: added.fileId, fileHandle: added.handle }));
              }
            }
            // Its uploaded supplements, as files of the record, where there is no Zenodo record to hold them (#1698).
            if (!job.registration.zenodo && !record.fileAccess && held.publicationId !== undefined) {
              const left = await docidSupplements(ctx, { reportId, client, token, publicationId: held.publicationId, record: docidRecord, lists, metadata: job.metadata, held: job.docidSupplements ?? [] });
              if (left) fileNote = fileNote ? `${fileNote} ${left}` : left;
            }
            if (job.filePending?.docid) await ctx.runMutation(internal.reports.registration.noted, { reportId, rev, fileSent: { to: "docid", at: job.filePending.at } });
            if (!(await settle(provider, { outcome: "done", ...(fileNote && { error: fileNote }) }))) return null;
          }
        } catch (error) {
          console.error(JSON.stringify({ event: "report-registration-failed", reportId, key: job.key, provider, error: words(error) }));
          if (publishing && error instanceof ZenodoPublishedLookupError) verification = { ...publishing, recordId: error.recordId };
          if (verification) {
            await settle(provider, {
              outcome: "unreached", verification,
              ...(verification.part === "report" && { zenodoRecordId: verification.recordId, zenodoHost: verification.host }),
              error: `Zenodo published ${verification.recordId}. Verification pending. ${words(error)}`,
            });
          } else {
            await settle(provider, { outcome: unreached(error) ? "unreached" : "refused", error: words(error) });
          }
          // The registrar after this one waits for it.
          return null;
        }
      }
      // Crossref's record doesn't cite its supplements' record yet (made after Crossref's turn, in this run or one that
      // failed after it): it is sent the report again, pointing at it.
      if (supplementsDoi && job.registration.crossref && crossrefCites !== supplementsDoi) await ctx.runMutation(internal.reports.registration.again, { reportId });
    } finally {
      await ctx.runMutation(internal.reports.registration.end, { reportId });
    }
    return null;
  },
});

/**
 * Mints a report's DOCiD when it is signed, where the series prints DOCiDs in bylines (plans/identifier-services):
 * its PDF has to carry it. Its title isn't known yet, so DOCiD holds the series' name and the report's key until the
 * deposit at activation. DOCiD answers a repeated key with the Handle it already minted, so asking again is safe.
 */
export const mintAtSigning = internalAction({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    const job = await ctx.runQuery(internal.reports.registration.toMint, { reportId });
    if (!job) return null;
    let password: string | undefined;
    try {
      const key = process.env.ENCRYPTION_KEY;
      const secrets: PublicationSecrets = job.encryptedCredentials && key ? JSON.parse(decrypt(job.encryptedCredentials, key)) : {};
      password = secrets.docidPassword;
      const docid = job.publication.docid;
      if (!docid || docid.mode === "off" || !password) throw new Error("DOCiD isn't connected in the publishing settings.");
      const sandbox = docid.mode === "sandbox";
      const client = docidClient(sandbox);
      const { token } = await client.signIn({ email: docid.email, password });
      const handle = await client.mint({ token, title: job.title, description: job.description, idempotencyKey: mintKey(job.key) });
      console.info(JSON.stringify({ event: "report-docid-mint-at-signing", reportId, key: job.key, handle }));
      await ctx.runMutation(internal.reports.registration.mintedAtSigning, { reportId, handle, sandbox });
    } catch (error) {
      const said = (error instanceof ProviderHttpError ? `DOCiD answered ${error.status}: ${error.body.slice(0, 300)}` : String(error)).replaceAll(password || "\u0000", "[hidden]");
      console.error(JSON.stringify({ event: "report-docid-mint-at-signing-failed", reportId, key: job.key, error: said }));
      await ctx.runMutation(internal.reports.registration.mintRefused, { reportId, error: said });
    }
    return null;
  },
});
