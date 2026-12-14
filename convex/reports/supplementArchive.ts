"use node";

// A report's uploaded supplements at its registrars (#1697, #1698), for the registering action (./registrar.ts).
// Zenodo holds them in one record of their own, under a DOI it gives it, which the report's records point at: while
// that record's files may still change (30 days from the version's publication) they change in place, and after that
// a new version holds them. A removed supplement is left out of the record's next files. Where the report has DOCiD
// and no Zenodo, each is a file of DOCiD's record instead, and a removed one is taken off it.
import { ZenodoPublishedLookupError, DOCID_MAX_FILE_BYTES, buildDocidFile, type DocidApiClient, type ZenodoApiClient, type ZenodoRecordIdentifiers } from "@opendeved/doi-sync-core";
import type { Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { fileBytes, fileSource } from "../files/read";
import { ZENODO_FILE_DAYS, liveSupplements, type Metadata } from "../../lib/reports/report";
import { supplementsRecord, type registrationRecord } from "../../lib/reports/registration-record";
import type { docidSupplementsValidator, supplementArchiveValidator, ZenodoHost } from "./validators";
import { verifyPublication } from "./zenodoVerification";

type Archive = Infer<typeof supplementArchiveValidator>;
const DAY = 24 * 60 * 60 * 1000;

/** The uploaded supplements still the report's, as Zenodo and DOCiD are to hold them. */
const filesOf = (m: Metadata) => liveSupplements(m).filter((supplement) => supplement.file);

/**
 * Brings the Zenodo record of a report's supplements in line with them, making it the first time there are any.
 * Returns the DOI its report's records cite it by (its concept DOI, which stays across versions), or undefined while
 * there is none. Each step is kept the moment Zenodo answers, so a try that fails part-way carries on, never twice.
 */
export async function archiveSupplements(ctx: ActionCtx, o: { reportId: Id<"reports">; key: string; client: ZenodoApiClient; token: string; host: ZenodoHost; record: ReturnType<typeof registrationRecord>; metadata: Metadata; verifyId?: string; held: Archive | undefined }): Promise<string | undefined> {
  const { reportId, key, client, token, host } = o;
  let held = o.held;
  const files = filesOf(o.metadata);
  const cited = (archive: Archive | undefined) => archive?.conceptDoi ?? archive?.doi;
  // Nothing to hold, and no record or draft that may hold something: a draft a lost answer left may be published.
  if (!files.length && !held?.recordId && !held?.draftId) return undefined;
  const { landingUrl, ...metadata } = supplementsRecord(o.record, o.metadata);
  const fileSet = JSON.stringify(files.map((supplement) => [supplement.id, supplement.file!.id, supplement.file!.name]));
  const sent = JSON.stringify([fileSet, metadata]);
  if (held?.recordId && held.sent === sent) return cited(held);
  const keep = (archive: Archive) => ctx.runMutation(internal.reports.registration.supplementsNoted, { reportId, supplementArchive: archive });
  // A draft a try published without hearing back is a record now: carried on from as one, never prepared again.
  if (!o.verifyId && !held?.recordId && held?.draftId) {
    const published = await client.readPublishedRecord({ token, recordId: held.draftId });
    if (published) {
      held = { host, recordId: published.latestRecordId, ...(published.versionDoi && { doi: published.versionDoi }), ...(published.conceptDoi && { conceptDoi: published.conceptDoi }), publishedAt: published.publishedAt.getTime() };
      await keep(held);
    }
  }
  if (!files.length && !held?.recordId) return undefined;
  // ponytail: one action sends every file, so all of them must go in its 15 minutes: about 8 for Zenodo's 50 GB at the
  // 100 MB/s measured to its sandbox. A per-file, resumable step if real transfers run slower.
  const uploads = o.verifyId ? [] : await Promise.all(
    files.map(async (supplement) => {
      const source = await fileSource(ctx, supplement.file!.id);
      if (!source) throw new Error(`The supplement "${supplement.title}" is missing, so Zenodo can't be sent it.`);
      return { key: supplement.id, filename: supplement.file!.name, contentType: source.contentType, size: source.size, open: source.open };
    }),
  );
  // With none left, Zenodo keeps the record and its files, held back from everyone: a record can't be left with none.
  const shared = { token, doiPolicy: "dual" as const, metadata: files.length ? metadata : { ...metadata, fileAccess: { restricted: true as const } }, resourceUrl: landingUrl };
  let identifiers: ZenodoRecordIdentifiers;
  let published = held?.publishedAt;
  try {
    if (o.verifyId) {
      identifiers = await verifyPublication(client, o.verifyId, shared);
      published = identifiers.publishedAt.getTime();
    } else if (!held?.recordId) {
      identifiers = await client.publishDraft({
        token,
        draft: await client.prepareCreateRecord({
          ...shared,
          ...(held?.draftId && { draftDepositionId: held.draftId }),
          files: uploads,
          onPreparedDraft: async ({ depositionId }) => void (await keep({ host, draftId: depositionId })),
        }),
      });
      published = identifiers.publishedAt.getTime();
      console.info(JSON.stringify({ event: "report-supplements-archived", reportId, key, record: identifiers.latestRecordId, doi: identifiers.versionDoi ?? null, files: uploads.length }));
    } else if (held.files !== fileSet && files.length) {
      // Its files changed: in place while Zenodo still lets this version's files change, in a new version after.
      if (published === undefined) {
        const version = await client.readPublishedRecord({ token, recordId: held.recordId });
        if (!version) throw new Error("The previous Zenodo version is not available yet.");
        published = version.publishedAt.getTime();
      }
      if (Date.now() <= published + ZENODO_FILE_DAYS * DAY) {
        await client.updateRecordFiles({ ...shared, latestRecordId: held.recordId, files: uploads });
        identifiers = await client.updateRecordMetadata({ ...shared, latestRecordId: held.recordId });
      } else {
        identifiers = await client.createNewVersion({ ...shared, latestRecordId: held.recordId, files: uploads });
        published = identifiers.publishedAt.getTime();
      }
      console.info(JSON.stringify({ event: "report-supplements-files-sent", reportId, key, record: identifiers.latestRecordId, files: uploads.length, version: identifiers.latestRecordId !== held.recordId }));
    } else {
      identifiers = await client.updateRecordMetadata({ ...shared, latestRecordId: held.recordId });
    }
  } catch (error) {
    if (error instanceof ZenodoPublishedLookupError) {
      // The version belongs to the report even if a newer correction superseded this attempt.
      // Keep the uploaded files, but don't mark the metadata verified until readback.
      const same = held?.recordId === error.recordId;
      await keep({ host, recordId: error.recordId, files: fileSet, conceptDoi: held?.conceptDoi,
        ...(same && { publishedAt: held?.publishedAt, doi: held?.doi }) });
    }
    throw error;
  }
  published ??= identifiers.publishedAt.getTime();
  const archive = { host, recordId: identifiers.latestRecordId, ...(identifiers.versionDoi && { doi: identifiers.versionDoi }), ...((identifiers.conceptDoi ?? held?.conceptDoi) && { conceptDoi: identifiers.conceptDoi ?? held?.conceptDoi }), ...(published !== undefined && { publishedAt: published }), files: fileSet, sent };
  await keep(archive);
  return cited(archive);
}

/**
 * Brings the files of a report's DOCiD record in line with its uploaded supplements, where the report has DOCiD and no
 * Zenodo: each added once, with what it is, and each removed one taken off. DOCiD takes no file over 25 MB: one larger
 * is left out and said, in the note returned.
 */
export async function docidSupplements(ctx: ActionCtx, o: { reportId: Id<"reports">; client: Pick<DocidApiClient, "addFile" | "deleteFile" | "updateFile">; token: string; publicationId: number; record: Parameters<typeof buildDocidFile>[0]; lists: () => Promise<Parameters<typeof buildDocidFile>[1]["lists"]>; metadata: Metadata; held: Infer<typeof docidSupplementsValidator> }): Promise<string | undefined> {
  const files = filesOf(o.metadata);
  let kept = [...o.held];
  const keep = () => ctx.runMutation(internal.reports.registration.supplementsNoted, { reportId: o.reportId, docidSupplements: kept });
  // Taken off the report, or replaced by another file under the same supplement.
  for (const was of o.held.filter((one) => !files.some((supplement) => supplement.id === one.id && supplement.file!.id === one.file))) {
    await o.client.deleteFile({ token: o.token, publicationId: o.publicationId, fileId: was.fileId });
    kept = kept.filter((one) => one !== was);
    await keep();
  }
  // A supplement whose title or what it holds was corrected: its DOCiD file says so, under the same Handle.
  for (const supplement of files) {
    const was = kept.find((one) => one.id === supplement.id);
    const said = JSON.stringify([supplement.title, supplement.description]);
    if (!was || was.said === said) continue;
    await o.client.updateFile({ token: o.token, publicationId: o.publicationId, fileId: was.fileId, title: supplement.title, description: supplement.description || "Supplement" });
    kept = kept.map((one) => (one === was ? { ...one, said } : one));
    await keep();
  }
  const large: string[] = [];
  for (const supplement of files.filter((supplement) => !kept.some((one) => one.id === supplement.id))) {
    if (supplement.file!.bytes > DOCID_MAX_FILE_BYTES) {
      large.push(supplement.title);
      continue;
    }
    const bytes = await fileBytes(ctx, supplement.file!.id as Id<"storedFiles">);
    if (!bytes) throw new Error(`The supplement "${supplement.title}" is missing, so DOCiD can't be sent it.`);
    const added = await o.client.addFile({ token: o.token, publicationId: o.publicationId, file: buildDocidFile(o.record, { lists: await o.lists(), // Named by the supplement too: DOCiD takes a file of a name it holds for that file, and two supplements may share a name.
      file: { filename: `${supplement.id.slice(0, 8)}_${supplement.file!.name}`, contentType: supplement.file!.type, bytes }, title: supplement.title, description: supplement.description || "Supplement" }) });
    if (added.outcome === "too-large") {
      large.push(supplement.title);
      continue;
    }
    kept = [...kept, { id: supplement.id, file: supplement.file!.id, fileId: added.fileId, handle: added.handle, said: JSON.stringify([supplement.title, supplement.description]) }];
    await keep();
  }
  return large.length ? `DOCiD's record leaves out ${large.map((title) => `"${title}"`).join(", ")}: DOCiD takes files up to ${DOCID_MAX_FILE_BYTES / 1024 / 1024} MB.` : undefined;
}
