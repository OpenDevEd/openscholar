/**
 * The actions only connections run (lib/access-operations.ts), in one list: each is the internal
 * function a call reaches, which carries what an agent is told about it (`forConnections`).
 * One that runs in Node is here by its listing instead (`listing`), which says the same of it: this module is
 * loaded where a Node module can't be, and `npm run check:user-actions` holds each listing to its function.
 * The built-in assistant has no tool for these, so none is in `userActionRegistry.ts`.
 * `npm run check:user-actions` fails when an operation that isn't a registered action is missing here.
 */
import { estimateJobForAccess } from "../extraction/queries/costs";
import { extractFilesForAccess } from "../extraction/start";
import { countsForAccess as seatCountsForAccess } from "../billing/seats";
import { fileForAccess as exportFileForAccess } from "../exports";
import { fileForAccess as extractionFileForAccess } from "../extraction/exports";
import { fileForAccess as screeningFileForAccess } from "../screening/exports";
import { saveForAccess as saveProfileForAccess } from "../authors/photos";
import { shapeForAccess } from "../evidenceLibraries/assistant";
import { clearForAccess as clearFileForAccess, placeForAccess as placeFileForAccess } from "../evidenceLibraries/uploads";
import { retryConfigurationDeploymentForAccess } from "../evidenceLibraries/configurationDeployment";
// Actions that run in Node, by their listings: this module is loaded where a Node module can't be.
import { ADD_DOMAIN, CHECK_DOMAINS, INVITE_ORGANIZATION, MOVE_ADDRESS, REMOVE_DOMAIN, SEND_DIGEST } from "../evidenceLibraries/connectionListings";
import { chooseMainAddressForAccess, listDomainsForAccess, stageMainDomainRemovalForAccess } from "../evidenceLibraries/domains";
import { retrySetupForAccess } from "../evidenceLibraries/mutations";
import { changeRoleForAccess as changeOrganizationRoleForAccess, grantForAccess, grantableForAccess, removeForAccess as removeOrganizationForAccess } from "../evidenceLibraries/organizationGrants";
import { checkForAccess as checkSoftwareForAccess, getAddressNoticeForAccess } from "../evidenceLibraries/updates";
import { listVersionRowsForAccess, restoreRevisionForAccess, setDomainPrimaryForAccess, startRuntimeUpdateForAccess } from "../evidenceLibraries/versions";
import { setLogoForAccess } from "../organizations/manage";
import { finishForAccess as finishUploadForAccess, startForAccess as startUploadForAccess } from "../files/uploads";
import { activateForAccess, cancelPaymentForAccess, estimateForAccess as estimateActivationForAccess, quoteCodeForAccess, receiptForAccess, settleForAccess, termsForAccess } from "../reports/activation";
import { writeForAccess as writeAbstractForAccess } from "../reports/abstract";
import { runForAccess as runChecksForAccess } from "../reports/checks";
import { answerForAccess as answerCommunityPdfForAccess, questionForAccess as communityPdfQuestionForAccess } from "../reports/communityPdf";
import {
  addBylineForAccess, agreementForAccess, attachPdfForAccess, backToChecksForAccess, chooseLandingForAccess, choosePaymentForAccess, discardChangesForAccess, discardForAccess, goToForAccess, mintAgainForAccess,
  readAgainForAccess,
  requestChangesReviewForAccess, requestReviewForAccess, saveDetailsForAccess, setFileAccessForAccess, signForAccess, startUploadForAccess as startReportUploadForAccess, typeChangesForAccess,
} from "../reports/flow";
import { attachNextPdfForAccess, dropNextPdfForForAccess, startNextUploadForAccess } from "../reports/nextPdf";
import { changeForAccess as changeDoiForAccess, recheckForAccess as recheckDoiForAccess } from "../reports/ownDoi";
import { forAuthorsForAccess } from "../reports/settings";
import { addressForAccess as paperPdfForAccess } from "../research/pdfs";
import { sayForAccess } from "../screening/discussion";
import { previewForAccess } from "../screening/effects";
import { addForAccess as addPdfsForAccess, dropForAccess, listForAccess as listPdfsForAccess } from "../screening/files";
import { correctDoiForAccess, keepDoisForAccess, lookForAccess, pdfLookForAccess } from "../screening/held";
import { checkNowForAccess, readSourceAgainForAccess } from "../screening/living";
import { setEmailsForAccess } from "../screening/notices";
import { addForAccess as addReviewerForAccess, candidatesForAccess, joinInForAccess, movableForAccess, moveForAccess, remindForAccess, removeForAccess as removeReviewerForAccess, retryForAccess } from "../screening/reviewers";
import {
  createForAccess, estimateForAccess as estimateScreeningForAccess, finishForAccess, modelsForAccess, pauseForAccess, removeForAccess as removeScreeningForAccess, renameForAccess, reopenForAccess, resumeForAccess,
  syncForAccess,
} from "../screening/screenings";
import { sendFilesForAccess } from "../screening/sending";
import { checkChangeForAccess, saveForAccess, saveToCommunityForAccess } from "../screening/settings";
import { setupForAccess } from "../screening/view";
import { resolveForAccess, voteForAccess, voteManyForAccess } from "../screening/voting";
import type { ForConnections } from "./userActions";

/** A function a connection's call reaches, as the list reads it: what it is told, and the arguments it checks. */
type Told = Partial<ForConnections> & { exportArgs?: () => string };

const FUNCTIONS: readonly object[] = [
  forAuthorsForAccess, agreementForAccess, signForAccess, mintAgainForAccess, setFileAccessForAccess, saveDetailsForAccess, chooseLandingForAccess, goToForAccess, choosePaymentForAccess,
  backToChecksForAccess, readAgainForAccess, addBylineForAccess, startReportUploadForAccess, attachPdfForAccess, requestReviewForAccess, requestChangesReviewForAccess, typeChangesForAccess,
  changeDoiForAccess, recheckDoiForAccess, startNextUploadForAccess, attachNextPdfForAccess, startUploadForAccess, finishUploadForAccess, runChecksForAccess, quoteCodeForAccess,
  estimateActivationForAccess, activateForAccess, termsForAccess, cancelPaymentForAccess, settleForAccess, receiptForAccess, setupForAccess, modelsForAccess, estimateScreeningForAccess, syncForAccess, createForAccess, pauseForAccess, resumeForAccess, finishForAccess,
  voteForAccess, voteManyForAccess, resolveForAccess, sayForAccess, estimateJobForAccess,
  renameForAccess, removeScreeningForAccess, reopenForAccess, candidatesForAccess, movableForAccess, removeReviewerForAccess, joinInForAccess, moveForAccess, remindForAccess, addReviewerForAccess, retryForAccess, setEmailsForAccess,
  checkNowForAccess, readSourceAgainForAccess, checkChangeForAccess, saveForAccess, saveToCommunityForAccess, previewForAccess, pdfLookForAccess, lookForAccess, keepDoisForAccess, correctDoiForAccess, dropForAccess, listPdfsForAccess,
  addPdfsForAccess, sendFilesForAccess,
  extractFilesForAccess, saveProfileForAccess, placeFileForAccess, clearFileForAccess, setLogoForAccess,
  retrySetupForAccess, retryConfigurationDeploymentForAccess, MOVE_ADDRESS, listDomainsForAccess, chooseMainAddressForAccess, stageMainDomainRemovalForAccess, ADD_DOMAIN, CHECK_DOMAINS, REMOVE_DOMAIN,
  listVersionRowsForAccess, startRuntimeUpdateForAccess, restoreRevisionForAccess, setDomainPrimaryForAccess, checkSoftwareForAccess, getAddressNoticeForAccess, SEND_DIGEST,
  grantableForAccess, grantForAccess, changeOrganizationRoleForAccess, removeOrganizationForAccess, INVITE_ORGANIZATION, shapeForAccess,
  seatCountsForAccess, exportFileForAccess, screeningFileForAccess, extractionFileForAccess, discardForAccess, discardChangesForAccess, dropNextPdfForForAccess, writeAbstractForAccess, communityPdfQuestionForAccess, answerCommunityPdfForAccess, paperPdfForAccess,
];

export const CONNECTION_ACTIONS = FUNCTIONS.map((fn) => {
  const { connection, exportArgs } = fn as Told;
  if (!connection || !exportArgs) throw new Error("A function in CONNECTION_ACTIONS says nothing of itself: define it with `forConnections`, or give its shared definition a `connection`.");
  return { ...connection, args: () => JSON.parse(exportArgs.call(fn)) as import("./actionSchema").Json };
});
