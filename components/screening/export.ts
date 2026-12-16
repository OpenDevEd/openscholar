// The browser's part of a screening's files: reading every row a file holds, and handing the file to the person.
// The files themselves are built by lib/screening/export.ts, which a connection's action uses too.

import type { ConvexReactClient } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { createFormatter, createTranslator } from "next-intl";
import { englishForFile } from "@/i18n/page-language";
import { recordFrom, type Taken } from "@/lib/screening/export";
import { changeSays } from "./activity-words";
import type { EffectsSay } from "./effects";
import { wordsOf } from "./words";
import { leftOf, type Paper } from "./data";

/** Papers one read of a file's rows takes. */
const EXPORT_PAGE = 100;
type ListArgs = Omit<(typeof api.screening.paperViews.list)["_args"], "paginationOpts">;
type PageOf<T> = (paginationOpts: { cursor: string | null; numItems: number }) => Promise<{ page: T[]; isDone: boolean; continueCursor: string }>;
/** What a paginated query holds, a page after the other. */
async function* pagesOf<T>(read: PageOf<T>) {
  let cursor: string | null = null;
  do {
    const got = await read({ cursor, numItems: EXPORT_PAGE });
    yield got.page;
    cursor = got.isDone ? null : got.continueCursor;
  } while (cursor);
}
/**
 * All of it, for a file that is built in the browser from every row. ponytail: the file is one Blob, so the browser
 * holds every row of it whichever way they are read: a screening's papers are bounded by its plan, its discussion and
 * its activity by nothing but its length. One with tens of thousands of messages would have the server write the
 * record a part at a time, as convex/exports.ts does for a library.
 */
async function allOf<T>(read: PageOf<T>) {
  let all: T[] = [];
  for await (const page of pagesOf(read)) all = all.concat(page);
  return all;
}
/**
 * Every paper of a list, as the server gives them to the person asking, for a file that holds them all. ponytail: the
 * whole list is held in the browser while its file is built, which a plan's most papers a screening (a few thousand)
 * keeps small; a screening of far more would have the server write the file a part at a time, as convex/exports.ts
 * does for a library.
 */
export const everyPaper = (convex: ConvexReactClient, args: ListArgs) => allOf<Paper>((paginationOpts) => convex.query(api.screening.paperViews.list, { ...args, paginationOpts }));

/** The whole record as one file (lib/screening/export.ts `recordFrom`), from every list it holds, read here to its end. */
export async function recordOf(convex: ConvexReactClient, workspaceId: Id<"workspaces">, out: Taken, at: number) {
  const { screening } = out;
  const of = { workspaceId, jobId: screening.id };
  // Its papers, what its reviewers wrote to each other, what was changed, and what each source held that it didn't take or merged.
  const [papers, said, logged, leftOut, merged, versions, { messages }] = await Promise.all([
    everyPaper(convex, of),
    allOf((paginationOpts) => convex.query(api.screening.discussion.all, { ...of, paginationOpts })),
    allOf((paginationOpts) => convex.query(api.screening.view.activity, { ...of, paginationOpts })),
    Promise.all(screening.sources.map((source) => (leftOf(source) ? allOf((paginationOpts) => convex.query(api.screening.view.leftOut, { ...of, sourceId: source.id as Id<"screeningSources">, paginationOpts })) : []))),
    Promise.all(screening.sources.map((source) => (source.read?.duplicates ? allOf((paginationOpts) => convex.query(api.screening.view.merged, { ...of, sourceId: source.id as Id<"screeningSources">, paginationOpts })) : []))),
    allOf((paginationOpts) => convex.query(api.screening.view.versions, { ...of, paginationOpts })),
    englishForFile(),
  ]);
  const english: EffectsSay = { words: wordsOf({ t: createTranslator({ locale: "en-GB", messages, namespace: "screening.words" }), format: createFormatter({ locale: "en-GB" }) }), t: createTranslator({ locale: "en-GB", messages, namespace: "screening.effects" }) };
  return recordFrom(out, at, { papers, said, logged, leftOut, merged, versions }, { leftWhy: (why) => english.words.t(`leftWhy.${why}`), change: (row) => changeSays(english, row) });
}

/** Hands a file to the person: the browser's own download, which is the outside system here. */
export const save = (name: string, type: string, text: string) => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
};
