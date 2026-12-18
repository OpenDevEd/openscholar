/**
 * The assistant's tools, built from the action registry. Only actions import this, so
 * the AI SDK and zod never end up in query or mutation bundles.
 */
import { makeFunctionReference } from "convex/server";
import { v, type GenericValidator, type PropertyValidators } from "convex/values";
import { convexToZodFields } from "convex-helpers/server/zod4";
import { tool, type Tool } from "ai";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { assistantPath, type UserAction } from "./userActions";
import { toolName } from "../../lib/assistant/actions";

/**
 * The validator with every Convex ID as a plain string. Zod's ID type has no JSON
 * Schema form, so the model sees a string; the function still checks it is an ID.
 */
function idsAsStrings(validator: GenericValidator): GenericValidator {
  const keepOptional = (converted: GenericValidator) =>
    validator.isOptional === "optional" ? v.optional(converted) : converted;
  switch (validator.kind) {
    case "id":
      return keepOptional(v.string());
    case "object":
      return keepOptional(v.object(fieldsWithStringIds(validator.fields)));
    case "array":
      return keepOptional(v.array(idsAsStrings(validator.element)));
    case "union":
      return keepOptional(v.union(...validator.members.map(idsAsStrings)));
    case "record":
      return keepOptional(v.record(idsAsStrings(validator.key) as never, idsAsStrings(validator.value)));
    default:
      return validator;
  }
}

function fieldsWithStringIds(fields: PropertyValidators): PropertyValidators {
  return Object.fromEntries(Object.entries(fields).map(([name, validator]) => [name, idsAsStrings(validator)]));
}

const retryKeyOf = (entry: UserAction) => (entry.kind === "query" ? undefined : entry.retryKey);

/**
 * A page to read, as the model gives it: how many, and where to carry on from. Convex's own
 * page options also hold limits on what one page reads. A model that fills in every argument
 * set those to 0, and the read failed; they're left out here, and dropped when sent anyway.
 */
const PAGE = z.object({ numItems: z.number(), cursor: z.string().nullable() });

/**
 * An argument that is a choice among words, as one enum. Word by word, as a union of literals is written out, the
 * same choice is three times as long in every request that carries the tool (#326).
 */
function wordChoice(validator: GenericValidator) {
  if (validator.kind !== "union" || !validator.members.length) return undefined;
  const words = validator.members.map((member) => (member.kind === "literal" && typeof member.value === "string" ? member.value : undefined));
  if (!words.every((word) => word !== undefined)) return undefined;
  const choice = z.enum(words as [string, ...string[]]);
  return validator.isOptional === "optional" ? choice.optional() : choice;
}

/** What the model fills in to call an action: its arguments but the retry key, with IDs as strings. */
export function inputSchema(entry: UserAction) {
  const retryKey = retryKeyOf(entry);
  const fields = Object.fromEntries(Object.entries(entry.args as PropertyValidators).filter(([name]) => name !== retryKey));
  const converted = convexToZodFields(fieldsWithStringIds(fields)) as Record<string, z.ZodType>;
  return z.object({ ...Object.fromEntries(Object.entries(converted).map(([name, schema]) => [name, wordChoice(fields[name]) ?? schema])), ...("paginationOpts" in fields ? { paginationOpts: PAGE } : {}) });
}

/**
 * A call's arguments without the optional IDs the model sent empty. One that fills in every
 * argument sends "" where it has no ID to give (`by` on a list of jobs); no ID is empty, so the
 * function refused the call, and the person saw its validator's words in the chat.
 */
export function withoutEmptyIds(args: PropertyValidators, input: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(input).filter(([name, value]) => !(value === "" && args[name]?.kind === "id" && args[name].isOptional === "optional")));
}

/** Who the assistant acts as, and in which workspace. */
export type ActingAs = { userId: Id<"users">; workspaceId: Id<"workspaces"> };

/**
 * Runs an action as `as.userId`, in `as.workspaceId`. `callKey` names this call and fills the action's retry key, so
 * the same call tried again applies once. `stepId` is the step this call is: a change ends it
 * itself, in its own transaction, and an action that doesn't change anything is told it as
 * `fromStep`, for a job it starts to keep. `approved`: the person was asked about this call and said yes.
 * `credits`: the most they let a call that spends credits hold, which goes with it.
 */
export function runAction(ctx: ActionCtx, as: ActingAs, entry: UserAction, input: Record<string, unknown>, callKey: string, stepId?: Id<"assistantSteps">, approved = false, credits?: number): Promise<unknown> {
  const retryKey = retryKeyOf(entry);
  const args = { ...withoutEmptyIds(entry.args as PropertyValidators, input), ...(retryKey ? { [retryKey]: callKey } : {}), ...as, ...(credits === undefined || entry.kind === "query" ? {} : { approvedCredits: credits }) };
  const ref = assistantPath(entry.path);
  if (entry.kind === "query") return ctx.runQuery(makeFunctionReference<"query">(ref), args);
  const change = { ...args, ...(stepId ? { stepId } : {}), ...(approved ? { approved } : {}) };
  if (entry.kind === "mutation") return ctx.runMutation(makeFunctionReference<"mutation">(ref), change);
  return ctx.runAction(makeFunctionReference<"action">(ref), entry.changes ? change : { ...args, ...(stepId ? { fromStep: stepId } : {}) });
}

/** One call of an action by the model. */
export type ToolCall = { entry: UserAction; input: Record<string, unknown>; toolCallId: string };
/** Makes a call in the caller's own way; what it returns is what the model reads. */
export type Around = (call: ToolCall) => Promise<unknown>;

/**
 * The assistant's tools for these actions, acting as `as`. Each tool's input is its
 * action's arguments, minus the retry key, which the tool fills from its call's ID.
 */
export function assistantTools(
  ctx: ActionCtx,
  as: ActingAs,
  entries: readonly UserAction[],
  around: Around = ({ entry, input, toolCallId }) => runAction(ctx, as, entry, input, toolCallId),
): Record<string, Tool> {
  return Object.fromEntries(
    entries.map((entry) => [
      toolName(entry.path),
      tool({
        description: entry.description,
        inputSchema: inputSchema(entry),
        execute: async (input: Record<string, unknown>, { toolCallId }) => around({ entry, input, toolCallId }),
      }),
    ]),
  );
}
