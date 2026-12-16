// A screening as the server gives it, turned into the shape its pages and its files share
// (components/screening/data.ts): the pages read it through components/screening/store.tsx, and the
// server builds a connection's files from the same shape (convex/screening/exports.ts). Nothing here
// touches the browser.

import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import type { MapModel } from "@/components/settings/model-map";
import type { Words } from "@/components/screening/words";
import { GROWS, refOf, type Criterion, type Person, type Reviewer, type Screening, type Source, type Workspace } from "@/components/screening/data";
import { stripProviderPrefix } from "@/lib/ai/model-display";
import { readsPdfs } from "@/lib/assistant/files";
import { pdfsFor, type Pdfs } from "@/lib/pricing/estimate";
import { modelAtEffortInEnglish, twinsNamed } from "@/lib/screening/rules";

export type View = NonNullable<FunctionReturnType<typeof api.screening.view.get>>;
export type Summary = FunctionReturnType<typeof api.screening.view.list>["page"][number];
/**
 * The figures a screening's overview and its files are drawn from: its excluded papers by reason, its included ones
 * by source, how far each pair of reviewers agrees, and each person's votes of the last days.
 */
export type Figures = NonNullable<FunctionReturnType<typeof api.screening.view.figures>>;
/** How many days of votes set a person's pace: the figures are read from that long ago. */
export const PACE_DAYS = 3;

/** The papers of a screening that are screened as their own PDF, by length (lib/pricing/estimate.ts `Pdfs`). */
export function pdfsOf(sources: Source[]): Pdfs {
  const spread: NonNullable<Pdfs["spread"]> = {};
  let [papers, pages] = [0, 0];
  for (const { read } of sources) {
    papers += read?.filed ?? 0;
    pages += read?.filePages ?? 0;
    for (const [band, held] of Object.entries(read?.fileSpread ?? {})) spread[band] = { papers: (spread[band]?.papers ?? 0) + held.papers, pages: (spread[band]?.pages ?? 0) + held.pages, ...(held.most || spread[band]?.most ? { most: Math.max(held.most ?? 0, spread[band]?.most ?? 0) } : {}) };
  }
  return { papers, pages, spread };
}
/** Whether a model takes a PDF as a file. */
export const takesFiles = (model: Pick<MapModel, "inputs">) => readsPdfs(model.inputs);
/** Of those, the ones a model is given: the server's own rule (convex/screening/dealing.ts `teamFor`), by what the model takes and holds. `sure` for a warning, without it for a cost (lib/pricing/estimate.ts `pdfsFor`). */
export const pdfsGiven = (model: Pick<MapModel, "inputs" | "contextLength">, pdfs: Pdfs, sure = false) => pdfsFor({ files: takesFiles(model), ...(model.contextLength === undefined ? {} : { room: model.contextLength }) }, pdfs, sure);
/** How many of them it is not given, and why: it takes no file, or they are longer than one call to it holds. */
export function pdfsMissed(model: Pick<MapModel, "inputs" | "contextLength">, pdfs: Pdfs) {
  const papers = pdfs.papers - pdfsGiven(model, pdfs, true).papers;
  return { papers, why: takesFiles(model) ? ("long" as const) : ("text" as const) };
}

/** A screening's reviewers as its pages read them, named in the reader's language: one model at two efforts says each effort, and someone whose account is gone is said so. */
export const toReviewers = (rows: Summary["reviewers"], words: Pick<Words, "modelAtEffort" | "person">): Reviewer[] => twinsNamed(rows.map(toReviewer), (model) => model.id, words.modelAtEffort).map((one) => (one.kind === "person" ? { ...one, name: words.person(one.name) } : one));
/** One of them, from the server's row. A model has its own name here: the server's says an effort in English where two share a model. */
function toReviewer(row: Summary["reviewers"][number]): Reviewer {
  const { dealt, cast, include, maybe, exclude, failed, waiting, closed, spent, missed } = row;
  return {
    id: row.id,
    row: row.row,
    kind: row.kind,
    name: row.model ? stripProviderPrefix(row.model.name) : row.name,
    ...(row.imageUrl ? { imageUrl: row.imageUrl } : {}),
    ...(row.model ? { model: { _id: row.model._id, id: row.model.modelId, name: stripProviderPrefix(row.model.name), inputPricePerMillion: row.model.inputPricePerMillion, outputPricePerMillion: row.model.outputPricePerMillion, ...(row.model.longPrompt ? { longPrompt: row.model.longPrompt } : {}), ...(row.model.contextLength === undefined ? {} : { contextLength: row.model.contextLength }), ...(row.model.effort ? { effort: row.model.effort } : {}), /* What it takes besides text, as far as a screening asks: a file. */ inputs: row.model.files ? ["file"] : [] } } : {}),
    ...(row.guest ? { guest: true } : {}),
    addedAt: row.addedAt,
    ...(row.left === undefined ? {} : { left: row.left }),
    ...(row.discarded === undefined ? {} : { discarded: row.discarded }),
    ...(row.reminded === undefined ? {} : { reminded: row.reminded }),
    ...(row.quiet ? { quiet: true as const } : {}),
    tally: { dealt, cast, include, maybe, exclude, failed, waiting, closed, spent, missed, ...(row.kept ? { kept: true } : {}) },
    ...(row.checking ? { checking: row.checking } : {}),
  };
}

const toWorkspace = (workspace: Summary["workspace"]): Workspace => ({ id: workspace.id, kind: workspace.kind, name: workspace.name, ...(workspace.slug ? { slug: workspace.slug } : {}), ...(workspace.imageUrl ? { imageUrl: workspace.imageUrl } : {}), ...(workspace.colour ? { colour: workspace.colour } : {}) });

function toSource(source: View["sources"][number], noQuery: string): Source {
  const total = source.total ?? source.read;
  return {
    id: source.id,
    kind: source.set.kind,
    name: source.name || noQuery,
    ...(source.name ? {} : { untitled: true }),
    detail: source.detail ?? "",
    ...(source.facts?.length ? { filters: source.facts } : {}),
    total,
    scope: source.first === undefined && source.last === undefined ? "all" : "range",
    range: [source.first ?? 1, source.last ?? total],
    duplicates: source.duplicates,
    set: source.set as Source["set"],
    ...(refOf(source.set as NonNullable<Source["set"]>) ? { ref: refOf(source.set as NonNullable<Source["set"]>) } : {}),
    read: { state: source.state, ...(source.failure ? { failure: source.failure } : {}), ...(source.failureCode ? { failureCode: source.failureCode } : {}), read: source.read, taken: source.taken, duplicates: source.duplicates, left: source.left, bare: source.bare, filed: source.filed, filePages: source.filePages, ...(source.fileSpread ? { fileSpread: source.fileSpread } : {}), ...(source.capped ? { capped: true } : {}), ...(source.checkedAt === undefined ? {} : { checkedAt: source.checkedAt }) },
    addedAt: source.addedAt,
  };
}

/** Reviewers as a file names them, in English: someone whose account is gone as the server says it, and one model at two efforts by each effort. */
export const FILE_NAMES: Pick<Words, "modelAtEffort" | "person"> & { noQuery: string } = { person: (name) => name, modelAtEffort: modelAtEffortInEnglish, noQuery: "No query" };

/** The screening in the shape its pages share. */
export function toScreening(view: View, words: Pick<Words, "modelAtEffort" | "person"> & { noQuery: string }): Screening {
  const criteria: Criterion[] = view.criteria.map(({ key, text, short, must, note, terms, addedAt, changedAt }) => ({ key, text, short, must, terms, addedAt, ...(changedAt ? { changedAt } : {}), ...(note ? { note } : {}) }));
  const people: Record<string, Person> = { [view.createdBy.id]: { ...view.createdBy, name: words.person(view.createdBy.name) }, [view.resolver.id]: { ...view.resolver, name: words.person(view.resolver.name) } };
  const grows = view.sources.filter((source) => source.removedAt === undefined && GROWS.includes(source.set.kind));
  // What a check under way reads: the sources that grow, and any other it is reading, added or read again since it began.
  const looked = view.gathering && !view.gathering.first ? view.sources.filter((source) => source.removedAt === undefined && (GROWS.includes(source.set.kind) || source.state === "reading" || source.state === "waiting" || (source.checkedAt ?? 0) >= view.gathering!.at)) : [];
  return {
    id: view.id,
    name: view.name,
    createdBy: view.createdBy.id,
    createdAt: view.createdAt,
    ...(view.finishedAt === undefined ? {} : { finishedAt: view.finishedAt }),
    ...(view.paused ? { paused: true } : {}),
    question: view.question ?? "",
    sources: view.sources.filter((source) => source.removedAt === undefined).map((source) => toSource(source, words.noQuery)),
    criteria,
    retired: view.retired,
    reviewers: toReviewers(view.reviewers, words),
    rule: { each: view.each === "all" ? "all" : `${view.each}`, settle: view.settle, resolver: view.resolver.id, blind: view.blind, models: view.modelVotes },
    scoring: { points: Object.fromEntries(view.criteria.map((criterion) => [criterion.key, [criterion.points.yes, criterion.points.no, criterion.points.unclear] as [number, number, number]])), stars: view.stars ?? [] },
    destination: { kind: view.destination.kind, name: view.destination.name ?? "", ...(view.destination.collectionId ? { collection: view.destination.collectionId } : {}), ...(view.destination.libraryId ? { community: { libraryId: view.destination.libraryId, collection: view.destination.libraryCollection ?? "", private: true, requestId: "" } } : {}), prune: view.destination.prune, ...(view.destination.problem ? { problem: view.destination.problem } : {}), ...(view.destination.pruneProblem ? { pruneProblem: view.destination.pruneProblem } : {}) },
    workspace: toWorkspace(view.workspace),
    ...(view.gathering?.first ? { gathered: view.gathering.done } : {}),
    ...(view.going ? { going: true as const } : {}),
    ...(view.living ? { living: view.living } : {}),
    // A check under way: how many of the sources it looks in again have answered.
    ...(view.gathering && !view.gathering.first ? { checking: { done: looked.filter((source) => source.state === "done" || source.state === "failed").length, of: looked.length, by: view.gathering.by ?? "schedule" } } : {}),
    people,
  };
}
