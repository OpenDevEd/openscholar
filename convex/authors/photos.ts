"use node";
import { v, type Infer } from "convex/values";
import { action, internalAction, type ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { authorContentFields } from "./validators";
import { checkEvidenceLibraryUploadContent, detectEvidenceLibraryUploadContent } from "../../lib/evidence-libraries/configuration/uploads";
import { AUTHOR_PHOTO_BYTES } from "../../lib/files/limits";
import { forConnections } from "../lib/userActions";
import { createError } from "../lib/errors";
import { notSent } from "../files/sent";
import type { Id } from "../_generated/dataModel";
import { refuseApps } from "../lib/auth";

const savedProfileValidator = v.object({
  ...authorContentFields,
  revision: v.number(),
  photo: v.union(v.string(), v.null()),
});

/** What a save takes for the photo: none keeps the one it has, null takes it off, and a picture replaces it. */
type Picture = {bytes: Uint8Array<ArrayBuffer>; type: string} | null | undefined;
type Content = {[Field in keyof typeof authorContentFields]: string};
type Saved = Infer<typeof savedProfileValidator>;

const REFUSED = "Choose a PNG, JPEG or WebP under 500 KB";
/** Refuses a picture that isn't one a profile keeps: a PNG, JPEG or WebP by its own bytes, no larger than a photo may be. */
function checkPhoto({bytes, type}: NonNullable<Picture>) {
  const extension = type === "image/jpeg" ? "jpg" : type.slice(6);
  const checked = checkEvidenceLibraryUploadContent({kind: "shareImage", name: `photo.${extension}`, content: bytes});
  if (!checked.ok || bytes.length > AUTHOR_PHOTO_BYTES) throw createError("VALIDATION_ERROR", REFUSED);
}

/** Saves a profile's content, and its photo where one is given, as the person signed in or the one a connection acts for (`actingAs`). */
async function saveProfile(ctx: ActionCtx, args: {profileId: Id<"authorProfiles">; expectedRevision: number; content: Content; featured?: Id<"authorPublications">[]; picture: Picture; actingAs?: Id<"users">}): Promise<Saved> {
  const who = args.actingAs ? {actingAs: args.actingAs} : {};
  const previous = await ctx.runQuery(internal.authors.profiles.editable, {profileId: args.profileId, ...who});
  let photoId: Id<"_storage"> | undefined;
  if (args.picture) {
    checkPhoto(args.picture);
    photoId = await ctx.storage.store(new Blob([args.picture.bytes], {type: args.picture.type}));
  }
  const saved = await ctx.runMutation(internal.authors.profiles.saveWithPhoto, {
    profileId: args.profileId, expectedRevision: args.expectedRevision, content: args.content, featured: args.featured, ...who,
    ...(args.picture !== undefined ? {photo: {storageId: photoId}} : {}),
  }).catch(async (error) => {
    if (photoId) await ctx.storage.delete(photoId);
    throw error;
  });
  if (args.picture !== undefined && previous.photoId) {
    await ctx.storage.delete(previous.photoId).catch(error => console.error("Old author photo cleanup failed", {profileId: args.profileId, storageId: previous.photoId, error}));
  }
  const savedPhotoId = args.picture === undefined ? previous.photoId : photoId;
  return {...saved, photo: savedPhotoId ? await ctx.storage.getUrl(savedPhotoId) : null};
}

export const save = action({
  args: {profileId: v.id("authorProfiles"), expectedRevision: v.number(), content: v.object(authorContentFields), photo: v.optional(v.string()), featured: v.optional(v.array(v.id("authorPublications")))},
  returns: savedProfileValidator,
  handler: async (ctx, {photo, ...args}): Promise<Saved> => {
    await refuseApps(ctx);
    let picture: Picture = photo === undefined ? undefined : null;
    if (photo) {
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(photo);
      if (!match || photo.length > 670000) throw createError("VALIDATION_ERROR", REFUSED);
      picture = {bytes: Buffer.from(match[2], "base64"), type: match[1]};
    }
    return saveProfile(ctx, {...args, picture});
  },
});

const TYPES = {png: "image/png", jpg: "image/jpeg", webp: "image/webp"} as const;

/**
 * The same save for a connection, which sends the photo as a file from no browser (files/uploads:start). The file it
 * sent is read and deleted here, and the photo kept is a copy under the type its bytes are.
 */
export const saveForAccess = forConnections(
  {
    path: "authors/photos:save",
    description:
      "Saves an author profile, for one of its owners or editors. `content` is the profile whole: name, headline, affiliation, bio, website, linkedin, orcid and openalex (the author record ID its publications are read by), each a string, empty for none. Read it first with authors/assistant:profile, change what is to change and send every field; that read's `revision` is `expectedRevision`. " +
      "`photo` is the ID an upload with purpose \"author-photo\" returned (a PNG, JPEG or WebP up to 500 KB), or null to take the photo off; left out, the photo stays. `featured` is the publications shown first, in order, by the `id` authors/assistant:publications gives; left out, they stay. " +
      "The profile's page is public, so a save shows there at once. Returns the profile as saved, with its new `revision` and its photo's address.",
    outsideEffect: true,
  },
  internalAction({
    args: {userId: v.id("users"), workspaceId: v.id("workspaces"), profileId: v.id("authorProfiles"), expectedRevision: v.number(), content: v.object(authorContentFields), photo: v.optional(v.union(v.id("_storage"), v.null())), featured: v.optional(v.array(v.id("authorPublications")))},
    returns: savedProfileValidator,
    handler: async (ctx, {userId, workspaceId, photo, ...args}): Promise<Saved> => {
      await ctx.runQuery(internal.workspaces.actor.activeActor, {userId, workspaceId});
      let picture: Picture = photo === undefined ? undefined : null;
      if (photo) {
        // Refused before the file is read, for anyone who doesn't edit this profile.
        await ctx.runQuery(internal.authors.profiles.editable, {profileId: args.profileId, actingAs: userId});
        // And only a file this person sent as a photo: a profile's own photo has an ID anyone can read.
        await ctx.runQuery(internal.files.sent.sent, {userId, file: photo, purpose: "author-photo"});
        let bytes: Uint8Array<ArrayBuffer>;
        try {
          const blob = await ctx.storage.get(photo);
          // Taken by another call of theirs since.
          if (!blob) throw notSent("author-photo", photo);
          bytes = new Uint8Array(await blob.arrayBuffer());
        } finally {
          await ctx.storage.delete(photo).catch(() => undefined);
        }
        const kind = detectEvidenceLibraryUploadContent(bytes);
        if (kind !== "png" && kind !== "jpg" && kind !== "webp") throw createError("VALIDATION_ERROR", REFUSED);
        picture = {bytes, type: TYPES[kind]};
      }
      return saveProfile(ctx, {...args, picture, actingAs: userId});
    },
  }),
);
