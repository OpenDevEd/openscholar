export type Kind = "web" | "file" | "search" | "paper" | "collection" | "screening" | "extraction" | "chat" | "library" | "topic" | "zotero" | "author" | "other";

/** The words for a kind of step: `assistant.steps.<words>` in the messages. */
type Words = "libraryAccess" | "readReports" | "webSearch" | "readFile" | "readPaperPdf" | "undoBulk" | "searches" | "search" | "searchHistory" | "newSearch" | "changeSearch" | "restoreSearch" | "removeSearch" | "results" | "lookup" | "lookPapers" | "readPaper" | "credits" | "bookmarks" | "ratings" | "saved" | "save" | "rate" | "remove" | "restore" | "collect" | "collections" | "collection" | "newCollection" | "renameCollection" | "deleteCollection" | "deleteChat" | "newChat" | "renameChat" | "chatModel" | "screening" | "answer" | "extractions" | "extraction" | "chats" | "findRecords" | "readChat" | "chatAccess" | "admins" | "models" | "keys" | "startScreening" | "collectIn" | "collectOut" | "plan" | "startExtraction" | "copyExtraction" | "sharePeople" | "screeningEstimate" | "extractionResults" | "clearSearches" | "bookmark" | "clearBookmarks" | "workspaces" | "orgMembers" | "myInvites" | "newOrganization" | "inviteMembers" | "revokeInvite" | "declineInvite" | "memberRole" | "memberCap" | "removeMember" | "leaveOrganization" | "renameOrganization" | "deleteOrganization" | "workspaceSummary" | "workspaceColour" | "resendInvite" | "activity" | "moveCheck" | "moveItem" | "shareItem" | "guestRole" | "unshareItem" | "leaveShared" | "answerShare" | "guests" | "sharedWithMe" | "readInvite" | "stopExtraction" | "deleteExtraction" | "pauseExtraction" | "resumeExtraction" | "retryExtraction" | "extractionCost" | "stopScreening" | "zoteroGroups" | "zoteroCollections" | "zoteroItems" | "zoteroPdf" | "readAuthor" | "readTopic" | "nameFilters" | "cite" | "chatModels" | "libraries" | "readerLibraries" | "readerSources" | "readerAddress" | "readerSource" | "readerRecords" | "newLibraryCollection" | "deleteLibraryCollection" | "changeLibraryRecords" | "readHandoff" | "readLibraryDraft" | "readLibraryRevision" | "readLibraryTeam" | "editLibraryDraft" | "addLibraryMember" | "changeLibraryRole" | "removeLibraryMember" | "inviteLibraryMember" | "changeLibraryInvite" | "libraryInvites" | "answerLibraryInvite" | "startLibrary" | "communityVisibility" | "applyToCommunity" | "withdrawApplication" | "hideApplication" | "myApplications" | "applicationStanding" | "applicationsWaiting" | "applicationCounts" | "acceptApplication" | "declineApplication" | "applicationsOpen" | "publicCommunities" | "librarySources" | "runningCollections" | "runningInstitutions" | "runningPublications" | "runningPublication" | "syncLibrarySource" | "gradeLibrarySource" | "trySourceSubject" | "lookUpCommunityPapers" | "addCommunityPapers" | "communityAddedPapers" | "removeCommunityPaper" | "communityPapersSettings" | "connectCommunityCollection" | "putCommunityLive" | "sentPapers" | "authorProfiles" | "readAuthorProfile" | "authorProfileEditors" | "authorInvites" | "newAuthorProfile" | "linkAuthorRecord" | "unlinkAuthorRecord" | "claimAuthor" | "authorPublications" | "topicPublications" | "other";

/** Each action's kind of work and the words for it; one that isn't here shows as work in the account. */
const ACTIONS: Record<string, { kind: Kind; words: Words; searching?: boolean }> = {
  "research/web:search": { kind: "web", words: "webSearch", searching: true },
  "zotero/library:groups": { kind: "zotero", words: "zoteroGroups", searching: true },
  "zotero/library:collections": { kind: "zotero", words: "zoteroCollections", searching: true },
  "zotero/library:items": { kind: "zotero", words: "zoteroItems", searching: true },
  "zotero/library:pdf": { kind: "zotero", words: "zoteroPdf", searching: true },
  "authors/assistant:directory": { kind: "author", words: "authorProfiles", searching: true },
  "authors/assistant:profile": { kind: "author", words: "readAuthorProfile", searching: true },
  "authors/assistant:editors": { kind: "author", words: "authorProfileEditors", searching: true },
  "authors/assistant:invitations": { kind: "author", words: "authorInvites", searching: true },
  "authors/assistant:create": { kind: "author", words: "newAuthorProfile" },
  "authors/links:add": { kind: "author", words: "linkAuthorRecord" },
  "authors/links:remove": { kind: "author", words: "unlinkAuthorRecord" },
  "authors/links:claim": { kind: "author", words: "claimAuthor" },
  "authors/assistant:publications": { kind: "author", words: "authorPublications", searching: true },
  "topics/assistant:publications": { kind: "topic", words: "topicPublications", searching: true },
  "evidenceLibraries/assistant:libraries": { kind: "library", words: "libraries" },
  "evidenceLibraries/readers:list": { kind: "library", words: "readerLibraries", searching: true },
  "evidenceLibraries/library:sources": { kind: "library", words: "readerSources", searching: true },
  "evidenceLibraries/library:address": { kind: "library", words: "readerAddress", searching: true },
  "evidenceLibraries/library:source": { kind: "library", words: "readerSource", searching: true },
  "evidenceLibraries/library:records": { kind: "library", words: "readerRecords", searching: true },
  "evidenceLibraries/library:createCollection": { kind: "library", words: "newLibraryCollection" },
  "evidenceLibraries/library:deleteCollection": { kind: "library", words: "deleteLibraryCollection" },
  "evidenceLibraries/library:changeRecords": { kind: "library", words: "changeLibraryRecords" },
  "evidenceLibraries/handoffs:open": { kind: "library", words: "readHandoff", searching: true },
  "evidenceLibraries/assistant:draft": { kind: "library", words: "readLibraryDraft" },
  "evidenceLibraries/assistant:revision": { kind: "library", words: "readLibraryRevision" },
  "evidenceLibraries/assistant:team": { kind: "library", words: "readLibraryTeam" },
  "evidenceLibraries/assistant:editDraft": { kind: "library", words: "editLibraryDraft" },
  "evidenceLibraries/assistant:addMember": { kind: "library", words: "addLibraryMember" },
  "evidenceLibraries/assistant:changeRole": { kind: "library", words: "changeLibraryRole" },
  "evidenceLibraries/assistant:removeMember": { kind: "library", words: "removeLibraryMember" },
  "evidenceLibraries/assistant:invite": { kind: "library", words: "inviteLibraryMember" },
  "evidenceLibraries/assistant:changeInvitation": { kind: "library", words: "changeLibraryInvite" },
  "evidenceLibraries/assistant:invitations": { kind: "library", words: "libraryInvites", searching: true },
  "evidenceLibraries/assistant:answerInvitation": { kind: "library", words: "answerLibraryInvite" },
  "evidenceLibraries/assistant:startLibrary": { kind: "library", words: "startLibrary" },
  "evidenceLibraries/assistant:setVisibility": { kind: "library", words: "communityVisibility" },
  "evidenceLibraries/applications:apply": { kind: "library", words: "applyToCommunity" },
  "evidenceLibraries/applications:withdraw": { kind: "library", words: "withdrawApplication" },
  "evidenceLibraries/applications:hide": { kind: "library", words: "hideApplication" },
  "evidenceLibraries/applications:mine": { kind: "library", words: "myApplications", searching: true },
  "evidenceLibraries/applications:standing": { kind: "library", words: "applicationStanding", searching: true },
  "evidenceLibraries/applications:waiting": { kind: "library", words: "applicationsWaiting", searching: true },
  "evidenceLibraries/applications:waitingCounts": { kind: "library", words: "applicationCounts", searching: true },
  "evidenceLibraries/applications:accept": { kind: "library", words: "acceptApplication" },
  "evidenceLibraries/applications:decline": { kind: "library", words: "declineApplication" },
  "evidenceLibraries/applications:setOpen": { kind: "library", words: "applicationsOpen" },
  "evidenceLibraries/directory:listPublic": { kind: "library", words: "publicCommunities", searching: true },
  "evidenceLibraries/assistant:sources": { kind: "library", words: "librarySources", searching: true },
  "evidenceLibraries/assistant:runningCollections": { kind: "library", words: "runningCollections", searching: true },
  "evidenceLibraries/assistant:runningInstitutions": { kind: "library", words: "runningInstitutions", searching: true },
  "evidenceLibraries/assistant:runningPublications": { kind: "library", words: "runningPublications", searching: true },
  "evidenceLibraries/assistant:runningPublication": { kind: "library", words: "runningPublication", searching: true },
  "evidenceLibraries/assistant:syncSource": { kind: "library", words: "syncLibrarySource" },
  "evidenceLibraries/assistant:screeningRequest": { kind: "library", words: "librarySources", searching: true },
  "evidenceLibraries/assistant:gradeSource": { kind: "library", words: "gradeLibrarySource" },
  "evidenceLibraries/assistant:trySourceSubject": { kind: "library", words: "trySourceSubject" },
  "evidenceLibraries/assistant:previewPapers": { kind: "library", words: "lookUpCommunityPapers", searching: true },
  "evidenceLibraries/assistant:addPapers": { kind: "library", words: "addCommunityPapers" },
  "evidenceLibraries/assistant:addedPapers": { kind: "library", words: "communityAddedPapers", searching: true },
  "evidenceLibraries/assistant:removeAddedPaper": { kind: "library", words: "removeCommunityPaper" },
  "evidenceLibraries/assistant:setAddedPapersSettings": { kind: "library", words: "communityPapersSettings" },
  "evidenceLibraries/assistant:connectCollection": { kind: "library", words: "connectCommunityCollection" },
  "evidenceLibraries/assistant:putLive": { kind: "library", words: "putCommunityLive" },
  "evidenceLibraries/assistant:submissions": { kind: "library", words: "sentPapers", searching: true },
  "assistant/files:read": { kind: "file", words: "readFile", searching: true },
  "research/papers:readPdf": { kind: "file", words: "readPaperPdf", searching: true },
  "research/records:listedSearches": { kind: "search", words: "searches" },
  "research/records:countSearches": { kind: "search", words: "searches" },
  "research/suggestions:mine": { kind: "search", words: "searches" },
  "research/overviews:view": { kind: "search", words: "searches" },
  "research/overviews:get": { kind: "search", words: "searches" },
  "research/overviews:ensure": { kind: "search", words: "lookPapers", searching: true },
  "research/overviews:saveLens": { kind: "search", words: "changeSearch" },
  "research/overviews:removeLens": { kind: "search", words: "changeSearch" },
  "research/overviews:setView": { kind: "search", words: "changeSearch" },
  "research/records:getSearch": { kind: "search", words: "search" },
  "research/records:searchHistory": { kind: "search", words: "searchHistory" },
  "research/searches:create": { kind: "search", words: "newSearch" },
  "research/searches:update": { kind: "search", words: "changeSearch" },
  "research/searches:restore": { kind: "search", words: "restoreSearch" },
  "research/searches:remove": { kind: "search", words: "removeSearch" },
  "research/searches:results": { kind: "search", words: "results", searching: true },
  "research/lookup:find": { kind: "search", words: "lookup", searching: true },
  "research/papers:count": { kind: "search", words: "lookPapers", searching: true },
  "research/papers:search": { kind: "search", words: "lookPapers", searching: true },
  "research/papers:get": { kind: "paper", words: "readPaper", searching: true },
  "research/searches:deleteSearch": { kind: "search", words: "removeSearch" },
  "research/records:listedShortcuts": { kind: "search", words: "bookmarks" },
  "research/records:ratingsOf": { kind: "paper", words: "ratings" },
  "library/queries:savedPaper": { kind: "paper", words: "saved" },
  "library/queries:papers": { kind: "paper", words: "saved", searching: true },
  "library/queries:countPapers": { kind: "paper", words: "saved", searching: true },
  "library/papers:save": { kind: "paper", words: "save" },
  "billing/usage:balance": { kind: "other", words: "credits" },
  "billing/usage:spending": { kind: "other", words: "credits" },
  "billing/usage:listCharges": { kind: "other", words: "credits" },
  "screening/view:list": { kind: "screening", words: "screening" },
  "screening/view:get": { kind: "screening", words: "screening" },
  "screening/view:figures": { kind: "screening", words: "screening" },
  "screening/view:leftOut": { kind: "screening", words: "screening" },
  "screening/view:merged": { kind: "screening", words: "screening" },
  "screening/view:versions": { kind: "screening", words: "screening" },
  "screening/view:activity": { kind: "screening", words: "screening" },
  "screening/view:checks": { kind: "screening", words: "screening" },
  "screening/paperViews:list": { kind: "screening", words: "screening" },
  "screening/paperViews:paper": { kind: "screening", words: "screening" },
  "screening/paperViews:queue": { kind: "screening", words: "screening" },
  "screening/discussion:thread": { kind: "screening", words: "screening" },
  "screening/discussion:all": { kind: "screening", words: "screening" },
  // The screening actions from before screenings had reviewers stay named here: the chats that called them still show their cards.
  "library/mutations:saveToLibrary": { kind: "paper", words: "save" },
  "library/mutations:setLibraryRating": { kind: "paper", words: "rate" },
  "library/mutations:removeFromLibrary": { kind: "paper", words: "remove" },
  "library/mutations:restoreLibraryItem": { kind: "paper", words: "restore" },
  // Into a collection or out of it: `#` and which way the call moved the paper.
  "library/mutations:setPaperInCollection": { kind: "collection", words: "collect" },
  "library/mutations:setPaperInCollection#in": { kind: "collection", words: "collectIn" },
  "library/mutations:setPaperInCollection#out": { kind: "collection", words: "collectOut" },
  "library/collections:addToCollection": { kind: "collection", words: "collectIn" },
  "library/collections:removeFromCollection": { kind: "collection", words: "collectOut" },
  "library/collections:setCollectionRating": { kind: "paper", words: "rate" },
  "library/collections:listCollections": { kind: "collection", words: "collections" },
  "library/collections:getCollection": { kind: "collection", words: "collection" },
  "library/collections:createCollection": { kind: "collection", words: "newCollection" },
  "library/collections:renameCollection": { kind: "collection", words: "renameCollection" },
  "library/collections:deleteCollection": { kind: "collection", words: "deleteCollection" },
  "assistant/threads:remove": { kind: "chat", words: "deleteChat" },
  "assistant/batches:undo": { kind: "other", words: "undoBulk" },
  "assistant/threads:create": { kind: "chat", words: "newChat" },
  "assistant/threads:rename": { kind: "chat", words: "renameChat" },
  "assistant/threads:setModel": { kind: "chat", words: "chatModel" },
  "assistant/threads:models": { kind: "chat", words: "chatModels" },
  "research/authors:get": { kind: "author", words: "readAuthor", searching: true },
  "research/topics:get": { kind: "topic", words: "readTopic" },
  "research/lookup:names": { kind: "search", words: "nameFilters", searching: true },
  "research/citations:cite": { kind: "paper", words: "cite", searching: true },
  "extraction/queries:listJobs": { kind: "extraction", words: "extractions" },
  "extraction/queries:countJobs": { kind: "extraction", words: "extractions" },
  "extraction/queries:getJobDetails": { kind: "extraction", words: "extraction" },
  "extraction/queries:listJobResults": { kind: "extraction", words: "extractionResults" },
  "extraction/queries:countJobResults": { kind: "extraction", words: "extractionResults" },
  "extraction/queries:summarizeJobResults": { kind: "extraction", words: "extractionResults" },
  "extraction/queries:countJobFailures": { kind: "extraction", words: "extractionResults" },
  "library/papers:collect": { kind: "collection", words: "collect" },
  "library/papers:collect#in": { kind: "collection", words: "collectIn" },
  "library/papers:collect#out": { kind: "collection", words: "collectOut" },
  "billing/usage:plan": { kind: "other", words: "plan" },
  "library/collections:countCollections": { kind: "collection", words: "collections" },
  // One action for every change to the person's research records: `#` and the kind of change it made (research/records:change).
  "research/records:change": { kind: "search", words: "changeSearch" },
  "research/records:change#createSearch": { kind: "search", words: "newSearch" },
  "research/records:change#editSearch": { kind: "search", words: "changeSearch" },
  "research/records:change#deleteSearch": { kind: "search", words: "removeSearch" },
  "research/records:change#clearSearches": { kind: "search", words: "clearSearches" },
  "research/records:change#shortcut": { kind: "search", words: "bookmark" },
  "research/records:change#clearShortcuts": { kind: "search", words: "clearBookmarks" },
  "research/records:change#rating": { kind: "paper", words: "rate" },
  "research/records:revisions": { kind: "search", words: "searchHistory" },
  "research/records:searchHistoryEntry": { kind: "search", words: "searchHistory" },
  "research/records:shortcutsOf": { kind: "search", words: "bookmarks" },
  "research/records:countShortcuts": { kind: "search", words: "bookmarks" },
  "research/records:ratings": { kind: "paper", words: "ratings" },
  "research/records:answersOf": { kind: "screening", words: "screening" },
  "assistant/mentions:find": { kind: "other", words: "findRecords" },
  "assistant/threads:list": { kind: "chat", words: "chats" },
  "assistant/threads:get": { kind: "chat", words: "readChat" },
  "assistant/replies:messages": { kind: "chat", words: "readChat" },
  "assistant/replies:steps": { kind: "chat", words: "readChat" },
  "assistant/threads:people": { kind: "chat", words: "chatAccess" },
  "extraction/mutations:startJob": { kind: "extraction", words: "startExtraction" },
  "extraction/start:extract": { kind: "extraction", words: "startExtraction" },
  "extraction/mutations:duplicateJob": { kind: "extraction", words: "copyExtraction" },
  "extraction/mutations:cancelExtraction": { kind: "extraction", words: "stopExtraction" },
  "extraction/mutations:deleteExtraction": { kind: "extraction", words: "deleteExtraction" },
  "extraction/mutations/pause:pauseExtraction": { kind: "extraction", words: "pauseExtraction" },
  "extraction/mutations/resume:resumeExtraction": { kind: "extraction", words: "resumeExtraction" },
  "extraction/start:resume": { kind: "extraction", words: "resumeExtraction" },
  "extraction/start:retry": { kind: "extraction", words: "retryExtraction" },
  "extraction/queries/costs:getJobCost": { kind: "extraction", words: "extractionCost" },
  "billing/usage:countCharges": { kind: "other", words: "credits" },
  "wallet/queries:listKeys": { kind: "other", words: "keys" },
  "wallet/queries:countKeys": { kind: "other", words: "keys" },
  "models/admin:listModels": { kind: "other", words: "models" },
  "models/admin:summary": { kind: "other", words: "models" },
  "admins/queries:listAdmins": { kind: "other", words: "admins" },
  "admins/queries:countAdmins": { kind: "other", words: "admins" },
  "admins/queries:listCandidates": { kind: "other", words: "admins" },
  "organizations/libraryAccess:list": { kind: "other", words: "libraryAccess" },
  "organizations/libraryAccess:count": { kind: "other", words: "libraryAccess" },
  "organizations/libraryAccess:listPeople": { kind: "other", words: "libraryAccess" },
  "organizations/libraryAccess:countPeople": { kind: "other", words: "libraryAccess" },
  "library/collections:raters": { kind: "paper", words: "ratings" },
  "activity/queries:list": { kind: "other", words: "activity" },
  "activity/queries:startedBy": { kind: "other", words: "activity" },
  "workspaces/makers:counts": { kind: "other", words: "orgMembers" },
  "workspaces/makers:total": { kind: "other", words: "orgMembers" },
  "organizations/queries:workspaces": { kind: "other", words: "workspaces" },
  "organizations/queries:workspace": { kind: "other", words: "workspaces" },
  "organizations/queries:members": { kind: "other", words: "orgMembers" },
  "organizations/queries:invitations": { kind: "other", words: "orgMembers" },
  "organizations/queries:myInvitations": { kind: "other", words: "myInvites" },
  "organizations/manage:create": { kind: "other", words: "newOrganization" },
  "organizations/manage:invite": { kind: "other", words: "inviteMembers" },
  "organizations/manage:revokeInvitation": { kind: "other", words: "revokeInvite" },
  "organizations/manage:declineInvitation": { kind: "other", words: "declineInvite" },
  "organizations/manage:setRole": { kind: "other", words: "memberRole" },
  "billing/caps:setCap": { kind: "other", words: "memberCap" },
  "billing/caps:spending": { kind: "other", words: "credits" },
  "billing/caps:allowance": { kind: "other", words: "credits" },
  "organizations/manage:removeMember": { kind: "other", words: "removeMember" },
  "organizations/manage:leave": { kind: "other", words: "leaveOrganization" },
  "organizations/manage:rename": { kind: "other", words: "renameOrganization" },
  "organizations/manage:deleteOrganization": { kind: "other", words: "deleteOrganization" },
  "organizations/queries:summary": { kind: "other", words: "workspaceSummary" },
  "organizations/manage:setColour": { kind: "other", words: "workspaceColour" },
  "organizations/manage:resendInvitation": { kind: "other", words: "resendInvite" },
  "workspaces/move:held": { kind: "other", words: "moveCheck" },
  "workspaces/move:refusals": { kind: "other", words: "moveCheck" },
  "workspaces/move:move": { kind: "other", words: "moveItem" },
  "sharing/guests:add": { kind: "other", words: "shareItem" },
  "sharing/invitations:invite": { kind: "other", words: "shareItem" },
  "sharing/guests:setRole": { kind: "other", words: "guestRole" },
  "sharing/guests:remove": { kind: "other", words: "unshareItem" },
  "sharing/guests:leave": { kind: "other", words: "leaveShared" },
  "sharing/invitations:respond": { kind: "other", words: "answerShare" },
  "sharing/guests:room": { kind: "other", words: "guests" },
  "sharing/guests:list": { kind: "other", words: "guests" },
  "sharing/guests:invited": { kind: "other", words: "guests" },
  "sharing/guests:candidates": { kind: "other", words: "sharePeople" },
  "sharing/invitations:get": { kind: "other", words: "readInvite" },
  "sharing/invitations:waiting": { kind: "other", words: "myInvites" },
  "sharing/shared:list": { kind: "other", words: "sharedWithMe" },
  "sharing/shared:counts": { kind: "other", words: "sharedWithMe" },
  "sharing/shared:editableCollections": { kind: "other", words: "sharedWithMe" },
  "reports/flow:page": { kind: "other", words: "readReports" },
  "reports/flow:get": { kind: "other", words: "readReports" },
  "reports/flow:counts": { kind: "other", words: "readReports" },
  "reports/flow:waitingElsewhere": { kind: "other", words: "readReports" },
  "reports/flow:starts": { kind: "other", words: "readReports" },
};
/** Every action with words of its own, for the test that none the assistant can run is left without. */
export const WORDED = new Set(Object.keys(ACTIONS));
/** A tool's name: its action's path, in the characters a tool name takes. */
export const toolName = (path: string) => path.replace(/[/:]/g, "_");
/** The action a name the model wrote is: an action's path, or the name of its tool. */
const NAMED = new Map([...WORDED].filter((key) => !key.includes("#")).flatMap((path) => [[path, path], [toolName(path), path]] as const));
export const actionNamed = (name: string) => NAMED.get(name);
/** The actions that put a paper in a collection or take it out, by one argument. */
const PLACES = new Set(["library/papers:collect", "library/mutations:setPaperInCollection"]);
/** Whether an action does one of several jobs, which its arguments say. */
export const hasVariants = (action: string) => action === "research/records:change" || PLACES.has(action);
/**
 * Which of its several jobs a call of an action does, from its arguments: the kind of change
 * made to the person's research records, or which way a paper moves between the library and
 * a collection.
 */
export function variantIn(action: string, input: unknown) {
  if (!input || typeof input !== "object") return undefined;
  const args = input as { command?: { kind?: unknown }; inCollection?: unknown };
  if (PLACES.has(action)) return typeof args.inCollection === "boolean" ? (args.inCollection ? "in" : "out") : undefined;
  const kind = action === "research/records:change" ? args.command?.kind : undefined;
  return typeof kind === "string" ? kind : undefined;
}
/** `variant`: which of its several jobs the action did, for one that has more than one. */
export const viewOf = (action: string, variant?: string): { kind: Kind; words: Words; searching?: boolean } => (variant ? ACTIONS[`${action}#${variant}`] : undefined) ?? ACTIONS[action] ?? { kind: "other", words: "other" };

/** A word as a name or a description may spell it: itself, and its singular or plural. */
const spellings = (word: string) => [...new Set([word, word.replace(/ies$/, "y"), word.replace(/y$/, "ies"), word.length > 3 ? word.replace(/s$/, "") : word])];

/**
 * The actions these words fit best, best first. A word counts most in an action's name, then in the
 * opening sentence that says what it does, then anywhere else in its description: an action about
 * a thing comes before the many that only mention it. One named outright comes first. One rule for
 * the built-in assistant's find_action and a connection's find.
 */
export function ranked<Entry extends { path: string; description: string }>(entries: readonly Entry[], keywords: string): Entry[] {
  const asked = keywords.toLowerCase();
  const words = asked.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1).map(spellings);
  return entries
    .map((entry) => {
      const name = entry.path.toLowerCase();
      const description = entry.description.toLowerCase();
      const end = description.search(/[.:](?:\s|$)/);
      const opening = end < 0 ? description : description.slice(0, end);
      const weight = (word: string[]) => {
        const within = (text: string) => word.some((spelling) => text.includes(spelling));
        return within(name) ? 3 : within(opening) ? 2 : within(description) ? 1 : 0;
      };
      return { entry, score: words.reduce((sum, word) => sum + weight(word), 0) + (asked.includes(name) ? words.length * 3 : 0) };
    })
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((match) => match.entry);
}
