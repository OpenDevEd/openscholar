import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { pricingOf, screeningPdfCredits, pdfsFor, screeningPdfsCredits } from "../../lib/pricing/estimate";
import { screeningPaperCredits } from "../../lib/pricing";
/**
 * Making a screening with reviewers and running it (plans/screening-reviewers): starting one, pausing its models and
 * letting them go on, finishing it and opening it again. Its settings are changed in ./settings.ts, its people and
 * models in ./reviewers.ts, and its sources are read in ./gathering.ts.
 */
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { activeModels, availableModel, rowsForSlug } from "../models/catalog";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { effortValidator } from "../aiModelConfig/validators";
import { requireActiveUser } from "../lib/auth";
import { captureForLater } from "../lib/analyticsEvents";
import { createError } from "../lib/errors";
import { internalMutation, internalQuery } from "../lib/functions";
import type { Doc } from "../_generated/dataModel";
import { MAX_QUESTIONS, MAX_STARS } from "../lib/listCaps";
import { sharedMutation, workspaceAction, workspaceMutation, forConnections } from "../lib/userActions";
import { actorIn, requireMakerOrAdmin } from "../workspaces/actor";
import { usableFor } from "../../lib/ai/tasks";
import { defaultPoints, defaultStars, EVERY_MS, MAX_SOURCES, shortOf, type Criterion } from "../../lib/screening/rules";
import { payer, requireMember } from "./access";
import { MAX_REVIEWERS, MAX_SOURCE_ROWS, countDealt, firstCheck, keepVersion, placeGuests, dealNew, readingModel, readOf, readsOf, reviewersOf, sourcesOf, touched, votesOf, papersOf, papersAStep } from "./dealing";
import { own } from "./files";
import { readInTurn } from "./living";
import { modelsLimit, startWaitingVotes } from "./slots";
import { screeningDestination } from "../library/collections";
import { nextPlace, readOn, startCheck } from "./checks";
import { logChange } from "./log";
import { sentFile } from "../files/sent";
import { NO_RESULTS } from "./settling";
import { everyValidator, libraryDestinationValidator, MAX_TERMS, modelVotesValidator, prunable, saveToValidator, SCREENING_TEXT, SOURCE_FACTS, sourceSetValidator } from "./validators";

/** A criterion as a form sends it: one with no key is new, and what it leaves out takes its usual value. */
export const criterionInput = v.object({
  key: v.optional(v.string()),
  text: v.string(),
  short: v.optional(v.string()),
  must: v.boolean(),
  note: v.optional(v.string()),
  terms: v.optional(v.array(v.string())),
  points: v.optional(v.object({ yes: v.number(), no: v.number(), unclear: v.number() })),
});
export const ruleInput = v.object({ each: v.union(v.number(), v.literal("all")), settle: v.union(v.literal("all"), v.literal("most"), v.literal("one")), resolver: v.optional(v.id("users")), blind: v.union(v.literal("after"), v.literal("always")), models: v.optional(modelVotesValidator) });
/** How many people read each paper, when a paper is settled, who sees the votes and how a model's counts, as a screening keeps them. Under "first vote decides" a paper goes to one person: a second would read it for nothing. */
export function ruleFrom(sent: Infer<typeof ruleInput>) {
  const each = sent.settle === "one" ? 1 : sent.each === "all" ? ("all" as const) : Math.floor(sent.each);
  if (each !== "all" && !(each >= 0 && each <= MAX_REVIEWERS)) throw createError("VALIDATION_ERROR", "Pick how many people read each paper.");
  return { each, settle: sent.settle, blind: sent.blind, models: sent.models ?? ("vote" as const) };
}
export const sourceInput = v.object({ set: sourceSetValidator, name: v.string(), detail: v.optional(v.string()), facts: v.optional(v.array(v.string())), first: v.optional(v.number()), last: v.optional(v.number()) });
export const modelInput = v.object({ model: v.string(), effort: v.optional(effortValidator) });

/** The most sources one screening has. */
export { MAX_SOURCES };
/** Refuses more sources than a screening reads. */
const capSources = (count: number) => {
  if (count > MAX_SOURCES) throw createError("VALIDATION_ERROR", `A screening reads up to ${MAX_SOURCES} sources.`);
};

/** A model votes by answering the criteria: with none it would include every paper it reads. People vote without them. */
/** A model votes Exclude only on a must-have it finds unmet: with no must-have it would include every paper. */
export const NEEDS_CRITERIA = "A model excludes a paper only for a must-have it fails. Make at least one criterion a must-have, or take the models off.";

/** Criteria as a screening keeps them, from what a form sent: checked, trimmed, each with a key that never changes. People alone can screen with none. */
export function criteriaFrom(sent: Infer<typeof criterionInput>[], kept: Criterion[] = [], now = Date.now()): Criterion[] {
  if (sent.length > MAX_QUESTIONS) throw createError("VALIDATION_ERROR", `A screening has up to ${MAX_QUESTIONS} criteria.`);
  const keys = new Set<string>();
  return sent.map((one) => {
    const text = one.text.trim();
    if (!text) throw createError("VALIDATION_ERROR", "Write each criterion's question.");
    if (text.length > SCREENING_TEXT.criterion || (one.note?.length ?? 0) > SCREENING_TEXT.note) throw createError("VALIDATION_ERROR", "That criterion is too long.");
    const before = one.key ? kept.find((criterion) => criterion.key === one.key) : undefined;
    let key = before?.key ?? `c${crypto.randomUUID().slice(0, 8)}`;
    while (keys.has(key)) key = `c${crypto.randomUUID().slice(0, 8)}`;
    keys.add(key);
    const terms = [...new Set((one.terms ?? []).map((term) => term.trim().slice(0, SCREENING_TEXT.term)).filter(Boolean))].slice(0, MAX_TERMS);
    return { key, text, short: (one.short?.trim() || shortOf(text)).slice(0, SCREENING_TEXT.short), must: one.must, ...(one.note?.trim() ? { note: one.note.trim() } : {}), terms, addedAt: before?.addedAt ?? now, ...(before && before.text !== text ? { changedAt: now } : before?.changedAt ? { changedAt: before.changedAt } : {}), points: one.points ?? before?.points ?? defaultPoints() };
  });
}

/** The points each star starts at: five of them, never falling. */
export function starsFrom(sent: number[] | undefined, criteria: number) {
  const stars = sent ?? defaultStars(criteria);
  if (stars.length !== MAX_STARS || stars.some((from, at) => !Number.isFinite(from) || (at > 0 && from < stars[at - 1]!))) throw createError("VALIDATION_ERROR", "Give the points each of the five stars starts at, lowest first.");
  return stars;
}

/** What a screening still writes for the pages and jobs from before reviewers, until those fields go: its criteria as questions, and their points as scoring rules. */
export const legacyOf = (criteria: Criterion[], stars: number[]) => ({
  questions: criteria.map(({ key, text }) => ({ key, question: text })),
  scoringConfig: { rules: criteria.map((criterion) => ({ questionKey: criterion.key, yesPoints: criterion.points.yes, noPoints: criterion.points.no, nullPoints: criterion.points.unclear, required: criterion.must })), starThresholds: stars.map((minScore, at) => ({ minScore, stars: at + 1 })) },
});

/** A model as a screening runs it: one of the catalogue's that can screen, by its slug. */
export async function modelFor(ctx: Pick<QueryCtx, "db">, slug: string) {
  const model = await rowsForSlug(ctx, slug).first();
  if (!availableModel(model) || !usableFor(model, "screenAll")) throw createError("VALIDATION_ERROR", "That model can't screen papers. Pick another.");
  return model;
}

const setup = {
  /** Its models wait to read until the people the form invites are on it (`resume` with `quiet`), so a paper meant for them isn't settled first. */
  hold: v.optional(v.boolean()),
  /** People from outside the workspace the form invites as reviewers once it is made: they count as its reviewers. */
  guests: v.optional(v.number()),
  name: v.string(),
  question: v.optional(v.string()),
  criteria: v.array(criterionInput),
  stars: v.optional(v.array(v.number())),
  rule: ruleInput,
  sources: v.array(sourceInput),
  // The people who vote, each a member of the workspace, and the models that do.
  people: v.array(v.id("users")),
  models: v.array(modelInput),
  saveTo: saveToValidator,
  prune: v.optional(v.boolean()),
  living: v.optional(everyValidator),
};

/** How long until a living screening's next check. */
export { EVERY_MS };

/** Whether a source's row is the source the form holds: the same thing read, and the same papers of it. */
const stable = (value: unknown): string => (Array.isArray(value) ? `[${value.map(stable).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value).sort().map((key) => `${key}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}` : JSON.stringify(value) ?? "");
/** The same source asked for again: a range from its first paper to its last, or past it, is the whole of it, and reads nothing again. */
const sameSource = (row: Doc<"screeningSources">, sent: Infer<typeof sourceInput>) => {
  const end = (last: number | undefined) => (last === undefined || (row.total !== undefined && last >= row.total) ? Infinity : last);
  return row.removedAt === undefined && stable(row.set) === stable(sent.set) && (row.first ?? 1) === (sent.first ?? 1) && end(row.last) === end(sent.last);
};

/** A screening that isn't started yet, if it is this person's to go on with. */
/** Lets go of a draft: marked so no form takes it up again in the same step, then deleted a step at a time (`erase`). */
async function letGo(ctx: MutationCtx, jobId: Id<"screeningJobs">) {
  await ctx.db.patch("screeningJobs", jobId, { erasing: true });
  await ctx.scheduler.runAfter(0, internal.screening.screenings.erase, { jobId });
}

async function draftOf(ctx: Pick<QueryCtx, "db">, actor: { userId: Id<"users">; workspaceId: Id<"workspaces"> }, jobId: Id<"screeningJobs"> | undefined) {
  const job = jobId ? await ctx.db.get("screeningJobs", jobId) : null;
  return job?.status === "draft" && !job.erasing && job.createdBy === actor.userId && job.workspaceId === actor.workspaceId ? job : null;
}

/**
 * Reads the sources a form that starts a screening holds, before it starts: the screening is made as one not
 * started yet, with no reviewers, and its sources are read by the same look that reads a running screening's
 * (./gathering.ts). So the form says what each source holds, what another source already brought and what is left
 * out, as counted by the code that will take the papers, and starting it has nothing left to read.
 *
 * `draft` is the one this form made before. Which source keeps a paper two of them hold, and where the plan's limit
 * stops the reading, depends only on the sources before it, so the sources from the first one still the same stand as
 * they were read. Sources added after them are read on. From the first one changed or taken out, the sources are
 * taken out and read again (`rewind`). A draft whose first source changed is made again from the start, and the old
 * one goes.
 */
export const { browser: sync, delegated: syncForAccess } = sharedMutation({
  connection: {
    path: "screening/screenings:sync",
    description:
      "Gathers the papers a screening would read, before it starts: makes a draft screening with no reviewers and reads each source into it, so what each holds, what another source already brought and what is left out are counted by the code that will screen them. Returns the draft's `jobId`; give it again as `draft` to add or change sources, and to screening/screenings:create to start. The answer names the draft to go on with: the same one while its first source stays as it was, and a new one, the old one gone, where that source changed. " +
      "A source's `set` is a saved search ({ kind: \"search\", searchId }), a collection, every saved paper ({ kind: \"saved\" }), another screening's included papers, a community's records, or a collection of the Zotero account the person connected; `first` and `last` take a range of it. Sources are read over the next moments: screening/view:get shows each source's state and count. " +
      "A file is a source too. A reference file or a table of records: { kind: \"upload\", file }, where `file` is the ID an upload with purpose \"screening-file\" returned, and `columns` names a table's columns where screening/held:look says someone must. A list of DOIs: { kind: \"dois\", file }, with the `file` screening/held:keepDois returned. PDFs: { kind: \"pdf\", batch }, a batch made with screening/files:add.",
  },
  args: { draft: v.optional(v.id("screeningJobs")), sources: v.array(sourceInput) },
  returns: v.union(v.null(), v.object({ jobId: v.id("screeningJobs"), sources: v.array(v.id("screeningSources")) })),
  handler: async (ctx, actor, { draft, sources }) => {
    capSources(sources.length);
    const now = Date.now();
    const was = await draftOf(ctx, actor, draft);
    // Sources a change is still taking out (`rewind`) are left out of the comparison: the form no longer holds them.
    const rows = was ? (await sourcesOf(ctx, was._id)).filter((row) => row.removedAt === undefined) : [];
    const changed = rows.findIndex((row, at) => !sources[at] || !sameSource(row, sources[at]!));
    // A source read again after the ones under it (Read again) may have merged papers into theirs: taking those out could take its papers too, so such a draft is read again from the start.
    const lead = rows.slice(0, changed === -1 ? rows.length : changed).some((row) => (row.pass ?? 0) > 0) ? 0 : changed === -1 ? rows.length : changed;
    if (was && lead > 0) {
      const out = rows.slice(lead);
      if (out.length) {
        // Its look stops and the sources from the change on are marked as going, so nothing more is read into them. Their papers go a step at a time before anything is read again: no source is read against papers about to go.
        const check = await firstCheck(ctx, was._id);
        if (check?.state === "running") await ctx.db.patch("screeningChecks", check._id, { state: "done", endedAt: now });
        for (const row of out) await ctx.db.patch("screeningSources", row._id, { removedAt: now });
      }
      const added = [];
      for (const source of sources.slice(lead)) added.push(await addSource(ctx, was._id, actor, source, now));
      if (out.length) {
        await ctx.db.patch("screeningJobs", was._id, { reading: true, ...touched(now) });
        await ctx.scheduler.runAfter(0, internal.screening.screenings.rewind, { jobId: was._id, by: actor.userId });
      } else if (added.length) {
        await ctx.db.patch("screeningJobs", was._id, touched(now));
        await readOn(ctx, was, actor.userId);
      }
      return { jobId: was._id, sources: [...rows.slice(0, lead).map((row) => row._id), ...added] };
    }
    if (was) await letGo(ctx, was._id);
    if (!sources.length) return null;
    const stars = starsFrom(undefined, 0);
    const jobId = await ctx.db.insert("screeningJobs", {
      workspaceId: actor.workspaceId,
      createdBy: actor.userId,
      status: "draft",
      totalPapers: 0,
      reading: true,
      shape: 2,
      criteria: [],
      stars,
      rule: { each: "all", settle: "all", resolver: actor.userId, blind: "after" },
      ...legacyOf([], stars),
      screeningId: await ctx.db.insert("screenings", { workspaceId: actor.workspaceId, version: 0, createdAt: now }),
      createdAt: now,
      ...touched(now),
    });
    await ctx.db.insert("screeningJobProgress", { jobId, completed: 0, skipped: 0, failed: 0, qualified: 0, counts: NO_RESULTS });
    const made = [];
    for (const source of sources) made.push(await addSource(ctx, jobId, actor, source, now));
    await readOn(ctx, (await ctx.db.get("screeningJobs", jobId))!, actor.userId);
    return { jobId, sources: made };
  },
});

/**
 * Takes out of a screening not started yet the sources `sync` marked as going: their papers, the records they left
 * out and the ones they merged go a step at a time, then the sources themselves. Its look then reads on from the
 * sources the form holds now. Where another change marked more of them meanwhile, the step that finds none left
 * reads on.
 */
export const rewind = internalMutation({
  args: { jobId: v.id("screeningJobs"), by: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { jobId, by }) => {
    const job = await ctx.db.get("screeningJobs", jobId);
    if (job?.status !== "draft" || job.erasing) return null;
    for (const row of (await sourcesOf(ctx, jobId)).filter((one) => one.removedAt !== undefined)) {
      const papers = await ctx.db.query("screeningResults").withIndex("by_job_and_source", (q) => q.eq("jobId", jobId).eq("sourceId", row._id)).take(DELETE_STEP);
      const left = papers.length ? [] : await ctx.db.query("screeningLeftOut").withIndex("by_source", (q) => q.eq("sourceId", row._id)).take(DELETE_STEP);
      const merged = papers.length || left.length ? [] : await ctx.db.query("screeningMerged").withIndex("by_source_and_pass", (q) => q.eq("sourceId", row._id)).take(DELETE_STEP);
      for (const paper of papers) await ctx.db.delete("screeningResults", paper._id);
      for (const one of left) await ctx.db.delete("screeningLeftOut", one._id);
      for (const one of merged) {
        // A DOI it gave a paper another source kept goes with it: that paper is again as its own source read it (./gathering.ts `fill`).
        if (one.gaveDoi && (await ctx.db.get("screeningResults", one.into))) await ctx.db.patch("screeningResults", one.into, { doiKey: undefined, ...(one.gaveDoi === "both" ? { doi: undefined } : {}) });
        await ctx.db.delete("screeningMerged", one._id);
      }
      if (papers.length || left.length || merged.length) return void (await ctx.scheduler.runAfter(0, internal.screening.screenings.rewind, { jobId, by }));
      await ctx.db.delete("screeningSources", row._id);
    }
    // Its papers are now the ones the sources before the change brought, numbered from the first, and its look counts only those: where the next paper goes and when the plan's limit is reached go by it (./gathering.ts `fill`).
    const totalPapers = await nextPlace(ctx, jobId);
    await ctx.db.patch("screeningJobs", jobId, { totalPapers, ...touched() });
    const check = await firstCheck(ctx, jobId);
    if (check) {
      const kept = await sourcesOf(ctx, jobId);
      const bySource = Object.fromEntries(Object.entries(check.bySource ?? {}).filter(([id]) => kept.some((row) => row._id === id)));
      await ctx.db.patch("screeningChecks", check._id, { added: Math.max(0, totalPapers - check.from), found: kept.reduce((sum, row) => sum + row.taken + row.duplicates + row.left, 0), left: kept.reduce((sum, row) => sum + row.left, 0), bySource, ...(check.unread ? { unread: check.unread.filter((id) => kept.some((row) => row._id === id)) } : {}) });
    }
    await readOn(ctx, (await ctx.db.get("screeningJobs", jobId))!, by);
    return null;
  },
});

/** The most papers one step gives to the reviewers of a screening that was read before it started. */
const DEAL_STEP = 100;

/**
 * Gives the papers a screening read before it started to its reviewers, a step at a time, in their order: each by
 * the sum that deals a paper as it arrives (./dealing.ts `dealNew`), so who gets which is what it would have been
 * had the screening started first. A paper that arrived since has its places already.
 */
export const deal = internalMutation({
  args: { jobId: v.id("screeningJobs"), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { jobId, cursor }) => {
    const job = await ctx.db.get("screeningJobs", jobId);
    if (!job) return null;
    const reviewers = await reviewersOf(ctx, jobId);
    const reads = await readsOf(ctx, reviewers);
    const dealt = new Map<Id<"screeningReviewers">, number>();
    // As many papers as the votes they make fit one transaction: a paper of a screening that gives each to everyone is one vote a person.
    const page = await ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId)).paginate({ cursor, numItems: papersAStep(reviewers.length, DEAL_STEP) });
    for (const paper of page.page) if (!paper.withdrawn && !(await votesOf(ctx, paper._id)).length) await dealNew(ctx, job, paper, reviewers, reads, dealt);
    await countDealt(ctx, dealt);
    if (dealt.size && reviewers.some(readingModel)) await startWaitingVotes(ctx, job.workspaceId);
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.screening.screenings.deal, { jobId, cursor: page.continueCursor });
    return null;
  },
});

/** How long a screening that was never started is kept before it goes. */
const DRAFT_KEPT_MS = 7 * 24 * 60 * 60 * 1000;
const DRAFTS_A_SWEEP = 50;

/** Takes away the screenings that were given sources and never started, once nobody has touched them for a week. */
export const sweepDrafts = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db.query("screeningJobs").withIndex("by_status_and_updatedAt", (q) => q.eq("status", "draft").lt("updatedAt", Date.now() - DRAFT_KEPT_MS)).take(DRAFTS_A_SWEEP);
    for (const job of old) if (!job.erasing) await letGo(ctx, job._id);
    return null;
  },
});

/**
 * Makes a screening, with its sources, its reviewers and its first look in the sources. Whoever makes it starts it
 * and settles its conflicts unless someone else is named. Where the form read these sources before starting
 * (`sync`), that one is started: its papers are there already, and are given to the reviewers.
 */
export const open = internalMutation({
  args: { accessCall: v.optional(v.id("accessCalls")), userId: v.id("users"), workspaceId: v.id("workspaces"), author: v.union(v.literal("user"), v.literal("assistant")), ...setup, draft: v.optional(v.id("screeningJobs")), libraryDestination: v.optional(libraryDestinationValidator), pruneName: v.optional(v.string()) },
  returns: v.object({ jobId: v.id("screeningJobs") }),
  handler: async (ctx, { userId, workspaceId, author, accessCall, hold, guests, name, question, criteria: sent, stars: sentStars, rule, sources, people, models, saveTo, prune, living, draft, libraryDestination, pruneName }) => {
    const user = await requireActiveUser(ctx, userId);
    const writer = { userId, workspaceId };
    const title = name.trim();
    if (!title || title.length > SCREENING_TEXT.name) throw createError("VALIDATION_ERROR", "Give the screening a name of up to 200 characters.");
    if ((question?.length ?? 0) > SCREENING_TEXT.question) throw createError("VALIDATION_ERROR", "That research question is too long.");
    // It may start with no source: its reviewers and criteria are set, and it waits for papers until one is added.
    capSources(sources.length);
    if (!people.length && !models.length && !guests) throw createError("VALIDATION_ERROR", "Add at least one reviewer, a person or a model.");
    if (new Set(people).size !== people.length || new Set(models.map((one) => `${one.model}:${one.effort ?? ""}`)).size !== models.length) throw createError("VALIDATION_ERROR", "Each reviewer is on a screening once.");
    const most = await modelsLimit(ctx, workspaceId);
    if (models.length > most) throw createError("VALIDATION_ERROR", `This workspace's plan runs up to ${most} models on a screening.`);
    if (people.length + models.length > MAX_REVIEWERS) throw createError("VALIDATION_ERROR", `A screening has up to ${MAX_REVIEWERS} reviewers.`);
    const now = Date.now();
    const criteria = criteriaFrom(sent, [], now);
    if (!criteria.some((criterion) => criterion.must) && models.length) throw createError("VALIDATION_ERROR", NEEDS_CRITERIA);
    const stars = starsFrom(sentStars, criteria.length);
    const kept = ruleFrom(rule);
    // People vote as members of the workspace. Someone from outside is invited from the screening's People panel.
    const members = await Promise.all(people.map((id) => ctx.db.get("users", id)));
    for (const member of members) if (!member || member.state !== "active" || !(await actorIn(ctx, member, workspaceId))) throw createError("VALIDATION_ERROR", "Only members of this workspace are added here. Invite anyone else by email.");
    const resolver = rule.resolver ?? userId;
    const settles = await ctx.db.get("users", resolver);
    if (!settles || !(await actorIn(ctx, settles, workspaceId))) throw createError("VALIDATION_ERROR", "Conflicts are settled by a member of this workspace.");
    const picked = await Promise.all(models.map(async (one) => ({ model: await modelFor(ctx, one.model), effort: one.effort })));
    if (prune && !sources.some((source) => prunable(source.set.kind === "upload" || source.set.kind === "pdf" || source.set.kind === "dois" ? undefined : source.set))) throw createError("VALIDATION_ERROR", "Only a collection's papers can leave it.");
    // A new collection is made with the first paper that is included, so a screening that includes none leaves none behind.
    const later = saveTo.kind === "new" ? saveTo.name.trim() : undefined;
    if (later === "") throw createError("VALIDATION_ERROR", "Collection name cannot be empty");
    const settings = {
      ...(accessCall && models.length && { accessCall }),
      ...(hold && models.length ? { paused: true as const } : {}),
      status: "processing" as const,
      name: title,
      ...(question?.trim() ? { question: question.trim() } : {}),
      criteria,
      stars,
      rule: { ...kept, resolver },
      ...(living ? { living: { every: living, next: now + EVERY_MS[living] } } : {}),
      ...legacyOf(criteria, stars),
      ...(later ? { newCollection: later } : await screeningDestination(ctx, writer, saveTo)),
      ...(libraryDestination ? { libraryDestination } : {}),
      ...(prune ? { prune: true as const } : {}),
      ...(pruneName ? { pruneName } : {}),
      createdAt: now,
      ...touched(now),
    };
    // The one the form read before starting is started where it holds these very sources, in this order. Any other is left to go, and the sources are read from the start.
    const read = await draftOf(ctx, writer, draft);
    const rows = read ? await sourcesOf(ctx, read._id) : [];
    const adopted = read && rows.length === sources.length && rows.every((row, at) => sameSource(row, sources[at]!)) ? read : null;
    if (accessCall && models.length) {
      if (!adopted) throw createError("CONFLICT", "Gather these sources with screening/screenings:sync and estimate the draft first.");
      const quote = await draftQuote(ctx, adopted, models);
      const call = await ctx.db.get("accessCalls", accessCall);
      if (!call?.maximum || quote.maxCredits > call.maximum) throw createError("VALIDATION_ERROR", `These models could hold ${quote.maxCredits.toLocaleString("en")} credits on the gathered papers, more than the maxCredits given. Nothing was started.`);
    }
    if (read && !adopted) await letGo(ctx, read._id);
    const jobId = adopted?._id ?? (await ctx.db.insert("screeningJobs", { workspaceId, createdBy: user._id, totalPapers: 0, reading: true, shape: 2, screeningId: await ctx.db.insert("screenings", { workspaceId, version: 0, createdAt: now }), ...settings }));
    if (adopted) await ctx.db.patch("screeningJobs", jobId, settings);
    else {
      await ctx.db.insert("screeningJobProgress", { jobId, completed: 0, skipped: 0, failed: 0, qualified: 0, counts: NO_RESULTS });
      for (const source of sources) await addSource(ctx, jobId, { userId, workspaceId, delegated: Boolean(accessCall) }, source, now);
    }
    for (const person of people) await ctx.db.insert("screeningReviewers", { jobId, kind: "person", userId: person, addedAt: now, addedBy: userId, dealt: 0 });
    for (const { model, effort } of picked) await ctx.db.insert("screeningReviewers", { jobId, kind: "model", modelId: model._id, ...(effort ? { effort } : {}), addedAt: now, addedBy: userId, dealt: 0 });
    await keepVersion(ctx, (await ctx.db.get("screeningJobs", jobId))!, userId);
    // Papers read before it started are given out now. The ones still to arrive are dealt as they come, by the look that is reading them.
    if (adopted) await ctx.scheduler.runAfter(0, internal.screening.screenings.deal, { jobId, cursor: null });
    else await startCheck(ctx, (await ctx.db.get("screeningJobs", jobId))!, userId);
    await logChange(ctx, { userId, author }, { _id: jobId, workspaceId }, "started", { detail: title, more: [{ code: "sources", count: sources.length }, ...(people.length ? [{ code: "people", count: people.length }] : []), ...(picked.length ? [{ code: "models", count: picked.length }] : [])] });
    return { jobId };
  },
});

/** A source's row, waiting to be read. */
export async function addSource(ctx: MutationCtx, jobId: Id<"screeningJobs">, actor: { userId: Id<"users">; workspaceId: Id<"workspaces">; /** The call came through a connection, which names a file by an ID alone (../files/sent.ts). */ delegated?: boolean }, { set, name, detail, facts, first, last }: Infer<typeof sourceInput>, now: number) {
  const { userId } = actor;
  // A drop of PDFs is its adder's, and a file is the screening's that read it first: one another workspace's screening reads isn't this one's to read.
  if (set.kind === "pdf") await own(ctx, actor, set.batch);
  if (set.kind === "upload" || set.kind === "dois") {
    const read = await ctx.db.query("screeningSources").withIndex("by_file", (q) => q.eq("set.file", set.file)).take(MAX_SOURCE_ROWS);
    for (const other of read) {
      if ((await ctx.db.get("screeningJobs", other.jobId))?.workspaceId !== actor.workspaceId) throw createError("FORBIDDEN", "This file was added by someone else.");
    }
    // One no screening here reads yet is, from a connection, only an ID: it is taken where that person sent the file.
    if (!read.length && actor.delegated) await sentFile(ctx, userId, set.file, "screening-file");
  }
  if (first !== undefined && (!Number.isSafeInteger(first) || first < 1)) throw createError("VALIDATION_ERROR", "Pick papers from 1 up, with the first before the last");
  if (last !== undefined && (!Number.isSafeInteger(last) || last < (first ?? 1))) throw createError("VALIDATION_ERROR", "Pick papers from 1 up, with the first before the last");
  if ((await sourcesOf(ctx, jobId)).length >= MAX_SOURCE_ROWS) throw createError("VALIDATION_ERROR", "This screening has had as many sources as one can have. Start another screening for more.");
  return await ctx.db.insert("screeningSources", { jobId, set, // A source with no name of its own (a search with no words) is saved with none: each reader's page names it in their language.
    name: name.trim().slice(0, SCREENING_TEXT.name), ...(detail?.trim() ? { detail: detail.trim().slice(0, SCREENING_TEXT.name) } : {}), ...(facts?.length ? { facts: facts.slice(0, SOURCE_FACTS).map((fact) => fact.trim().slice(0, 120)).filter(Boolean) } : {}), ...(first === undefined ? {} : { first }), ...(last === undefined ? {} : { last }), addedAt: now, addedBy: userId, state: "waiting", read: 0, taken: 0, duplicates: 0, left: 0 });
}

/**
 * Starts a screening in the workspace: papers from one or more sources are given to its reviewers, people and AI
 * models, who each vote include, maybe or exclude, and a rule settles each paper. It is made at once and its papers
 * are read after, a step at a time. Models answer every criterion and are paid for from the workspace's credits, a
 * paper at a time; people's votes cost nothing.
 */
export const create = workspaceAction({
  args: { ...setup, draft: v.optional(v.id("screeningJobs")) },
  returns: v.object({ jobId: v.id("screeningJobs") }),
  // Typed here: the generated API's types depend on this module, so inference would loop.
  handler: async (ctx, actor, args): Promise<{ jobId: Id<"screeningJobs"> }> => {
    const { saveTo } = args;
    // A community collection it saves to, or takes papers out of, is one the person changes there: checked, or made, before the screening is. Each one it takes papers out of is checked.
    // Before any request to a community: too many sources are refused here, as the screening would be.
    capSources(args.sources.length);
    const pruned = args.prune ? args.sources.flatMap((source) => (source.set.kind === "evidenceLibrary" && prunable(source.set) && "readerCollection" in source.set.source && source.set.source.readerCollection ? [{ libraryId: source.set.libraryId, collection: source.set.source.readerCollection }] : [])) : [];
    const [pruneName] = await Promise.all(pruned.map((one) => ctx.runAction(internal.evidenceLibraries.sourceActions.requireEditable, { userId: actor.userId, ...one })));
    const libraryDestination = saveTo.kind === "libraryCollection" || saveTo.kind === "newLibraryCollection" ? await ctx.runAction(internal.evidenceLibraries.sourceActions.destination, { userId: actor.userId, saveTo }) : undefined;
    return await ctx.runMutation(internal.screening.screenings.open, { userId: actor.userId, workspaceId: actor.workspaceId, author: "user", ...args, ...(libraryDestination ? { libraryDestination } : {}), ...(pruneName ? { pruneName } : {}) });
  },
});

const byId = { jobId: v.id("screeningJobs") };

/**
 * Holds a screening's models where they are: the papers they are reading are finished and paid for, and no more are
 * started until someone lets them go on. People go on voting.
 */
export const { browser: pause, delegated: pauseForAccess } = sharedMutation({
  connection: {
    path: "screening/screenings:pause",
    description:
      "Holds a screening's models where they are: the papers they are reading are finished and paid for, and no more are started until screening/screenings:resume. People go on voting.",
  },
  args: byId,
  returns: v.null(),
  handler: async (ctx, actor, { jobId }) => {
    const job = await requireMember(ctx, actor, jobId);
    if (job.paused || job.finishedAt !== undefined) return null;
    await ctx.db.patch("screeningJobs", jobId, { paused: true, ...touched() });
    await ctx.scheduler.runAfter(0, internal.screening.readings.hold, { jobId, cursor: null });
    await logChange(ctx, actor, job, "paused");
    return null;
  },
});

/**
 * Lets a screening's models go on reading: after a pause, or once the workspace has credits again.
 */
export const resume = workspaceMutation({
  args: { ...byId, /** The form letting its models go once its invitations are out: nothing to say in Activity, since nobody paused it. */ quiet: v.optional(v.boolean()) },
  returns: v.null(),
  handler: (ctx, actor, { jobId, quiet }) => resumeModels(ctx, actor, jobId, quiet),
});

export const resumeForAccess = forConnections(
  {
    path: "screening/screenings:resume",
    description:
      "Lets a screening's models go on reading, after a pause or once the workspace has credits again. Takes a new `maxCredits` on the call for the readings left.",
  },
  internalMutation({
  args: { ...byId, userId: v.id("users"), workspaceId: v.id("workspaces"), accessCall: v.id("accessCalls") },
  returns: v.null(),
  handler: (ctx, { userId, workspaceId, jobId, accessCall }) => resumeModels(ctx, { userId, workspaceId, author: "assistant" }, jobId, false, accessCall),
}));

// Resuming accepts responsibility for subsequent readings. In the browser the
// workspace pays directly. A credential supplies its own new spending ceiling.
async function resumeModels(ctx: MutationCtx, actor: { userId: Id<"users">; workspaceId: Id<"workspaces">; author?: "assistant" | "user" }, jobId: Id<"screeningJobs">, quiet?: boolean, accessCall?: Id<"accessCalls">) {
  const job = await requireMember(ctx, actor, jobId);
  if ((!job.paused && !job.outOfCredits) || job.finishedAt !== undefined) return null;
  await ctx.db.patch("screeningJobs", jobId, { paused: undefined, outOfCredits: undefined, accessCall, ...touched() });
  await ctx.scheduler.runAfter(0, internal.screening.readings.release, { jobId, cursor: null });
  if (!quiet) await logChange(ctx, actor, job, "resumed");
  return null;
}

/**
 * Finishes a screening: nobody votes on it any more, its models stop, and a living one stops looking in its sources.
 * Its papers and votes are kept, and it can be opened again.
 */
export const { browser: finish, delegated: finishForAccess } = sharedMutation({
  connection: {
    path: "screening/screenings:finish",
    description:
      "Finishes a screening: nobody votes on it any more, its models stop, and a living one stops looking in its sources. Its papers and votes are kept, and it can be opened again on its page.",
    outsideEffect: true,
  },
  args: byId,
  returns: v.null(),
  handler: async (ctx, actor, { jobId }) => {
    const job = await requireMember(ctx, actor, jobId);
    if (job.finishedAt !== undefined) return null;
    const now = Date.now();
    // A look under way stops with it: no paper joins a screening nobody votes on. Its sources stay where they were read to, and Reopen reads on from there.
    const running = await ctx.db.query("screeningChecks").withIndex("by_job_and_state", (q) => q.eq("jobId", jobId).eq("state", "running")).first();
    if (running) await ctx.db.patch("screeningChecks", running._id, { state: "done", endedAt: now });
    await ctx.db.patch("screeningJobs", jobId, { finishedAt: now, status: "completed", completedAt: now, reading: undefined, ...touched(now) });
    await ctx.scheduler.runAfter(0, internal.screening.readings.hold, { jobId, cursor: null });
    // What it leaves open is said with it: the papers nobody settled, and a living screening's checks.
    const progress = await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique();
    const settled = (progress?.counts?.include ?? 0) + (progress?.counts?.maybe ?? 0) + (progress?.counts?.exclude ?? 0);
    // Counted as its pages count it: papers that left with their source are in it no more.
    const total = papersOf(job, progress);
    await logChange(ctx, actor, job, "finished", { more: [...(total > settled ? [{ code: "unsettled", count: total - settled }] : []), ...(job.living ? [{ code: "checksStopped" }] : [])] });
    return null;
  },
});

/**
 * Opens a finished screening again: its reviewers vote on what is left, and its models go on reading.
 */
export const { browser: reopen, delegated: reopenForAccess } = sharedMutation({
  connection: {
    path: "screening/screenings:reopen",
    description:
      "Opens a finished screening again: its reviewers vote on what is left, its models go on reading, and one that looks for new papers on a schedule does so again. Someone it is shared with as an editor is told they can vote now. " +
      "Where it has AI models, give maxCredits on the call for the readings left. One that isn't finished is left as it is.",
    outsideEffect: true,
  },
  args: byId,
  returns: v.null(),
  handler: async (ctx, actor, { jobId }) => {
    const job = await requireMember(ctx, actor, jobId);
    if (job.finishedAt === undefined) return null;
    const now = Date.now();
    await ctx.db.patch("screeningJobs", jobId, { finishedAt: undefined, status: "processing", completedAt: undefined, ...touched(now), ...(job.living ? { living: { ...job.living, next: now + EVERY_MS[job.living.every] } } : {}), ...(await payer(ctx, actor, job)) });
    await placeGuests(ctx, jobId);
    await ctx.scheduler.runAfter(0, internal.screening.readings.release, { jobId, cursor: null });
    // Sources left part read when it was finished are read on from where they stopped.
    if ((await sourcesOf(ctx, jobId)).some((source) => source.removedAt === undefined && (source.state === "waiting" || source.state === "reading"))) await readInTurn(ctx, (await ctx.db.get("screeningJobs", jobId))!, actor.userId);
    await logChange(ctx, actor, job, "reopened");
    return null;
  },
});

/**
 * Gives a screening another name.
 */
export const { browser: rename, delegated: renameForAccess } = sharedMutation({
  connection: {
    path: "screening/screenings:rename",
    description:
      "Gives a screening another name, of up to 200 characters. Its reviewers see the new name, and its activity records the change.",
  },
  args: { ...byId, name: v.string() },
  returns: v.null(),
  handler: async (ctx, actor, { jobId, name }) => {
    const job = await requireMember(ctx, actor, jobId);
    const title = name.trim();
    if (!title || title.length > SCREENING_TEXT.name) throw createError("VALIDATION_ERROR", "Give the screening a name of up to 200 characters.");
    if (title === job.name) return null;
    await ctx.db.patch("screeningJobs", jobId, { name: title, ...touched() });
    await logChange(ctx, actor, job, "renamed", { detail: title });
    return null;
  },
});

/** Rows one step of a screening's deletion takes. */
const DELETE_STEP = 100;

/**
 * Deletes a screening with its papers, votes and discussion, for whoever started it or an admin of its workspace.
 * Papers it saved to the library or a collection stay there. This can't be undone.
 */
export const { browser: remove, delegated: removeForAccess } = sharedMutation({
  connection: {
    path: "screening/screenings:remove",
    description:
      "Deletes a screening with its papers, votes and discussion, for whoever started it or an admin of its workspace. Its models stop and nobody votes on it again. Papers it saved to the library or a collection stay there. " +
      "This can't be undone. To stop a screening and keep its record, use screening/screenings:finish.",
    outsideEffect: true,
  },
  args: byId,
  returns: v.null(),
  handler: async (ctx, actor, { jobId }) => {
    const job = await requireMember(ctx, actor, jobId);
    requireMakerOrAdmin(actor, job.createdBy);
    // Finished first, so its models stop while its rows go.
    await ctx.db.patch("screeningJobs", jobId, { finishedAt: job.finishedAt ?? Date.now(), status: "completed", living: undefined, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.screening.screenings.erase, { jobId });
    await captureForLater(ctx, { ...actor, workspaceId: job.workspaceId, viaConnection: actor.delegated }, "screening_deleted", { item_id: jobId, finished: job.finishedAt !== undefined });
    return null;
  },
});

/** Deletes a screening's rows a step at a time, the screening itself last, so nothing is left that names it. */
export const erase = internalMutation({
  args: byId,
  returns: v.null(),
  handler: async (ctx, { jobId }) => {
    const votes = await ctx.db.query("screeningVotes").withIndex("by_job_and_place", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const vote of votes) await ctx.db.delete("screeningVotes", vote._id);
    // A reading that held one of its workspace's slots gives it back as its row goes.
    const held = votes.filter((vote) => vote.slot).length;
    const job = held ? await ctx.db.get("screeningJobs", jobId) : null;
    if (job) await startWaitingVotes(ctx, job.workspaceId, held);
    const messages = votes.length ? [] : await ctx.db.query("screeningMessages").withIndex("by_job_and_to_and_open", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const message of messages) await ctx.db.delete("screeningMessages", message._id);
    const left = votes.length || messages.length ? [] : await ctx.db.query("screeningLeftOut").withIndex("by_job_and_why", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const one of left) await ctx.db.delete("screeningLeftOut", one._id);
    const merged = votes.length || messages.length || left.length ? [] : await ctx.db.query("screeningMerged").withIndex("by_job", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const one of merged) await ctx.db.delete("screeningMerged", one._id);
    const papers = votes.length || messages.length || left.length || merged.length ? [] : await ctx.db.query("screeningResults").withIndex("by_job", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const paper of papers) await ctx.db.delete("screeningResults", paper._id);
    if (votes.length || messages.length || left.length || merged.length || papers.length) return void (await ctx.scheduler.runAfter(0, internal.screening.screenings.erase, { jobId }));
    // The small tables go the same way: a step of each, and the screening itself once none is left.
    const pairs = await ctx.db.query("screeningAgreement").withIndex("by_job_and_a_and_b", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const row of pairs) await ctx.db.delete("screeningAgreement", row._id);
    const notices = await ctx.db.query("screeningNotices").withIndex("by_job_and_user", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const row of notices) await ctx.db.delete("screeningNotices", row._id);
    const checks = await ctx.db.query("screeningChecks").withIndex("by_job", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const row of checks) await ctx.db.delete("screeningChecks", row._id);
    const versions = await ctx.db.query("screeningVersions").withIndex("by_job_and_at", (q) => q.eq("jobId", jobId)).take(DELETE_STEP);
    for (const row of versions) await ctx.db.delete("screeningVersions", row._id);
    if (pairs.length || notices.length || checks.length || versions.length) return void (await ctx.scheduler.runAfter(0, internal.screening.screenings.erase, { jobId }));
    for (const row of await reviewersOf(ctx, jobId)) await ctx.db.delete("screeningReviewers", row._id);
    for (const row of await sourcesOf(ctx, jobId)) await ctx.db.delete("screeningSources", row._id);
    const progress = await ctx.db.query("screeningJobProgress").withIndex("by_job", (q) => q.eq("jobId", jobId)).unique();
    if (progress) await ctx.db.delete("screeningJobProgress", progress._id);
    await ctx.scheduler.runAfter(0, internal.paperSets.libraryKeys.drop, { job: jobId });
    await ctx.db.delete("screeningJobs", jobId);
    return null;
  },
});


export const createForAccess = forConnections(
  {
    path: "screening/screenings:create",
    description:
      "Starts a screening in the workspace: papers from one or more sources go to its reviewers, people and AI models, who each vote include, maybe or exclude, and a rule settles each paper. Returns its `jobId`. People's votes cost nothing. Models answer every criterion and are paid for from the workspace's credits, a paper at a time: with models give `draft`, a gathered draft from screening/screenings:sync, and `maxCredits` on the call, the most they may hold (screening/screenings:estimate). " +
      "`criteria` are the questions asked of each paper: `text`, `must` (a paper that fails a must-have is excluded) and optional guidance in `note`. Leave `key` out: each criterion gets one of the screening's own making, which screening/view:get lists. A model excludes only on a must-have it finds unmet, so with models at least one criterion is a must-have. " +
      "A model reads a paper's title and abstract, or its PDF where it has no abstract, and nothing else: asked about its year, journal or authors it answers unclear on every paper, so narrow those in the search and not in a criterion. " +
      "`rule` says how papers are shared out and settled. `each`: how many people read each paper, or \"all\". `settle`: \"all\" (every reader agrees), \"most\" (a majority) or \"one\" (the first vote decides). `resolver`: who settles conflicts. `blind`: when people see the other votes on a paper, \"after\" they have voted or \"always\". `models`: whether a model's answer counts as a \"vote\" or only as \"advice\" beside a person's. " +
      "`people` are members of the workspace. `saveTo` is where included papers go: { kind: \"none\" }, a new collection by name, or one the workspace has, which needs the organize permission. `living` (\"day\", \"week\" or \"month\") makes it look in its sources for new papers that often; what its models then read stays under this call's maxCredits, and they pause when it is reached until screening/screenings:resume. " +
      "Leave out `prune`, `hold` and `guests`, and give no community's collection as destination: once it runs, screening/settings:save and screening/settings:saveToCommunity set where its papers go and whether excluded ones leave their collection, and sharing/guests:add or sharing/invitations:invite bring reviewers from outside the workspace.",
    outsideEffect: true,
  },
  internalMutation({
  args: { ...setup, draft: v.optional(v.id("screeningJobs")), userId: v.id("users"), workspaceId: v.id("workspaces"), accessCall: v.id("accessCalls") },
  returns: v.object({ jobId: v.id("screeningJobs") }),
  handler: async (ctx, args): Promise<{ jobId: Id<"screeningJobs"> }> => {
    if (args.prune || args.hold || args.guests || args.saveTo.kind === "libraryCollection" || args.saveTo.kind === "newLibraryCollection") {
      throw createError("VALIDATION_ERROR", "Start it with the workspace's own reviewers and a destination in the workspace, without prune, hold or guests. screening/settings:save and screening/settings:saveToCommunity set the rest once it runs.");
    }
    return ctx.runMutation(internal.screening.screenings.open, { ...args, author: "assistant" });
  },
}));

// The draft is the same deduplicated, plan-limited set the browser starts.
// Count every model on every paper it can read, even when the vote may settle early.
async function draftQuote(ctx: QueryCtx, draft: Doc<"screeningJobs">, models: Infer<typeof modelInput>[]) {
  const sources = await sourcesOf(ctx, draft._id);
  if (draft.reading || sources.some(s => s.state !== "done" || s.removedAt !== undefined)) {
    throw createError("CONFLICT", "The draft is still gathering papers or a source failed. Check screening/view:get.");
  }
  const papers = draft.totalPapers;
  const abstracts = Math.max(0, papers - sources.reduce((sum, s) => sum + (s.filed ?? 0), 0));
  let maxCredits = 0;
  for (const { model, effort } of models) {
    const row = await modelFor(ctx, model);
    const price = pricingOf(row);
    maxCredits += abstracts * screeningPaperCredits(price, effort);
    for (const s of sources) {
      if (!s.filed) continue;
      const pdfs = pdfsFor(readOf(row), { papers: s.filed, pages: s.filePages ?? 0, spread: s.fileSpread });
      if (pdfs.papers) maxCredits += screeningPdfsCredits(price, pdfs, effort);
    }
  }
  return { papers, maxCredits };
}

// Upper bound when every listed reviewer reads every paper once. Missing abstracts
// are priced page by page, just as reading.ts charges them.
export const estimateForAccess = forConnections(
  {
    path: "screening/screenings:estimate",
    description:
      "Says the most a screening's models could cost, in credits, if every model read every paper once: nothing is spent. With `draft`, a draft from screening/screenings:sync whose sources have all been read, it counts that draft's papers. Without one, give `abstracts` (how many papers are read from their abstract) and `pdfPages` (the page count of each paper read from its PDF). " +
      "`models` are the models and, for those that take one, their `effort` (screening/screenings:models lists both, with what a paper costs on each). Returns `papers` and `maxCredits`, the least screening/screenings:create can be given as the most it may hold: with less, it is refused and nothing starts.",
  },
  internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), models: v.array(modelInput), draft: v.optional(v.id("screeningJobs")), abstracts: v.optional(v.number()), pdfPages: v.optional(v.array(v.number())) },
  returns: v.object({ papers: v.number(), maxCredits: v.number() }),
  handler: async (ctx, { userId, workspaceId, models, draft, abstracts, pdfPages = [] }) => {
    if (draft) {
      const job = await draftOf(ctx, { userId, workspaceId }, draft);
      if (!job || models.length > MAX_REVIEWERS) throw createError("VALIDATION_ERROR", "Check the draft and models.");
      return draftQuote(ctx, job, models);
    }
    if (abstracts === undefined || !Number.isSafeInteger(abstracts) || abstracts < 0 || pdfPages.some(n => !Number.isSafeInteger(n) || n <= 0) || models.length > MAX_REVIEWERS) throw createError("VALIDATION_ERROR", "Check the reviewers and paper counts.");
    let maxCredits = 0;
    for (const { model, effort } of models) {
      const pricing = pricingOf(await modelFor(ctx, model));
      maxCredits += abstracts * screeningPaperCredits(pricing, effort) + pdfPages.reduce((sum, pages) => sum + screeningPdfCredits(pricing, pages, effort), 0);
    }
    return { papers: abstracts + pdfPages.length, maxCredits };
  },
}));

export const modelsForAccess = forConnections(
  {
    path: "screening/screenings:models",
    description:
      "Lists the AI models that can screen papers, a page at a time, so one can be chosen without estimating each: `model` is the name screening/screenings:create and screening/screenings:estimate take, and `paperCredits` the most one paper read from its abstract holds on it with no `effort` given. " +
      "`efforts` are the efforts it takes, where it takes one. Left out, the model reads at its own and is priced on its answers alone; an effort given adds what the model may write reasoning at it, so even a low one estimates higher than none. `readsPdfs` says it can screen a paper that is only its PDF. A page can come back short or empty before the last: read on until `isDone`.",
  },
  internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({ model: v.string(), name: v.string(), paperCredits: v.number(), efforts: v.optional(v.array(effortValidator)), readsPdfs: v.boolean() })),
  handler: async (ctx, { paginationOpts }) => {
    const page = await activeModels(ctx).paginate(paginationOpts);
    return {
      ...page,
      page: page.page.filter(m => availableModel(m) && usableFor(m, "screenAll")).map(m => ({
        model: m.modelId,
        name: m.name,
        paperCredits: screeningPaperCredits(pricingOf(m)),
        ...(m.reasoningEfforts?.length ? { efforts: m.reasoningEfforts } : {}),
        readsPdfs: readOf(m).files,
      })),
    };
  },
}));
