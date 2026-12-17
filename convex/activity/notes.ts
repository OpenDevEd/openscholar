// What changed on an item, and who changed it (#656). The user action wrappers write a row
// for each change an entry declares (`activity` in ../lib/userActions.ts), whether a person
// made it or the assistant did for them; an item's Activity lists them newest first.

import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { captureLater, eventsFor } from "../lib/analyticsEvents";
import { DETAIL_MAX, MORE_MAX, itemKey, type ItemKind, type Note } from "./validators";

/**
 * A note as its writer hands it over: the row, and for an item whose page words its own changes (a screening's), the
 * name analytics knows the change by and what else it says about it. Neither is kept in the row.
 */
export type Noted = Note & { event?: string; properties?: Record<string, unknown> };

/** How analytics names an item. */
const ITEM_EVENT: Record<ItemKind, string> = { collection: "collection", search: "search", screening: "screening", extraction: "extraction_job", author: "author_profile" };
/** How analytics names what happened to it, where its writer doesn't name it. */
const HAPPENED_EVENT: Record<Note["happened"], string> = {
  created: "created", renamed: "renamed", edited: "edited", added: "papers_added", removed: "papers_removed", rated: "paper_rated", answered: "answered",
  screened: "screened", extracted: "completed", paused: "paused", resumed: "resumed", retried: "retried", stopped: "stopped", moved: "moved", shared: "shared", unshared: "unshared",
};
const snake = (code: string) => code.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/**
 * The analytics event for a change its Activity shows, one for each row, so every change people see there is counted:
 * `screening_reviewer_added`, `collection_papers_added`. It carries the item's ID, how many papers it took in, and
 * the codes of the lines under it, never a name or a query the row's `detail` holds.
 */
export function activityEvent(note: Noted) {
  const counts = Object.fromEntries((note.more ?? []).flatMap((line) => (line.count === undefined ? [] : [[`${snake(line.code)}_count`, line.count]])));
  return {
    event: note.event ?? `${ITEM_EVENT[note.kind]}_${note.code ? snake(note.code) : HAPPENED_EVENT[note.happened]}`,
    properties: {
      item_id: note.id,
      ...(note.count === undefined ? {} : { count: note.count }),
      ...(note.more?.length ? { activity_parts: note.more.map((line) => line.code) } : {}),
      ...counts,
      ...note.properties,
    },
  };
}

/**
 * Writes the rows for what a change did, as `by` in `workspaceId`, and counts each in analytics once the change is kept.
 * `viaConnection`: an outside agent's connection made it, which the row shows as the assistant's and analytics apart.
 * `automatic`: nobody made it, as a scheduled check, so analytics counts it under no person.
 */
export async function noteActivity(ctx: Pick<MutationCtx, "db" | "scheduler">, who: { workspaceId: Id<"workspaces">; by: Id<"users">; viaAssistant: boolean; viaConnection?: boolean; automatic?: boolean }, notes: Noted | Noted[] | null | undefined) {
  const all = [notes ?? []].flat();
  for (const note of all) {
    await ctx.db.insert("activity", {
      workspaceId: who.workspaceId,
      item: itemKey(note.kind, note.id),
      by: who.by,
      happened: note.happened,
      ...(note.count === undefined ? {} : { count: note.count }),
      // Whole characters: an emoji cut in two is no character at all.
      ...(note.detail ? { detail: [...note.detail].slice(0, DETAIL_MAX).join("") } : {}),
      ...(who.viaAssistant ? { viaAssistant: true as const } : {}),
      ...(note.code ? { code: note.code } : {}),
      ...(note.more?.length ? { more: note.more.slice(0, MORE_MAX).map((line) => ({ ...line, ...(line.detail ? { detail: [...line.detail].slice(0, DETAIL_MAX).join("") } : {}) })) } : {}),
    });
  }
  await captureLater(ctx, await eventsFor(ctx, { userId: who.by, workspaceId: who.workspaceId, viaAssistant: who.viaAssistant && !who.viaConnection, viaConnection: who.viaConnection, automatic: who.automatic }, all.map(activityEvent)));
}
