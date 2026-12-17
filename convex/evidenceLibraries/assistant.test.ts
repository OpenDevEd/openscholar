// An Evidence Library's draft as the assistant works it (#329): the configuration page's own reads
// and save, run as the person the assistant acts for, with an undo for every change it makes unasked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { createActivatedSetupFixture, createDraftSetupFixture } from "../../tests/helpers/evidence-library-setup-fixture";
import { ensureWorkspace } from "../workspaces/create";
import { organizationWorkspaceOf, personalWorkspaceOf } from "../workspaces/personal";
import { evidenceLibraryUploadPrefix } from "../../lib/evidence-libraries/configuration/uploads";
import { AI_PROVIDER, AI_PROVIDER_KEY_PATH } from "../../lib/evidence-libraries/configuration/ai";
import { TEST_AI_MODELS } from "../../lib/evidence-libraries/configuration/test-models";
import { seedFeatureUser } from "../organizationFeatures.test-support";
import { sentBy } from "../files/sent.test-support";

const mail = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => mail } }));

async function setup() {
  const { t, admin, clerkUserId, created, organizationId } = await createDraftSetupFixture("drafts");
  // A colleague in the library's organization, with no role on it yet.
  await t.run(async (ctx) => {
    await seedFeatureUser(ctx, "user_colleague");
    await ctx.db.insert("organizationMemberships", { organizationId, clerkMembershipId: "orgmem_colleague", clerkUserId: "user_colleague", role: "org:member", state: "active", searchText: "user_colleague@example.org", clerkCreatedAt: 1, clerkUpdatedAt: 1, createdAt: 1, updatedAt: 1 });
  });
  const userId = (await t.run((ctx) => ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkUserId)).unique()))!._id;
  const workspaceId = await t.run((ctx) => organizationWorkspaceOf(ctx, organizationId));
  return { t, admin, as: { userId, workspaceId }, libraryId: created.libraryId };
}

describe("an Evidence Library's draft, for the assistant", () => {
  it("lists the person's libraries and reads one's draft as its owner, from a chat in any workspace they're in", async () => {
    const { t, as, libraryId } = await setup();
    expect(await t.query(internal.evidenceLibraries.assistant.librariesForAssistant, as)).toEqual({ libraries: [expect.objectContaining({ libraryId, editable: true })] });
    // Asked for by the short name its live site shows, it is found and says that name, so the assistant knows it's the one meant.
    await t.run((ctx) => ctx.db.patch("evidenceLibraries", libraryId, { card: { name: "Climate Evidence", shortName: "Climate QA" } }));
    expect(await t.query(internal.evidenceLibraries.assistant.librariesForAssistant, { ...as, search: "climate qa" })).toEqual({ libraries: [expect.objectContaining({ libraryId, shortName: "Climate QA" })] });
    const draft = await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["identity"] });
    expect(draft).toMatchObject({ libraryId, editable: true, sections: [{ sectionKey: "identity" }] });
    // From their own workspace's chat too, as their Communities page there lists it: their role decides, not the workspace (OS-28).
    const own = { userId: as.userId, workspaceId: await t.run((ctx) => personalWorkspaceOf(ctx, as.userId)) };
    expect(await t.query(internal.evidenceLibraries.assistant.librariesForAssistant, own)).toEqual({ libraries: [expect.objectContaining({ libraryId, role: "owner", editable: true })] });
    expect(await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...own, libraryId, sections: ["identity"] })).toMatchObject({ libraryId, editable: true });
    expect(await t.query(internal.evidenceLibraries.assistant.teamForAssistant, { ...own, libraryId })).toBeTruthy();
  });

  it("changes values unasked with an undo that puts them back, two undone in turn, and keeps uploads and prototypes out of reach", async () => {
    const { t, as, libraryId, admin } = await setup();
    const read = () => t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["identity"] });
    type Change = { sectionKey: "identity" | "home" | "localization"; path: Array<string | number>; value?: unknown };
    const edit = (changes: Change[], check: { expectedEditVersion: number } | { unchanged: string }, approved?: true) =>
      t.mutation(internal.evidenceLibraries.assistant.editDraftForAssistant, { ...as, libraryId, changes, ...check, ...(approved ? { approved } : {}) });
    const undo = (result: Awaited<ReturnType<typeof edit>>) => edit(result.undo!.args.changes as Change[], { unchanged: result.undo!.args.unchanged }, true);
    const before = await read();
    const identity = before.sections[0].payload as Record<string, unknown>;

    expect(before.problems).toEqual([]);
    // A change the page would flag comes back with what it flags, so the assistant sees what it left wanting.
    const flagged = await edit([{ sectionKey: "localization", path: ["defaultLocale"], value: "fr" }], { expectedEditVersion: before.editVersion });
    expect(flagged.problems).toEqual([{ card: "languages", problem: "languages" }]);
    expect((await read()).problems).toEqual(flagged.problems);
    await undo(flagged);
    const first = await edit([{ sectionKey: "identity", path: ["name"], value: "Renamed library" }], { expectedEditVersion: (await read()).editVersion });
    const second = await edit([{ sectionKey: "identity", path: ["name"], value: "Renamed again" }, { sectionKey: "identity", path: ["description"], value: "About tutoring" }], { expectedEditVersion: first.editVersion });
    expect((await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["identity"], path: ["name"] })).sections[0].payload).toBe("Renamed again");
    // One reply's changes are undone newest first: each still finds what its edit left.
    await undo(second);
    await undo(first);
    expect((await read()).sections[0].payload).toEqual(identity);
    // Not over a value changed since.
    const third = await edit([{ sectionKey: "identity", path: ["name"], value: "Third" }], { expectedEditVersion: (await read()).editVersion });
    await edit([{ sectionKey: "identity", path: ["name"], value: "Fourth" }], { expectedEditVersion: third.editVersion });
    await expect(undo(third)).rejects.toThrow(/changed there since/);

    // A logo uploaded on the page stays where it is: not replaced, not moved, and none written in.
    const upload = `https://storage.example.test/storage/v1/object/public/openscholar/${evidenceLibraryUploadPrefix(libraryId)}image-12345678.png`;
    const now = await read();
    const assets = { ...(identity.assets as Record<string, unknown>), logoDark: upload };
    await admin.mutation(api.evidenceLibraries.mutations.saveDraftSections, { libraryId, sections: [{ sectionKey: "identity", payload: { ...(now.sections[0].payload as object), assets } }], expectedEditVersion: now.editVersion });
    const version = (await read()).editVersion;
    await expect(edit([{ sectionKey: "identity", path: ["assets", "logoDark"], value: "https://example.test/other.png" }], { expectedEditVersion: version })).rejects.toThrow(/uploaded file/);
    await expect(edit([{ sectionKey: "identity", path: ["description"], value: upload }], { expectedEditVersion: version })).rejects.toThrow(/uploaded file/);
    await expect(edit([{ sectionKey: "identity", path: [], value: identity }], { expectedEditVersion: version })).rejects.toThrow(/uploaded file/);
    // A path reaches settings, never an object's prototype.
    await expect(edit([{ sectionKey: "identity", path: ["__proto__", "polluted"], value: true }], { expectedEditVersion: version })).rejects.toThrow(/has no \W+__proto__/);
    // The homepage's answers stay out of a draft until one is given, and can't be taken back out, so it's asked about first.
    await expect(edit([{ sectionKey: "home", path: ["intro"], value: "What we publish" }], { expectedEditVersion: version })).rejects.toThrow(/say first/);
  });

  it("reads a section nobody saved as the page shows it, changes it by path and puts it back", async () => {
    const { t, as, libraryId } = await setup();
    const read = (sectionKey: "features" | "home") => t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: [sectionKey] });
    const stored = () => t.run(async (ctx) => (await ctx.db.query("evidenceLibraryConfigSections").collect()).filter((row) => row.kind === "draft").map((row) => row.sectionKey));
    // A new community's draft holds its name and languages, and its page shows every card.
    expect(await stored()).not.toContain("features");
    const before = await read("features");
    const features = before.sections[0].payload as Record<string, unknown>;
    expect(features).toMatchObject({ collections: true });

    const edited = await t.mutation(internal.evidenceLibraries.assistant.editDraftForAssistant, {
      ...as, libraryId, expectedEditVersion: before.editVersion, changes: [{ sectionKey: "features", path: ["homePage"], value: true }],
    });
    expect((await read("features")).sections[0].payload).toEqual({ ...features, homePage: true });
    // The page's first Save writes every section a community can't go live without, and so does this one.
    expect(await stored()).toEqual(expect.arrayContaining(["features", "theme", "footer"]));
    expect(await stored()).not.toContain("home");

    await t.mutation(internal.evidenceLibraries.assistant.editDraftForAssistant, { ...as, libraryId, approved: true, changes: edited.undo!.args.changes as never, unchanged: edited.undo!.args.unchanged });
    expect((await read("features")).sections[0].payload).toEqual(features);
    // The homepage's answers read as the page shows them before any is given, and one given by path is kept.
    const home = await read("home");
    const said = await t.mutation(internal.evidenceLibraries.assistant.editDraftForAssistant, {
      ...as, libraryId, approved: true, expectedEditVersion: home.editVersion, changes: [{ sectionKey: "home", path: ["intro"], value: "What we publish" }],
    });
    expect(said.undo).toBeUndefined();
    expect((await read("home")).sections[0].payload).toMatchObject({ intro: "What we publish" });
  });

  it("writes into the homepage's team only someone it would show: one written in by hand, or someone on the community's team", async () => {
    const { t, as, libraryId , admin } = await setup();
    const people = async () => (await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["home"], path: ["people"] })).sections[0].payload;
    const write = async (value: unknown[]) =>
      t.mutation(internal.evidenceLibraries.assistant.editDraftForAssistant, { ...as, libraryId, approved: true, changes: [{ sectionKey: "home", path: ["people"], value }], expectedEditVersion: (await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["home"] })).editVersion });
    const owner = (await t.run((ctx) => ctx.db.get("users", as.userId)))!.clerkId;

    // An id that is neither the page's for someone written in by hand nor anyone's on the team is a person the homepage leaves off.
    await expect(write([{ id: "qa-person", name: "Ada Obi" }])).rejects.toThrow(/Nobody on the community's team has the id \W+qa-person/);
    expect(await people()).toEqual([]);
    await write([{ id: "custom_1", name: "Ada Obi" }, { id: owner, name: "The owner" }]);
    expect(await people()).toEqual([{ id: "custom_1", name: "Ada Obi" }, { id: owner, name: "The owner" }]);

    // Someone saved on the page who has since left the team stays in the list, and taking them out can be undone.
    const home = await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["home"] });
    const left = [{ id: "custom_1", name: "Ada Obi" }, { id: "user_left", name: "Gone Away" }];
    await admin.mutation(api.evidenceLibraries.mutations.saveDraftSections, { libraryId, sections: [{ sectionKey: "home", payload: { ...(home.sections[0].payload as object), people: left } }], expectedEditVersion: home.editVersion });
    const removed = await write([{ id: "custom_1", name: "Ada Obi" }]);
    await t.mutation(internal.evidenceLibraries.assistant.editDraftForAssistant, { ...as, libraryId, approved: true, changes: removed.undo!.args.changes as never, unchanged: removed.undo!.args.unchanged });
    expect(await people()).toEqual(left);
  });

  it("puts a picture a connection sent in its place in the draft, deletes the one it replaced, and takes it out again", async () => {
    vi.stubEnv("EL_STORAGE_URL", "https://storage.example.test");
    vi.stubEnv("EL_STORAGE_SERVICE_KEY", "service-role-secret");
    // The community's file store: what it is sent and what it is told to delete.
    const kept = new Set<string>();
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const sent = url.pathname.match(/^\/storage\/v1\/object\/openscholar\/(.+)$/);
      if (init?.method === "POST" && sent) return kept.add(sent[1]), Response.json({ Key: `openscholar/${sent[1]}` });
      if (init?.method === "DELETE") {
        const { prefixes } = JSON.parse(String(init.body)) as { prefixes: string[] };
        for (const key of prefixes) kept.delete(key);
        return Response.json(prefixes.map((name) => ({ name })));
      }
      return Response.json({ message: "unexpected" }, { status: 500 });
    }));
    const { t, as, libraryId } = await setup();
    const logo = async (at: string) => ((await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["identity"], path: ["assets", at] })).sections[0].payload as string | undefined) ?? "";
    const version = async () => (await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["identity"] })).editVersion;
    // Two PNGs that differ, so each is kept under its own name.
    const png = (last: number) => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, last])], { type: "image/png" });
    const sent = (last: number) => sentBy(t, as.userId, "community-file", png(last));
    type Placed = { url: string; editVersion: number; problems: unknown[] };
    // A connection's action is typed by its validators alone, which the list of them reads (../lib/userActions.ts `forConnections`): its answer is named here.
    const place = async (file: Awaited<ReturnType<typeof sent>>, at: { place: "logoLight" } | { place: "person"; id: string }, who = as) =>
      (await t.action(internal.evidenceLibraries.uploads.placeForAccess, { ...who, libraryId, at, file, name: "logo.png", expectedEditVersion: await version() })) as Placed;

    const first = await sent(1);
    const placed = await place(first, { place: "logoLight" });
    expect(placed.url).toContain(evidenceLibraryUploadPrefix(libraryId));
    expect(await logo("logoLight")).toBe(placed.url);
    expect(placed.editVersion).toBe(await version());
    expect(kept.size).toBe(1);
    // What the connection sent is gone from where it sent it: the community's own store holds the file now.
    expect(await t.run((ctx) => ctx.storage.getUrl(first))).toBeNull();

    // Another in its place: the draft points at the new one, and the old file is deleted as the page deletes it after its save.
    const again = await place(await sent(2), { place: "logoLight" });
    expect(again.url).not.toBe(placed.url);
    expect(await logo("logoLight")).toBe(again.url);
    expect([...kept]).toEqual([again.url.split("/openscholar/")[1]]);

    // An ID alone is no file of theirs: one this person never said they would send is refused, left where it is, and the draft keeps its logo.
    const unsaid = await t.run((ctx) => ctx.storage.store(png(4)));
    await expect(place(unsaid, { place: "logoLight" })).rejects.toThrow(/No file sent/);
    expect(await t.run((ctx) => ctx.storage.getUrl(unsaid))).not.toBeNull();
    expect(await logo("logoLight")).toBe(again.url);

    // A place the draft hasn't got is refused before the file is touched, so it can be placed elsewhere.
    const spare = await sent(3);
    await expect(place(spare, { place: "person", id: "custom_nobody" })).rejects.toThrow(/no person with that id/);
    expect(await t.run((ctx) => ctx.storage.getUrl(spare))).not.toBeNull();
    // So is anyone who doesn't own the community.
    const colleague = (await t.run((ctx) => ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", "user_colleague")).unique()))!._id;
    await expect(place(spare, { place: "logoLight" }, { ...as, userId: colleague })).rejects.toThrow();
    expect(await logo("logoLight")).toBe(again.url);

    // Taken out, the place is empty and its file is deleted.
    const cleared = (await t.action(internal.evidenceLibraries.uploads.clearForAccess, { ...as, libraryId, at: { place: "logoLight" }, expectedEditVersion: await version() })) as Omit<Placed, "url">;
    expect(await logo("logoLight")).toBe("");
    expect(kept.size).toBe(0);
    expect(cleared.editVersion).toBe(await version());
    vi.unstubAllGlobals();
  });

  it("tells an owner why the last attempt to put the draft live failed, and nothing of a teardown's", async () => {
    const { t, as, libraryId } = await setup();
    const read = async () => (await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId })).failed;
    const fail = (kind: "publish" | "teardown", after: number) =>
      t.run((ctx) => ctx.db.insert("evidenceLibraryConfigOperations", { libraryId, kind, idempotencyKey: `${kind}-failed`, status: "failed", stage: "validating", attemptCount: 1, error: { code: "CONFIGURATION_INVALID", message: "The configuration has problems.", stage: "validating" }, issues: [{ pointer: "/contact/email", message: "Enter a contact email." }], requestedByClerkUserId: "user_drafts", createdAt: Date.now() + after, updatedAt: Date.now() + after }));
    await fail("publish", 1_000);
    expect(await read()).toEqual({ kind: "publish", operationId: expect.any(String), retryable: false, error: "The configuration has problems.", issues: [{ pointer: "/contact/email", message: "Enter a contact email." }] });
    await fail("teardown", 2_000);
    expect(await read()).toBeUndefined();
  });

  it("says the AI card wants a key only while none is stored, as the page does", async () => {
    vi.stubEnv("ENCRYPTION_KEY", "44".repeat(32));
    const { t, admin, as, libraryId } = await setup();
    const read = async () => (await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId })).problems.map(({ problem }) => problem);
    const { editVersion } = await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId });
    await t.mutation(internal.evidenceLibraries.assistant.editDraftForAssistant, { ...as, libraryId, changes: [{ sectionKey: "features", path: [], value: { ai: true } }, { sectionKey: "ai", path: [], value: { providers: [{ provider: AI_PROVIDER, enabled: true, models: [TEST_AI_MODELS[0]], defaultModel: TEST_AI_MODELS[0] }] } }], expectedEditVersion: editVersion, approved: true });
    expect(await read()).toContain("aiKey");
    await admin.action(api.evidenceLibraries.credentialActions.writeCredential, { libraryId, concretePath: AI_PROVIDER_KEY_PATH, instanceKey: AI_PROVIDER, value: `sk-or-v1-${"0".repeat(48)}` });
    expect(await read()).not.toContain("aiKey");
    vi.unstubAllEnvs();
  });

  it("adds the person's own collection to the draft's sources and leaves a community not yet live to its page", async () => {
    const { t, admin, as, libraryId } = await setup();
    const { id: collectionId } = await admin.mutation(api.library.collections.createCollection, { name: "Reading list" });
    const connect = () => t.mutation(internal.evidenceLibraries.assistant.connectCollectionForAssistant, { ...as, libraryId, collectionId, approved: true });
    expect(await connect()).toMatchObject({ collectionId, name: "Reading list" });
    // Connected again, it's listed once.
    await connect();
    const sources = (await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId, sections: ["sources"] })).sections[0].payload as { provider: string; collectionId?: string }[];
    expect(sources.filter((source) => source.provider === "openscholar")).toMatchObject([{ collectionId }]);
    // Putting it live the first time is its setup, on its page.
    const { editVersion } = await t.query(internal.evidenceLibraries.assistant.draftForAssistant, { ...as, libraryId });
    await expect(t.mutation(internal.evidenceLibraries.assistant.putLiveForAssistant, { ...as, libraryId, expectedEditVersion: editVersion, approved: true })).rejects.toThrow(/isn't live yet/);
    // Running, it still doesn't go live while its page flags a card.
    await t.run((ctx) => ctx.db.patch("evidenceLibraries", libraryId, { state: "active" }));
    const flagged = await t.mutation(internal.evidenceLibraries.assistant.editDraftForAssistant, { ...as, libraryId, changes: [{ sectionKey: "localization", path: ["defaultLocale"], value: "fr" }], expectedEditVersion: editVersion });
    await expect(t.mutation(internal.evidenceLibraries.assistant.putLiveForAssistant, { ...as, libraryId, expectedEditVersion: flagged.editVersion, approved: true })).rejects.toThrow(/languages on languages/);
  });

  it("changes a library's team as its owner, once the person allows it: a colleague by email, then their role, then not at all", async () => {
    const { t, as, libraryId } = await setup();
    const team = () => t.query(internal.evidenceLibraries.assistant.teamForAssistant, { ...as, libraryId });
    const allowed = { ...as, libraryId, approved: true as const };
    await t.mutation(internal.evidenceLibraries.assistant.addMemberForAssistant, { ...allowed, email: "USER_colleague@example.org", role: "editor" });
    expect((await team()).editors.map((person) => person.clerkUserId)).toEqual(["user_colleague"]);
    await t.mutation(internal.evidenceLibraries.assistant.changeRoleForAssistant, { ...allowed, clerkUserId: "user_colleague", role: "creator" });
    expect((await team()).creators.map((person) => person.clerkUserId)).toEqual(["user_colleague"]);
    await t.mutation(internal.evidenceLibraries.assistant.removeMemberForAssistant, { ...allowed, clerkUserId: "user_colleague" });
    expect([...(await team()).editors, ...(await team()).creators]).toEqual([]);
    // Someone outside the organization is invited on the library's page.
    await expect(t.mutation(internal.evidenceLibraries.assistant.addMemberForAssistant, { ...allowed, email: "stranger@example.org", role: "editor" })).rejects.toThrow(/No member of the community's organization/);
  });
});

describe("a library's invitations, its start and the running library, for the assistant", () => {
  beforeEach(() => {
    vi.stubEnv("EVIDENCE_LIBRARY_PLATFORM_DOMAIN", "libraries.example.test");
    vi.stubEnv("EL_COOLIFY_ENVIRONMENT", "development");
    vi.stubEnv("EL_SMTP_HOST", "smtp.example.test");
    vi.stubEnv("EL_SMTP_FROM", "libraries@example.test");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
    vi.stubEnv("CLERK_SECRET_KEY", "test-clerk-key");
    mail.sendMail.mockReset().mockResolvedValue({});
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ email_addresses: [{ email_address: "outside@example.org", verification: { status: "verified" } }] })));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function activated() {
    const { t, clerkUserId, created, organizationId } = await createActivatedSetupFixture("assistant-invitations");
    const ownerId = (await t.run((ctx) => ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkUserId)).unique()))!._id;
    const owner = { userId: ownerId, workspaceId: await t.run((ctx) => organizationWorkspaceOf(ctx, organizationId)) };
    const ownerAlone = { userId: ownerId, workspaceId: await t.run((ctx) => ensureWorkspace(ctx, { kind: "personal", userId: ownerId })) };
    const outsideId = await t.run((ctx) => ctx.db.insert("users", { clerkId: "outside", email: "outside@example.org", state: "active", createdAt: 1, updatedAt: 1 }));
    const outside = { userId: outsideId, workspaceId: await t.run((ctx) => ensureWorkspace(ctx, { kind: "personal", userId: outsideId })) };
    return { t, owner, ownerAlone, outside, libraryId: created.libraryId };
  }

  it("lets anyone signed in suggest papers to a public community's review queue, and nothing more", async () => {
    const { t, owner, outside, libraryId } = await activated();
    const refusal = (where: typeof owner, path: string, input: object) => t.query(internal.assistant.asking.check, { ...where, path: `evidenceLibraries/assistant:${path}`, input: JSON.stringify(input) });
    const papers = { libraryId, papers: [{ doi: "10.1000/w1" }], requestId: "r1" };
    // Not running yet, it takes no suggestions.
    expect(await refusal(outside, "addPapers", { ...papers, publish: false })).toMatch(/Only the community's team adds papers/);
    await t.run((ctx) => ctx.db.patch("evidenceLibraries", libraryId, { state: "active" }));
    expect(await refusal(outside, "addPapers", { ...papers, publish: false })).toBeNull();
    expect(await refusal(outside, "previewPapers", { libraryId, papers: papers.papers })).toBeNull();
    expect(await refusal(outside, "addPapers", { ...papers, publish: true })).toMatch(/Only an owner or editor publishes papers/);
    expect(await refusal(outside, "addedPapers", { libraryId })).toMatch(/Only the community's team reads/);
    expect(await refusal(outside, "setAddedPapersSettings", { libraryId, enabled: false })).toMatch(/Only the community's owner/);
    // Its owner gone, it's out of the directory and takes no suggestions.
    const organizationId = await t.run(async (ctx) => {
      const workspace = await ctx.db.get("workspaces", owner.workspaceId);
      if (workspace?.kind !== "organization") throw new Error("The community's workspace is an organization's");
      return workspace.organizationId;
    });
    await t.run((ctx) => ctx.db.patch("organizations", organizationId, { state: "deleted" }));
    expect(await refusal(outside, "addPapers", { ...papers, publish: false })).toMatch(/Only the community's team adds papers/);
    await t.run((ctx) => ctx.db.patch("organizations", organizationId, { state: "active" }));
    // Left out of the directory, it takes suggestions from its team alone.
    await t.mutation(internal.evidenceLibraries.assistant.setVisibilityForAssistant, { ...owner, libraryId, visibility: "unlisted" });
    expect(await refusal(outside, "addPapers", { ...papers, publish: false })).toMatch(/Only the community's team adds papers/);
    expect(await refusal(owner, "addPapers", { ...papers, publish: true })).toBeNull();
  });

  it("invites by email as the owner, changes the invitation, and lets the invited person answer it in their own workspace", async () => {
    const { t, owner, ownerAlone, outside, libraryId } = await activated();
    const assistant = internal.evidenceLibraries.assistant;
    await t.action(assistant.inviteForAssistant, { ...owner, libraryId, email: "Outside@example.org", role: "creator", approved: true });
    expect(mail.sendMail.mock.calls[0][0]).toMatchObject({ to: "outside@example.org" });
    // From a chat in their own workspace too: they own it wherever they are.
    await t.action(assistant.inviteForAssistant, { ...ownerAlone, libraryId, email: "other@example.org", role: "editor", approved: true });

    const [invitation] = await t.query(assistant.invitationsForAssistant, outside);
    expect(invitation).toMatchObject({ libraryId, role: "creator" });
    await t.mutation(assistant.changeInvitationForAssistant, { ...owner, invitationId: invitation.invitationId, role: "editor", approved: true });
    // An invitation is answered where what's offered to someone is: their own workspace.
    await expect(t.action(assistant.answerInvitationForAssistant, { ...owner, invitationId: invitation.invitationId, accept: true, approved: true })).rejects.toThrow(/own workspace/);
    await t.action(assistant.answerInvitationForAssistant, { ...outside, invitationId: invitation.invitationId, accept: true, approved: true });
    expect(await t.run((ctx) => ctx.db.query("itemAccess").withIndex("by_item_and_user", (q) => q.eq("item", libraryId).eq("userId", outside.userId)).unique())).toMatchObject({ role: "editor" });
    expect(await t.query(assistant.invitationsForAssistant, outside)).toEqual([]);
    // Shared with them, the library is theirs to read in their own workspace.
    expect((await t.query(assistant.librariesForAssistant, outside)).libraries).toEqual([expect.objectContaining({ libraryId, editable: false })]);
  });

  it("lets the community's team add papers, publishing only as an owner or editor, and leaves its added papers' settings to the owner", async () => {
    const { t, as, libraryId } = await setup();
    const colleague = { userId: (await t.run((ctx) => ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", "user_colleague")).unique()))!._id, workspaceId: as.workspaceId };
    const refusal = (where: typeof as, path: string, input: object) => t.query(internal.assistant.asking.check, { ...where, path: `evidenceLibraries/assistant:${path}`, input: JSON.stringify(input) });
    const papers = { libraryId, papers: [{ doi: "10.1000/w1" }], requestId: "r1" };
    expect(await refusal(as, "addPapers", { ...papers, publish: true })).toBeNull();
    expect(await refusal(as, "setAddedPapersSettings", { libraryId, enabled: false })).toBeNull();
    // Someone with no role on it adds nothing.
    expect(await refusal(colleague, "addPapers", { ...papers, publish: false })).toMatch(/Only the community's team adds papers/);
    await t.mutation(internal.evidenceLibraries.assistant.addMemberForAssistant, { ...as, libraryId, approved: true, email: "user_colleague@example.org", role: "creator" });
    // A creator sends papers to the review queue, withdraws their own, and changes no setting.
    expect(await refusal(colleague, "addPapers", { ...papers, publish: false })).toBeNull();
    expect(await refusal(colleague, "addPapers", { ...papers, publish: true })).toMatch(/Only an owner or editor publishes papers/);
    expect(await refusal(colleague, "removeAddedPaper", { libraryId, itemKey: "ABCD1234" })).toBeNull();
    expect(await refusal(colleague, "setAddedPapersSettings", { libraryId, downloadPdfs: false })).toMatch(/Only the community's owner/);
    await t.mutation(internal.evidenceLibraries.assistant.changeRoleForAssistant, { ...as, libraryId, approved: true, clerkUserId: "user_colleague", role: "editor" });
    expect(await refusal(colleague, "addPapers", { ...papers, publish: true })).toBeNull();
    expect(await refusal(colleague, "setAddedPapersSettings", { libraryId, downloadPdfs: false })).toMatch(/Only the community's owner/);
  });

  it("starts a community only where the person may create one, and acts on the running library from any workspace its owner is in", async () => {
    const { t, owner, ownerAlone, libraryId } = await activated();
    const assistant = internal.evidenceLibraries.assistant;
    // Their own workspace, with Evidence Communities off for it.
    await expect(t.action(assistant.startLibraryForAssistant, { ...ownerAlone, name: "Tutoring evidence", approved: true })).rejects.toThrow(/FORBIDDEN/);
    // What would refuse a change is found before the person is asked about it.
    const refusal = (where: typeof owner, path: string, input: object) => t.query(internal.assistant.asking.check, { ...where, path: `evidenceLibraries/assistant:${path}`, input: JSON.stringify(input) });
    expect(await refusal(ownerAlone, "startLibrary", { name: "Tutoring evidence" })).toMatch(/once Evidence Communities are on for it/);
    expect(await refusal(ownerAlone, "invite", { libraryId, email: "other@example.org", role: "editor" })).toBeNull();
    expect(await refusal(owner, "answerInvitation", { invitationId: "x", accept: true })).toMatch(/own workspace/);
    expect(await refusal(owner, "syncSource", { libraryId, sourceKey: "openalex" })).toBeNull();
    // One that isn't running yet has nothing to list, and says so.
    expect(await t.action(assistant.runningCollectionsForAssistant, { ...owner, libraryId })).toMatchObject({ reason: "not-set-up", page: [] });
    expect(await t.query(assistant.sourcesForAssistant, { ...owner, libraryId })).toBeNull();
    // A retry the library can't run fails, never reads as done, from either workspace.
    for (const where of [owner, ownerAlone]) await expect(t.action(assistant.syncSourceForAssistant, { ...where, libraryId, sourceKey: "openalex", approved: true })).rejects.toThrow(/isn't running yet/);
  });
});
