import { ADMIN, type Permission } from "./agent-access";

// What a connection may run, and the permission each action needs. An action is either a
// registered user action (convex/lib/userActionRegistry.ts), reached through the twin the
// built-in assistant calls, or one only connections run (convex/lib/connectionActions.ts).
// Both lists say what each does; this file only says who may run it. It stays free of them
// because the endpoint and the mutation that authorizes a call load it on every call.
// `npm run check:user-actions` fails when a registered action is neither here nor withheld.
type Method = "query" | "mutation" | "action";
type Policy = "modelReview" | "resume" | "readings" | "looks" | "activate" | "spend" | "seats" | "upload";
export const conditions = {
  modelReview: "With models supply a gathered draft and maxCredits, which needs the spend permission: at least what screening/screenings:estimate gives for the draft, or it is refused and nothing starts. A destination other than none needs the organize permission.",
  resume: "Supply a new maxCredits for the remaining model readings.",
  readings: "Where the screening has AI models, or this adds one, they read what it changes: supply maxCredits, the most the screening's readings may hold from this call on, which needs the spend permission. When that much is held the models pause, and screening/screenings:resume lets them go on. A screening with no models takes no maxCredits.",
  looks: "A model reads each PDF's first pages once as it is added, at up to what screening/held:pdfLook says for one: supply maxCredits, at least that for every PDF in the call, which needs the spend permission. All of it is counted against the connection, whatever the readings then cost. Where screening/held:pdfLook is null nothing is read, and the call takes no maxCredits.",
  activate: "A positive expect charges the saved card, which needs the card permission, unless otherCard is true for hosted checkout.",
  spend: "Supply maxCredits, the most this call may hold. It holds what the action estimates, and is refused when that is more.",
  seats: "With addSeat the organization's card is charged for the seats missing, which needs the card permission.",
  upload: "Needs the permission of what the file is for: prepare for a report's files, screen for a screening's, extract for an extraction's, communities for a community's files and a profile's photo, people for an organization's logo.",
} satisfies Record<Policy, string>;
/** The policies under which a screening's readings are paid from what one call may hold, for as long as that call is the screening's payer (convex/access/budget.ts). */
/** The policies under which a call may spend or not, by what it changes: it takes maxCredits only where the action says it spends, and the action is handed the call to count against. */
export const mayHold = (policy: Policy | undefined) => policy === "readings" || policy === "looks";
export const paysReadings = (policy: Policy | undefined) => policy === "modelReview" || policy === "resume" || policy === "readings";
/** What a file may be sent as through a connection (files/uploads:start `purpose`), and the permission sending one takes: the one the action that takes the file needs. */
export const uploadNeeds = new Map<string, Permission>([
  ["report-pdf", "prepare"], ["report-cover", "prepare"], ["report-supplement", "prepare"],
  ["screening-file", "screen"], ["screening-pdf", "screen"], ["extraction-pdf", "extract"],
  ["community-file", "communities"], ["author-photo", "communities"], ["organization-logo", "people"],
]);
/** `twin`: a registered action's function for the built-in assistant, which takes `approved` and, when it spends, the credits it may hold. */
export type Operation = { method: Method; target: string; needs: Permission[]; write: boolean; twin: boolean; policy?: Policy };
export const operations = new Map<string, Operation>();
/** The argument an action takes a retry key in, which the endpoint fills with the call's requestId. */
export const retryKeys = new Map<string, string>();
function include(module: string, names: string, method: Method, needs: Permission[], sibling = "ForAssistant", write = method !== "query", policy?: Policy) {
  for (const name of names.split(" ")) {
    const path = module + ":" + name;
    operations.set(path, { method, target: path + sibling, needs, write, twin: sibling === "ForAssistant", policy });
  }
}
include("research/papers", "search get count", "action", ["read"], "ForAssistant", false);
include("library/collections", "listCollections countCollections getCollection", "query", ["read"]);
include("library/queries", "papers countPapers savedPaper", "query", ["read"]);
include("library/collections", "createCollection renameCollection addToCollection removeFromCollection", "mutation", ["organize"]);
include("library/papers", "save", "action", ["organize"]);
include("library/papers", "collect", "mutation", ["organize"]);
include("screening/view", "list get figures checks activity versions leftOut merged", "query", ["read"]);
include("screening/view", "setup", "query", ["read"], "ForAccess");
include("screening/paperViews", "list paper queue", "query", ["read"]);
include("screening/discussion", "all thread", "query", ["read"]);
include("screening/discussion", "say", "mutation", ["screen"], "ForAccess");
include("screening/voting", "vote voteMany resolve", "mutation", ["screen"], "ForAccess");
include("screening/screenings", "sync pause finish", "mutation", ["screen"], "ForAccess");
include("screening/screenings", "create", "mutation", ["screen"], "ForAccess", true, "modelReview");
include("screening/screenings", "resume", "mutation", ["screen", "spend"], "ForAccess", true, "resume");
include("screening/screenings", "estimate models", "query", ["read"], "ForAccess");
include("screening/screenings", "rename remove", "mutation", ["screen"], "ForAccess");
include("screening/screenings", "reopen", "mutation", ["screen"], "ForAccess", true, "readings");
include("screening/reviewers", "candidates movable", "query", ["read"], "ForAccess");
include("screening/reviewers", "remove joinIn move remind", "mutation", ["screen"], "ForAccess");
include("screening/reviewers", "add retry", "mutation", ["screen"], "ForAccess", true, "readings");
include("screening/notices", "setEmails", "mutation", ["screen"], "ForAccess");
include("screening/living", "checkNow readSourceAgain", "mutation", ["screen"], "ForAccess", true, "readings");
include("screening/settings", "checkChange", "query", ["read"], "ForAccess");
include("screening/settings", "save", "mutation", ["screen"], "ForAccess", true, "readings");
include("screening/settings", "saveToCommunity", "action", ["screen", "organize"], "ForAccess", true, "readings");
include("screening/effects", "preview", "action", ["read"], "ForAccess", false);
include("screening/held", "pdfLook", "query", ["read"], "ForAccess");
include("screening/held", "look", "action", ["read"], "ForAccess", false);
include("screening/held", "keepDois", "action", ["screen"], "ForAccess");
include("screening/held", "correctDoi", "action", ["screen"], "ForAccess", true, "readings");
include("screening/files", "drop list", "query", ["read"], "ForAccess");
include("screening/files", "add", "mutation", ["screen"], "ForAccess", true, "looks");
include("screening/sending", "sendFiles", "action", ["screen"], "ForAccess");
include("extraction/queries", "listJobs countJobs getJobDetails listJobResults countJobResults summarizeJobResults countJobFailures", "query", ["read"]);
include("extraction/queries/costs", "estimateJob", "query", ["read"], "ForAccess");
include("extraction/queries/costs", "getJobCost", "query", ["read"]);
include("extraction/start", "extract", "action", ["extract", "spend"], "ForAssistant", true, "spend");
include("extraction/start", "extractFiles", "action", ["extract", "spend"], "ForAccess", true, "spend");
include("reports/settings", "forAuthors", "action", ["read"], "ForAccess", false);
include("reports/flow", "page get starts counts", "query", ["read"]);
include("reports/flow", "agreement", "query", ["read"], "ForAccess");
include("reports/flow", "sign", "mutation", ["prepare", "sign"], "ForAccess");
include("reports/flow", "mintAgain startUpload attachPdf saveDetails chooseLanding setFileAccess goTo readAgain addByline backToChecks", "mutation", ["prepare"], "ForAccess");
include("reports/flow", "choosePayment requestReview typeChanges requestChangesReview", "mutation", ["publish"], "ForAccess");
include("reports/flow", "discard", "mutation", ["prepare"], "ForAccess");
include("reports/abstract", "write", "action", ["prepare"], "ForAccess", false);
include("reports/communityPdf", "question", "query", ["read"], "ForAccess");
include("reports/communityPdf", "answer", "mutation", ["publish"], "ForAccess");
include("reports/flow", "discardChanges", "mutation", ["publish"], "ForAccess");
include("reports/ownDoi", "change recheck", "action", ["prepare"], "ForAccess");
include("reports/nextPdf", "startNextUpload attachNextPdf dropNextPdfFor", "mutation", ["prepare", "publish"], "ForAccess");
include("files/uploads", "start", "action", [], "ForAccess", true, "upload");
include("files/uploads", "finish", "action", ["prepare"], "ForAccess");
include("reports/checks", "run", "action", ["prepare", "publish"], "ForAccess");
include("reports/activation", "quoteCode estimate", "action", ["read"], "ForAccess", false);
include("reports/activation", "activate", "action", ["publish"], "ForAccess", true, "activate");
include("reports/activation", "terms", "query", ["publish"], "ForAccess");
include("reports/activation", "receipt", "action", ["publish"], "ForAccess", false);
include("reports/activation", "cancelPayment settle", "action", ["publish"], "ForAccess");


// Registered actions the built-in assistant runs too.
include("research/authors", "get", "action", ["read"], "ForAssistant", false);
include("research/topics", "get", "action", ["read"], "ForAssistant", false);
include("research/searches", "create update restore remove deleteSearch", "mutation", ["organize"]);
include("research/searches", "results", "action", ["read"], "ForAssistant", false);
include("research/lookup", "find names", "action", ["read"], "ForAssistant", false);
include("research/records", "listedSearches countSearches listedShortcuts countShortcuts shortcutsOf ratings ratingsOf getSearch answersOf revisions searchHistory searchHistoryEntry", "query", ["read"]);
include("research/records", "change", "mutation", ["organize"]);
retryKeys.set("research/records:change", "requestId");
include("research/suggestions", "mine", "query", ["read"]);
include("research/web", "search", "action", ["read", "spend"], "ForAssistant", false, "spend");
include("research/overviews", "view get", "query", ["read"]);
include("research/overviews", "ensure", "mutation", ["organize", "spend"], "ForAssistant", true, "spend");
include("research/overviews", "saveLens removeLens setView", "mutation", ["organize"]);
include("research/citations", "cite", "action", ["read"], "ForAssistant", false);
include("assistant/mentions", "find", "query", ["read"]);
include("assistant/threads", "create rename setModel remove", "mutation", ["organize"]);
include("assistant/threads", "people list get models", "query", ["read"]);
include("assistant/replies", "messages steps", "query", ["read"]);
include("organizations/manage", "create revokeInvitation declineInvitation setRole removeMember leave rename resendInvitation", "action", ["people"]);
include("organizations/manage", "invite", "action", ["people"], "ForAssistant", true, "seats");
include("organizations/manage", "setColour", "mutation", ["people"]);
include("organizations/manage", "setLogo", "action", ["people"], "ForAccess");
include("organizations/queries", "workspace myInvitations summary", "query", ["read"]);
include("organizations/queries", "members invitations", "query", ["people"]);
include("sharing/invitations", "invite respond", "action", ["people"]);
include("sharing/invitations", "get waiting", "query", ["read"]);
include("sharing/shared", "list editableCollections counts", "query", ["read"]);
include("sharing/guests", "add setRole remove leave", "mutation", ["people"]);
include("sharing/guests", "room list invited candidates", "query", ["people"]);
include("evidenceLibraries/directory", "listPublic", "query", ["read"]);
include("evidenceLibraries/handoffs", "open", "action", ["organize"]);
include("evidenceLibraries/assistant", "libraries invitations submissions", "query", ["read"]);
include("evidenceLibraries/assistant", "draft revision team sources screeningRequest", "query", ["communities"]);
include("evidenceLibraries/assistant", "editDraft addMember setVisibility changeRole removeMember changeInvitation gradeSource connectCollection putLive", "mutation", ["communities"]);
include("evidenceLibraries/assistant", "invite answerInvitation startLibrary syncSource trySourceSubject addPapers removeAddedPaper setAddedPapersSettings", "action", ["communities"]);
include("evidenceLibraries/assistant", "shape", "query", ["communities"], "ForAccess");
include("evidenceLibraries/assistant", "runningCollections runningInstitutions runningPublications runningPublication previewPapers addedPapers", "action", ["communities"], "ForAssistant", false);
include("evidenceLibraries/uploads", "place clear", "action", ["communities"], "ForAccess");
// Launching a community, its addresses, domains and versions, and sharing it with an organization: the pages' own functions, run for the person.
include("evidenceLibraries/mutations", "retrySetup", "mutation", ["communities"], "ForAccess");
include("evidenceLibraries/configurationDeployment", "retryConfigurationDeployment", "mutation", ["communities"], "ForAccess");
include("evidenceLibraries/addressActions", "moveLibraryAddress", "action", ["communities"], "ForAccess");
include("evidenceLibraries/domains", "listDomains", "query", ["communities"], "ForAccess");
include("evidenceLibraries/domains", "chooseMainAddress stageMainDomainRemoval", "mutation", ["communities"], "ForAccess");
include("evidenceLibraries/domainActions", "addDomain checkDomains removeDomain", "action", ["communities"], "ForAccess");
include("evidenceLibraries/versions", "listVersionRows", "query", ["communities"], "ForAccess");
include("evidenceLibraries/versions", "startRuntimeUpdate restoreRevision setDomainPrimary", "mutation", ["communities"], "ForAccess");
include("evidenceLibraries/updates", "check", "action", ["communities"], "ForAccess", false);
include("evidenceLibraries/updates", "getAddressNotice", "query", ["communities"], "ForAccess");
include("evidenceLibraries/digests/manualActions", "send", "action", ["communities"], "ForAccess");
include("evidenceLibraries/organizationGrants", "grantable", "query", ["communities"], "ForAccess");
include("evidenceLibraries/organizationGrants", "grant changeRole remove", "mutation", ["communities"], "ForAccess");
include("evidenceLibraries/invitationActions", "inviteOrganization", "action", ["communities"], "ForAccess");
include("evidenceLibraries/applications", "apply withdraw hide accept decline setOpen", "mutation", ["communities"]);
include("evidenceLibraries/applications", "mine standing", "query", ["read"]);
include("evidenceLibraries/applications", "waiting waitingCounts", "query", ["communities"]);
include("evidenceLibraries/library", "sources address source records", "action", ["read"], "ForAssistant", false);
include("evidenceLibraries/library", "createCollection deleteCollection changeRecords", "action", ["organize"]);
include("evidenceLibraries/readers", "list", "query", ["read"]);
include("authors/links", "add remove claim", "mutation", ["communities"]);
include("authors/assistant", "directory profile invitations", "query", ["read"]);
include("authors/assistant", "editors", "query", ["communities"]);
include("authors/assistant", "create", "mutation", ["communities"]);
include("authors/photos", "save", "action", ["communities"], "ForAccess");
include("authors/assistant", "publications", "action", ["read"], "ForAssistant", false);
include("activity/queries", "list startedBy", "query", ["read"]);
include("library/collections", "setCollectionRating deleteCollection", "mutation", ["organize"]);
include("library/collections", "raters", "query", ["read"]);
include("library/mutations", "saveToLibrary setLibraryRating removeFromLibrary restoreLibraryItem setPaperInCollection", "mutation", ["organize"]);
include("workspaces/move", "held refusals", "query", ["read"]);
include("workspaces/move", "move", "mutation", ["people"]);
include("workspaces/makers", "counts total", "query", ["read"]);
include("zotero/library", "groups collections items", "action", ["read"], "ForAssistant", false);
include("wallet/queries", "listKeys countKeys", "query", ["read"]);
include("extraction/start", "resume retry", "action", ["extract", "spend"], "ForAssistant", true, "spend");
include("extraction/mutations/pause", "pauseExtraction", "mutation", ["extract"]);
include("extraction/mutations", "cancelExtraction deleteExtraction", "mutation", ["extract"]);
include("extraction/mutations/resume", "resumeExtraction", "mutation", ["extract"]);
include("billing/caps", "spending", "query", ["people"]);
include("billing/caps", "allowance", "query", ["read"]);
include("billing/caps", "setCap", "action", ["people"]);
include("billing/usage", "listCharges countCharges balance plan spending", "query", ["read"]);
include("billing/seats", "counts", "query", ["read"], "ForAccess");
include("exports", "file", "action", ["read"], "ForAccess", false);
include("screening/exports", "file", "action", ["read"], "ForAccess", false);
include("extraction/exports", "file", "action", ["read"], "ForAccess", false);
include("research/pdfs", "address", "action", ["read", "spend"], "ForAccess", true, "spend");
include("topics/assistant", "publications", "action", ["read"], "ForAssistant", false);
include("reports/flow", "waitingElsewhere", "query", ["read"]);

/**
 * Registered actions a connection doesn't run, each with why, as a call that names one is told.
 * Everything else a person can do that isn't a registered action stays on its page for the
 * reason scripts/user-actions-exempt.json gives.
 */
export const withheld: Record<string, string> = {
  "organizations/manage:deleteOrganization": "Deleting an organization can't be undone. It is done on the organization's settings page.",
  "organizations/queries:workspaces": "A connection reads its workspaces with brief, which leaves out the ones it wasn't given.",
  "assistant/batches:undo": "Undoes a bulk change the built-in assistant made in a chat. A connection undoes its own with undo.",
  "research/papers:readPdf": "Hands a paper's PDF to the built-in assistant's model, inside a chat's reply. A connection gets the file's address with research/pdfs:address.",
  "assistant/files:read": "Reads a file attached to a chat into that chat's reply.",
  "zotero/library:pdf": "Hands a Zotero item's PDF to the built-in assistant's model, inside a chat's reply.",
  "extraction/mutations:startJob": "Charges as it reads, with no figure to hold it to. A connection starts an extraction with extraction/start:extract, which takes maxCredits.",
  "extraction/mutations:duplicateJob": "Charges as it reads, with no figure to hold it to. A connection reads the extraction's set and questions and starts another with extraction/start:extract.",
};

// Site administration: what Openscholar's admins do on the admin pages, run for one of them. It needs the admin
// permission alone, which only an admin is offered, and is checked against the admin list on every call
// (convex/access/calls.ts). To anyone else these are names no action has: not found, not listed, not in the public catalogue.
include("reports/review", "page get agreement", "query", ["admin"], "ForAccess");
include("reports/review", "file", "action", ["admin"], "ForAccess", false);
include("reports/review", "decide decideChanges setFileAccess", "mutation", ["admin"], "ForAccess");
include("reports/checks", "editDetails", "action", ["admin"], "ForAccess");
include("reports/nextPdf", "attachNextPdfAsReviewer dropNextPdfAsReviewer", "mutation", ["admin"], "ForAccess");
include("reports/registration", "retry", "mutation", ["admin"], "ForAccess");
include("reports/activation", "codes", "action", ["admin"], "ForAccess", false);
include("reports/activation", "setCode", "action", ["admin"], "ForAccess");
include("reports/settings", "admin workspace", "query", ["admin"], "ForAccess");
include("reports/settings", "update follow setMetadataModel saveCheck switchCheck removeCheck setAgreement", "mutation", ["admin"], "ForAccess");
include("reports/intake", "admin", "query", ["admin"], "ForAccess");
include("reports/intake", "save", "mutation", ["admin"], "ForAccess");
include("reports/publicationActions", "save", "action", ["admin"], "ForAccess");
include("organizations/libraryAccess", "list count listPeople countPeople", "query", ["admin"]);
include("organizations/libraryAccess", "set setPerson", "mutation", ["admin"], "ForAccess");
include("admins/queries", "listAdmins countAdmins listCandidates", "query", ["admin"]);
include("admins/queries", "links", "query", ["admin"], "ForAccess");
include("admins/mutations", "addUser remove", "mutation", ["admin"], "ForAccess");
include("admins/invitations", "invite resend", "action", ["admin"], "ForAccess");
include("models/admin", "listModels summary", "query", ["admin"]);
include("models/admin", "setOffered", "mutation", ["admin"], "ForAccess");
include("aiModelConfig/queries", "presetPicks", "query", ["admin"], "ForAccess");
include("aiModelConfig/admin", "setPresetPick", "mutation", ["admin"], "ForAccess");
include("ai/freeQueries", "settings", "query", ["admin"], "ForAccess");
include("ai/freeQueries", "setPick setLimits", "mutation", ["admin"], "ForAccess");
include("featureFlags/admin", "switches", "query", ["admin"], "ForAccess");
include("featureFlags/admin", "setEnabled", "mutation", ["admin"], "ForAccess");
include("evidenceLibraries/releases", "overview", "query", ["admin"], "ForAccess");
include("evidenceLibraries/releases", "setChannel startRollout", "action", ["admin"], "ForAccess");
include("evidenceLibraries/releases", "steerRollout", "mutation", ["admin"], "ForAccess");
/** Whether an action is site administration: an admin's alone, and about all of Openscholar whatever workspace a call names. */
export const administers = (entry: Pick<Operation, "needs"> | undefined) => entry?.needs.includes(ADMIN) === true;
/** What a call is told of a name no action has, and of site administration when its person isn't an admin. */
export const noAction = (name: string) => `No action is named ${name.slice(0, 200)}. The call find lists the actions this connection can run.`;

/**
 * Actions about what is the person's own wherever it is, and not the workspace a call names: what waits for their
 * answer, what is shared with them, what they sent or applied to, their keys, a new organization. A connection
 * limited to some workspaces runs them only when the person's own workspace is one of those.
 */
export const personal = new Set([
  "sharing/invitations:respond",
  "sharing/invitations:get",
  "sharing/invitations:waiting",
  "sharing/shared:counts",
  "sharing/guests:leave",
  "organizations/manage:create",
  "organizations/manage:declineInvitation",
  "organizations/queries:myInvitations",
  "evidenceLibraries/applications:mine",
  "evidenceLibraries/assistant:submissions",
  "evidenceLibraries/readers:list",
  "wallet/queries:listKeys",
  "wallet/queries:countKeys",
  "reports/flow:waitingElsewhere",
]);

/**
 * Actions whose own check of the person's yes guards credits, which a connection's permission doesn't stand in for.
 * Resuming an extraction that is under no hold charges as it reads, outside what the connection may hold and its
 * monthly ceiling: the twin is called without the yes and refuses that, and extraction/start:resume is the way to spend.
 */
const unapproved = new Set(["extraction/mutations/resume:resumeExtraction"]);
/** What a connection's call tells an action's twin of the person's yes: its permission is their standing yes. */
export const standingYes = (path: string) => (unapproved.has(path) ? {} : { approved: true as const });

/** What the endpoint answers itself, before any action: none of these is an action's name. */
export const calls = ["workspaces", "brief", "find", "run_many", "change_papers", "undo"] as const;
export type Call = (typeof calls)[number];
export const isCall = (name: string): name is Call => (calls as readonly string[]).includes(name);

/**
 * The action a bulk change may run many times as one call: a registered action that is one
 * mutation and spends nothing, as the built-in assistant's run_many takes (convex/assistant/tools.ts `bulkable`).
 */
export const bulkable = (name: string) => {
  const entry = operations.get(name);
  return entry && entry.twin && entry.method === "mutation" && !entry.policy && !entry.needs.includes("spend") ? entry : undefined;
};
/** Sets of arguments one run_many call takes. */
export const MANY_MAX = 1_000;
/** Days what reverses a bulk change is kept: after that it can't be undone as one. */
export const UNDO_DAYS = 30;
/** What change_papers needs: it reads a set of papers and changes each in the library. */
export const CHANGE_PAPERS_NEEDS: Permission[] = ["read", "organize"];
/** The permissions a bulk change needs, by the action it ran (`accessCalls.of`), to make it or to undo it. */
export const bulkNeeds = (of: string) => (of === "change_papers" ? CHANGE_PAPERS_NEEDS : bulkable(of)?.needs);

/**
 * Actions told the call of the connection that runs them, where no policy tells them already (convex/access/http.ts):
 * a report's PDF sent or read again by a connection emails nobody that its details are ready (convex/reports/flow.ts `sentBy`),
 * and a draft community put live by one is launched, which the built-in assistant leaves to its page (convex/evidenceLibraries/assistant.ts `putLive`).
 */
export const toldCall = new Set(["reports/flow:attachPdf", "reports/flow:readAgain", "reports/flow:addByline", "evidenceLibraries/assistant:putLive"]);

// Only the adapter may set these arguments.
export const injected = new Set(["userId", "actingAs", "workspaceId", "stepId", "fromStep", "approved", "approvedCredits", "accessCall", "actor", "author", "__proto__", "constructor"]);
