/**
 * Steps of one exchange a page of the chat lists: the newest, when a reply ran more. The
 * panel reads the ones before them a page at a time (`assistant/replies:steps`).
 */
export const STEPS_SHOWN = 150;

/** Characters of an action's arguments, of what reverses it, and of why it failed, that a step keeps. */
export const STEP_TEXT_MAX = 16_000;

/**
 * What a change that returns nothing tells the model. Nothing at all read, to a weaker model,
 * as not done yet: after the person allowed a deletion and it ran, the reply said it was
 * still waiting for them.
 */
export const DONE = { done: true } as const;

/** The command that reverses a change, when its result carries one (#342) short enough to keep. */
export function undoOf(result: unknown, { action = false } = {}) {
  const undo = result && typeof result === "object" && "undo" in result ? (result as { undo?: { path?: unknown; args?: unknown } }).undo : undefined;
  if (!undo || typeof undo.path !== "string") return undefined;
  const args = JSON.stringify(undo.args ?? {});
  return args.length <= STEP_TEXT_MAX ? { path: undo.path, args, ...(action ? { action: true as const } : {}) } : undefined;
}
