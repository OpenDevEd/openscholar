import { internalQuery, mutation } from "../lib/functions";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { forConnections } from "../lib/userActions";
import { requireEvidenceLibraryAccess } from "./access";
import { draftProblemsValidator, filePlaceValidator } from "./validators";

/**
 * Step one of an owner upload. The browser posts the file to the returned
 * URL, then calls `uploadActions.upload` with the storage id it gets back.
 */
export const generateUploadUrl = mutation({
  args: { libraryId: v.id("evidenceLibraries") },
  returns: v.string(),
  handler: async (ctx, args) => {
    await requireEvidenceLibraryAccess(ctx, args.libraryId, "manage");
    return await ctx.storage.generateUploadUrl();
  },
});

/** Owner check for the upload actions, which cannot read the database. */
export const requireUploadOwner = internalQuery({
  args: { libraryId: v.id("evidenceLibraries") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireEvidenceLibraryAccess(ctx, args.libraryId, "manage");
    return null;
  },
});

/** Bytes one step of `publishedFile` reads: a few times a community's whole history today, and a section is at most 1 MiB, so a step always moves on. */
const PUBLISHED_BYTES = 8 * 1024 * 1024;

/**
 * Whether a published version of a community names a file it uploaded: the live version shows it, and any earlier one can
 * be put back. It is looked for by its key, since a version published while files were in Supabase has that address.
 * One step at a time; the caller asks again with `cursor` until `named` or `isDone` (./uploadActions.ts `deleteReplaced`).
 */
export const publishedFile = internalQuery({
  args: { libraryId: v.id("evidenceLibraries"), key: v.string(), cursor: v.union(v.string(), v.null()) },
  returns: v.object({ named: v.boolean(), isDone: v.boolean(), cursor: v.string() }),
  handler: async (ctx, { libraryId, key, cursor }) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query("evidenceLibraryConfigSections")
      .withIndex("by_libraryId_and_kind_and_sectionKey", (q) => q.eq("libraryId", libraryId).eq("kind", "revision"))
      .paginate({ cursor, numItems: 1000, maximumBytesRead: PUBLISHED_BYTES });
    return { named: page.some((section) => JSON.stringify(section.payload).includes(key)), isDone, cursor: continueCursor };
  },
});

const placedValidator = v.object({ url: v.string(), editVersion: v.number(), problems: draftProblemsValidator });
const whoArgs = { userId: v.id("users"), workspaceId: v.id("workspaces") };
type Saved = { editVersion: number; problems: Array<{ card: string; problem: string }>; stale: string[] };

/**
 * A connection's upload of one of a community's files, whole: the file is checked and stored as the page's upload
 * stores it, written into the draft at the place named, and the file it replaced is deleted unless a published version
 * shows it. The page does these as
 * three steps of its own (`uploadActions.upload`, its Save, `uploadActions.remove`); a connection can't write a file's
 * address into the draft itself (./assistant.ts `editDraft`), so the three stay together here and the page's rule for
 * deleting holds. The file itself is handled where the storage client and the canvas run (./uploadActions.ts).
 */
export const placeForAccess = forConnections(
  {
    path: "evidenceLibraries/uploads:place",
    description:
      "Puts a picture in one of the places an Evidence Community's draft keeps an uploaded file, for an owner. `file` is the ID an upload with purpose \"community-file\" returned and `name` its file name. `at` names the place: " +
      "{ place: \"logoLight\" } (the community's logo: SVG, PNG or WebP up to 1 MB) or \"logoDark\" (a different logo for dark pages, which otherwise show the first; placed with no first logo, it becomes the logo for both), \"favicon\" and \"faviconDark\" (its browser icon, the same way: SVG, PNG or ICO up to 1 MB), \"shareImage\" (the picture shown when a link to it is shared: PNG, JPEG or WebP up to 2 MB); " +
      "{ place: \"institution\", id } or { place: \"funder\", id } (that institution's or funder's logo, as the logo is, by the `id` of its row in the draft's institutions section or the footer's `funders`); " +
      "{ place: \"person\", id } (the photo of a person written into the homepage's team by hand, by the `id` of their row in the home section's `people`, which starts `custom_`: a JPEG, PNG or WebP up to 10 MB, cut to a square around the upper middle and made small). " +
      "Give the draft's `expectedEditVersion` from evidenceLibraries/assistant:draft. An upload fills one place and is used up by it: for the same picture in a second place, send the file again. The file the place held is deleted, unless a published version uses it. Nothing is public until the draft is put live with evidenceLibraries/assistant:putLive. " +
      "Returns the file's `url`, the draft's new `editVersion` and `problems`, what the configuration page flags on the draft now. A legal page's text needs no upload: set it with evidenceLibraries/assistant:editDraft.",
  },
  internalAction({
    args: { ...whoArgs, libraryId: v.id("evidenceLibraries"), at: filePlaceValidator, file: v.id("_storage"), name: v.string(), expectedEditVersion: v.number() },
    returns: placedValidator,
    handler: async (ctx, { userId, workspaceId, libraryId, at, file, name, expectedEditVersion }): Promise<{ url: string; editVersion: number; problems: Saved["problems"] }> => {
      // Refused before the file is read: only then may the caller's file be touched.
      const place: { kind: "image" | "icon" | "shareImage" | "photo" } = await ctx.runQuery(internal.evidenceLibraries.assistant.filePlace, { userId, workspaceId, libraryId, at });
      await ctx.runQuery(internal.files.sent.sent, { userId, file, purpose: "community-file" });
      const url: string = await ctx.runAction(internal.evidenceLibraries.uploadActions.keep, { libraryId, kind: place.kind, file, name });
      // A draft that didn't take it leaves the file stored and unused, as a picture picked on the page and never saved is.
      const saved: Saved = await ctx.runMutation(internal.evidenceLibraries.assistant.setFile, { userId, workspaceId, libraryId, at, url, expectedEditVersion });
      if (saved.stale.length) await ctx.runAction(internal.evidenceLibraries.uploadActions.dropStale, { libraryId, urls: saved.stale });
      return { url, editVersion: saved.editVersion, problems: saved.problems };
    },
  }),
);

export const clearForAccess = forConnections(
  {
    path: "evidenceLibraries/uploads:clear",
    description:
      "Takes the picture out of one of the places an Evidence Community's draft keeps an uploaded file, for an owner, and deletes the file, unless a published version uses it. `at` names the place as evidenceLibraries/uploads:place takes it. Give the draft's `expectedEditVersion` from evidenceLibraries/assistant:draft. " +
      "Nothing is public until the draft is put live. Returns the draft's new `editVersion` and `problems`, what the configuration page flags on the draft now. A community with no logo or browser icon of its own shows Openscholar's.",
  },
  internalAction({
    args: { ...whoArgs, libraryId: v.id("evidenceLibraries"), at: filePlaceValidator, expectedEditVersion: v.number() },
    returns: v.object({ editVersion: v.number(), problems: draftProblemsValidator }),
    handler: async (ctx, { userId, workspaceId, libraryId, at, expectedEditVersion }): Promise<{ editVersion: number; problems: Saved["problems"] }> => {
      const saved: Saved = await ctx.runMutation(internal.evidenceLibraries.assistant.setFile, { userId, workspaceId, libraryId, at, url: "", expectedEditVersion });
      if (saved.stale.length) await ctx.runAction(internal.evidenceLibraries.uploadActions.dropStale, { libraryId, urls: saved.stale });
      return { editVersion: saved.editVersion, problems: saved.problems };
    },
  }),
);
