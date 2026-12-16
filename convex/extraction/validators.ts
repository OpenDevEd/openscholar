/**
 * Extraction Validators
 * Shared Convex validators for extraction document shapes.
 * These mirror the schema definitions in convex/schema.ts exactly.
 */

import { v, type Validator } from "convex/values";
import { paperIdentityFields } from "../lib/paperRef";
import { sourceMetadataFields } from "../lib/paperMetadata";
import { effortValidator } from "../aiModelConfig/validators";
import { errorCodeValidator } from "@/lib/errors/taxonomy";
import { type AssertExactDoc } from "../lib/validators";
import { librarySourceValidator } from "../evidenceLibraries/validators";
import {
  MAX_ANSWER_ITEMS, MAX_AUTHORS, MAX_CITATIONS, MAX_SELECTED_PAPERS, MAX_ERROR_CONTEXT_BYTES, MAX_FILTER_VALUES, MAX_QUESTIONS, MAX_UNIT_TOKENS, RANGE_ENDS, capped, sized,
} from "../lib/listCaps";

/**
 * Re-export so all extraction code can pull the taxonomy validator from
 * one place alongside the other extraction validators.
 */
export { errorCodeValidator };

/**
 * Structured error shape persisted on extractionJobs.error,
 * extractionPapers.lastError, and extractionPaperErrors rows.
 *
 * `at` is the millisecond timestamp the error was captured.
 * `context` is bounded at 4 KB by classifyUnknownError to keep doc
 * sizes well under the 1 MB row limit.
 */
/** An error's diagnostic fields: free-form, cut to MAX_ERROR_CONTEXT_BYTES of JSON (lib/errors/taxonomy.ts). */
const errorContextValidator = sized(v.optional(v.any()), MAX_ERROR_CONTEXT_BYTES);

export const structuredErrorValidator = v.object({
  code: errorCodeValidator,
  message: v.string(),
  context: errorContextValidator,
  httpStatus: v.optional(v.number()),
  providerName: v.optional(v.string()),
  at: v.number(),
});

/**
 * Wire shape returned from a workpool action's catch site (no `at`
 * timestamp; that's stamped at persistence time). Mirrors the
 * `ClassifiedError` runtime type from `lib/errors/taxonomy`.
 */
export const classifiedErrorValidator = v.object({
  code: errorCodeValidator,
  message: v.string(),
  retryable: v.boolean(),
  context: errorContextValidator,
  httpStatus: v.optional(v.number()),
  providerName: v.optional(v.string()),
});

// ---- Input-size caps (enforced at mutation boundary) ----
//
// A bucket's papers are capped by the person's plan (convex/extraction/bucket/limits.ts).
// These question-shape caps still apply and are enforced inline.

export const MAX_QUESTIONS_PER_JOB = MAX_QUESTIONS;

/** Characters of an answer, or of an item of a list answer, an answer row shows; and the items of one answer it counts. */
export const ANSWER_TEXT_MAX = 200;
export const ITEM_TEXT_MAX = 80;
export const ANSWER_ITEMS_MAX = 100;
/**
 * One paper's finished answer to one question, short, for counting a job's answers
 * (listProjection.ts `writeAnswerRows`): the results page's token for the answer, which is its
 * filter's identity for it (null when the paper didn't say), how the page shows it, and each
 * item of a list answer by its full text. One row a paper and question, so a question's summary
 * reads small rows and a paper's answers never share a row with another paper's.
 */
export const extractionAnswerRowFields = {
  jobId: v.id("extractionJobs"),
  paperId: v.id("extractionPapers"),
  questionKey: v.string(),
  token: v.union(v.string(), v.null()),
  shown: v.string(),
  items: capped(v.array(v.object({ key: v.string(), shown: v.string() })), ANSWER_ITEMS_MAX),
  /** Counted in its question's tallies (../extraction/tallies.ts); missing on a row from before they were kept, until migrations/extractionFacets has run. */
  tallied: v.optional(v.literal(true)),
};
/**
 * What the results page's filters read of a paper (queries/results.ts `matchesProjectionFilters`),
 * kept small beside it for a summary to filter by, written with the paper's projection.
 */
export const extractionPaperFactFields = {
  jobId: v.id("extractionJobs"),
  paperId: v.id("extractionPapers"),
  avgConfidence: v.number(),
  hasPdfSource: v.boolean(),
  hasErrors: v.boolean(),
  pdfContentUsed: v.optional(v.boolean()),
  isOpenAccess: v.optional(v.boolean()),
  questionAnswerTokens: capped(v.array(v.string()), MAX_QUESTIONS),
};

/** Answers, or items of list answers, one summary names: the most common, the rest counted. */
export const SUMMARY_GROUPS = 25;
/** One question's answers across every paper a set of filters keeps, grouped and counted (queries/results.ts). */
export const resultsSummaryValidator = v.object({
  question: v.string(),
  /** Papers the filters keep that have finished this question, and how many of them answered it. */
  papers: v.number(),
  answered: v.number(),
  /** Each answer as the job's page shows it, with how many papers gave it, most first. */
  answers: capped(v.array(v.object({ answer: v.string(), papers: v.number() })), SUMMARY_GROUPS),
  moreAnswers: v.number(),
  /** For a question answered with a list: each item, with how many papers name it, most first. */
  items: capped(v.array(v.object({ item: v.string(), papers: v.number() })), SUMMARY_GROUPS),
  /** Set when the filters keep more papers than a summary reads: it describes the first of them. */
  partial: v.optional(v.literal(true)),
});

/** Papers picked at once for a job, which holds at most this many. */
export function paperSelectionValidator<V extends Validator<any, "required", any>>(paper: V) {
  return capped(v.array(paper), MAX_SELECTED_PAPERS);
}
export const MAX_QUESTION_TEXT_LENGTH = 2000;
export const MAX_PAPER_TITLE_LENGTH = 500;
export const MAX_PAPER_ABSTRACT_LENGTH = 10000;

// ---- Scalar union validators ----

export const jobStatusValidator = v.union(
  v.literal("pending"),
  v.literal("downloading_pdfs"),
  v.literal("indexing"),
  v.literal("extracting"),
  // Non-terminal: user can top up credits and resume (plan 06 lands
  // the resume mutation; plan 03 persists the status transition).
  v.literal("creditsExhausted"),
  // Non-terminal user-initiated pause (plan 06). Resume restores the
  // phase captured in `pausedFromStatus`.
  v.literal("paused"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("cancelled")
);

/**
 * Phases a job can be paused from. Matches the `pausedFromStatus`
 * column on extractionJobs (plan 06). Excludes terminal statuses and
 * the auto-pause `creditsExhausted` (that path resumes to `extracting`
 * unconditionally, not a captured phase).
 */
export const pausedFromStatusValidator = v.union(
  v.literal("pending"),
  v.literal("downloading_pdfs"),
  v.literal("indexing"),
  v.literal("extracting"),
);

export const paperStatusValidator = v.union(
  v.literal("pending"),
  v.literal("downloading"),
  v.literal("download_failed"),
  v.literal("indexing"),
  v.literal("indexing_failed"),
  v.literal("extracting"),
  v.literal("completed"),
  v.literal("failed")
);

export const questionTypeValidator = v.union(
  v.literal("string"),
  v.literal("boolean"),
  v.literal("number"),
  v.literal("array")
);

export const answerValidator = v.union(
  v.string(),
  v.boolean(),
  v.number(),
  capped(v.array(v.string()), MAX_ANSWER_ITEMS),
  v.null()
);

export const citationStatusValidator = v.union(
  v.literal("grounded"),
  v.literal("best_effort"),
  v.literal("insufficient_evidence"),
  v.literal("extraction_error")
);

export const sourceTypeValidator = v.union(
  v.literal("screening"),
  v.literal("history"),
  v.literal("zotero"),
  v.literal("manual"),
  v.literal("evidenceLibrary"),
  v.literal("mixed")
);

/**
 * Per-paper source classifier. Unlike the job-level `sourceTypeValidator`,
 * a paper always resolves to exactly one origin — "mixed" is a job-level
 * aggregation and is never valid on a paper row.
 */
export const paperSourceTypeValidator = v.union(
  v.literal("screening"),
  v.literal("history"),
  v.literal("zotero"),
  v.literal("manual"),
  v.literal("evidenceLibrary"),
);

// ---- Nested object validators ----

const citationFields = {
  evidenceId: v.string(),
  charRange: capped(v.array(v.number()), RANGE_ENDS),
  quote: v.string(),
  retrieval: v.object({
    denseScore: v.optional(v.number()),
    lexicalScore: v.optional(v.number()),
    fusedScore: v.optional(v.number()),
    rerankScore: v.optional(v.number()),
  }),
  validated: v.boolean(),
};
export const citationValidator = v.union(
  v.object({ ...citationFields, source: v.optional(v.literal("pdf")), page: v.number(), paperId: v.optional(v.string()), sourceHash: v.optional(v.string()) }),
  v.object({ ...citationFields, source: v.literal("abstract"), paperId: v.string(), sourceHash: v.string() }),
);

export const retrievalDiagnosticsValidator = v.object({
  denseCandidates: v.number(),
  lexicalCandidates: v.number(),
  fusedCandidates: v.number(),
  rerankedCandidates: v.number(),
  validatedCitations: v.number(),
  strictNull: v.boolean(),
});

// ---- Saved search validators ----
/**
 * A search a chat or extraction runs: the query as typed, for its name, and the
 * exact OpenAlex request the results page made (see
 * lib/openalex/works-query.ts), which the server runs as it is.
 */
export const searchFiltersValidator = v.object({
  query: v.string(),
  openAlexQuery: v.object({
    search: v.optional(v.string()),
    filter: v.optional(v.string()),
    /** An OQL search, filters included, run as a POST instead of search and filter. */
    oql: v.optional(v.string()),
    /** A question asked by meaning, and the papers whose closest works are asked for, on our index. */
    semantic: v.optional(v.string()),
    similarTo: v.optional(v.string()),
    sort: v.string(),
    /** The source it reads, kept so a job finishes on the source it started on. OpenAlex when left out. */
    source: v.optional(v.union(v.literal("openalex"), v.literal("openscholar"))),
  }),
  /** The search's result its papers start from, from 1 (#690); from its first when left out. */
  first: v.optional(v.number()),
  /** The search's result its papers end at. */
  limit: v.optional(v.number()),
});

/**
 * Searches saved before 2026-09-25 kept separate filters that the server
 * rebuilt, sometimes into a different or rejected OpenAlex query. They are never
 * run again, so only stored rows accept this shape. Remove it with a migration
 * once production rows are checked.
 */
const legacySearchFiltersValidator = v.object({
  query: v.optional(v.string()),
  field: v.optional(v.string()),
  searchField: v.optional(v.string()),
  sortBy: v.optional(v.string()),
  yearRange: capped(v.optional(v.array(v.number())), RANGE_ENDS),
  dateRange: v.optional(v.object({
    from: v.optional(v.string()),
    to: v.optional(v.string()),
  })),
  selectedRegions: capped(v.optional(v.array(v.string())), MAX_FILTER_VALUES),
  selectedCountryFocus: capped(v.optional(v.array(v.string())), MAX_FILTER_VALUES),
  reviewFilter: v.optional(v.boolean()),
  citesItemId: v.optional(v.string()),
  citedByItemId: v.optional(v.string()),
  relatedToItemId: v.optional(v.string()),
  similarTo: capped(v.optional(v.array(v.string())), MAX_FILTER_VALUES),
  isYearRangeEnabled: v.optional(v.boolean()),
  filterType: v.optional(v.string()),
  ratingRange: capped(v.optional(v.array(v.number())), RANGE_ENDS),
  onlyRatedPapers: v.optional(v.boolean()),
  language: v.optional(v.string()),
  perPage: v.optional(v.number()),
  limit: v.optional(v.number()),
});

export const storedSearchFiltersValidator = v.union(
  searchFiltersValidator,
  legacySearchFiltersValidator,
);

// ---- Full document validators ----

/**
 * Where a job's setup has read its sources to (#634): the source at `position`, `read`
 * papers into it, and the search's or set's place after them (`resume`), with the papers
 * saved so far. `done` once every source is read and saved.
 */
export const setupPlaceValidator = v.object({
  position: v.number(),
  read: v.number(),
  resume: v.optional(v.string()),
  papers: v.number(),
  processable: v.number(),
  done: v.optional(v.literal(true)),
});

export const extractionJobFields = {
  workspaceId: v.id("workspaces"),
  createdBy: v.id("users"),
  sourceType: v.optional(sourceTypeValidator),
  status: v.optional(jobStatusValidator),
  totalPapers: v.optional(v.number()),
  /** Papers left out because, with full texts off, they had nothing to read: the job's page says how many. */
  skippedPapers: v.optional(v.number()),
  processedPapers: v.optional(v.number()),
  failedPapers: v.optional(v.number()),
  runEpoch: v.optional(v.number()),
  usePdfs: v.optional(v.boolean()),
  pausedAt: v.optional(v.number()),
  pausedFromStatus: v.optional(pausedFromStatusValidator),
  // Set while a retry resets failed results in batches (#351); the job doesn't finish until it clears.
  /** Set while a retry resets the job's failures a batch at a time; where the next batch starts. */
  retryReset: v.optional(v.object({ cursor: v.union(v.string(), v.null()) })),
  // Resolved per-user server model for the run (credits path).
  serverModelId: v.optional(v.id("models")),
  serverEffort: v.optional(effortValidator),
  /** When the user screens with a decision model (Jev), yes/no questions go to it too. */
  decisionModelId: v.optional(v.id("models")),
  name: v.string(),
  // The name as the job list orders it, ignoring case and accents; a trigger keeps it
  // (../extraction/jobList.ts). Missing until migrations/pagedExtractionJobs has run.
  sortName: v.optional(v.string()),
  // Its name and description, which the job list's search matches (convex/lib/searchText.ts).
  searchText: v.optional(v.string()),
  description: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
  completedAt: v.optional(v.number()),
  error: v.optional(structuredErrorValidator),
  /**
   * On a job the person approved up to a figure (#328): the hold that figure is kept in
   * (convex/billing/charge.ts), under which its papers are charged, and the figure itself,
   * past which it reads no more papers. Carried on by the person, it has neither any more.
   */
  spendHold: v.optional(v.string()),
  spendCap: v.optional(v.number()),
  /** The step of the assistant's reply that started it (#328): its chat hears when it ends (convex/assistant/jobs.ts). */
  chatStep: v.optional(v.id("assistantSteps")),
  /** Set while its setup reads and saves its papers, a step at a time (convex/extraction/actions.ts). */
  setup: v.optional(setupPlaceValidator),
  /** The papers it was given when it started: its page counts them in while its setup reads them. */
  expectedPapers: v.optional(v.number()),
};

export const extractionJobValidator = v.object({
  _id: v.id("extractionJobs"),
  _creationTime: v.number(),
  ...extractionJobFields,
});

const _check_extractionJobValidator: AssertExactDoc<"extractionJobs", typeof extractionJobValidator> = true;
void _check_extractionJobValidator;

/**
 * A screening's Included papers as one source, at the revision of its decisions they were taken
 * at: papers `first` to `last` of them (#690), all when left out. `count` is how many the job
 * reads, as the server counted them.
 */
export const screeningSelectionValidator = v.object({ jobId: v.id("screeningJobs"), revision: v.string(), count: v.number(), first: v.optional(v.number()), last: v.optional(v.number()) });

/**
 * Papers `first` to `last` of a collection, or of the whole library without one, as one
 * source (#634): the job reads them a page at a time when it's set up, however many there
 * are. `count` is how many the range holds, as the server counted it.
 */
export const librarySetValidator = v.object({ collectionId: v.optional(v.id("collections")), first: v.number(), last: v.number(), count: v.number() });

/** An Evidence Library source's records `first` to `last`, as one extraction source. */
export const evidenceLibrarySetValidator = v.object({ libraryId: v.id("evidenceLibraries"), source: librarySourceValidator, first: v.number(), last: v.number() });

const bucketItemFields = {
  ...sourceMetadataFields,
  bucketKey: v.string(),
  source: v.union(
    v.literal("screening"),
    v.literal("history"),
    v.literal("library"),
    v.literal("collection"),
    v.literal("zotero"),
    v.literal("upload"),
    v.literal("evidenceLibrary"),
  ),
  sourceRefId: v.string(),
  screeningSelection: v.optional(screeningSelectionValidator),
  title: v.string(),
  authors: capped(v.array(v.string()), MAX_AUTHORS),
  year: v.optional(v.number()),
  doi: v.optional(v.string()),
  openalexId: v.optional(v.string()),
  abstract: v.optional(v.string()),
  storageId: v.optional(v.id("_storage")),
  citedByCount: v.optional(v.number()),
  venueName: v.optional(v.string()),
  libraryType: v.optional(v.union(v.literal("user"), v.literal("group"))),
  groupId: v.optional(v.string()),
  zoteroUserId: v.optional(v.string()),
  collectionKey: v.optional(v.string()),
  includeDescendants: v.optional(v.boolean()),
  librarySet: v.optional(librarySetValidator),
  /** A range of the person's own Zotero library or one collection of it, read through their account a page at a time as the job is set up (#328). */
  zoteroSet: v.optional(v.object({ first: v.number(), last: v.number() })),
  /** Records `first` to `last` of an Evidence Library source, as the job's person may read them: the library gives their keys when the job is set up (plans/evidence-library-sources). */
  evidenceLibrarySet: v.optional(evidenceLibrarySetValidator),
};

/**
 * Bucket item input — the single validator for every source-tab payload
 * that reaches startJob or createJobDirect.
 * Server round-trip mirrors `lib/bucket/bucketItem.ts::BucketItem` minus
 * the client-only `addedAt` / `status` fields.
 */
export const bucketItemInputValidator = v.object({
  ...bucketItemFields,
  searchFilters: v.optional(searchFiltersValidator),
});

/** A bucket item read back from a job, which may hold an older search. */
export const storedBucketItemValidator = v.object({
  ...bucketItemFields,
  searchFilters: v.optional(storedSearchFiltersValidator),
});

/** User-authored question input for startJob. */
export const questionInputValidator = v.object({
  key: v.string(),
  question: v.string(),
  type: questionTypeValidator,
  description: v.optional(v.string()),
});

export const extractionQuestionFields = {
  jobId: v.id("extractionJobs"),
  key: v.string(),
  question: v.string(),
  type: questionTypeValidator,
  description: v.optional(v.string()),
  order: v.number(),
  createdAt: v.number(),
};

export const extractionQuestionValidator = v.object({
  _id: v.id("extractionQuestions"),
  _creationTime: v.number(),
  ...extractionQuestionFields,
});
/** A job's questions, all of them: a job takes at most MAX_QUESTIONS_PER_JOB (convex/extraction/mutations/jobs.ts). */
export const jobQuestionsValidator = capped(v.array(extractionQuestionValidator), MAX_QUESTIONS);


const _check_extractionQuestionValidator: AssertExactDoc<"extractionQuestions", typeof extractionQuestionValidator> = true;
void _check_extractionQuestionValidator;

export const extractionPaperFields = {
  screeningRevision: v.optional(v.string()),
  /** The paper's identity across the job's sources (./dedupe.ts), so a paper two sources bring is saved once: its strongest identifier. */
  dedupeKey: v.optional(v.string()),
  /** Its DOI and its title and year as identifiers, so a copy that shares only one of them finds it too. */
  doiKey: v.optional(v.string()),
  titleKey: v.optional(v.string()),
  // The paper by its source (plans/evidence-library-sources).
  ...paperIdentityFields,
  ...sourceMetadataFields,
  citedByCount: v.optional(v.number()),
  venueName: v.optional(v.string()),
  jobId: v.id("extractionJobs"),
  title: v.string(),
  doi: v.optional(v.string()),
  publicationYear: v.optional(v.number()),
  abstract: v.optional(v.string()),
  authors: capped(v.optional(v.array(v.string())), MAX_AUTHORS),
  processable: v.optional(v.boolean()),
  status: paperStatusValidator,
  storageId: v.optional(v.id("_storage")),
  pdfDownloadError: v.optional(v.string()),
  sourceType: v.optional(paperSourceTypeValidator),
  sourceId: v.optional(v.string()),
  ragEntryId: v.optional(v.string()),
  isIndexed: v.optional(v.boolean()),
  indexedAt: v.optional(v.number()),
  indexingBilled: v.optional(v.boolean()),
  workId: v.optional(v.string()),
  startedAt: v.optional(v.number()),
  completedAt: v.optional(v.number()),
  lastError: v.optional(structuredErrorValidator),
  attemptCount: v.optional(v.number()),
  creditsUsed: v.optional(v.number()),
  questionsBilled: v.optional(v.boolean()),
  admittedEstimateCredits: v.optional(v.number()),
  admittedRunEpoch: v.optional(v.number()),
  admittedAt: v.optional(v.number()),
  pdfContentUsed: v.optional(v.boolean()),
  sortTitle: v.optional(v.string()),
  avgConfidence: v.optional(v.number()),
  hasErrors: v.optional(v.boolean()),
  hasPdfSource: v.optional(v.boolean()),
  questionAnswerTokens: capped(v.optional(v.array(v.string())), MAX_QUESTIONS),
  searchText: v.optional(v.string()),
};

export const extractionPaperValidator = v.object({
  _id: v.id("extractionPapers"),
  _creationTime: v.number(),
  ...extractionPaperFields,
});

const _check_extractionPaperValidator: AssertExactDoc<"extractionPapers", typeof extractionPaperValidator> = true;
void _check_extractionPaperValidator;

/**
 * Append-only history of every error a paper has hit. One row per
 * attempt; pagination/queries via by_paper / by_job indexes.
 */
export const extractionPaperErrorFields = {
  paperId: v.id("extractionPapers"),
  jobId: v.id("extractionJobs"),
  attempt: v.number(),
  at: v.number(),
  code: errorCodeValidator,
  message: v.string(),
  httpStatus: v.optional(v.number()),
  providerName: v.optional(v.string()),
  context: errorContextValidator,
};

export const extractionPaperErrorValidator = v.object({
  _id: v.id("extractionPaperErrors"),
  _creationTime: v.number(),
  ...extractionPaperErrorFields,
});

const _check_extractionPaperErrorValidator: AssertExactDoc<
  "extractionPaperErrors",
  typeof extractionPaperErrorValidator
> = true;
void _check_extractionPaperErrorValidator;

export const extractionQueueKindValidator = v.union(
  v.literal("initial"),
  v.literal("retry"),
);

export const extractionQueueStatusValidator = v.union(
  v.literal("pending"),
  v.literal("leased"),
  v.literal("running"),
  v.literal("parked"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("cancelled"),
);

export const extractionPaperQueueFields = {
  jobId: v.id("extractionJobs"),
  workspaceId: v.id("workspaces"),
  paperId: v.id("extractionPapers"),
  runEpoch: v.number(),
  kind: extractionQueueKindValidator,
  status: extractionQueueStatusValidator,
  priority: v.number(),
  attempt: v.number(),
  leaseOwner: v.optional(v.string()),
  leasedAt: v.optional(v.number()),
  leaseExpiresAt: v.optional(v.number()),
  workId: v.optional(v.string()),
  questionKeys: capped(v.optional(v.array(v.string())), MAX_QUESTIONS),
  lastError: v.optional(structuredErrorValidator),
  // Set when the paper's run releases the row, in commit order, while it waits for the
  // extraction worker to refill the job's window (convex/extraction/queue/dispatcher.ts),
  // which clears it.
  releasedAt: v.optional(v.commitTs()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const extractionPaperQueueValidator = v.object({
  _id: v.id("extractionPaperQueue"),
  _creationTime: v.number(),
  ...extractionPaperQueueFields,
});

const _check_extractionPaperQueueValidator: AssertExactDoc<
  "extractionPaperQueue",
  typeof extractionPaperQueueValidator
> = true;
void _check_extractionPaperQueueValidator;

/** Per-question lifecycle status on an extractionResults row. */
export const resultStatusValidator = v.union(
  v.literal("pending"),
  v.literal("extracting"),
  v.literal("completed"),
  v.literal("failed"),
);

export const extractionResultFields = {
  jobId: v.id("extractionJobs"),
  paperId: v.id("extractionPapers"),
  questionKey: v.string(),
  answer: answerValidator,
  confidence: v.optional(v.number()),
  modelConfidence: v.optional(v.number()),
  reasoning: v.optional(v.string()),
  citations: capped(v.array(citationValidator), MAX_CITATIONS),
  citationStatus: citationStatusValidator,
  evidenceVersion: v.optional(v.literal(2)),
  evidenceRepairedAt: v.optional(v.number()),
  retrievalDiagnostics: v.optional(retrievalDiagnosticsValidator),
  status: v.optional(resultStatusValidator),
  billed: v.optional(v.boolean()),
  attemptCount: v.optional(v.number()),
  lastError: v.optional(structuredErrorValidator),
  model: v.optional(v.string()),
  provider: v.optional(v.string()),
  runEpoch: v.optional(v.number()),
  pdfContentUsed: v.optional(v.boolean()),
  creditsUsed: v.optional(v.number()),
  processedAt: v.number(),
};

export const extractionResultValidator = v.object({
  _id: v.id("extractionResults"),
  _creationTime: v.number(),
  ...extractionResultFields,
});
/** One paper's results, one per question of its job. */
export const paperResultsValidator = capped(v.array(extractionResultValidator), MAX_QUESTIONS);


const _check_extractionResultValidator: AssertExactDoc<"extractionResults", typeof extractionResultValidator> = true;
void _check_extractionResultValidator;

export const extractionEvidenceUnitFields = {
  jobId: v.id("extractionJobs"),
  paperId: v.id("extractionPapers"),
  evidenceId: v.string(),
  page: v.number(),
  charRange: capped(v.array(v.number()), RANGE_ENDS),
  text: v.string(),
  section: v.optional(v.string()),
  tokens: capped(v.array(v.string()), MAX_UNIT_TOKENS),
  anchorConfidence: v.number(),
  source: v.string(),
  createdAt: v.number(),
};

export const extractionEvidenceUnitValidator = v.object({
  _id: v.id("extractionEvidenceUnits"),
  _creationTime: v.number(),
  ...extractionEvidenceUnitFields,
});

const _check_extractionEvidenceUnitValidator: AssertExactDoc<
  "extractionEvidenceUnits",
  typeof extractionEvidenceUnitValidator
> = true;
void _check_extractionEvidenceUnitValidator;

export const resultsSortByValidator = v.union(
  v.literal("default"),
  v.literal("title-asc"),
  v.literal("title-desc"),
  v.literal("confidence-high"),
  v.literal("confidence-low"),
);

/** What an answers file leaves out when its option is false: the papers' details, the confidence scores, the models' reasoning, the quoted evidence. Each is in unless it is. */
export const exportLeavesOut = { metadata: v.optional(v.boolean()), confidence: v.optional(v.boolean()), reasoning: v.optional(v.boolean()), citations: v.optional(v.boolean()) };

export const resultsQuestionFilterValidator = v.object({
  questionKey: v.string(),
  value: answerValidator,
});

export const resultsPageFiltersValidator = v.object({
  searchQuery: v.string(),
  confidenceRange: v.array(v.number()),
  statusFilters: v.array(v.string()),
  questionFilters: v.array(resultsQuestionFilterValidator),
});

// ---- Typed page item validator for extraction results ----
// Shared by the results queries that return paper rows with attached results.
export const paginatedPaperWithResultsValidator = v.object({
  _id: v.id("extractionPapers"),
  _creationTime: v.number(),
  ...extractionPaperFields,
  results: paperResultsValidator,
  /** An uploaded PDF's address, which opens it, for the job's own workspace. */
  fileUrl: v.optional(v.string()),
});

/** A paper's authors, the first MAX_AUTHORS of them. */
export const authorListValidator = capped(v.array(v.string()), MAX_AUTHORS);
