import type { Permission } from "./agent-access";

// Only reviewed workspace operations cross this boundary. The reference and skills
// use the same names. New public functions are private to the app by default.
type Method = "query" | "mutation" | "action";
type Policy = "modelReview" | "resume" | "extract" | "activate";
export const conditions = {
  modelReview: "With models supply a gathered draft, spend and maxCredits. A destination other than none requires organize.",
  resume: "Supply a new maxCredits for the remaining model readings.",
  extract: "Supply maxCredits for the extraction hold.",
  activate: "Positive expect requires card unless otherCard is true for hosted checkout.",
} satisfies Record<Policy, string>;
type Operation = { method: Method; target: string; needs: Permission[]; write: boolean; policy?: Policy };
export const operations = new Map<string, Operation>();
function include(module: string, names: string, method: Method, needs: Permission[], sibling = "ForAssistant", write = method !== "query", policy?: Policy) {
  for (const name of names.split(" ")) {
    const path = module + ":" + name;
    operations.set(path, { method, target: path + sibling, needs, write, policy });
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
include("extraction/start", "extract", "action", ["extract", "spend"], "ForAssistant", true, "extract");
include("reports/settings", "forAuthors", "query", ["read"], "ForAccess");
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

// Only the adapter may set these arguments.
export const injected = new Set(["userId", "actingAs", "workspaceId", "stepId", "fromStep", "approved", "approvedCredits", "accessCall", "actor", "author", "__proto__", "constructor"]);
