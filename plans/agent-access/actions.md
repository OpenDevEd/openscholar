# Agent access: every action

Companion to [the plan](README.md). Drafted 16 December 2026 from
`convex/lib/userActionRegistry.ts`, `lib/access-operations.ts` and
`scripts/user-actions-exempt.json`. Check the code before trusting a row: the
lists move.

"Needs" is the permission proposed for a connection. "Others see it" and "no
undo" are the entry's own labels. Every row in section 1 has a description in
code today.

## 1. Registered today (227)

These open to connections in phase 1, except the nine admin reads, which wait for
the admin permission in phase 4, and deleting an organization (section 5).

### Search and papers (39)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `research/authors:get` | read | no |  |
| `research/topics:get` | read | no |  |
| `research/searches:create` | organize | no |  |
| `research/searches:update` | organize | no |  |
| `research/searches:restore` | organize | no |  |
| `research/searches:remove` | organize | no |  |
| `research/searches:deleteSearch` | organize | no | no undo |
| `research/searches:results` | read | no |  |
| `research/lookup:find` | read | no |  |
| `research/lookup:names` | read | no |  |
| `research/papers:search` | read | yes |  |
| `research/papers:count` | read | yes |  |
| `research/papers:get` | read | yes |  |
| `research/papers:readPdf` | read + spend | no | credits |
| `research/records:listedSearches` | read | no |  |
| `research/records:countSearches` | read | no |  |
| `research/records:listedShortcuts` | read | no |  |
| `research/records:countShortcuts` | read | no |  |
| `research/records:shortcutsOf` | read | no |  |
| `research/records:ratings` | read | no |  |
| `research/records:ratingsOf` | read | no |  |
| `research/records:getSearch` | read | no |  |
| `research/records:answersOf` | read | no |  |
| `research/records:revisions` | read | no |  |
| `research/records:searchHistory` | read | no |  |
| `research/records:searchHistoryEntry` | read | no |  |
| `research/records:change` | organize | no |  |
| `research/suggestions:mine` | read | no |  |
| `research/web:search` | read + spend | no | credits |
| `research/overviews:view` | read | no |  |
| `research/overviews:get` | read | no |  |
| `research/overviews:ensure` | organize + spend | no | no undo, credits |
| `research/overviews:saveLens` | organize | no | no undo |
| `research/overviews:removeLens` | organize | no | no undo |
| `research/overviews:setView` | organize | no | no undo |
| `research/citations:cite` | read | no |  |
| `activity/queries:list` | read | no |  |
| `activity/queries:startedBy` | read | no |  |
| `topics/assistant:publications` | read | no |  |

### Library and searches (25)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `assistant/batches:undo` | organize | no | no undo |
| `library/queries:papers` | read | yes |  |
| `library/queries:countPapers` | read | yes |  |
| `library/queries:savedPaper` | read | yes |  |
| `library/collections:createCollection` | organize | yes |  |
| `library/collections:renameCollection` | organize | yes |  |
| `library/collections:setCollectionRating` | organize | no |  |
| `library/collections:raters` | read | no |  |
| `library/collections:deleteCollection` | organize | no | no undo |
| `library/collections:addToCollection` | organize | yes |  |
| `library/collections:removeFromCollection` | organize | yes |  |
| `library/collections:listCollections` | read | yes |  |
| `library/collections:countCollections` | read | yes |  |
| `library/collections:getCollection` | read | yes |  |
| `library/papers:save` | organize | yes |  |
| `library/papers:collect` | organize | yes |  |
| `library/mutations:saveToLibrary` | organize | no |  |
| `library/mutations:setLibraryRating` | organize | no |  |
| `library/mutations:removeFromLibrary` | organize | no |  |
| `library/mutations:restoreLibraryItem` | organize | no |  |
| `library/mutations:setPaperInCollection` | organize | no |  |
| `zotero/library:groups` | read | no |  |
| `zotero/library:collections` | read | no |  |
| `zotero/library:items` | read | no |  |
| `zotero/library:pdf` | read | no |  |

### Screening (13)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `screening/discussion:thread` | read | yes |  |
| `screening/discussion:all` | read | yes |  |
| `screening/view:list` | read | yes |  |
| `screening/view:get` | read | yes |  |
| `screening/view:figures` | read | yes |  |
| `screening/view:leftOut` | read | yes |  |
| `screening/view:merged` | read | yes |  |
| `screening/view:versions` | read | yes |  |
| `screening/view:activity` | read | yes |  |
| `screening/view:checks` | read | yes |  |
| `screening/paperViews:paper` | read | yes |  |
| `screening/paperViews:queue` | read | yes |  |
| `screening/paperViews:list` | read | yes |  |

### Extraction (17)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `extraction/start:extract` | extract + spend | yes | no undo, credits |
| `extraction/start:resume` | extract + spend | no | no undo, credits |
| `extraction/start:retry` | extract + spend | no | no undo, credits |
| `extraction/mutations/pause:pauseExtraction` | extract | no |  |
| `extraction/mutations:startJob` | extract + spend | no | no undo, credits |
| `extraction/mutations:duplicateJob` | extract + spend | no | no undo, credits |
| `extraction/mutations:cancelExtraction` | extract | no | no undo |
| `extraction/mutations:deleteExtraction` | extract | no | no undo |
| `extraction/mutations/resume:resumeExtraction` | extract | no |  |
| `extraction/queries/costs:getJobCost` | read | yes |  |
| `extraction/queries:countJobFailures` | read | yes |  |
| `extraction/queries:listJobs` | read | yes |  |
| `extraction/queries:countJobs` | read | yes |  |
| `extraction/queries:getJobDetails` | read | yes |  |
| `extraction/queries:listJobResults` | read | yes |  |
| `extraction/queries:countJobResults` | read | yes |  |
| `extraction/queries:summarizeJobResults` | read | yes |  |

### Publishing (5)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `reports/flow:starts` | read | yes |  |
| `reports/flow:page` | read | yes |  |
| `reports/flow:counts` | read | yes |  |
| `reports/flow:waitingElsewhere` | read | no |  |
| `reports/flow:get` | read | yes |  |

### Credits and plan (7)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `wallet/queries:listKeys` | read | no |  |
| `wallet/queries:countKeys` | read | no |  |
| `billing/usage:listCharges` | read | no |  |
| `billing/usage:countCharges` | read | no |  |
| `billing/usage:balance` | read | no |  |
| `billing/usage:plan` | read | no |  |
| `billing/usage:spending` | read | no |  |

### People, teams and sharing (40)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `organizations/manage:create` | people | no | others see it, no undo |
| `organizations/manage:invite` | people | no | others see it, no undo |
| `organizations/manage:revokeInvitation` | people | no | no undo |
| `organizations/manage:declineInvitation` | people | no | no undo |
| `organizations/manage:setRole` | people | no | others see it |
| `organizations/manage:removeMember` | people | no | others see it, no undo |
| `organizations/manage:leave` | people | no | others see it, no undo |
| `organizations/manage:rename` | people | no | others see it |
| `organizations/manage:deleteOrganization` | stays on the page (section 5) | no | others see it, no undo |
| `organizations/manage:setColour` | people | no | others see it |
| `organizations/manage:resendInvitation` | people | no | others see it, no undo |
| `organizations/queries:workspaces` | read | no |  |
| `organizations/queries:workspace` | read | no |  |
| `organizations/queries:members` | read | no |  |
| `organizations/queries:invitations` | read | no |  |
| `organizations/queries:myInvitations` | read | no |  |
| `organizations/queries:summary` | read | no |  |
| `sharing/invitations:invite` | people | no | others see it, no undo |
| `sharing/invitations:respond` | people | no | no undo |
| `sharing/invitations:get` | read | no |  |
| `sharing/invitations:waiting` | read | no |  |
| `sharing/shared:list` | read | no |  |
| `sharing/shared:editableCollections` | read | no |  |
| `sharing/shared:counts` | read | no |  |
| `sharing/guests:add` | people | no | others see it, no undo |
| `sharing/guests:setRole` | people | no | others see it, no undo |
| `sharing/guests:remove` | people | no | others see it, no undo |
| `sharing/guests:leave` | people | no | no undo |
| `sharing/guests:room` | read | no |  |
| `sharing/guests:list` | read | no |  |
| `sharing/guests:invited` | read | no |  |
| `sharing/guests:candidates` | read | no |  |
| `workspaces/move:held` | read | no |  |
| `workspaces/move:refusals` | read | no |  |
| `workspaces/move:move` | people | no | others see it, no undo |
| `workspaces/makers:counts` | read | no |  |
| `workspaces/makers:total` | read | no |  |
| `billing/caps:spending` | read | no |  |
| `billing/caps:allowance` | read | no |  |
| `billing/caps:setCap` | people | no | others see it |

### Reading communities (10)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `evidenceLibraries/directory:listPublic` | read | no |  |
| `evidenceLibraries/handoffs:open` | read | no |  |
| `evidenceLibraries/library:sources` | read | no |  |
| `evidenceLibraries/library:address` | read | no |  |
| `evidenceLibraries/library:source` | read | no |  |
| `evidenceLibraries/library:records` | read | no |  |
| `evidenceLibraries/library:createCollection` | organize | no | others see it |
| `evidenceLibraries/library:deleteCollection` | organize | no | others see it, no undo |
| `evidenceLibraries/library:changeRecords` | organize | no | others see it |
| `evidenceLibraries/readers:list` | read | no |  |

### Community setup (50)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `evidenceLibraries/assistant:libraries` | read | no |  |
| `evidenceLibraries/assistant:draft` | read | no |  |
| `evidenceLibraries/assistant:revision` | read | no |  |
| `evidenceLibraries/assistant:team` | read | no |  |
| `evidenceLibraries/assistant:editDraft` | communities | no |  |
| `evidenceLibraries/assistant:addMember` | communities | no | no undo |
| `evidenceLibraries/assistant:setVisibility` | communities | no | no undo |
| `evidenceLibraries/assistant:changeRole` | communities | no | no undo |
| `evidenceLibraries/assistant:removeMember` | communities | no | no undo |
| `evidenceLibraries/assistant:invite` | communities | no | no undo |
| `evidenceLibraries/assistant:changeInvitation` | communities | no | no undo |
| `evidenceLibraries/assistant:invitations` | read | no |  |
| `evidenceLibraries/assistant:answerInvitation` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:startLibrary` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:sources` | read | no |  |
| `evidenceLibraries/assistant:runningCollections` | read | no |  |
| `evidenceLibraries/assistant:runningInstitutions` | read | no |  |
| `evidenceLibraries/assistant:runningPublications` | read | no |  |
| `evidenceLibraries/assistant:runningPublication` | read | no |  |
| `evidenceLibraries/assistant:syncSource` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:screeningRequest` | read | no |  |
| `evidenceLibraries/assistant:gradeSource` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:trySourceSubject` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:previewPapers` | read | no |  |
| `evidenceLibraries/assistant:addPapers` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:addedPapers` | read | no |  |
| `evidenceLibraries/assistant:removeAddedPaper` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:setAddedPapersSettings` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:connectCollection` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:putLive` | communities | no | others see it, no undo |
| `evidenceLibraries/assistant:submissions` | read | no |  |
| `evidenceLibraries/applications:apply` | communities | no | others see it, no undo |
| `evidenceLibraries/applications:withdraw` | communities | no | no undo |
| `evidenceLibraries/applications:hide` | communities | no | no undo |
| `evidenceLibraries/applications:mine` | read | no |  |
| `evidenceLibraries/applications:standing` | read | no |  |
| `evidenceLibraries/applications:waiting` | read | no |  |
| `evidenceLibraries/applications:waitingCounts` | read | no |  |
| `evidenceLibraries/applications:accept` | communities | no | others see it, no undo |
| `evidenceLibraries/applications:decline` | communities | no | others see it, no undo |
| `evidenceLibraries/applications:setOpen` | communities | no | no undo |
| `authors/links:add` | communities | no | others see it, no undo |
| `authors/links:remove` | communities | no | others see it, no undo |
| `authors/links:claim` | communities | no | others see it, no undo |
| `authors/assistant:directory` | read | no |  |
| `authors/assistant:profile` | read | no |  |
| `authors/assistant:editors` | read | no |  |
| `authors/assistant:invitations` | read | no |  |
| `authors/assistant:create` | communities | no | others see it, no undo |
| `authors/assistant:publications` | read | no |  |

### Built-in assistant chats (12)

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `assistant/mentions:find` | read | no |  |
| `assistant/threads:create` | organize | no | no undo |
| `assistant/threads:people` | read | no |  |
| `assistant/threads:list` | read | no |  |
| `assistant/threads:get` | read | no |  |
| `assistant/threads:rename` | organize | no | no undo |
| `assistant/threads:models` | read | no |  |
| `assistant/threads:setModel` | organize | no | no undo |
| `assistant/threads:remove` | organize | no | others see it, no undo |
| `assistant/files:read` | read + spend | no | credits |
| `assistant/replies:messages` | read | no |  |
| `assistant/replies:steps` | read | no |  |

### Site administration (9)

"No" was the state when this list was written. Since phase 4 (16 December
2026) each runs for an admin whose connection holds Administer Openscholar.

| Action | Needs | In the API today | Notes |
|---|---|---|---|
| `organizations/libraryAccess:list` | admin | no |  |
| `organizations/libraryAccess:count` | admin | no |  |
| `organizations/libraryAccess:listPeople` | admin | no |  |
| `organizations/libraryAccess:countPeople` | admin | no |  |
| `admins/queries:listAdmins` | admin | no |  |
| `admins/queries:countAdmins` | admin | no |  |
| `admins/queries:listCandidates` | admin | no |  |
| `models/admin:listModels` | admin | no |  |
| `models/admin:summary` | admin | no |  |

## 2. In the API today with no registry entry and no description (40)

Each gets an entry and a description in phase 1. Names stay as they are.

| Area | Actions | Needs |
|---|---|---|
| Screening | `screening/view:setup`, `screening/screenings:estimate`, `screening/screenings:models` | read |
| Screening | `screening/screenings:sync`, `pause`, `finish`, `create`, `screening/voting:vote`, `voteMany`, `resolve`, `screening/discussion:say` | screen |
| Screening | `screening/screenings:resume` | screen + spend |
| Extraction | `extraction/queries/costs:estimateJob` | read |
| Publishing | `reports/settings:forAuthors`, `reports/flow:agreement`, `reports/activation:quoteCode`, `reports/activation:estimate` | read |
| Publishing | `reports/flow:sign` | prepare + sign |
| Publishing | `reports/flow:mintAgain`, `startUpload`, `attachPdf`, `saveDetails`, `chooseLanding`, `setFileAccess`, `goTo`, `readAgain`, `addByline`, `backToChecks`, `reports/ownDoi:change`, `recheck`, `files/uploads:start`, `finish` | prepare |
| Publishing | `reports/nextPdf:startNextUpload`, `attachNextPdf`, `reports/checks:run` | prepare + publish |
| Publishing | `reports/flow:choosePayment`, `requestReview`, `typeChanges`, `requestChangesReview`, `reports/activation:activate` | publish (a card charge also needs the card permission) |
| Publishing | `reports/activation:terms`, `cancelPayment`, `settle`, `receipt` | publish. Brought forward from phase 2: a payment page left open blocked a ready report, and a later conversation could neither see nor give it up |

## 3. Done only on pages today, to register for connections

Phase 2 unless marked. The built-in assistant keeps its current rule for these
(answer 3 in the plan). The rows of phase 2 give the names as they shipped,
which differ from the page's own where one action replaced several calls.

| Area | Actions | Needs | Why pages only until now |
|---|---|---|---|
| Screening | `screening/reviewers:add`, `remove`, `joinIn`, `move`, `remind`, `retry`, `candidates`, `movable` | screen (reads: read) | "The assistant reads screenings and changes nothing in them" (`plans/screening-reviewers`) |
| Screening | `screening/screenings:reopen`, `rename`, `remove`, `screening/notices:setEmails`, `screening/living:checkNow`, `readSourceAgain` | screen | same |
| Screening | `screening/settings:save`, `checkChange`, `saveToCommunity`, `screening/effects:preview` | screen (saving to a community also needs organize; the two reads: read) | same |
| Screening | `screening/held:keepDois`, `correctDoi`, `look`, `pdfLook`, `screening/files:add`, `drop`, `list`, `screening/sending:sendFiles` | screen (reads: read) | "The assistant adds no files to a screening" |
| Extraction | `extraction/start:extractFiles`, over PDFs sent with the purpose `extraction-pdf` | extract + spend | a file the person picks in their browser |
| Library | `exports:file`, which writes one file of the library, the saved searches or the shortcuts and returns its address | read | the browser downloads it in parts |
| Screening | `screening/exports:file`, which writes a screening's papers (CSV, RIS or BibTeX), its votes, its flow diagram (SVG) or its methods paragraph and returns the file's address | read | the browser reads every paper and builds the file |
| Extraction | `extraction/exports:file`, which writes a job's answers as CSV, JSON or an Excel workbook and returns the file's address | read | same |
| Papers | `research/pdfs:address`, an address to download a paper's PDF from | read + spend | the built-in assistant's model is handed the file inside a chat |
| Publishing | `reports/flow:discard`, `reports/abstract:write` | prepare | done on the Publish page |
| Publishing | `reports/flow:discardChanges`, `reports/communityPdf:answer` (and `question`, a read) | publish | same |
| Publishing | `reports/nextPdf:dropNextPdfFor` | prepare + publish | same |
| People | `organizations/manage:setLogo`, `billing/seats:counts` | people, read | an upload from the page; the billing page's count |
| Community setup (phase 3) | `evidenceLibraries/assistant:putLive` run by a connection on a community not yet live, which is its launch; `evidenceLibraries/mutations:retrySetup`, `evidenceLibraries/configurationDeployment:retryConfigurationDeployment` | communities | "where the person sees what goes public" |
| Community setup (phase 3) | `evidenceLibraries/addressActions:moveLibraryAddress`, `evidenceLibraries/updates:getAddressNotice`, `evidenceLibraries/domains:listDomains`, `chooseMainAddress`, `stageMainDomainRemoval`, `evidenceLibraries/domainActions:addDomain`, `checkDomains`, `removeDomain` | communities | same |
| Community setup (phase 3) | `evidenceLibraries/versions:listVersionRows`, `startRuntimeUpdate`, `restoreRevision`, `setDomainPrimary`, `evidenceLibraries/updates:check`, `evidenceLibraries/digests/manualActions:send` | communities | same |
| Community setup (phase 3) | `evidenceLibraries/organizationGrants:grantable`, `grant`, `changeRole`, `remove`, `evidenceLibraries/invitationActions:inviteOrganization` | communities | "where its owner sees which organizations it reaches" |
| Community setup | `evidenceLibraries/uploads:place`, `clear`, `authors/photos:save` | communities | "The assistant has no file of its own to upload" |

Phase 3 as it shipped (16 December 2026) differs from the rows first planned.
The page's one button both launches a draft and puts a later draft live, so a
connection has one action for both, `putLive`, and the built-in assistant still
leaves a first launch to the page (answer 3). The draft now shows a launch or a
change that is `underway`, and for a failed one its `operationId` and whether it
can be tried again. `checkAddress` and `reserveAddress` stay with the page:
`startLibrary` reserves the address a name gives. `operations:queueOperation`
stays closed: no page calls it and nothing runs what it queues. Four reads were
added because the changes need what they return: the domains with their DNS
records, the versions, the address notice and the organizations a community can
be shared with. A domain of the person's own still needs DNS records set where
that domain is managed, which no connection can do.

Uploads for all of these go through one action, `files/uploads:start`, with a
purpose: `report-pdf`, `report-supplement`, `report-cover`, `screening-file`,
`screening-pdf`, `extraction-pdf`, `community-file`, `author-photo` and
`organization-logo`. Sending one takes the permission of the action that takes
the file (`uploadNeeds` in `lib/access-operations.ts`). For every purpose but
a report's the call also gives the file's `sha256`, and the action that takes
the file takes only those bytes from that person (`convex/files/sent.ts`). The
helper's `upload` does it all from a file on disk.

The three file actions write one file a call and keep it an hour at an address
a plain GET downloads (`convex/files/kept.ts`). A file holds one read of what
it lists (500 library rows, 100 of a screening's papers, 200 of an
extraction's) and returns `next` for the file that follows. A screening's and
an extraction's files are built by the code the pages' downloads use
(`lib/screening/export.ts`, `lib/extraction/export.ts`), from the reads the
pages make as that person, so a vote kept from them on a page is kept from
them in a file.

Left to the pages: a screening's whole record as one JSON file, which gathers
every list the screening has (its parts are what `screening/view:get`,
`screening/paperViews:list`, `screening/view:activity`, `leftOut`, `merged`
and `versions` return), and the flow diagram as a PNG, which the browser draws
from the SVG.

## 4. Site administration (phase 4)

Needs Administer Openscholar. Offered, found and listed only for an admin.

| Admin page | Actions |
|---|---|
| Publishing | `reports/review:page`, `get`, `agreement`, `file`, `decide`, `decideChanges`, `setFileAccess`, `reports/checks:editDetails`, `reports/nextPdf:attachNextPdfAsReviewer`, `dropNextPdfAsReviewer`, `reports/registration:retry`, `reports/activation:codes`, `setCode` |
| Publishing settings | `reports/settings:admin`, `update`, `follow`, `setMetadataModel`, `saveCheck`, `switchCheck`, `removeCheck`, `setAgreement`, `reports/intake:admin`, `save`, `reports/publicationActions:save` |
| Workspace publishing | `reports/settings:workspace`, `organizations/libraryAccess:list`, `count`, `listPeople`, `countPeople`, `set`, `setPerson` |
| Admins | `admins/queries:listAdmins`, `countAdmins`, `listCandidates`, `amI`, `links`. Adding and removing too (`admins/mutations:addUser`, `remove`, `admins/invitations:invite`, `resend`): answer 1 in the plan |
| Models | `models/admin:listModels`, `summary`, `setOffered`, `aiModelConfig/queries:presetPicks`, `aiModelConfig/admin:setPresetPick` |
| AI | `ai/freeQueries:settings`, `setPick`, `setLimits`, `featureFlags/admin:switches`, `setEnabled` |
| Community releases | `evidenceLibraries/releases:overview`, `setChannel`, `startRollout`, `steerRollout` |
| Communities | the community actions in sections 1 and 3, for any community |

As built on 16 December 2026 (#1864), where the code differed from this table:

- **No reach over other people's communities.** The last row assumed an admin
  can edit any community. No page gives them that: an admin's only say over
  communities is which workspaces may create them
  (`organizations/libraryAccess:set`, `setPerson`) and the software releases.
  A connection gets what the pages have and no more.
- **`admins/queries:amI` is left out.** It is true for everyone who could call
  it: the brief and `find` already say whether the connection administers.
- **`reports/review:file` is new.** The reviewer's page shows a report's PDF
  through the browser's session. A connection gets an address that works for
  15 minutes instead, for the PDF, the new PDF waiting on a live report, or
  the cover.
- **`featureFlags/admin:switches` is new.** The page names each switch in its
  own text, so a connection had no way to read the keys `setEnabled` takes.
- **Registrar accounts are saved without their secrets.**
  `reports/publicationActions:save` takes the settings and uses the tokens
  already saved. An account that has none is connected on the page (section 5).
- **Two actions name a person as `personId`.** `admins/mutations:addUser` and
  `organizations/libraryAccess:setPerson` take `userId` on their pages, which
  through a connection is whom the call acts for and never an argument.
- **A reviewer's upload needs no Prepare reports.** With Administer
  Openscholar, `files/uploads:start` and `finish` take a report's file, for
  `reports/nextPdf:attachNextPdfAsReviewer`.
- **The workspace a call names limits nothing.** Admin actions are about all
  of Openscholar, so a connection given one workspace still reviews every
  report. The dialog says so beside the permission.

## 5. Stays on Openscholar's own pages for every agent

| What | Actions | Reason |
|---|---|---|
| Secrets and sign-ins | `apiKeys/*`, `userAiConfig/mutations:setCustom`, `evidenceLibraries/credentialActions:*`, `credentials:listCredentials`, `aiProviderKey:*`, `openAlexSourceKey:*`, `publicationProviderActions:verifyAndSave`, `publicationProviders:get`, `zotero/actions:startOAuth`, `zotero/libraryGroupActions:*`, `zotero/libraryGroups:*`, `zotero/mutations:disconnect`, `zenodo/connection*` | A secret typed to an agent is a secret in a chat |
| Buying | `billing/actions:*` | A purchase is confirmed where the price and the card are shown |
| Who may act for the person | `access/*`, `developerApps/*`, `wallet/actions:*`, `wallet/mutations:*` | A connection never widens itself or makes another |
| No way back | `organizations/manage:deleteOrganization`, `evidenceLibraries/teardown:*` | Can't be undone |
| The person's own settings | `users/mutations:updateProfile`, `i18n/locale:setLocale`, `userAiConfig/mutations:choose`, `organizations/manage:setAiPreset`, `assistant/spending:*` | Their name, language, which models their work runs on, and what the built-in assistant may spend |

`organizations/manage:deleteOrganization` is registered today and the built-in
assistant can run it after asking. A connection doesn't get it. Phase 1 also
withholds a few registered actions that only make sense inside a chat or have
no estimate to hold their spending to: `withheld` in
`lib/access-operations.ts` lists each with its reason.

The 161 entries under `plumbing` in `scripts/user-actions-exempt.json` are how
pages load and stay live. None is something a person asks for, apart from the
ones moved into section 3.
