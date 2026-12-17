/**
 * A screening's files sent by email to a colleague (OpenDevEd/openscholar#1546). The files are built in the browser as
 * their download is, so what is hidden from the sender is hidden in them, and come here as they are: no stored file is
 * named, so nothing but what the sender built can be sent. The sending itself needs Node (./filesMail.ts).
 */
import { MAX_ACCOUNTS_PER_EMAIL } from "../lib/queryBounds";
import { grantOf } from "../sharing/items";
import { actorIn } from "../workspaces/actor";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { createError } from "../lib/errors";
import { internalMutation, internalQuery } from "../lib/functions";
import { rateLimit } from "../lib/rateLimit";
import { sharedAction } from "../lib/userActions";
import { standingOn } from "./access";
import { nameOf } from "./dealing";
import { EMAILED_FILES_BYTES } from "../../lib/export";
import { screeningPath } from "../../lib/screening/links";
import { isEmail } from "../../lib/emails/address";
import { EXPORT_SUBSETS, FORMAT_BY_ENDING, SCREENING_FILES } from "../../lib/export-events";
import { captureExportsLater, doerOf } from "../lib/analyticsEvents";

/** Files one email carries at most, and how long a note may be. How large they may be together is `EMAILED_FILES_BYTES`. */
const FILES_MAX = 6;
const NOTE_MAX = 2_000;
/** Which of Export's files it is, for counting what is sent (lib/export-events.ts). */
const sentValidator = v.object({ export: v.union(...SCREENING_FILES.map((one) => v.literal(one))), subset: v.optional(v.union(...EXPORT_SUBSETS.map((one) => v.literal(one)))) });
const fileValidator = v.object({ name: v.string(), type: v.string(), body: v.string(), base64: v.optional(v.boolean()), what: v.optional(sentValidator) });
/** The files Export makes, by their ending: nothing else goes out under Openscholar's name. Only a PNG comes as bytes, in base64. */
const KINDS: Record<string, string> = { csv: "text/csv", bib: "application/x-bibtex", ris: "application/x-research-info-systems", json: "application/json", svg: "image/svg+xml", png: "image/png", txt: "text/plain" };
const exported = (one: { name: string; type: string; base64?: boolean }) => { const ending = one.name.split(".").pop()?.toLowerCase() ?? ""; return KINDS[ending] === one.type && Boolean(one.base64) === (ending === "png"); };

/** A file's name cut to 200 characters keeps its ending (`.csv`, `.png`): the start of the name gives way. */
const shortName = (name: string) => { const ending = name.slice(name.lastIndexOf(".")); return name.length <= 200 ? name : `${name.slice(0, 200 - ending.length)}${ending}`; };

export const { browser: sendFiles, delegated: sendFilesForAccess } = sharedAction({
  connection: {
    path: "screening/sending:sendFiles",
    description:
      "Emails files about a screening to one person, from Openscholar in the person's name and with their address to reply to: its papers or its figures as you have written them out, for someone who wants them outside Openscholar. `to` is one email address, and `note` up to 2,000 characters shown above the files. " +
      "Each of `files` is { name, type, body }, 1 to 6 of them and 4 MB together: CSV (text/csv), BibTeX (.bib, application/x-bibtex), RIS (application/x-research-info-systems), JSON (application/json), SVG (image/svg+xml), plain text (.txt, text/plain), or a PNG (image/png) with `body` in base64 and `base64` true. Each `name` ends as its type does. Say which file each is in `what`: { export } as screening_papers, screening_votes, screening_flow, screening_record or screening_methods, and for papers or votes the `subset` they are (include, maybe, exclude, conflict, waiting or all papers; all or one reviewer's votes). " +
      "The email links to the screening only where the person it goes to can open it. A person sends 20 such emails a day at most.",
    outsideEffect: true,
  },
  args: { jobId: v.id("screeningJobs"), to: v.string(), note: v.optional(v.string()), files: v.array(fileValidator) },
  returns: v.null(),
  // An email goes to someone outside the app.
  handler: async (ctx, actor, { jobId, to, note, files }): Promise<null> => {
    const address = to.trim().toLowerCase();
    if (!isEmail(address)) throw createError("VALIDATION_ERROR", "Type an email address to send the files to.");
    if (!files.length || files.length > FILES_MAX) throw createError("VALIDATION_ERROR", `Send 1 to ${FILES_MAX} files at a time.`);
    if (!files.every(exported)) throw createError("VALIDATION_ERROR", "Only Export's own files can be sent.");
    if ((note?.length ?? 0) > NOTE_MAX) throw createError("VALIDATION_ERROR", "That note is too long.");
    if (new TextEncoder().encode(JSON.stringify(files)).length > EMAILED_FILES_BYTES) throw createError("VALIDATION_ERROR", "These files are too large for one email. Send fewer, or download them.");
    const about: { name: string; path: string; by: string; replyTo?: string; opens: boolean } = await ctx.runQuery(internal.screening.sending.about, { jobId, userId: actor.userId, workspaceId: actor.workspaceId, to: address });
    await ctx.runMutation(internal.screening.sending.spend, { userId: actor.userId });
    await ctx.runAction(internal.screening.filesMail.send, { ...about, to: address, files: files.map((one) => ({ name: shortName(one.name), type: one.type, body: one.body, ...(one.base64 ? { base64: true } : {}) })), ...(note?.trim() ? { note: note.trim() } : {}) });
    // The Export page counts its own emails, knowing which file each is. A connection says so in `what`.
    const doer = doerOf(actor);
    if (doer.viaConnection) await captureExportsLater(ctx, doer, files.map((one) => ({ export: one.what?.export ?? "screening_file", format: FORMAT_BY_ENDING[one.name.split(".").pop()!.toLowerCase()]!, delivery: "email", ...(one.what?.subset ? { subset: one.what.subset } : {}), files: files.length })));
    return null;
  },
});

/** The screening as the email names it, for someone who may read it. */
export const about = internalQuery({
  args: { jobId: v.id("screeningJobs"), userId: v.id("users"), workspaceId: v.id("workspaces"), to: v.string() },
  returns: v.object({ name: v.string(), path: v.string(), by: v.string(), replyTo: v.optional(v.string()), opens: v.boolean() }),
  handler: async (ctx, { jobId, to, ...actor }) => {
    const standing = await standingOn(ctx, actor, jobId);
    if (!standing) throw createError("SCREENING_JOB_NOT_FOUND", "Screening not found");
    const user = await ctx.db.get("users", actor.userId);
    // The plain address: it takes a member to the screening's workspace, and anyone else to sign in or to what they may open. An organization's address shows nothing to someone signed out.
    // Whether the person it goes to can open the screening: a member of its workspace, or someone it is shared with. Anyone else is sent the files without a link to a page they can't open.
    const recipients = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", to)).take(MAX_ACCOUNTS_PER_EMAIL);
    let opens = false;
    for (const one of recipients) if ((await actorIn(ctx, one, standing.job.workspaceId)) || (await grantOf(ctx, jobId, one._id))) opens = true;
    return { opens, name: standing.job.name ?? "Screening", path: screeningPath(jobId), by: nameOf(user), ...(user?.email ? { replyTo: user.email } : {}) };
  },
});

/** A few emails a day from one person: files go to someone outside the app under Openscholar's name. */
export const spend = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const { ok } = await rateLimit(ctx, { name: "screening-files", key: userId });
    if (!ok) throw createError("CONFLICT", "You've sent a lot of files today. Try again tomorrow, or download them.");
    return null;
  },
});
