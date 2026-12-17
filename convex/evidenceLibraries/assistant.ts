/**
 * An Evidence Library's draft as the assistant works it (#329): the workspace's libraries, a
 * library's draft settings and a revision of them, its team, and saving sections of the draft.
 * Each runs the configuration page's own reads and save as the person the assistant acts for
 * (`asSignedIn`), so the page's rules hold whole: only an owner whose plan has Evidence
 * Libraries changes a draft, and every section is checked as the page checks it. A draft isn't
 * public until it's put live (putLive); a community's first setup stays on its page.
 */
import { v, type Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx, QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { internalMutation, internalQuery } from "../lib/functions";
import { createError } from "../lib/errors";
import { requireAppUrl } from "../lib/env";
import { refuseApps } from "../lib/auth";
import { paperOfLink, type PaperIds } from "./paperLinks";
import { spender } from "../paperSets/search";
import { openalexWork } from "../../lib/papers/paper-ref";
import { ADDED_PAPERS_MAX } from "../../lib/evidence-libraries/added-papers";
import { asSignedIn, assistantAction, assistantMutation, assistantQuery, defineChangingAction, defineUserAction, defineUserMutation, defineUserQuery, forConnections, userAction, userMutation, userQuery } from "../lib/userActions";
import { requireCommunityWorkspace } from "../organizationFeatures";
import { STEP_TEXT_MAX } from "../../lib/assistant/steps";
import { evidenceLibraryUploadPrefix } from "../../lib/evidence-libraries/configuration/uploads";
import { PAGE_SECTION_KEYS, changedSectionRows, cloneDraft, readDraft, sectionProblems, staleUploads, unsavedSectionRows, withAiKey, type ConfigurationDraft } from "../../lib/evidence-libraries/configuration/rules";
import { validateSectionPayload } from "./sectionPayload";
import { HAND_ENTERED_PREFIX, isHandEntered } from "../../lib/evidence-libraries/configuration/home-people";
import { AI_PROVIDER_CREDENTIAL_KEY } from "../../lib/evidence-libraries/configuration/ai";
import { readCredentialMetadata } from "./credentials";
import { publicOperationErrorMessage } from "../../lib/evidence-libraries/public-operation-error";
import { isOperationUnderway } from "../../lib/evidence-libraries/setup/steps";
import { libraryOf, libraryOwner, ownerActive, readEvidenceLibraryAccess, requireEvidenceLibraryAccess } from "./access";
import { readScreeningRequest, requestScreeningGrade } from "./screeningRequests";
import { inOwnWorkspace, type InWorkspace } from "../workspaces/actor";
import { addLibraryMember, changeLibraryRole, removeLibraryMember } from "./team";
import { changeLibraryInvitation } from "./invitations";
import { readSourceStatus } from "./sourceStatus";
import { sourceStatusReadValidator } from "./sourceStatusValidators";
import { readPendingLibraryInvitations } from "./access";
import { notSetUpValidator, reviewedPublicationValidator, runtimeCollectionValidator, runtimeInstitutionValidator, runtimePage, screeningTrialValidator } from "../zotero/runtimeReadValidators";
import { RUNTIME_READ_PAGE_SIZE } from "../zotero/runtimeReadClient";
import { memberIdWithEmail } from "../organizations/read";
import { activateEvidenceLibraryConfiguration, saveEvidenceLibraryDraftSections } from "./mutations";
import { collectionConnectedValidator, connectCollection as connectCollectionTo } from "./collectionSources";
import { readSent, sentPapersPageValidator } from "./submissions";
import { collectionSourceEntry, readsOpenAlexWorks } from "../../lib/evidence-libraries/configuration/sources";
import { libraryTeamValidator, readEvidenceLibraryDraft, readEvidenceLibraryRevision, readLibraries, readLibraryPeople, readLibraryTeam, revisionReadValidator } from "./queries";
import { digestOpaqueToken } from "../lib/opaqueTokenDigest";
import { activationValidator, sectionKeyValidator, submissionStatusValidator } from "./validators";
import { sectionShape } from "../../lib/evidence-libraries/configuration/section-registry";
import { addedPapersPageValidator, addedPapersSettingsValidator, paperPreviewsValidator, papersAddedValidator, addressReservedValidator, assistantDraftValidator, assistantEditResultValidator, draftProblemsValidator, filePlaceValidator, assistantLibrariesValidator, pendingInvitationsValidator, DRAFT_CHANGES_MAX, DRAFT_PATH_DEPTH, draftChangesValidator, draftPathValidator, LIBRARIES_LISTED } from "./validators";

const EDIT_PATH = "evidenceLibraries/assistant:editDraft" as const;
type Change = Infer<typeof draftChangesValidator>[number];
type Path = Change["path"];

/** The person an action acts for, as their account holds them. */
async function personOf(ctx: QueryCtx, userId: Id<"users">) {
  const person = await ctx.db.get("users", userId);
  if (!person) throw createError("UNAUTHENTICATED", "Authentication required");
  return person;
}

/**
 * `ctx` signed in as the person, for a community they have a role on or view as a member of its organization. What
 * they may do there is their role's, whichever workspace the reply runs in, as on the Communities page (OS-28). Any
 * other is not found.
 */
async function signedInFor<Ctx extends QueryCtx>(ctx: Ctx, actor: InWorkspace, libraryId: Id<"evidenceLibraries">): Promise<Ctx> {
  const signedIn = await asSignedIn(ctx, await personOf(ctx, actor.userId));
  if (!(await readEvidenceLibraryAccess(signedIn, libraryId, "view"))) throw createError("NOT_FOUND", "Evidence Community not found");
  return signedIn;
}

/** Refuses, before the person is asked, what only an owner of the community does. */
async function ownerHere(ctx: QueryCtx, actor: InWorkspace, libraryId: Id<"evidenceLibraries">) {
  if (!(await readEvidenceLibraryAccess(await signedInFor(ctx, actor, libraryId), libraryId, "manage"))) throw createError("FORBIDDEN", "Only an owner of the community does this.");
}

/** The invitation to a library a call names, while it still waits. */
async function waitingInvitation(ctx: QueryCtx, invitationId: Id<"itemInvitations">) {
  const invitation = await ctx.db.get("itemInvitations", invitationId);
  const library = invitation ? await libraryOf(ctx, invitation) : null;
  if (!invitation || !library) throw createError("NOT_FOUND", "Invitation not found");
  if (invitation.state !== "pending") throw createError("CONFLICT", "Invitation is no longer pending");
  return { invitation, library };
}

export const librariesAction = defineUserQuery({
  path: "evidenceLibraries/assistant:libraries",
  description:
    `Lists the Evidence Communities the person has a role on, as their Communities page lists them here, ${LIBRARIES_LISTED} a page from \`cursor\`: in their own workspace their own, each organization's they're in and the ones shared with them; in an organization's, that organization's and the ones shared with it. ` +
    "Given `search`, those whose name, short name (the one its site's header shows) or owner's name contains it. Each one's ID, name, short name, status, the person's role on it, who owns it, where it answers, and whether they can change its settings (owners only). " +
    "A community's settings are evidenceLibraries/assistant:draft; putting a running community's draft live is evidenceLibraries/assistant:putLive.",
  args: { cursor: v.optional(v.union(v.string(), v.null())), search: v.optional(v.union(v.string(), v.null())) },
  returns: assistantLibrariesValidator,
  run: async (ctx, actor, { cursor, search }) => {
    const workspace = await ctx.db.get("workspaces", actor.workspaceId);
    const read = await readLibraries(await asSignedIn(ctx, await personOf(ctx, actor.userId)), {
      paginationOpts: { cursor: cursor ?? null, numItems: LIBRARIES_LISTED },
      ...(search ? { search } : {}),
      ...(workspace?.kind === "organization" ? { organization: workspace.organizationId } : {}),
    });
    return {
      libraries: read.page.map((library) => ({ libraryId: library._id, name: library.name, shortName: library.card.shortName, status: library.status, role: library.role, owner: library.organization.name, address: library.publicAddress, editable: library.role === "owner" })),
      ...(read.isDone ? {} : { cursor: read.continueCursor }),
    };
  },
});
export const libraries = userQuery(librariesAction);
export const librariesForAssistant = assistantQuery(librariesAction);

export const draftAction = defineUserQuery({
  path: "evidenceLibraries/assistant:draft",
  description:
    "Reads an Evidence Community's draft settings, as its configuration page shows them: `sections`, a list with each section's `sectionKey` (identity, home, features, ai, sources and the rest) and its settings in `payload`, its `editVersion`, whether it has changes not yet live, where it answers, and whether the person can change it. A section nobody has saved yet reads as the page shows it. " +
    "Give `sections` to read only those, and with one section named, `path` to read only the value there: for a section too long to read whole. Change values with evidenceLibraries/assistant:editDraft. " +
    "`problems` is what the page flags on its cards, the whole draft's, by the card and the page's name for each (nameMissing, linkUrl, badColour and the like): the draft can't be put live with any. For an owner, `failed` is the last check, attempt to put it live or restore of a version, when that failed: why, and what the full check found, each by where in the settings.",
  args: { libraryId: v.id("evidenceLibraries"), sections: v.optional(v.union(v.array(v.string()), v.null())), path: v.optional(draftPathValidator) },
  returns: assistantDraftValidator,
  run: async (ctx, actor, { libraryId, sections, path }) => {
    const signedIn = await signedInFor(ctx, actor, libraryId);
    const read = await draftOf(signedIn, libraryId);
    const asked = sections?.length ? new Set(sections) : null;
    const shown = sectionsOf(read).filter((section) => !asked || asked.has(section.sectionKey));
    if (path?.length && shown.length !== 1) throw createError("VALIDATION_ERROR", "Name the one section to read a path in.");
    return {
      libraryId,
      name: read.library.name,
      state: read.library.state,
      editVersion: read.draft.editVersion,
      editable: read.editable,
      hasUnpublishedChanges: read.hasUnpublishedChanges,
      ...(read.liveAddress ? { liveAddress: read.liveAddress } : {}),
      sections: path?.length ? shown.map((section) => ({ ...section, payload: valueAt(section.payload, path, section.sectionKey) ?? null })) : shown,
      problems: await problemsOf(signedIn, libraryId, read.sections),
      // Its failures are its owners', as the page shows them only to them, and only those of putting the draft live, checking it or restoring a version.
      ...(read.editable && read.operation?.status === "failed" && DRAFT_OPERATIONS.has(read.operation.kind) ? { failed: failureOf(read.operation) } : {}),
      ...(read.editable && read.operation && isOperationUnderway(read.operation) && DRAFT_OPERATIONS.has(read.operation.kind) ? { underway: { operationId: read.operation._id, kind: read.operation.kind, stage: read.operation.stage } } : {}),
    };
  },
});
export const draft = userQuery(draftAction);
export const draftForAssistant = assistantQuery(draftAction);

/** What a section takes, for a connection: it has no page whose controls show the fields, so it reads them here before it changes one. */
export const shapeForAccess = forConnections(
  {
    path: "evidenceLibraries/assistant:shape",
    description:
      "Says what one section of an Evidence Community's settings takes, the same for every community: `shape` is its JSON Schema, each field with its type, the values it allows and its limits, so a change with evidenceLibraries/assistant:editDraft is written right the first time. " +
      "A field evidenceLibraries/assistant:draft doesn't show is one that isn't set. `owner` false marks a section Openscholar fills in, which a change never writes, and so are the address in `identity.baseUrl` and the keys behind a service. `identity.assets.logoDark` and `favicon` left empty are filled with Openscholar's own, though the schema marks them required. Pictures go in with evidenceLibraries/uploads:place.",
  },
  internalQuery({
    args: { userId: v.id("users"), workspaceId: v.id("workspaces"), sectionKey: sectionKeyValidator },
    returns: v.object({ sectionKey: sectionKeyValidator, about: v.string(), owner: v.boolean(), shape: v.any() }),
    handler: async (_ctx, { sectionKey }) => ({ sectionKey, ...sectionShape(sectionKey) }),
  }),
);

export const revisionAction = defineUserQuery({
  path: "evidenceLibraries/assistant:revision",
  description: "Reads one revision of an Evidence Community's settings, a version that was put live, with its sections, for an owner. Its draft is evidenceLibraries/assistant:draft.",
  args: { libraryId: v.id("evidenceLibraries"), revisionId: v.id("evidenceLibraryConfigRevisions") },
  returns: revisionReadValidator,
  run: async (ctx, actor, args) => await readEvidenceLibraryRevision(await signedInFor(ctx, actor, args.libraryId), args),
});
export const revision = userQuery(revisionAction);
export const revisionForAssistant = assistantQuery(revisionAction);

export const teamAction = defineUserQuery({
  path: "evidenceLibraries/assistant:team",
  description: "Reads an Evidence Community's team: its owners, editors and creators, and for an owner the invitations still waiting, as the community's team page shows them.",
  args: { libraryId: v.id("evidenceLibraries") },
  returns: libraryTeamValidator,
  run: async (ctx, actor, args) => await readLibraryTeam(await signedInFor(ctx, actor, args.libraryId), args),
});
export const team = userQuery(teamAction);
export const teamForAssistant = assistantQuery(teamAction);

/**
 * What the configuration page flags on each card of a draft, by the card and the page's name for the problem
 * (lib/evidence-libraries/configuration/rules.ts). Whether an AI key is stored isn't a saved row: the page reads it
 * from the credential store, and so does this, with `ctx` signed in as the person.
 */
async function problemsOf(ctx: QueryCtx, libraryId: Id<"evidenceLibraries">, rows: ReadonlyArray<{ sectionKey: string; payload: unknown }>) {
  const keySaved = (await readCredentialMetadata(ctx, { libraryId })).some((credential) => credential.credentialKey === AI_PROVIDER_CREDENTIAL_KEY);
  const draft = withAiKey(readDraft(rows as Parameters<typeof readDraft>[0]), keySaved);
  return PAGE_SECTION_KEYS.flatMap((card) => sectionProblems(draft, card).map((problem) => ({ card, problem })));
}

/** What's done with a library's draft: putting it live (setup, publish), checking it, and restoring a version. A teardown takes the library down. */
const DRAFT_OPERATIONS = new Set(["setup", "publish", "validate", "rollback"]);

/** A failed attempt to put a draft live, as the page tells its owner: hosting details stay in the operation's record. */
const HOSTING_FAILED = "The hosting step failed. It can be tried again on the community's page.";
function failureOf(operation: { _id: Id<"evidenceLibraryConfigOperations">; kind: string; retryable: boolean; error?: { code?: string; message?: string }; issues?: Array<{ pointer: string; message: string; code?: string }> }) {
  const error = publicOperationErrorMessage(operation.error, HOSTING_FAILED);
  return {
    operationId: operation._id,
    kind: operation.kind,
    // A first launch is tried again whole (./mutations.ts `retrySetup`); a later one only while what it saved still fits.
    retryable: operation.kind === "setup" || operation.retryable,
    ...(error ? { error } : {}),
    issues: (operation.issues ?? []).map(({ pointer, message, code }) => ({ pointer, message: publicOperationErrorMessage({ code, message }, HOSTING_FAILED) ?? message })),
  };
}

/** A library's draft as the person can read it. */
async function draftOf(ctx: QueryCtx, libraryId: Id<"evidenceLibraries">) {
  const read = await readEvidenceLibraryDraft(ctx, { libraryId });
  if (!read) throw createError("NOT_FOUND", "Evidence Community not found");
  return read;
}
type DraftRead = Awaited<ReturnType<typeof draftOf>>;
type Rows = Parameters<typeof readDraft>[0];

/**
 * A draft's sections as its page reads them. A new community's draft holds two rows, and the page shows every card
 * from what it reads of the rest: a section never saved stands here as the page would first save it, so it is read
 * and changed by path like one that was.
 */
function sectionsOf(read: DraftRead): DraftRead["sections"] {
  const unsaved = unsavedSectionRows(read.sections as Rows).map(({ sectionKey, payload }) => ({
    sectionKey, payload, payloadByteLength: validateSectionPayload(payload), contractProvenance: read.draft.contractProvenance, updatedAt: read.draft.updatedAt,
  }));
  return [...read.sections, ...unsaved];
}

/**
 * The sections a draft goes without until something in them is changed (the homepage's answers). A row written for
 * one stays, and the site then shows it in place of what is true of every community, so no undo takes it back out.
 */
const leftOut = (read: DraftRead): ReadonlySet<string> =>
  new Set(unsavedSectionRows(read.sections as Rows).filter((row) => row.optional).map((row) => row.sectionKey));

/**
 * The rows the page's Save writes beside the ones that changed: each required section the draft has no row for, as
 * the page reads it. A draft goes live only whole, so a change made off the page saves them as the page's first Save does.
 */
function firstRows(read: DraftRead) {
  const rows = read.sections as Rows;
  const saved = readDraft(rows);
  return changedSectionRows(saved, rows, saved);
}

/** Keys that reach an object's prototype rather than its settings. */
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const copy = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

/** One step of a path: a key of an object, or a place already in a list. */
function stepInto(at: unknown, step: string | number, sectionKey: string): Record<string | number, unknown> {
  const fits = Array.isArray(at) ? typeof step === "number" && Number.isInteger(step) && step >= 0 && step < at.length : isRecord(at) && typeof step === "string" && !UNSAFE_KEYS.has(step);
  if (!fits) throw createError("VALIDATION_ERROR", `The ${sectionKey} section has no ${JSON.stringify(step)} there. Read it with evidenceLibraries/assistant:draft for its shape.`);
  return at as Record<string | number, unknown>;
}

/** The value at a path in a section's settings: undefined when its last key isn't there. */
function valueAt(payload: unknown, path: Path, sectionKey: string): unknown {
  let at = payload;
  for (const step of path) {
    const container = stepInto(at, step, sectionKey);
    at = Object.prototype.hasOwnProperty.call(container, step) ? container[step] : undefined;
  }
  return at;
}

/** Whether a value holds an address of the library's own uploaded files, however deep: a logo, a photo, a document. */
const holdsUpload = (value: unknown, libraryId: Id<"evidenceLibraries">): boolean =>
  typeof value === "string" ? value.includes(evidenceLibraryUploadPrefix(libraryId)) : typeof value === "object" && value !== null && Object.values(value).some((inner) => holdsUpload(inner, libraryId));

/**
 * The draft's sections the changes touch, with the changes made in order, and the changes that
 * put them back in the order to make them: none when one can't be put back, a change in a section
 * the draft went without (`leftOut`). The draft's own values are copied, never changed in place.
 */
function changed(libraryId: Id<"evidenceLibraries">, read: DraftRead, changes: Change[]) {
  const sections = sectionsOf(read);
  const absent = leftOut(read);
  if (changes.length === 0 || changes.length > DRAFT_CHANGES_MAX) throw createError("VALIDATION_ERROR", `Make from 1 to ${DRAFT_CHANGES_MAX} changes at a time.`);
  const after = new Map<Change["sectionKey"], unknown>();
  const undo: Change[] = [];
  let lasting = false;
  for (const { sectionKey, path, value } of changes) {
    if (path.length > DRAFT_PATH_DEPTH) throw createError("VALIDATION_ERROR", `A path goes at most ${DRAFT_PATH_DEPTH} steps into a section.`);
    if (!after.has(sectionKey)) after.set(sectionKey, copy(sections.find((section) => section.sectionKey === sectionKey)?.payload));
    const was = valueAt(after.get(sectionKey), path, sectionKey);
    // The library's uploaded files are changed on its page, which also deletes the one a file replaces.
    if (holdsUpload(was, libraryId) || holdsUpload(value, libraryId)) {
      throw createError("VALIDATION_ERROR", `A change can't replace a value holding an uploaded file (a logo, a photo) in the ${sectionKey} section, or write one in. Change the values around it instead.`);
    }
    lasting ||= absent.has(sectionKey);
    if (path.length === 0) {
      if (value === undefined) throw createError("VALIDATION_ERROR", "A section stays in the draft. Set its settings instead.");
      after.set(sectionKey, copy(value));
    } else {
      const last = path[path.length - 1];
      const parent = stepInto(valueAt(after.get(sectionKey), path.slice(0, -1), sectionKey), last, sectionKey);
      if (value !== undefined) parent[last] = copy(value);
      else if (Array.isArray(parent)) throw createError("VALIDATION_ERROR", "An item is taken out of a list by setting the list whole.");
      else if (was === undefined) throw createError("VALIDATION_ERROR", `The ${sectionKey} section has no ${JSON.stringify(last)} to take out.`);
      else delete parent[last];
    }
    undo.unshift(was === undefined ? { sectionKey, path } : { sectionKey, path, value: copy(was) });
  }
  return { rows: [...after].map(([sectionKey, payload]) => ({ sectionKey, payload })), after, undo: lasting ? null : undo };
}

type FilePlace = Infer<typeof filePlaceValidator>;

/**
 * A place that holds one of a community's uploaded files, in the page's own draft, with the kind of file it takes.
 * It is read and set there, so the rows saved are the ones the configuration page would save.
 */
function fileAt(draft: ConfigurationDraft, at: FilePlace): { kind: "image" | "icon" | "shareImage" | "photo"; holds: () => string; set: (url: string) => void } {
  if (!("id" in at)) {
    const assets = draft.identity.assets;
    const kind = at.place === "shareImage" ? "shareImage" : at.place === "favicon" || at.place === "faviconDark" ? "icon" : "image";
    return { kind, holds: () => assets[at.place], set: (url) => void (assets[at.place] = url) };
  }
  if (at.place === "person") {
    const person = draft.home.people.find((row) => row.id === at.id);
    if (!person) throw createError("NOT_FOUND", "The homepage's team has no person with that id. Read the home section's `people` with evidenceLibraries/assistant:draft.");
    if (!isHandEntered(person.id)) throw createError("VALIDATION_ERROR", `Only someone written in by hand, whose id starts "${HAND_ENTERED_PREFIX}_", takes a photo here. Someone on the community's team shows their account's photo.`);
    return { kind: "photo", holds: () => person.photo, set: (url) => void (person.photo = url) };
  }
  const row = (at.place === "institution" ? draft.institutions : draft.footer.funders).find((candidate) => candidate.id === at.id);
  if (!row) throw createError("NOT_FOUND", at.place === "institution" ? "The community has no institution with that id. Read the institutions section with evidenceLibraries/assistant:draft." : "The footer has no funder with that id. Read the footer section's `funders` with evidenceLibraries/assistant:draft.");
  return { kind: "image", holds: () => row.logoUrl, set: (url) => void (row.logoUrl = url) };
}

/** What a place takes and holds now, for the action that stores a connection's file (./uploads.ts): refused here, before anything is stored, for anyone but an owner and for a place the draft hasn't got. */
export const filePlace = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), libraryId: v.id("evidenceLibraries"), at: filePlaceValidator },
  returns: v.object({ kind: v.union(v.literal("image"), v.literal("icon"), v.literal("shareImage"), v.literal("photo")), holds: v.string() }),
  handler: async (ctx, { userId, workspaceId, libraryId, at }) => {
    const actor = { userId, workspaceId };
    await ownerHere(ctx, actor, libraryId);
    const read = await draftOf(await signedInFor(ctx, actor, libraryId), libraryId);
    const place = fileAt(readDraft(read.sections as Parameters<typeof readDraft>[0]), at);
    return { kind: place.kind, holds: place.holds() };
  },
});

/**
 * Sets the file a place holds, or with an empty `url` takes it out, and saves the draft as the page's Save does: the
 * rows that changed, checked as the page checks them. `stale` is the files the saved draft pointed at and no longer
 * does, which the caller deletes, as the page does once its save is through.
 */
export const setFile = internalMutation({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), libraryId: v.id("evidenceLibraries"), at: filePlaceValidator, url: v.string(), expectedEditVersion: v.number() },
  returns: v.object({ editVersion: v.number(), problems: draftProblemsValidator, stale: v.array(v.string()) }),
  handler: async (ctx, { userId, workspaceId, libraryId, at, url, expectedEditVersion }) => {
    await ownerHere(ctx, { userId, workspaceId }, libraryId);
    const signedIn = await signedInFor(ctx, { userId, workspaceId }, libraryId);
    const read = await draftOf(signedIn, libraryId);
    const rows = read.sections as Parameters<typeof readDraft>[0];
    const saved = readDraft(rows);
    const draft = cloneDraft(saved);
    fileAt(draft, at).set(url);
    const sections = changedSectionRows(draft, rows, saved);
    if (!sections.length) return { editVersion: read.draft.editVersion, problems: await problemsOf(signedIn, libraryId, read.sections), stale: [] };
    const { editVersion } = await saveEvidenceLibraryDraftSections(signedIn, { libraryId, sections, expectedEditVersion });
    const after = new Set<string>(sections.map((section) => section.sectionKey));
    return { editVersion, problems: await problemsOf(signedIn, libraryId, [...read.sections.filter((section) => !after.has(section.sectionKey)), ...sections]), stale: staleUploads(draft, rows) };
  },
});

/** What the places changes touch hold, as a digest: an undo goes ahead only while they hold what its edit left. */
const heldAt = (payloadOf: (sectionKey: Change["sectionKey"]) => unknown, changes: Change[]) =>
  digestOpaqueToken(JSON.stringify(changes.map(({ sectionKey, path }) => {
    const value = valueAt(payloadOf(sectionKey), path, sectionKey);
    // A key that isn't there and one set to null are told apart.
    return value === undefined ? [] : [value];
  })));
/** An undo is kept only when it fits a step; its digest is always this long (SHA-256 in hex). */
const undoFits = (libraryId: Id<"evidenceLibraries">, undo: Change[]) => JSON.stringify({ libraryId, changes: undo, unchanged: "0".repeat(64) }).length <= STEP_TEXT_MAX;

/** The ids of the people in a home section's settings. */
const peopleIn = (home: unknown): string[] => {
  const people = typeof home === "object" && home !== null ? (home as { people?: unknown }).people : undefined;
  return Array.isArray(people) ? people.flatMap((person) => (typeof person === "object" && person !== null && typeof (person as { id?: unknown }).id === "string" ? [(person as { id: string }).id] : [])) : [];
};

/**
 * Refuses a person a change adds to the homepage's team who would never show there. Someone written in by hand has an
 * id the page gives (`custom_…`), and anyone else is someone on the community's team, by their account: the home page
 * leaves off an id that is neither (lib/evidence-libraries/configuration/assembly.ts `fillHomeTeam`). Someone already in
 * the list stays as they are, as on the page, which says they left the team.
 */
async function refuseStrangers(ctx: QueryCtx, libraryId: Id<"evidenceLibraries">, before: unknown, after: unknown) {
  const had = new Set(peopleIn(before));
  const added = peopleIn(after).filter((id) => !had.has(id) && !isHandEntered(id));
  if (!added.length) return;
  const library = await ctx.db.get("evidenceLibraries", libraryId);
  const team = new Set(library ? (await readLibraryPeople(ctx, library, { organizations: true })).flatMap(({ role, person }) => (role ? [person.clerkUserId] : [])) : []);
  const stranger = added.find((id) => !team.has(id));
  if (stranger !== undefined) {
    throw createError("VALIDATION_ERROR", `Nobody on the community's team has the id ${JSON.stringify(stranger)}, so the homepage would leave them off. Someone written in by hand takes an id starting "${HAND_ENTERED_PREFIX}_", such as "${HAND_ENTERED_PREFIX}_1", with their \`name\`; someone on the team is named by their \`clerkUserId\` from evidenceLibraries/assistant:team.`);
  }
}

export const editDraftAction = defineUserMutation({
  path: EDIT_PATH,
  description:
    "Changes an Evidence Community's draft settings, for an owner. Each change sets the value at a `path` inside one section (its keys and list places, as evidenceLibraries/assistant:draft shows the section), or with no `value` takes that key out; an empty path sets the section whole, and a list item is added or taken out by setting the list whole. " +
    "The homepage shows once `features.homePage` is true: until then the community's address opens its list of publications. It shows `identity.tagline` under the community's name and `home.intro` as its text. `identity.tagline` and `identity.description` also feed page titles and search results. " +
    "A second language in `localization.locales` gives visitors no way to pick it by itself: `features.languageSwitcher` does, once there are two. " +
    `In \`home.people\`, someone written in by hand has an \`id\` starting \`${HAND_ENTERED_PREFIX}_\` that no other row has, with their \`name\`; anyone else is someone on the community's team, by the \`clerkUserId\` evidenceLibraries/assistant:team gives them, whose account's name and photo the page shows in place of the row's. ` +
    "Give the draft's `expectedEditVersion` from that read (`unchanged` is Undo's own). The result is checked as the configuration page checks it, and a refusal says what's wrong. " +
    "Uploaded files (logos, photos, documents) are changed on the page: a change can't replace a value holding one or write one in. Nothing is public until the draft is put live with evidenceLibraries/assistant:putLive. Undo puts the values back, except in the homepage's answers (`home`) while none has been given yet: the first stays once it is in, so that change comes with no undo. " +
    "Returns `problems`, what the page flags on the draft after the change: fix any it made.",
  args: { libraryId: v.id("evidenceLibraries"), changes: draftChangesValidator, expectedEditVersion: v.optional(v.number()), unchanged: v.optional(v.string()) },
  returns: assistantEditResultValidator,
  spendsCredits: false,
  outsideEffect: false,
  undoable: true,
  // An edit that can't be put back, one in a section the draft went without or one too large for an undo, asks first.
  asksFirst: async (ctx, actor, { libraryId, changes }) => {
    const { undo } = changed(libraryId, await draftOf(await signedInFor(ctx, actor, libraryId), libraryId), changes);
    return !undo || !undoFits(libraryId, undo);
  },
  run: async (ctx, actor, { libraryId, changes, expectedEditVersion, unchanged }) => {
    if ((expectedEditVersion === undefined) === (unchanged === undefined)) throw createError("VALIDATION_ERROR", "Give the draft's expectedEditVersion from evidenceLibraries/assistant:draft.");
    const signedIn = await signedInFor(ctx, actor, libraryId);
    const draft = await draftOf(signedIn, libraryId);
    // An undo checks the places it puts back, not the draft's version: other edits undone before it, newest first, moved that on.
    if (unchanged !== undefined) {
      const sections = sectionsOf(draft);
      const held = await heldAt((key) => sections.find((section) => section.sectionKey === key)?.payload, changes).catch(() => null);
      if (held !== unchanged) throw createError("CONFLICT", "The community's draft has changed there since, so this can't be undone. Change it on its configuration page.");
    }
    const { rows: touched, after, undo } = changed(libraryId, draft, changes);
    // An undo puts back what the draft held, its digest says nothing changed since, and a member who has left is put back as they were.
    if (unchanged === undefined && after.has("home")) await refuseStrangers(signedIn, libraryId, sectionsOf(draft).find((section) => section.sectionKey === "home")?.payload, after.get("home"));
    const rows = [...touched, ...firstRows(draft).filter((row) => !after.has(row.sectionKey))];
    const { editVersion } = await saveEvidenceLibraryDraftSections(signedIn, { libraryId, sections: rows, expectedEditVersion: expectedEditVersion ?? draft.draft.editVersion });
    const kept = undo && undoFits(libraryId, undo) ? { libraryId, changes: undo, unchanged: await heldAt((key) => after.get(key), undo) } : null;
    // What the page now flags, so a change that leaves a card wanting is seen.
    const saved = new Set<string>(rows.map((row) => row.sectionKey));
    const problems = await problemsOf(signedIn, libraryId, [...draft.sections.filter((section) => !saved.has(section.sectionKey)), ...rows]);
    return { editVersion, problems, ...(kept ? { undo: { path: EDIT_PATH, args: kept } } : {}) };
  },
});
export const editDraft = userMutation(editDraftAction);
export const editDraftForAssistant = assistantMutation(editDraftAction);

const roleValidator = v.union(v.literal("editor"), v.literal("creator"));
/** What a team change is: other people see it, and nothing puts it back by itself, so it's asked about every time. */
const teamChange = { spendsCredits: false, outsideEffect: true, undoable: false } as const;

export const addMemberAction = defineUserMutation({
  path: "evidenceLibraries/assistant:addMember",
  description:
    "Gives a member of the community's organization a role on it, for an owner: editor (changes its records) or creator (adds them), by the email organizations/queries:members lists them with. " +
    "Someone outside the organization is invited with evidenceLibraries/assistant:invite. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), email: v.string(), role: roleValidator },
  returns: v.null(),
  ...teamChange,
  run: async (ctx, actor, { libraryId, email, role }) => {
    const signedIn = await signedInFor(ctx, actor, libraryId);
    const access = await readEvidenceLibraryAccess(signedIn, libraryId, "manage");
    if (!access?.organization) throw createError("FORBIDDEN", "Only an owner of the community changes its team.");
    const clerkUserId = await memberIdWithEmail(ctx, access.organization._id, email);
    if (!clerkUserId) throw createError("NOT_FOUND", "No member of the community's organization has that email. Someone outside it is invited on the community's page.");
    return await addLibraryMember(signedIn, { libraryId, clerkUserId, role });
  },
});
export const setVisibilityAction = defineUserMutation({
  path: "evidenceLibraries/assistant:setVisibility",
  description:
    "Says whether an Evidence Community is listed in the public directory of communities, for an owner: `public` lists it, `unlisted` leaves it out. " +
    "It decides only the listing: the community's site stays open to anyone with its address either way.",
  args: { libraryId: v.id("evidenceLibraries"), visibility: v.union(v.literal("public"), v.literal("unlisted")) },
  returns: v.null(),
  spendsCredits: false,
  outsideEffect: false,
  undoable: false,
  run: async (ctx, actor, { libraryId, visibility }) => {
    if (!(await readEvidenceLibraryAccess(await signedInFor(ctx, actor, libraryId), libraryId, "manage"))) throw createError("FORBIDDEN", "Only an owner of the community changes whether it's listed.");
    await ctx.db.patch("evidenceLibraries", libraryId, { unlisted: visibility === "unlisted" ? true : undefined });
    return null;
  },
});
export const setVisibility = userMutation(setVisibilityAction);
export const setVisibilityForAssistant = assistantMutation(setVisibilityAction);

export const addMember = userMutation(addMemberAction);
export const addMemberForAssistant = assistantMutation(addMemberAction);

export const changeRoleAction = defineUserMutation({
  path: "evidenceLibraries/assistant:changeRole",
  description: "Changes the role of someone the community's team lists, for an owner: editor or creator, by the `clerkUserId` evidenceLibraries/assistant:team gives. Its owners' access is the organization's to change. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), clerkUserId: v.string(), role: roleValidator },
  returns: v.null(),
  ...teamChange,
  run: async (ctx, actor, args) => await changeLibraryRole(await signedInFor(ctx, actor, args.libraryId), args),
});
export const changeRole = userMutation(changeRoleAction);
export const changeRoleForAssistant = assistantMutation(changeRoleAction);

export const removeMemberAction = defineUserMutation({
  path: "evidenceLibraries/assistant:removeMember",
  description: "Takes someone's role on the community away, for an owner, by the `clerkUserId` evidenceLibraries/assistant:team gives. Its owners' access is the organization's to change. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), clerkUserId: v.string() },
  returns: v.null(),
  ...teamChange,
  run: async (ctx, actor, args) => await removeLibraryMember(await signedInFor(ctx, actor, args.libraryId), args),
});
export const removeMember = userMutation(removeMemberAction);
export const removeMemberForAssistant = assistantMutation(removeMemberAction);

/** Who acts and where, as an action passes them to a query: nothing else of the actor. */
const where = ({ userId, workspaceId }: InWorkspace) => ({ userId, workspaceId });

/** Refuses a community the person has no role on (`signedInFor`), for an action, which reads through a query. */
export const seen = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), libraryId: v.id("evidenceLibraries") },
  returns: v.null(),
  handler: async (ctx, { libraryId, ...actor }) => {
    await signedInFor(ctx, actor, libraryId);
    return null;
  },
});

const roleOrNone = v.optional(v.union(roleValidator, v.null()));

export const inviteAction = defineChangingAction({
  path: "evidenceLibraries/assistant:invite",
  description:
    "Invites someone to a community's team by email, for an owner: editor (changes its records) or creator (adds them). They get an email, and see it under invitations once they sign in with that address. " +
    "A member of the community's organization is added directly with evidenceLibraries/assistant:addMember. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), email: v.string(), role: roleValidator },
  returns: v.null(),
  ...teamChange,
  check: async (ctx, actor, { libraryId }) => await ownerHere(ctx, actor, libraryId),
  run: async (ctx, actor, args): Promise<null> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.seen, { ...where(actor), libraryId: args.libraryId });
    return await ctx.runAction(internal.evidenceLibraries.invitationActions.inviteFor, { ...args, actingAs: actor.userId });
  },
});
export const invite = userAction(inviteAction);
export const inviteForAssistant = assistantAction(inviteAction);

export const changeInvitationAction = defineUserMutation({
  path: "evidenceLibraries/assistant:changeInvitation",
  description: "Changes the role an invitation to a community still waiting gives, or with `cancel` withdraws it, for an owner, by the invitation's ID evidenceLibraries/assistant:team lists. Asks the person first.",
  args: { invitationId: v.id("itemInvitations"), role: roleOrNone, cancel: v.optional(v.union(v.boolean(), v.null())) },
  returns: v.null(),
  ...teamChange,
  run: async (ctx, actor, { invitationId, role, cancel }) => {
    const { library } = await waitingInvitation(ctx, invitationId);
    return await changeLibraryInvitation(await signedInFor(ctx, actor, library._id), { invitationId, ...(role ? { role } : {}), ...(cancel ? { cancel } : {}) });
  },
});
export const changeInvitation = userMutation(changeInvitationAction);
export const changeInvitationForAssistant = assistantMutation(changeInvitationAction);

export const invitationsAction = defineUserQuery({
  path: "evidenceLibraries/assistant:invitations",
  description:
    "Lists the invitations to Evidence Communities waiting for the person: each one's ID, the community, its organization and the role it gives. Answer one with evidenceLibraries/assistant:answerInvitation. " +
    "Empty in an organization: what's offered to someone is in their own workspace.",
  args: {},
  returns: pendingInvitationsValidator,
  run: async (ctx, actor) => ((await inOwnWorkspace(ctx, actor)) ? await readPendingLibraryInvitations(ctx, await personOf(ctx, actor.userId)) : []),
});
export const invitations = userQuery(invitationsAction);
export const invitationsForAssistant = assistantQuery(invitationsAction);

export const answerInvitationAction = defineChangingAction({
  path: "evidenceLibraries/assistant:answerInvitation",
  description: "Accepts or declines an invitation to an Evidence Community waiting for the person, by its ID evidenceLibraries/assistant:invitations gives. It must be to an address their account has verified. One for an organization (`toOrganization`) is accepted for an organization the person is an admin of: give its ID as `organizationId` (organizations/queries:workspaces lists theirs, with their role). Done in their own workspace; asks the person first.",
  args: { invitationId: v.id("itemInvitations"), accept: v.boolean(), organizationId: v.optional(v.id("organizations")) },
  returns: v.null(),
  spendsCredits: false,
  // The library's owners see who joined, and nothing takes an answer back.
  outsideEffect: true,
  undoable: false,
  check: async (ctx, actor, { invitationId }) => {
    if (!(await inOwnWorkspace(ctx, actor))) throw createError("VALIDATION_ERROR", "An invitation is answered in the person's own workspace. Switch to it, then ask again.");
    await waitingInvitation(ctx, invitationId);
  },
  run: async (ctx, actor, args): Promise<null> => {
    const own: boolean = await ctx.runQuery(internal.evidenceLibraries.assistant.ownWorkspace, where(actor));
    if (!own) throw createError("VALIDATION_ERROR", "An invitation is answered in the person's own workspace. Switch to it, then ask again.");
    return await ctx.runAction(internal.evidenceLibraries.invitationActions.respondFor, { ...args, actingAs: actor.userId });
  },
});
export const answerInvitation = userAction(answerInvitationAction);
export const answerInvitationForAssistant = assistantAction(answerInvitationAction);

/** Whether the reply runs in the person's own workspace, for an action. */
export const ownWorkspace = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces") },
  returns: v.boolean(),
  handler: async (ctx, actor) => await inOwnWorkspace(ctx, actor),
});

export const startLibraryAction = defineChangingAction({
  path: "evidenceLibraries/assistant:startLibrary",
  description:
    "Starts a new Evidence Community as a draft in the workspace the reply runs in, for someone who may create one there (their own workspace, or an organization they're an admin of, with Evidence Communities on for it): reserves the address its name gives and makes its draft settings, which evidenceLibraries/assistant:editDraft then changes. " +
    "Nothing is public until the draft is put live, on the community's page. Asks the person first.",
  args: { name: v.string() },
  returns: addressReservedValidator,
  spendsCredits: false,
  // It takes an address and a place among the workspace's communities, and nothing gives them back by itself.
  outsideEffect: true,
  undoable: false,
  check: async (ctx, actor) => {
    await requireCommunityWorkspace(await asSignedIn(ctx, await personOf(ctx, actor.userId)), actor.workspaceId);
  },
  run: async (ctx, actor, { name }): Promise<Infer<typeof addressReservedValidator>> => {
    const reserved = await ctx.runAction(internal.evidenceLibraries.addressActions.reserveAddressFor, { name, workspaceId: actor.workspaceId, actingAs: actor.userId });
    // One not made is a failed step, never a done one.
    if (reserved.status === "reserved") return reserved;
    throw createError(
      "CONFLICT",
      reserved.status === "name-taken"
        ? "This workspace already has a community with that name. Pick another."
        : reserved.status === "address-taken"
          ? "Someone took that address while it was being reserved. Try again."
          : reserved.reason === "check-failed"
            ? "The address couldn't be checked just now. Try again in a moment."
            : "No free address was found for that name. Pick another.",
    );
  },
});
export const startLibrary = userAction(startLibraryAction);
export const startLibraryForAssistant = assistantAction(startLibraryAction);

export const sourcesAction = defineUserQuery({
  path: "evidenceLibraries/assistant:sources",
  description: "Reads how a community's sources last ran, as the running community reported it: each source's key, state, counts and error. Retry one with evidenceLibraries/assistant:syncSource. Null before its first report.",
  args: { libraryId: v.id("evidenceLibraries") },
  returns: sourceStatusReadValidator,
  run: async (ctx, actor, { libraryId }) => await readSourceStatus(await signedInFor(ctx, actor, libraryId), libraryId),
});
export const sources = userQuery(sourcesAction);
export const sourcesForAssistant = assistantQuery(sourcesAction);

/** A page of a running library's own list, as the assistant asks for it: from `cursor`, with `continueCursor` for the next. */
const pageArgs = { libraryId: v.id("evidenceLibraries"), query: v.optional(v.union(v.string(), v.null())), cursor: v.optional(v.union(v.string(), v.null())) };
const pageOf = ({ cursor }: { cursor?: string | null }) => ({ numItems: RUNTIME_READ_PAGE_SIZE, cursor: cursor ?? null });
const running = { spendsCredits: false, outsideEffect: false, undoable: true } as const;
const collectionsPage = runtimePage(runtimeCollectionValidator);
const institutionsPage = runtimePage(runtimeInstitutionValidator);
const publicationsPage = runtimePage(reviewedPublicationValidator);
const publicationRead = v.union(reviewedPublicationValidator, v.null());


export const runningCollectionsAction = defineUserAction({
  path: "evidenceLibraries/assistant:runningCollections",
  description: `Lists the collections the running community shows, ${RUNTIME_READ_PAGE_SIZE} a page, searched by \`query\`: each one's ID, title, record count, source and the collection it sits in. \`reason: "not-set-up"\` when the community isn't running yet.`,
  args: pageArgs,
  returns: collectionsPage,
  ...running,
  run: async (ctx, actor, { libraryId, query, cursor }): Promise<Infer<typeof collectionsPage>> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.seen, { ...where(actor), libraryId });
    return await ctx.runAction(internal.zotero.runtimeReadActions.listCollectionsFor, { libraryId, ...(query ? { query } : {}), paginationOpts: pageOf({ cursor }), actingAs: actor.userId });
  },
});
export const runningCollections = userAction(runningCollectionsAction);
export const runningCollectionsForAssistant = assistantAction(runningCollectionsAction);

export const runningInstitutionsAction = defineUserAction({
  path: "evidenceLibraries/assistant:runningInstitutions",
  description: `Lists the institutions named on the running community's records, ${RUNTIME_READ_PAGE_SIZE} a page, searched by \`query\`, most records first or by \`sort\` "name": each one's name and record count.`,
  args: { ...pageArgs, sort: v.optional(v.union(v.literal("count"), v.literal("name"), v.null())) },
  returns: institutionsPage,
  ...running,
  run: async (ctx, actor, { libraryId, query, cursor, sort }): Promise<Infer<typeof institutionsPage>> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.seen, { ...where(actor), libraryId });
    return await ctx.runAction(internal.zotero.runtimeReadActions.listInstitutionsFor, { libraryId, ...(query ? { query } : {}), ...(sort ? { sort, direction: sort === "name" ? "asc" as const : "desc" as const } : {}), paginationOpts: pageOf({ cursor }), actingAs: actor.userId });
  },
});
export const runningInstitutions = userAction(runningInstitutionsAction);
export const runningInstitutionsForAssistant = assistantAction(runningInstitutionsAction);

export const runningPublicationsAction = defineUserAction({
  path: "evidenceLibraries/assistant:runningPublications",
  description: `Lists the running community's publications with a PDF, ${RUNTIME_READ_PAGE_SIZE} a page, searched by \`query\`: each one's key, title, date, reviewer and whether it's reviewed. One by its key is evidenceLibraries/assistant:runningPublication.`,
  args: pageArgs,
  returns: publicationsPage,
  ...running,
  run: async (ctx, actor, { libraryId, query, cursor }): Promise<Infer<typeof publicationsPage>> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.seen, { ...where(actor), libraryId });
    return await ctx.runAction(internal.zotero.runtimeReadActions.listPublicationsFor, { libraryId, ...(query ? { query } : {}), paginationOpts: pageOf({ cursor }), actingAs: actor.userId });
  },
});
export const runningPublications = userAction(runningPublicationsAction);
export const runningPublicationsForAssistant = assistantAction(runningPublicationsAction);

export const runningPublicationAction = defineUserAction({
  path: "evidenceLibraries/assistant:runningPublication",
  description: "Reads one of the running community's publications by its key: its title, date, reviewer and whether it's reviewed. Null when the community has none with that key.",
  args: { libraryId: v.id("evidenceLibraries"), key: v.string() },
  returns: publicationRead,
  ...running,
  run: async (ctx, actor, args): Promise<Infer<typeof publicationRead>> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.seen, { ...where(actor), libraryId: args.libraryId });
    return await ctx.runAction(internal.zotero.runtimeReadActions.readPublicationFor, { ...args, actingAs: actor.userId });
  },
});
export const runningPublication = userAction(runningPublicationAction);
export const runningPublicationForAssistant = assistantAction(runningPublicationAction);

export const syncSourceAction = defineChangingAction({
  path: "evidenceLibraries/assistant:syncSource",
  description: "Asks the running community to run one of its sources again now, by the key evidenceLibraries/assistant:sources gives: an import that failed is retried within seconds. For an owner; asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), sourceKey: v.string() },
  returns: v.null(),
  spendsCredits: false,
  // The library's records change for everyone who reads it.
  outsideEffect: true,
  undoable: false,
  check: async (ctx, actor, { libraryId }) => await ownerHere(ctx, actor, libraryId),
  run: async (ctx, actor, args): Promise<null> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.seen, { ...where(actor), libraryId: args.libraryId });
    const ran: { reason?: "not-set-up" } = await ctx.runAction(internal.zotero.runtimeReadActions.requestSourceRunFor, { ...args, actingAs: actor.userId });
    if (ran.reason) throw createError("CONFLICT", "The community isn't running yet, so there's no import to retry.");
    return null;
  },
});
export const syncSource = userAction(syncSourceAction);
export const syncSourceForAssistant = assistantAction(syncSourceAction);

/** A screening subject as the library takes one: written, and at most 1,000 characters. */
function screeningSubject(subject: string) {
  const trimmed = subject.trim();
  if (!trimmed || trimmed.length > 1_000) throw createError("VALIDATION_ERROR", "Write the subject to screen for, up to 1,000 characters.");
  return trimmed;
}

export const screeningRequestAction = defineUserQuery({
  path: "evidenceLibraries/assistant:screeningRequest",
  description: "Reads an owner's request to grade a screening source's records: the subject it asked for, whether the community took it (`sent`), and why the community refused it, if it did. Null when none waits. Progress once the community grades shows in evidenceLibraries/assistant:sources.",
  args: { libraryId: v.id("evidenceLibraries"), sourceKey: v.string() },
  returns: v.union(v.null(), v.object({ subject: v.string(), sent: v.boolean(), error: v.union(v.string(), v.null()) })),
  run: async (ctx, actor, { libraryId, sourceKey }) => {
    await requireEvidenceLibraryAccess(await signedInFor(ctx, actor, libraryId), libraryId, "view");
    const request = await readScreeningRequest(ctx, libraryId, sourceKey);
    return request ? { subject: request.subject, sent: request.sentAt !== undefined, error: request.error ?? null } : null;
  },
});
export const screeningRequest = userQuery(screeningRequestAction);
export const screeningRequestForAssistant = assistantQuery(screeningRequestAction);

export const gradeSourceAction = defineUserMutation({
  path: "evidenceLibraries/assistant:gradeSource",
  description: "Asks the running community to grade a screening source's records against `subject`, the source's subject in the settings: the records it held before it screened, or all of them after a new subject. A new subject reaches the community when the settings are activated; the request waits until the community reports it, then goes. Spends on the community's own OpenRouter key. For an owner; asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), sourceKey: v.string(), subject: v.string() },
  returns: v.null(),
  spendsCredits: false,
  // The library reads its records on its own OpenRouter key, and may keep some out of the library.
  outsideEffect: true,
  undoable: false,
  run: async (ctx, actor, { libraryId, sourceKey, subject }) => {
    await requireEvidenceLibraryAccess(await signedInFor(ctx, actor, libraryId), libraryId, "manage");
    await requestScreeningGrade(ctx, { libraryId, sourceKey, subject: screeningSubject(subject), requestedBy: actor.userId });
    return null;
  },
});
export const gradeSource = userMutation(gradeSourceAction);
export const gradeSourceForAssistant = assistantMutation(gradeSourceAction);

const trialResult = v.union(screeningTrialValidator, v.object({ reason: notSetUpValidator }));
export const trySourceSubjectAction = defineUserAction({
  path: "evidenceLibraries/assistant:trySourceSubject",
  description: "Has the running community grade 200 of a source's records, picked at random, against a proposed screening subject, and keep nothing: their grades now and with it (about, touches, passing, notAbout) and how many would change. Takes about a minute and spends a few cents at most on the community's own OpenRouter key. For an owner. `reason: \"not-set-up\"` when the community isn't running yet.",
  args: { libraryId: v.id("evidenceLibraries"), sourceKey: v.string(), subject: v.string() },
  returns: trialResult,
  spendsCredits: false,
  outsideEffect: true,
  undoable: false,
  check: async (ctx, actor, { libraryId }) => await ownerHere(ctx, actor, libraryId),
  run: async (ctx, actor, { libraryId, sourceKey, subject }): Promise<Infer<typeof trialResult>> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.seen, { ...where(actor), libraryId });
    return await ctx.runAction(internal.zotero.runtimeReadActions.trySubjectFor, { libraryId, sourceKey, subject: screeningSubject(subject), actingAs: actor.userId });
  },
});
export const trySourceSubject = userAction(trySourceSubjectAction);
export const trySourceSubjectForAssistant = assistantAction(trySourceSubjectAction);


// Papers added to a community by DOI, OpenAlex ID or link (OS-29, #1122): looked up, added, and listed on its Sources
// tab. Its owners and editors publish them or send them to its review queue; its creators send them to the queue.

/** A paper by its OpenAlex work, its DOI, or a `link`: any address that names one, Openscholar's paper pages and a community's record pages included. */
const paperReferences = v.array(v.object({ openalexId: v.optional(v.union(v.string(), v.null())), doi: v.optional(v.union(v.string(), v.null())), link: v.optional(v.union(v.string(), v.null())) }));
type PaperReference = Infer<typeof paperReferences>[number];

/**
 * The papers a call names, as a community takes them: a link, or an ID given as a link, is followed to its OpenAlex
 * work or DOI (./paperLinks.ts); one Openscholar finds nothing at is answered as not found in its place, unsent.
 * `ask` sends the rest and answers each by its place among them.
 */
async function withLinksFollowed<Answer extends { at: number }>(ctx: ActionCtx, actor: InWorkspace, papers: PaperReference[], ask: (papers: PaperIds[]) => Promise<Answer[]>): Promise<Array<Answer | { at: number; outcome: "not_found"; message: string }>> {
  if (papers.length > ADDED_PAPERS_MAX) throw createError("VALIDATION_ERROR", `Give at most ${ADDED_PAPERS_MAX} papers at once.`);
  let spend: ((pages: number) => Promise<boolean>) | null = null;
  const reads = async (pages: number) => {
    if (!spend) {
      const person: { clerkId: string } | null = await ctx.runQuery(internal.users.internal.getUserById, { userId: actor.userId });
      if (!person) throw createError("UNAUTHENTICATED", "Authentication required");
      spend = spender(ctx, person.clerkId);
    }
    return await spend(pages);
  };
  const ids = await Promise.all(papers.map(async (paper): Promise<PaperIds | null> => {
    const work = paper.openalexId ? openalexWork(paper.openalexId) : null;
    if (!paper.link && (work || !paper.openalexId)) return { openalexId: work, doi: paper.doi ?? null };
    return await paperOfLink(ctx, (paper.link ?? paper.openalexId)!, reads);
  }));
  const sent = ids.flatMap((paper, at) => (paper ? [{ at, paper }] : []));
  const answers = sent.length ? await ask(sent.map(({ paper }) => paper)) : [];
  const missing = ids.flatMap((paper, at) => (paper ? [] : [{ at, outcome: "not_found" as const, message: "Openscholar finds no paper at this address." }]));
  return [...answers.map((answer) => ({ ...answer, at: sent[answer.at]!.at })), ...missing].sort((a, b) => a.at - b.at);
}
const teamRole = v.union(v.literal("owner"), v.literal("editor"), v.literal("creator"));

/** The person's role on a community, whichever workspace the reply runs in, and their name for its review queue; refused without one. */
export const paperSender = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), libraryId: v.id("evidenceLibraries") },
  returns: v.object({ role: v.union(teamRole, v.literal("reader")), name: v.union(v.string(), v.null()), email: v.union(v.string(), v.null()) }),
  handler: async (ctx, { libraryId, ...actor }) => await paperSenderOf(ctx, actor, libraryId),
});

async function paperSenderOf(ctx: QueryCtx, actor: InWorkspace, libraryId: Id<"evidenceLibraries">): Promise<{ role: "owner" | "editor" | "creator" | "reader"; name: string | null; email: string | null }> {
  const person = await personOf(ctx, actor.userId);
  const name = [person.firstName, person.lastName].filter(Boolean).join(" ").trim() || null;
  // The community shows it only to the Editors and Owners who decide a paper this person sends (new-el#881).
  const email = person.email || null;
  const access = await readEvidenceLibraryAccess(await asSignedIn(ctx, person), libraryId, "view");
  if (access && access.role !== "viewer") return { role: access.role, name, email };
  // Anyone signed in suggests papers to a public community: they go to its review queue (#777).
  const library = await ctx.db.get("evidenceLibraries", libraryId);
  // Public as the directory lists it: running, listed, and its owner's account still active.
  const owner = library?.state === "active" && !library.unlisted ? await libraryOwner(ctx, library) : null;
  if (owner && ownerActive(owner)) return { role: "reader", name, email };
  throw createError("FORBIDDEN", "Only the community's team adds papers to it.");
}

/** The community's team: its list of added papers is theirs to read. */
async function paperTeamOf(ctx: QueryCtx, actor: InWorkspace, libraryId: Id<"evidenceLibraries">) {
  const sender = await paperSenderOf(ctx, actor, libraryId);
  if (sender.role === "reader") throw createError("FORBIDDEN", "Only the community's team reads its added papers.");
  return sender;
}

export const paperTeam = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), libraryId: v.id("evidenceLibraries") },
  returns: v.null(),
  handler: async (ctx, { libraryId, ...actor }) => {
    await paperTeamOf(ctx, actor, libraryId);
    return null;
  },
});

export const previewPapersAction = defineUserAction({
  path: "evidenceLibraries/assistant:previewPapers",
  description:
    "Looks papers up for a community by DOI, OpenAlex ID or `link` (any address that names a paper: OpenAlex, doi.org, Openscholar's paper pages, a community's record page), up to 100, without adding them: each one's title, authors and year, how it was found (OpenAlex, or its DOI alone), and whether it's new to the community, already in it, waiting in its review queue or not found. " +
    "Add them with evidenceLibraries/assistant:addPapers.",
  args: { libraryId: v.id("evidenceLibraries"), papers: paperReferences },
  returns: paperPreviewsValidator,
  ...running,
  check: async (ctx, actor, { libraryId }) => void (await paperSenderOf(ctx, actor, libraryId)),
  run: async (ctx, actor, { libraryId, papers }): Promise<Infer<typeof paperPreviewsValidator>> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.paperSender, { ...where(actor), libraryId });
    return await withLinksFollowed(ctx, actor, papers, (sent) => ctx.runAction(internal.evidenceLibraries.sourceActions.previewPapers, { libraryId, papers: sent }));
  },
});
export const previewPapers = userAction(previewPapersAction);
export const previewPapersForAssistant = assistantAction(previewPapersAction);

export const addPapersAction = defineChangingAction({
  path: "evidenceLibraries/assistant:addPapers",
  description:
    "Adds papers to a community by DOI, OpenAlex ID or `link` (any address that names a paper: OpenAlex, doi.org, Openscholar's paper pages, a community's record page), up to 100, kept up to date from OpenAlex afterwards. With `publish`, an owner or editor puts them live at once; otherwise, and always for a creator or anyone outside the team (who may suggest papers to a public community, up to 50 a day), they wait in the community's review queue. " +
    "`requestId` is any ID for this request: sent again, it adds nothing twice. Each paper's answer: added, queued, returned (its review was returned or withdrawn), already in the community, not found, or failed. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), papers: paperReferences, publish: v.boolean(), requestId: v.string() },
  returns: papersAddedValidator,
  spendsCredits: false,
  outsideEffect: true,
  undoable: false,
  check: async (ctx, actor, { libraryId, publish }) => {
    const { role } = await paperSenderOf(ctx, actor, libraryId);
    if (publish && (role === "creator" || role === "reader")) throw createError("FORBIDDEN", "Only an owner or editor publishes papers: send them to the review queue instead.");
  },
  run: async (ctx, actor, args): Promise<Infer<typeof papersAddedValidator>> => {
    const sender: { role: "owner" | "editor" | "creator" | "reader"; name: string | null; email: string | null } = await ctx.runQuery(internal.evidenceLibraries.assistant.paperSender, { ...where(actor), libraryId: args.libraryId });
    if (args.publish && (sender.role === "creator" || sender.role === "reader")) throw createError("FORBIDDEN", "Only an owner or editor publishes papers: send them to the review queue instead.");
    const results = await withLinksFollowed(ctx, actor, args.papers, (papers) => ctx.runAction(internal.evidenceLibraries.sourceActions.addPapers, { ...args, papers, userId: actor.userId, ...sender }));
    // What went on, the person's Your submissions lists: published, or waiting in the review queue.
    const papers = results.flatMap((result) =>
      (result.outcome === "added" || result.outcome === "queued") && result.itemKey && result.paper
        ? [{ itemKey: result.itemKey, ...result.paper, status: result.outcome === "added" ? ("published" as const) : ("queued" as const) }]
        : [],
    );
    if (papers.length) await ctx.runMutation(internal.evidenceLibraries.submissions.recordSent, { userId: actor.userId, libraryId: args.libraryId, requestId: args.requestId, papers });
    return results;
  },
});
export const addPapers = userAction(addPapersAction);
export const addPapersForAssistant = assistantAction(addPapersAction);

export const addedPapersAction = defineUserAction({
  path: "evidenceLibraries/assistant:addedPapers",
  description:
    "Lists the papers added to a community by DOI or OpenAlex ID, newest first, `limit` (up to 100) a page from `cursor`: each one's title, authors, year, DOI, OpenAlex ID, where it stands (live, DOI only while OpenAlex doesn't have it, waiting in the review queue, or returned with the reviewer's note) and whether the person sent it; how many are live and waiting; and whether the source is paused and fetches PDFs.",
  args: { libraryId: v.id("evidenceLibraries"), cursor: v.optional(v.union(v.string(), v.null())), limit: v.optional(v.union(v.number(), v.null())) },
  returns: addedPapersPageValidator,
  ...running,
  check: async (ctx, actor, { libraryId }) => void (await paperTeamOf(ctx, actor, libraryId)),
  run: async (ctx, actor, { libraryId, cursor, limit }): Promise<Infer<typeof addedPapersPageValidator>> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.paperTeam, { ...where(actor), libraryId });
    return await ctx.runAction(internal.evidenceLibraries.sourceActions.listPapers, { libraryId, userId: actor.userId, cursor: cursor ?? null, limit: limit ?? 20 });
  },
});
export const addedPapers = userAction(addedPapersAction);
export const addedPapersForAssistant = assistantAction(addedPapersAction);

export const removeAddedPaperAction = defineChangingAction({
  path: "evidenceLibraries/assistant:removeAddedPaper",
  description:
    "Takes a paper added by DOI or OpenAlex ID off a community, by its `itemKey` from evidenceLibraries/assistant:addedPapers. One waiting in the review queue is withdrawn, which a creator may do only for papers they sent; one live on the community is unpublished, which only an owner or editor may do. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), itemKey: v.string() },
  returns: v.union(v.literal("withdrawn"), v.literal("removed")),
  spendsCredits: false,
  outsideEffect: true,
  undoable: false,
  check: async (ctx, actor, { libraryId }) => void (await paperSenderOf(ctx, actor, libraryId)),
  run: async (ctx, actor, { libraryId, itemKey }): Promise<"withdrawn" | "removed"> => {
    const sender: { role: "owner" | "editor" | "creator" | "reader"; name: string | null; email: string | null } = await ctx.runQuery(internal.evidenceLibraries.assistant.paperSender, { ...where(actor), libraryId });
    const outcome = await ctx.runAction(internal.evidenceLibraries.sourceActions.removePaper, { libraryId, userId: actor.userId, itemKey, role: sender.role, name: sender.name });
    // Withdrawn from the queue or taken off the community, a paper they sent is no longer theirs there: their Your submissions says so.
    await ctx.runMutation(internal.evidenceLibraries.submissions.forgetSent, { userId: actor.userId, libraryId, itemKey, outcome });
    return outcome;
  },
});
export const removeAddedPaper = userAction(removeAddedPaperAction);
export const removeAddedPaperForAssistant = assistantAction(removeAddedPaperAction);

/** The owner's alone, as the rest of the community's settings are. */
async function ownerOf(ctx: QueryCtx, actor: InWorkspace, libraryId: Id<"evidenceLibraries">) {
  const { role } = await paperSenderOf(ctx, actor, libraryId);
  if (role !== "owner") throw createError("FORBIDDEN", "Only the community's owner pauses its added papers or turns their PDFs on or off.");
}

export const paperOwner = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), libraryId: v.id("evidenceLibraries") },
  returns: v.null(),
  handler: async (ctx, { libraryId, ...actor }) => {
    await ownerOf(ctx, actor, libraryId);
    return null;
  },
});

export const setAddedPapersSettingsAction = defineChangingAction({
  path: "evidenceLibraries/assistant:setAddedPapersSettings",
  description:
    "Pauses or resumes a community's Added papers source (`enabled`), or turns fetching its papers' PDFs on or off (`downloadPdfs`). Takes effect at once, without publishing the settings. Only the owner may. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), enabled: v.optional(v.boolean()), downloadPdfs: v.optional(v.boolean()) },
  returns: addedPapersSettingsValidator,
  spendsCredits: false,
  outsideEffect: true,
  undoable: false,
  check: async (ctx, actor, { libraryId }) => ownerOf(ctx, actor, libraryId),
  run: async (ctx, actor, { libraryId, ...change }): Promise<Infer<typeof addedPapersSettingsValidator>> => {
    await ctx.runQuery(internal.evidenceLibraries.assistant.paperOwner, { ...where(actor), libraryId });
    return await ctx.runAction(internal.evidenceLibraries.sourceActions.setPaperSettings, { libraryId, ...change });
  },
});
export const setAddedPapersSettings = userAction(setAddedPapersSettingsAction);
export const setAddedPapersSettingsForAssistant = assistantAction(setAddedPapersSettingsAction);

export const connectCollectionAction = defineUserMutation({
  path: "evidenceLibraries/assistant:connectCollection",
  description:
    "Adds one of the person's own Openscholar collections to an Evidence Community's sources, for an owner, as its configuration page does: the community may then read the collection, and the draft's `sources` section lists it. " +
    "The collection's papers reach the community once the draft is put live with evidenceLibraries/assistant:putLive. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), collectionId: v.id("collections") },
  returns: collectionConnectedValidator,
  spendsCredits: false,
  // The community's team sees the collection's papers, and nothing takes the connection back.
  outsideEffect: true,
  undoable: false,
  run: async (ctx, actor, { libraryId, collectionId }) => {
    const signedIn = await signedInFor(ctx, actor, libraryId);
    const connected = await connectCollectionTo(signedIn, { libraryId, collectionId });
    const draft = await draftOf(signedIn, libraryId);
    const { sources } = readDraft(draft.sections as Parameters<typeof readDraft>[0]);
    if (!sources.some((source) => source.provider === "openscholar" && source.collectionId === collectionId)) {
      // Collections read OpenAlex with the key the community's other OpenAlex sources use.
      const keyMode = sources.filter(readsOpenAlexWorks).some((source) => source.settings.apiKeyMode === "custom") ? "custom" : "platform";
      const saved = draft.sections.find((section) => section.sectionKey === "sources")?.payload;
      const payload = [...(Array.isArray(saved) ? saved : []), collectionSourceEntry({ collectionId, name: connected.name }, keyMode)];
      await saveEvidenceLibraryDraftSections(signedIn, { libraryId, sections: [{ sectionKey: "sources", payload }], expectedEditVersion: draft.draft.editVersion });
    }
    return connected;
  },
});
export const connectCollection = userMutation(connectCollectionAction);
export const connectCollectionForAssistant = assistantMutation(connectCollectionAction);

export const putLiveAction = defineUserMutation({
  path: "evidenceLibraries/assistant:putLive",
  description:
    "Puts a running Evidence Community's saved draft settings live, for an owner, as the configuration page's Activate does: the public site changes to them. Give the draft's `editVersion` from evidenceLibraries/assistant:draft; a draft with `problems` can't go live. " +
    "A community not yet live is set up on its own page. Returns the version made and how putting it live stands: it runs on, and evidenceLibraries/assistant:draft shows it in `failed` if it fails. Asks the person first.",
  args: { libraryId: v.id("evidenceLibraries"), expectedEditVersion: v.number() },
  returns: activationValidator,
  spendsCredits: false,
  outsideEffect: true,
  undoable: false,
  run: async (ctx, actor, { libraryId, expectedEditVersion }) => {
    // As on the page: an app signed in for someone never puts their community live.
    await refuseApps(ctx);
    const signedIn = await signedInFor(ctx, actor, libraryId);
    const library = await ctx.db.get("evidenceLibraries", libraryId);
    // A first launch builds a site, and is a connection's to start (lib/access-operations.ts `toldCall`): the built-in assistant leaves it to the page.
    const launches = library?.state === "provisioning" && actor.accessCall !== undefined;
    if (library?.state !== "active" && !launches) throw createError("CONFLICT", "The community isn't live yet. Its first setup is done on its configuration page.");
    // The page's Activate is off while a card flags something.
    const read = await draftOf(signedIn, libraryId);
    const problems = await problemsOf(signedIn, libraryId, read.sections);
    if (problems.length) throw createError("VALIDATION_ERROR", `The draft can't go live while its page flags ${problems.map(({ card, problem }) => `${problem} on ${card}`).join(", ")}. Fix those first.`);
    // A draft nobody changed since it was started still lacks the rows the page's first Save writes, and launches only whole.
    const first = launches ? firstRows(read) : [];
    const saved = first.length ? await saveEvidenceLibraryDraftSections(signedIn, { libraryId, sections: first, expectedEditVersion }) : null;
    return await activateEvidenceLibraryConfiguration(signedIn, { libraryId, expectedEditVersion: saved?.editVersion ?? expectedEditVersion });
  },
});
export const putLive = userMutation(putLiveAction);
export const putLiveForAssistant = assistantMutation(putLiveAction);

/** Papers a page of sent papers holds. */
const SENT_PER_PAGE = 20;

export const submissionsAction = defineUserQuery({
  path: "evidenceLibraries/assistant:submissions",
  description:
    `The papers the person sent to Evidence Communities, theirs or public ones, newest first, ${SENT_PER_PAGE} a page from \`cursor\`: each one's title, the community, where it stands there: queued (waiting for the team's review), published, returned (say declined: the team turned it down, with its reason in \`note\`), withdrawn by the person, or removed from the community by its team; its \`paperLink\`, the paper's page to link it by, and once published its \`recordLink\` on the community. ` +
    "Give `status` for one kind only (withdrawn lists the ones the person took back, which are left out otherwise), and `search` to find papers by title or community. One still queued can be withdrawn with evidenceLibraries/assistant:removeAddedPaper.",
  args: { status: v.optional(submissionStatusValidator), search: v.optional(v.string()), cursor: v.optional(v.union(v.string(), v.null())) },
  returns: sentPapersPageValidator,
  run: async (ctx, actor, { status, search, cursor }) => {
    const person = await personOf(ctx, actor.userId);
    if (person.state !== "active") return { page: [], isDone: true, continueCursor: "" };
    const sent = await readSent(ctx, person, { paginationOpts: { numItems: SENT_PER_PAGE, cursor: cursor ?? null }, ...(status ? { status } : {}), ...(search ? { search } : {}) });
    // Whole addresses, so a reply links the paper on this site instead of a host the model guesses for a bare path.
    const site = requireAppUrl();
    return { ...sent, page: sent.page.map((row) => ({ ...row, paperLink: new URL(row.paperLink, site).href })) };
  },
});
export const submissions = userQuery(submissionsAction);
export const submissionsForAssistant = assistantQuery(submissionsAction);
