/**
 * An extraction over a paper set (#341) the server reads, as the assistant starts one from a
 * chat. The person approves it up to a figure (#328): that figure is held once, the job's
 * papers are charged under the hold, and the job reads no more once it's reached
 * (./paperWorker.ts). The page's own start sends its bucket (./mutations/jobs.ts).
 */
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type ActionCtx, type QueryCtx } from "../lib/functions";
import { ASKS_FIRST, assistantAction, defineChangingAction, defineUserAction, forConnections, userAction, type ChangeCall } from "../lib/userActions";
import { jobIn } from "./access";
import { resumeCredits } from "./mutations/resume";
import { checkRetry } from "./mutations/retry";
import { retryCredits } from "./queries/costs";
import { createError } from "../lib/errors";
import { extractionPricing, extractionStamp } from "../ai/serverModel";
import { getFlag, requireFeature } from "../featureFlags/guard";
import { checkRateLimit } from "../lib/rateLimit";
import { startHeld } from "../billing/charge";
import { personalWorkspaceOf, type InWorkspace } from "../workspaces/actor";
import { firstZoteroPaper, papersIn } from "../screening/estimate";
import { paperSetValidator } from "../screening/validators";
import { extractionPaperCredits } from "../../lib/pricing";
import { MAX_PDF_BYTES, MAX_PDF_MB } from "../../lib/files/limits";
import { sentFile } from "../files/sent";
import { startJobFor } from "./mutations/jobs";
import { checkRange, paperPickValidator, screeningPicked, searchFilters, sourcesFor, uploadPickValidator, type PaperSet } from "./picks";
import { MAX_QUESTIONS_PER_JOB, MAX_QUESTION_TEXT_LENGTH, questionInputValidator, questionTypeValidator } from "./validators";
import { checkRequestPapers } from "../billing/accounts";
import { checkZoteroSet } from "../zotero/libraryValidators";
import { noteActivity } from "../activity/notes";
import { requireRunningLibrary } from "../evidenceLibraries/sources";


const askedValidator = v.object({ question: v.string(), type: questionTypeValidator, description: v.optional(v.string()) });
const extractArgs = { name: v.string(), set: paperSetValidator, first: v.number(), last: v.number(), questions: v.array(askedValidator), usePdfs: v.optional(v.boolean()) };

/** How often an ended job is looked at again while a paper of it is still being read, and for how long at most: longer than a paper's worker can run. */
const RUNNING_CHECK_MS = 15_000;
const RUNNING_WAIT_MS = 12 * 60_000;
/** How long after its last paper stopped being read a job's hold is settled: the paper's cost is recorded a moment after its row says it's done. */
const SETTLE_AFTER_MS = 30_000;

const invalid = (message: string) => createError("VALIDATION_ERROR", message);

/**
 * Full texts are read only where they're turned on: a job asked for them otherwise would be approved at their price and read abstracts.
 * One of PDFs sent to it ("files") has nothing else to read, and no `usePdfs` to leave out.
 */
async function checkPdfs(ctx: QueryCtx, usePdfs: boolean | "files" | undefined) {
  if (!usePdfs || (await getFlag(ctx, "extraction.pdf"))?.enabled !== false) return;
  throw invalid(usePdfs === "files" ? "Full texts are turned off here, so an extraction can't read PDFs sent to it. extraction/start:extract reads the abstracts of a search's or a collection's papers." : "Full texts are turned off here. Start it without `usePdfs`, from abstracts.");
}

/** The questions a job takes: at least one, at most MAX_QUESTIONS_PER_JOB, none too long to keep. */
function checkQuestions(questions: Array<{ question: string }>) {
  if (!questions.length) throw invalid("Give at least one question to answer for each paper.");
  if (questions.length > MAX_QUESTIONS_PER_JOB) throw invalid(`An extraction takes up to ${MAX_QUESTIONS_PER_JOB} questions.`);
  if (questions.some((asked) => asked.question.length > MAX_QUESTION_TEXT_LENGTH)) throw invalid(`A question can be at most ${MAX_QUESTION_TEXT_LENGTH.toLocaleString("en")} characters.`);
}

/** What any start refuses whatever it reads: its switches, how many this account has started, and its questions. */
async function checkStart(ctx: QueryCtx, { userId, workspaceId }: InWorkspace, questions: Array<{ question: string }>, usePdfs: boolean | "files" | undefined) {
  await requireFeature(ctx, "extraction.enabled", userId);
  await requireFeature(ctx, "extraction.start", userId, workspaceId);
  // Read, not spent: the start spends it (./mutations/jobs.ts).
  const limited = await checkRateLimit(ctx, { name: "start-extraction", key: userId });
  if (!limited.ok) throw createError("CONFLICT", `This account has started as many extractions as an hour allows. This one can start in ${Math.max(1, Math.ceil(((limited.retryAt ?? Date.now()) - Date.now()) / 60_000))} minutes.`);
  await checkPdfs(ctx, usePdfs);
  checkQuestions(questions);
}

/**
 * What starting an extraction refuses that can be read before the person is asked to pay for
 * it (see `start`), so that a yes is never followed by a refusal: its switches, its questions,
 * and its papers. Only what OpenAlex says of a search, and a balance that changed since, are left.
 */
async function checkExtraction(ctx: QueryCtx, { userId, workspaceId }: InWorkspace, { set, first, last, questions, usePdfs }: { set: PaperSet; first: number; last: number; questions: Array<{ question: string }>; usePdfs?: boolean }) {
  await checkStart(ctx, { userId, workspaceId }, questions, usePdfs);
  if (set.kind === "screening") {
    await screeningPicked(ctx, workspaceId, set.jobId);
    return void (await checkRequestPapers(ctx, workspaceId, (await papersIn(ctx, { userId, workspaceId }, set)) ?? 0, "extraction"));
  }
  checkRange(first, last);
  if (set.kind === "zotero" || set.kind === "evidenceLibrary") {
    if (set.kind === "zotero") await checkZoteroSet(ctx, userId, set);
    else await requireRunningLibrary(ctx, set.libraryId);
    return void (await checkRequestPapers(ctx, workspaceId, last - first + 1, "extraction"));
  }
  if (set.kind === "search") {
    await searchFilters(ctx, workspaceId, set.searchId);
    return void (await checkRequestPapers(ctx, workspaceId, last - first + 1, "extraction"));
  }
  if (set.kind === "collection" && (await ctx.db.get("collections", set.collectionId))?.workspaceId !== workspaceId) throw createError("NOT_FOUND", "Collection not found");
  const held = await papersIn(ctx, { userId, workspaceId }, set);
  if (held !== null && first > held) throw invalid("There are no papers in that range");
  await checkRequestPapers(ctx, workspaceId, Math.min(last, held ?? last) - first + 1, "extraction");
}

/** How many papers a request is for. A screening is all its included papers. */
async function papersOf(ctx: QueryCtx, reader: InWorkspace, { set, first, last }: { set: PaperSet; first: number; last: number }) {
  const held = await papersIn(ctx, reader, set);
  if (set.kind === "screening") return held ?? 0;
  return Math.max(0, Math.min(last, held ?? last) - first + 1);
}

/** The most an extraction of these papers holds: every paper at its most, on the models the job sends its questions to (../ai/serverModel.ts `extractionStamp`). */
async function extractionHold(ctx: QueryCtx, { userId, workspaceId }: InWorkspace, { questions, usePdfs, ...range }: { set: PaperSet; first: number; last: number; questions: Array<{ type: string; question: string }>; usePdfs?: boolean }) {
  await checkExtraction(ctx, { userId, workspaceId }, { ...range, questions, usePdfs });
  const pricing = await extractionPricing(ctx, await extractionStamp(ctx, { userId, workspaceId }));
  return (await papersOf(ctx, { userId, workspaceId }, range)) * extractionPaperCredits(pricing, questions, usePdfs === true);
}

/** The same figure, for the start to check what was approved against (see `start`). */
export const figure = internalQuery({
  // Optional only for a call from an action already running when this deployed (#650), which reads in its person's own; required again in slice 8.
  args: { userId: v.id("users"), workspaceId: v.optional(v.id("workspaces")), ...extractArgs },
  returns: v.number(),
  handler: async (ctx, { userId, workspaceId, ...args }) => extractionHold(ctx, { userId, workspaceId: workspaceId ?? (await personalWorkspaceOf(ctx, userId)) }, args),
});

/** Starts the job from the set the action was asked for, as the page's start does, with the hold it's charged under when it has one. */
export const begin = internalMutation({
  // `workspaceId` is optional only for a call from an action already running when this deployed (#650), which starts the job in its person's own; required again in slice 8.
  // `author` is optional only for a call from an action already running when this deployed.
  args: { userId: v.id("users"), workspaceId: v.optional(v.id("workspaces")), author: v.optional(v.union(v.literal("user"), v.literal("assistant"))), name: v.string(), sources: v.array(paperPickValidator), uploads: v.optional(v.array(uploadPickValidator)), questions: v.array(questionInputValidator), usePdfs: v.boolean(), spend: v.optional(v.object({ hold: v.string(), cap: v.number() })), chatStep: v.optional(v.id("assistantSteps")), viaConnection: v.optional(v.boolean()) },
  returns: v.object({ jobId: v.id("extractionJobs") }),
  handler: async (ctx, { userId, workspaceId: given, author, spend, chatStep, sources, uploads, viaConnection, ...args }) => {
    await checkPdfs(ctx, args.usePdfs);
    const workspaceId = given ?? (await personalWorkspaceOf(ctx, userId));
    const bucketItems = await sourcesFor(ctx, { userId, workspaceId }, sources, uploads);
    const started = await startJobFor(ctx, { userId, workspaceId }, { ...args, bucketItems }, spend, chatStep);
    await noteActivity(ctx, { workspaceId, by: userId, viaAssistant: author === "assistant", viaConnection: viaConnection === true }, { kind: "extraction", id: started.jobId, happened: "created", detail: args.name });
    return started;
  },
});

/**
 * Settles the hold of a job that has ended (../lib/triggers.ts), once none of its papers is
 * still being read: one read when the job stopped or was cancelled is recorded under the
 * hold when it ends, and every charge of the job goes through the hold's one confirm. A job
 * the person has carried on meanwhile left the hold behind, and it is settled as it stands.
 */
export const settleHold = internalMutation({
  args: { jobId: v.id("extractionJobs"), hold: v.string(), waited: v.number() },
  returns: v.null(),
  handler: async (ctx, { jobId, hold, waited }) => {
    const job = await ctx.db.get("extractionJobs", jobId);
    const reading = job?.spendHold === hold && (await ctx.db.query("extractionPaperQueue").withIndex("by_job_and_status", (q) => q.eq("jobId", jobId).eq("status", "running")).first()) !== null;
    if (reading && waited < RUNNING_WAIT_MS) await ctx.scheduler.runAfter(RUNNING_CHECK_MS, internal.extraction.start.settleHold, { jobId, hold, waited: waited + RUNNING_CHECK_MS });
    else await ctx.scheduler.runAfter(0, internal.billing.charge.laterSpent, { chargeId: hold, attempt: 0, delay: SETTLE_AFTER_MS });
    return null;
  },
});

/** Starts the job from the set. With the figure the person approved, it is held first (billing/charge.ts `startHeld`). */
async function start(ctx: ActionCtx, { userId, workspaceId }: InWorkspace, author: "user" | "assistant", { name, questions, usePdfs, ...range }: { name: string; set: PaperSet; first: number; last: number; questions: Array<Infer<typeof askedValidator>>; usePdfs?: boolean }, call?: ChangeCall): Promise<{ jobId: Id<"extractionJobs"> }> {
  const cap = call?.credits;
  checkQuestions(questions);
  // What the job holds now, which checks everything the person was asked about before any of its papers is read.
  const now: number = await ctx.runQuery(internal.extraction.start.figure, { userId, workspaceId, name, questions, ...(usePdfs === undefined ? {} : { usePdfs }), ...range });
  // A Zotero collection is read for its first paper before a job is made: one gone, or a group out of reach, is refused here.
  if (range.set.kind === "zotero") await firstZoteroPaper(ctx, userId, range.set, range.first);
  // So is a library's source, as the person may read it now: one made private or emptied since the form opened is refused here.
  if (range.set.kind === "evidenceLibrary") {
    const read: { keys: string[] } = await ctx.runAction(internal.evidenceLibraries.sourceActions.resolve, { libraryId: range.set.libraryId, userId, source: range.set.source, first: range.first, last: range.first });
    if (!read.keys.length) throw invalid(range.first > 1 ? "There are no papers in that range" : "That search or collection holds no records.");
  }
  // A job the assistant started keeps the step it started from, so its chat hears when it ends.
  const job = { userId, workspaceId, author, name, sources: [range], questions: questions.map((asked, at) => ({ ...asked, key: `q_${at}` })), usePdfs: usePdfs === true, ...(call?.from ? { chatStep: call.from } : {}), ...(call?.accessCall ? { viaConnection: true } : {}) };
  if (cap === undefined) return await ctx.runMutation(internal.extraction.start.begin, job);
  // What was approved is what the job holds now, or more: the papers or the model may have changed since the person was asked, and a job that holds more than they said yes to is asked about again.
  if (now > cap) throw invalid(`This extraction now holds up to ${Math.ceil(now).toLocaleString("en")} credits, more than the ${cap.toLocaleString("en")} approved: its papers or the model it runs on changed since. Call it again, and the person is asked with the new figure.`);
  return await startHeld(ctx, { userId, workspaceId, credits: cap, kind: "extraction", accessCall: call?.accessCall }, (hold) => ctx.runMutation(internal.extraction.start.begin, { ...job, spend: { hold, cap } }));
}

/** What a yes/no question gets, said where questions are described: it surprised an agent that had promised a passage for every answer. */
const YES_NO = "A boolean question goes to the yes/no model where the workspace's AI settings screen with one: it answers yes, no or nothing with a confidence, and gives no reasoning and no passage, so ask for a string where the passage matters. ";

export const extractAction = defineUserAction({
  path: "extraction/start:extract",
  description:
    "Starts an extraction: answers each question for each paper of a paper set, with the passage each answer rests on. The set is one of the person's collections or all their saved papers, newest saved first, papers `first` to `last` (from 1); " +
    "one of their saved searches, its results `first` to `last` in its results page's order; a finished screening, all its included papers, whatever `first` and `last` say; the items `first` to `last` of the person's own Zotero library, a collection of it or a group's (`kind: \"zotero\"`, found with zotero/library:collections), with their PDFs from Zotero; or an Evidence Community's records `first` to `last` as the person may read them (`kind: \"evidenceLibrary\"`, with a `source` as evidenceLibraries/library:sources or :address gives it), with the PDFs the community lets readers download. " +
    "It reads abstracts, or with `usePdfs` the full text of papers that have one, which costs a few times as much. A question's `type` is string, number, boolean or array, and `description` says what counts as an answer. " +
    YES_NO +
    `As many papers as the person's plan takes in one request, and up to ${MAX_QUESTIONS_PER_JOB} questions. Spends credits. Returns the job, which runs after the reply: read its results later with extraction/queries:listJobResults.`,
  args: extractArgs,
  returns: v.object({ jobId: v.id("extractionJobs") }),
  spendsCredits: true,
  outsideEffect: false,
  undoable: false,
  estimate: (ctx, actor, args) => extractionHold(ctx, actor, args),
  // The papers and the questions put to them.
  shown: ({ name, set, first, last, questions, usePdfs }) => ({
    name,
    ...(set.kind === "collection" ? { collectionId: set.collectionId, first, last } : set.kind === "search" ? { search: set.searchId, first, last } : set.kind === "screening" ? { screening: set.jobId } : set.kind === "zotero" ? { zotero: set.collectionKey ?? "library", ...(set.groupId ? { group: set.groupId } : {}), first, last } : set.kind === "evidenceLibrary" ? { evidenceLibrary: set.libraryId, ...set.source, first, last } : { papers: "library", first, last }),
    question: questions.map((asked) => asked.question),
    ...(usePdfs ? { usePdfs } : {}),
  }),
  // Typed here: the generated API's types depend on this module, so inference would loop.
  run: (ctx, { userId, workspaceId, author }, args, call): Promise<{ jobId: Id<"extractionJobs"> }> => start(ctx, { userId, workspaceId }, author, args, call),
});
export const extract = userAction(extractAction);
export const extractForAssistant = assistantAction(extractAction);

const fileArgs = { name: v.string(), files: v.array(v.object({ file: v.id("_storage"), title: v.string() })), questions: v.array(askedValidator) };
type FilesAsked = { files: Array<{ file: Id<"_storage">; title: string }>; questions: Array<{ type: string; question: string }> };

/**
 * The most an extraction of PDFs a connection sent holds: every file at a full text's most. It checks first all that
 * the start refuses, as `extractionHold` does for a paper set: the switches, the questions, and that each file is held
 * and is no larger than a PDF may be.
 */
async function filesHold(ctx: QueryCtx, { userId, workspaceId }: InWorkspace, { files, questions }: FilesAsked) {
  await checkStart(ctx, { userId, workspaceId }, questions, "files");
  if (!files.length) throw invalid("Give at least one PDF to read.");
  if (new Set(files.map(({ file }) => file)).size !== files.length) throw invalid("The same file is named twice.");
  for (const { file, title } of files) {
    if (!title.trim()) throw invalid("Give each PDF a title: what the paper is called, which its answers are shown under.");
    const held = await sentFile(ctx, userId, file, "extraction-pdf");
    if (held.size > MAX_PDF_BYTES) throw invalid(`${title} is over ${MAX_PDF_MB} MB.`);
  }
  await checkRequestPapers(ctx, workspaceId, files.length, "extraction");
  const pricing = await extractionPricing(ctx, await extractionStamp(ctx, { userId, workspaceId }));
  return files.length * extractionPaperCredits(pricing, questions, true);
}

/** The same figure, for the start to check what the call may hold against. */
export const filesFigure = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), ...fileArgs },
  returns: v.number(),
  handler: async (ctx, { userId, workspaceId, ...args }) => filesHold(ctx, { userId, workspaceId }, args),
});

/**
 * An extraction over PDFs a connection sent, as the extraction page starts one from files a person picked. Only for
 * connections: the built-in assistant has no file of its own to send (scripts/user-actions-exempt.json).
 */
export const extractFilesForAccess = forConnections(
  {
    path: "extraction/start:extractFiles",
    description:
      "Starts an extraction over PDFs sent from this machine: answers each question for each PDF from its full text, with the passage each answer rests on. Each of `files` is { file, title }: `file` the ID an upload with purpose \"extraction-pdf\" returned, and `title` what the paper is called, which its answers are shown under. " +
      `A PDF can be up to ${MAX_PDF_MB} MB. A question's \`type\` is string, number, boolean or array, and \`description\` says what counts as an answer. ${YES_NO}As many PDFs as the person's plan takes in one request, and up to ${MAX_QUESTIONS_PER_JOB} questions. ` +
      "Spends credits, at a full text's price for each PDF. Returns the job, which goes on running after the call returns: read its results later with extraction/queries:listJobResults. To extract from papers Openscholar already holds (a collection, a search, a screening), use extraction/start:extract.",
    estimate: (ctx, actor, args: FilesAsked) => filesHold(ctx, actor, args),
  },
  internalAction({
    args: { ...fileArgs, userId: v.id("users"), workspaceId: v.id("workspaces"), accessCall: v.id("accessCalls"), approvedCredits: v.number() },
    returns: v.object({ jobId: v.id("extractionJobs") }),
    handler: async (ctx, { userId, workspaceId, accessCall, approvedCredits, name, files, questions }): Promise<{ jobId: Id<"extractionJobs"> }> => {
      await ctx.runQuery(internal.workspaces.actor.activeActor, { userId, workspaceId });
      const now: number = await ctx.runQuery(internal.extraction.start.filesFigure, { userId, workspaceId, name, files, questions });
      if (now > approvedCredits) throw invalid(`This extraction now holds up to ${Math.ceil(now).toLocaleString("en")} credits, more than the ${approvedCredits.toLocaleString("en")} it was given: the model it runs on changed since. Call it again.`);
      const job = { userId, workspaceId, author: "assistant" as const, name, sources: [], uploads: files.map(({ file, title }) => ({ storageId: file, title: title.trim() })), questions: questions.map((asked, at) => ({ ...asked, key: `q_${at}` })), usePdfs: true, viaConnection: true };
      return await startHeld(ctx, { userId, workspaceId, credits: approvedCredits, kind: "extraction", accessCall }, (hold) => ctx.runMutation(internal.extraction.start.begin, { ...job, spend: { hold, cap: approvedCredits } }));
    },
  }),
);

/** What carrying on a job (`resume`), or asking its failed questions again, may hold now: read again as it runs from a chat. */
export const goOnFigure = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), jobId: v.id("extractionJobs"), retry: v.boolean() },
  returns: v.number(),
  handler: async (ctx, { userId, workspaceId, jobId, retry }) => {
    const job = await jobIn(ctx, { workspaceId }, jobId);
    return retry ? await retryCredits(ctx, job, await checkRetry(ctx, job, userId)) : await resumeCredits(ctx, job);
  },
});

/** The figure a chat's call holds, refused when what it would hold has grown past it since the person said yes. */
function approvedFor(now: number, call: ChangeCall | undefined, author: "user" | "assistant") {
  const cap = call?.credits;
  if (author === "assistant" && cap === undefined && !call?.approved) throw createError("FORBIDDEN", ASKS_FIRST);
  if (cap !== undefined && now > cap) throw invalid(`This now holds up to ${Math.ceil(now).toLocaleString("en")} credits, more than the ${cap.toLocaleString("en")} approved: its papers or the model it runs on changed since. Call it again, and the person is asked with the new figure.`);
  return cap;
}

const resumedValidator = v.object({ resumed: v.boolean(), reason: v.optional(v.string()) });
export const resumeAction = defineChangingAction({
  path: "extraction/start:resume",
  description:
    "Resumes one of the workspace's extractions that was paused or ran out of credits, from where it stopped. It holds up to what its papers left may cost, which the person is asked about first; " +
    "one a chat started and paused goes on under the credits approved then, and holds nothing new.",
  args: { jobId: v.id("extractionJobs") },
  returns: resumedValidator,
  spendsCredits: true,
  outsideEffect: false,
  undoable: false,
  estimate: async (ctx, actor, { jobId }) => {
    const job = await jobIn(ctx, actor, jobId);
    if (job.status !== "paused" && job.status !== "creditsExhausted") throw invalid("This extraction isn't paused, so there's nothing to resume.");
    return await resumeCredits(ctx, job);
  },
  run: async (ctx, { userId, workspaceId, author }, { jobId }, call): Promise<Infer<typeof resumedValidator>> => {
    const now: number = await ctx.runQuery(internal.extraction.start.goOnFigure, { userId, workspaceId, jobId, retry: false });
    const cap = approvedFor(now, call, author);
    const resume = (spend?: { hold: string; cap: number }) => ctx.runMutation(internal.extraction.mutations.resume.resumeHeld, { userId, workspaceId, author, jobId, ...(spend ? { spend } : {}), ...(call?.accessCall ? { viaConnection: true } : {}) });
    // Still under the approval it started with, it holds nothing new; from its page, it charges as it reads, as the page's own resume does.
    if (now === 0 || cap === undefined) return await resume();
    return await startHeld(ctx, { userId, workspaceId, credits: cap, kind: "extraction", accessCall: call?.accessCall }, (hold) => resume({ hold, cap }));
  },
});
export const resume = userAction(resumeAction);
export const resumeForAssistant = assistantAction(resumeAction);

const retriedValidator = v.object({ jobId: v.id("extractionJobs"), retryableCount: v.number() });
export const retryAction = defineChangingAction({
  path: "extraction/start:retry",
  description:
    "Asks again the questions of one of the workspace's extractions that failed in a way a retry can fix, such as a model that timed out, once the extraction has ended or run out of credits. " +
    "It holds up to what asking them again may cost, which the person is asked about first; `retryableCount` is how many it asks again.",
  args: { jobId: v.id("extractionJobs") },
  returns: retriedValidator,
  spendsCredits: true,
  outsideEffect: false,
  undoable: false,
  estimate: async (ctx, actor, { jobId }) => {
    const job = await jobIn(ctx, actor, jobId);
    return await retryCredits(ctx, job, await checkRetry(ctx, job, actor.userId));
  },
  run: async (ctx, { userId, workspaceId, author }, { jobId }, call): Promise<Infer<typeof retriedValidator>> => {
    const now: number = await ctx.runQuery(internal.extraction.start.goOnFigure, { userId, workspaceId, jobId, retry: true });
    const cap = approvedFor(now, call, author);
    // From its page, it charges as it reads, as the page's own retry does.
    if (cap === undefined) return await ctx.runMutation(internal.extraction.mutations.retry.retryPaged, { userId, workspaceId, jobId, ...(call?.accessCall ? { viaConnection: true } : {}) });
    return await startHeld(ctx, { userId, workspaceId, credits: cap, kind: "extraction", accessCall: call?.accessCall }, (hold) => ctx.runMutation(internal.extraction.mutations.retry.retryHeld, { userId, workspaceId, jobId, spend: { hold, cap }, ...(call?.accessCall ? { viaConnection: true } : {}) }));
  },
});
export const retry = userAction(retryAction);
export const retryForAssistant = assistantAction(retryAction);
