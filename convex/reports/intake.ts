// Whether new reports are open (lib/reports/intake.ts): off, on, or between dates, with limits on activations a day,
// a week, a month or the whole time open. Admins set it at Settings > Admin > Publishing. Signing a new report and
// activating one refuse while it is closed; the Publish page works out the same from what `forAuthors` sends.
import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../lib/functions";
import { sessionMutation, sessionQuery } from "../lib/userActions";
import { requireAdmin } from "../admins/access";
import { refuseApps } from "../lib/auth";
import { createError } from "../lib/errors";
import { intakeAt, intakeProblem, nthsOf, usedAt, type Intake, type IntakeState } from "../../lib/reports/intake";
import { intakeFields, intakeValidator, limitUsesValidator, scopeValidator } from "./validators";
import { editing, limitsOf, reportSettings } from "./settings";

/** The activations a limit counts: one under way, one waiting on its payment, and one that went live. */
const COUNTED = ["charging", "pending", "live"] as const;

/**
 * The times of the latest activations that count against these limits, newest first: as many as the largest limit,
 * which is all any limit needs (`nthsOf`). None without a limit. `limits` is the workspace whose own limits they
 * are; without, the series', which count the activations of every workspace that follows them.
 */
export async function latestActivations(ctx: QueryCtx, intake: Intake, limits: Id<"workspaces"> | undefined): Promise<number[]> {
  const most = Math.max(0, ...intake.limits.map((limit) => limit.count));
  if (intake.mode === "off" || most === 0) return [];
  const lists = await Promise.all(COUNTED.map((state) => ctx.db.query("reportActivations").withIndex("by_limits_and_state_and_at", (q) => q.eq("limits", limits).eq("state", state)).order("desc").take(most)));
  return lists
    .flat()
    .map((row) => row.at)
    .sort((a, b) => b - a)
    .slice(0, most);
}

const CLOSED: Record<Exclude<IntakeState, { open: true }>["why"], string> = {
  off: "New reports are closed for now. Your report keeps its place.",
  notYet: "New reports aren't open yet. Your report keeps its place.",
  ended: "This period for new reports is over. Your report keeps its place.",
  between: "New reports open at set hours each day. Your report keeps its place until they open again.",
  full: "This period for new reports is over. Your report keeps its place until the next one.",
};

/**
 * Refuses a new report, or an activation, while new reports are closed. Read in the mutation that starts it, so two
 * people taking the last place at once can't both have it: the second is run again and refused.
 */
export async function refuseClosed(ctx: QueryCtx, intake: Intake, limits: Id<"workspaces"> | undefined) {
  const state = intakeAt(intake, nthsOf(intake.limits, await latestActivations(ctx, intake, limits)), Date.now());
  if (!state.open) throw createError("FEATURE_DISABLED", CLOSED[state.why], { reason: "intake" });
}

/**
 * What the admin's New reports section shows: the settings, and for each limit the activations counted in its period
 * at `now`, which the page gives to the minute, and its `nth`.
 */
export const { browser: admin, delegated: adminForAccess } = sessionQuery({
  connection: {
    path: "reports/intake:admin",
    description:
      "Reads whether new reports are open and under what limits, for the series or with `workspace` a workspace whose New reports section is its own. `intake.mode` is off, on, or dates, which opens them from `opensAt` to `closesAt` (times in milliseconds, null for no start or no end), read in `timezone`, and with `hours` only between those minutes after midnight on those weekdays (0 is Sunday). " +
      "`limits` each stop new reports once `count` of them have been activated in a `period` (day, week, month, or window for the whole time open), counted over the last 24 hours, 7 or 30 days (`reset` rolling) or from midnight, Monday or the 1st (calendar). `meeting` is a live session authors are shown on the Publish page. `uses` says how many activations each limit counts at `now`, the time in milliseconds to count at, which a call gives as the present.",
  },
  args: { now: v.number(), workspace: scopeValidator },
  returns: v.object({ intake: intakeValidator, uses: limitUsesValidator }),
  handler: async (ctx, { now, workspace: workspaceId }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const settings = await reportSettings(ctx, workspaceId);
    const { intake } = settings;
    const latest = await latestActivations(ctx, intake, limitsOf(settings, workspaceId));
    return { intake, uses: intake.limits.map((limit) => ({ id: limit.id, used: usedAt(limit, intake, latest, now), nth: latest[limit.count - 1] ?? null })) };
  },
});

/**
 * Saves what changed of New reports, over what is saved: an admin changing one part never puts back another that a
 * second admin changed meanwhile. The whole is checked once merged, as its parts depend on each other (`intakeProblem`).
 */
export const { browser: save, delegated: saveForAccess } = sessionMutation({
  connection: {
    path: "reports/intake:save",
    description:
      "Changes whether new reports are open, for the series or with `workspace` a workspace's own New reports section: only what is given changes, and reports/intake:admin says what each part means. While they are closed nobody signs a new report or activates one, and the Publish page says why and until when. " +
      "`limits` is given whole, each with an `id` of its own that it keeps: a limit that stays keeps counting from when it was first added, and one left out is removed. `hours` and `meeting` are removed with null. Refused with why when the whole doesn't hold together, such as a closing time before the opening one.",
    outsideEffect: true,
  },
  args: {
    workspace: scopeValidator,
    mode: v.optional(intakeFields.mode),
    opensAt: v.optional(intakeFields.opensAt),
    closesAt: v.optional(intakeFields.closesAt),
    timezone: v.optional(intakeFields.timezone),
    limits: v.optional(intakeFields.limits),
    hours: intakeFields.hours,
    meeting: intakeFields.meeting,
  },
  returns: v.null(),
  handler: async (ctx, { workspace: workspaceId, ...asked }) => {
    await refuseApps(ctx);
    await requireAdmin(ctx);
    const kept = await editing(ctx, workspaceId, "intake");
    const saved = kept.now;
    const now = Date.now();
    const merged = { ...saved, ...asked };
    // Each limit counts from when it was first saved, kept through every change to it or to the rest. One saved before
    // limits had a start keeps none, for migrations/limitSince to give it.
    const was = new Map(saved.limits.map((limit) => [limit.id, limit]));
    const limits = merged.limits.map((limit) => ({ ...limit, since: was.has(limit.id) ? was.get(limit.id)!.since : now }));
    const intake: Intake = { ...merged, limits, openedAt: merged.mode !== "off" && merged.mode !== saved.mode ? now : saved.openedAt };
    const problem = intakeProblem(intake, now, saved);
    if (problem) throw createError("VALIDATION_ERROR", problem);
    await kept.save(intake);
    return null;
  },
});
