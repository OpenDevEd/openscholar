/**
 * What happens in a screening with reviewers, written to its Activity (../activity): each change with a code its
 * page has a sentence for, and under it what the change did. The page words them (components/screening), so a
 * change reads in the language of whoever looks, and the generic kind beside the code keeps a row readable where
 * only kinds are known. Each is counted in analytics under its own event, named here.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { noteActivity } from "../activity/notes";
import type { Note } from "../activity/validators";

/** Every code a screening logs, with the kind of change it is and the analytics event it's counted as. */
export const CODES = {
  started: ["created", "screening_started"],
  renamed: ["renamed", "screening_renamed"],
  finished: ["stopped", "screening_finished"],
  reopened: ["resumed", "screening_reopened"],
  paused: ["paused", "screening_paused"],
  resumed: ["resumed", "screening_resumed"],
  moved: ["moved", "screening_moved"],
  reviewerAdded: ["added", "screening_reviewer_added"],
  reviewerRemoved: ["removed", "screening_reviewer_removed"],
  reviewerJoined: ["added", "screening_reviewer_joined"],
  madeViewer: ["edited", "screening_reviewer_made_viewer"],
  reminded: ["edited", "screening_reviewer_reminded"],
  retried: ["retried", "screening_reviewer_retried"],
  papersMoved: ["moved", "screening_papers_reassigned"],
  asked: ["edited", "screening_reviewer_asked"],
  checked: ["added", "screening_search_checked"],
  scheduledCheck: ["added", "screening_scheduled_check"],
  sourcesRead: ["added", "screening_sources_read"],
  settings: ["edited", "screening_settings_changed"],
} as const satisfies Record<string, readonly [Note["happened"], `screening_${string}`]>;
export type Code = keyof typeof CODES;
export type Line = { code: string; count?: number; detail?: string };

/**
 * Notes one change to a screening, as whoever made it (through the assistant, or a connection: `delegated`), or for a
 * scheduled one as whoever started the screening, which analytics counts as nobody's (`automatic`). `properties` says
 * more about it to analytics only, as which kind of reviewer was added.
 */
export async function logChange(ctx: Pick<MutationCtx, "db" | "scheduler">, by: { userId: Id<"users">; author?: "user" | "assistant"; delegated?: true; accessCall?: unknown; automatic?: true }, job: Pick<Doc<"screeningJobs">, "_id" | "workspaceId">, code: Code, about: { count?: number; detail?: string; more?: Line[]; properties?: Record<string, unknown> } = {}) {
  const [happened, event] = CODES[code];
  await noteActivity(ctx, { workspaceId: job.workspaceId, by: by.userId, viaAssistant: by.author === "assistant", viaConnection: by.delegated === true || by.accessCall !== undefined, automatic: by.automatic === true }, { kind: "screening", id: job._id, happened, code, event, ...(about.count === undefined ? {} : { count: about.count }), ...(about.detail ? { detail: about.detail } : {}), ...(about.more?.length ? { more: about.more } : {}), ...(about.properties ? { properties: about.properties } : {}) });
}
