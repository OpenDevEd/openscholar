import type { Permission } from "./agent-access";

// What a connection may run, and the permission each action needs. An action is either a
// registered user action (convex/lib/userActionRegistry.ts), reached through the twin the
// built-in assistant calls, or one only connections run (convex/lib/connectionActions.ts).
// Both lists say what each does; this file only says who may run it. It stays free of them
// because the endpoint and the mutation that authorizes a call load it on every call.
// `npm run check:user-actions` fails when a registered action is neither here nor withheld.
type Method = "query" | "mutation" | "action";
type Policy = "modelReview" | "resume" | "activate" | "spend" | "seats";
export const conditions = {
  modelReview: "With models supply a gathered draft and maxCredits, which needs the spend permission: at least what screening/screenings:estimate gives for the draft, or it is refused and nothing starts. A destination other than none needs the organize permission.",
  resume: "Supply a new maxCredits for the remaining model readings.",
  activate: "A positive expect charges the saved card, which needs the card permission, unless otherCard is true for hosted checkout.",
  spend: "Supply maxCredits, the most this call may hold. It holds what the action estimates, and is refused when that is more.",
  seats: "With addSeat the organization's card is charged for the seats missing, which needs the card permission.",
} satisfies Record<Policy, string>;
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
include("extraction/queries", "listJobs countJobs getJobDetails listJobResults countJobResults summarizeJobResults countJobFailures", "query", ["read"]);
include("extraction/queries/costs", "estimateJob", "query", ["read"], "ForAccess");
include("extraction/queries/costs", "getJobCost", "query", ["read"]);
include("extraction/start", "extract", "action", ["extract", "spend"], "ForAssistant", true, "spend");
include("reports/settings", "forAuthors", "action", ["read"], "ForAccess", false);
include("reports/flow", "page get starts counts", "query", ["read"]);
include("reports/flow", "agreement", "query", ["read"], "ForAccess");
include("reports/flow", "sign", "mutation", ["prepare", "sign"], "ForAccess");
include("reports/flow", "mintAgain startUpload attachPdf saveDetails chooseLanding setFileAccess goTo readAgain addByline backToChecks", "mutation", ["prepare"], "ForAccess");
include("reports/flow", "choosePayment requestReview typeChanges requestChangesReview", "mutation", ["publish"], "ForAccess");
include("reports/ownDoi", "change recheck", "action", ["prepare"], "ForAccess");
include("reports/nextPdf", "startNextUpload attachNextPdf", "mutation", ["prepare", "publish"], "ForAccess");
include("files/uploads", "start finish", "action", ["prepare"], "ForAccess");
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
include("evidenceLibraries/assistant", "runningCollections runningInstitutions runningPublications runningPublication previewPapers addedPapers", "action", ["communities"], "ForAssistant", false);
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
  "research/papers:readPdf": "Hands a paper's PDF to the built-in assistant's model, inside a chat's reply.",
  "assistant/files:read": "Reads a file attached to a chat into that chat's reply.",
  "zotero/library:pdf": "Hands a Zotero item's PDF to the built-in assistant's model, inside a chat's reply.",
  "extraction/mutations:startJob": "Charges as it reads, with no figure to hold it to. A connection starts an extraction with extraction/start:extract, which takes maxCredits.",
  "extraction/mutations:duplicateJob": "Charges as it reads, with no figure to hold it to. A connection reads the extraction's set and questions and starts another with extraction/start:extract.",
};

/**
 * Site administration, which only Openscholar's admins do. No connection runs it yet, and a
 * call that names one is answered as an unknown action: who isn't an admin isn't told they exist.
 */
export const adminOnly = new Set([
  "admins/queries:listAdmins",
  "admins/queries:countAdmins",
  "admins/queries:listCandidates",
  "models/admin:listModels",
  "models/admin:summary",
  "organizations/libraryAccess:list",
  "organizations/libraryAccess:count",
  "organizations/libraryAccess:listPeople",
  "organizations/libraryAccess:countPeople",
]);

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

// Only the adapter may set these arguments.
export const injected = new Set(["userId", "actingAs", "workspaceId", "stepId", "fromStep", "approved", "approvedCredits", "accessCall", "actor", "author", "__proto__", "constructor"]);
