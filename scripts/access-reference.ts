// What `npm run check:user-actions` checks of the agent API (plans/agent-access): every action a
// connection may run reaches a real internal function of the right kind, is described, and is
// worded for a connection; every registered action is either in the permission table
// (lib/access-operations.ts) or withheld there with why; and what the site says cites only
// actions that exist. The catalogue itself is served live (convex/access/catalogue.ts).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { adminOnly, calls, operations, personal, retryKeys, withheld } from "../lib/access-operations";
import { HELPER_VERSION } from "../lib/agent-access";
import { misworded, undescribed } from "../convex/access/catalogue";
import { CONNECTION_ACTIONS } from "../convex/lib/connectionActions";
import { USER_ACTIONS } from "../convex/lib/userActionRegistry";

type Endpoint = { isInternal?: boolean; isQuery?: boolean; isAction?: boolean; isMutation?: boolean; exportArgs?: () => string; exportReturns?: () => string };

/**
 * Every action name a connection has been able to run. Installations call actions by name and
 * aren't updated with the server, so a name that shipped stays: `--write-access` adds the new ones.
 */
const SHIPPED = "scripts/agent-action-names.json";

/**
 * The setup helper each version shipped as, by the digest of its source. An installed helper learns
 * it is behind from the version alone, so the file never changes under a version that is recorded:
 * `--write-access` records a new version, and never rewrites one.
 */
const HELPER = "marketing/src/scripts/agent-client.mjs";
const HELPERS = "scripts/agent-helper-versions.json";

/** The site's files that name actions literally: the skill, the worked examples and the reference. */
const CITING = ["data/research-skills.mjs", "data/agent-estimates.mjs", "components/ApiExamples.astro", "pages/api.md.js"];

/** A value written out with its fields in order, to compare two that were built in different orders. */
const sorted = (value: unknown) => JSON.stringify(value, (_key, part) => (part && typeof part === "object" && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.localeCompare(b))) : part));

export function checkAccess(endpoints: Map<string, Endpoint>, problems: string[]) {
  const registered = new Map(USER_ACTIONS.map((entry) => [entry.path, entry]));
  const connection = new Map(CONNECTION_ACTIONS.map((entry) => [entry.path, entry]));
  for (const [operation, entry] of operations) {
    const fn = endpoints.get(entry.target);
    if (!fn?.isInternal || !fn.exportArgs || !fn.exportReturns || !(entry.method === "query" ? fn.isQuery : entry.method === "mutation" ? fn.isMutation : fn.isAction)) {
      problems.push(operation + ": missing or incompatible internal endpoint " + entry.target);
      continue;
    }
    const args = JSON.parse(fn.exportArgs());
    if (!args.value.userId || !args.value.workspaceId) problems.push(operation + ": no workspace identity");
    const action = registered.get(operation);
    if (entry.twin !== !!action) problems.push(operation + (entry.twin ? ": reaches an assistant twin, but isn't a registered action." : ": a registered action, so reach it through its ForAssistant twin."));
    if (!entry.twin && !connection.has(operation)) problems.push(operation + ": describe it in convex/lib/connectionActions.ts.");
    // A Node action is listed apart from its function (`listing`), so the arguments it is told to take are checked against the function's own.
    const listed = entry.twin ? undefined : connection.get(operation);
    if (listed && sorted(listed.args()) !== sorted(args)) problems.push(operation + ": its listing in convex/lib/connectionActions.ts takes other arguments than " + entry.target + ".");
    if (!action) continue;
    // What it costs is held to the call's maxCredits, from the action's own estimate.
    const spends = action.kind !== "query" && !!action.spendsCredits;
    if (spends !== (entry.policy === "spend")) problems.push(operation + (spends ? ': spends credits, so give it the "spend" policy.' : ': has the "spend" policy, but its action spends nothing.'));
    if (spends && !action.estimate) problems.push(operation + ": spends credits with no estimate to hold it to; withhold it.");
    if (spends && !entry.needs.includes("spend")) problems.push(operation + ": spends credits, so it needs the spend permission.");
    const retryKey = action.kind === "query" ? undefined : action.retryKey;
    if (retryKey !== retryKeys.get(operation)) problems.push(operation + ": its retry key is " + (retryKey ?? "none") + "; say so in retryKeys.");
  }
  for (const path of registered.keys()) {
    const places = [operations.has(path), path in withheld, adminOnly.has(path)].filter(Boolean).length;
    if (places === 0) problems.push(path + ": a registered action a connection can neither run nor is told why not. Add it to lib/access-operations.ts with the permission it needs, or to `withheld` with the reason.");
    if (places > 1) problems.push(path + ": listed more than once in lib/access-operations.ts.");
  }
  for (const path of [...Object.keys(withheld), ...adminOnly]) if (!registered.has(path)) problems.push(path + ": withheld in lib/access-operations.ts, but no longer a registered action; remove it.");
  for (const path of personal) if (!operations.has(path)) problems.push(path + ": listed as the person's own in lib/access-operations.ts, but not an action a connection runs; remove it.");
  for (const path of connection.keys()) if (!operations.has(path)) problems.push(path + ": described in convex/lib/connectionActions.ts, but not in lib/access-operations.ts.");
  for (const name of calls) if (operations.has(name) || registered.has(name)) problems.push(name + ": an action has the name of one of the endpoint's own calls.");
  for (const path of undescribed()) problems.push(path + ": a connection may run it, but nothing describes it.");
  for (const found of misworded()) problems.push(found + ": its description speaks to the built-in assistant. Reword it for a connection in convex/access/catalogue.ts `told`.");
  const shipped: string[] = JSON.parse(readFileSync(SHIPPED, "utf8"));
  for (const name of shipped) if (!operations.has(name)) problems.push(name + ": installations already call it by this name, so it stays. Restore it in lib/access-operations.ts, or remove it from " + SHIPPED + " if retiring it is the decision.");
  const added = [...operations.keys()].filter((name) => !shipped.includes(name));
  if (added.length && process.argv.includes("--write-access")) writeFileSync(SHIPPED, JSON.stringify([...shipped, ...added].sort(), null, 2) + "\n");
  else if (added.length) problems.push(added.length + " new action name(s) for connections (" + added.slice(0, 3).join(", ") + (added.length > 3 ? ", …" : "") + "). Record them with npm run check:user-actions -- --write-access.");
  const helpers: Record<string, string> = JSON.parse(readFileSync(HELPERS, "utf8"));
  const digest = createHash("sha256").update(readFileSync(HELPER)).digest("hex");
  if (!helpers[HELPER_VERSION] && process.argv.includes("--write-access")) writeFileSync(HELPERS, JSON.stringify({ ...helpers, [HELPER_VERSION]: digest }, null, 2) + "\n");
  else if (!helpers[HELPER_VERSION]) problems.push("Helper version " + HELPER_VERSION + " is new. Record it with npm run check:user-actions -- --write-access.");
  else if (helpers[HELPER_VERSION] !== digest) problems.push(HELPER + " changed under version " + HELPER_VERSION + ", so installed helpers would never learn of it. Raise HELPER_VERSION in lib/agent-access.ts, then record it with npm run check:user-actions -- --write-access.");
  for (const name of CITING) {
    const text = readFileSync("marketing/src/" + name, "utf8");
    for (const [op] of text.matchAll(/\b[a-zA-Z]+(?:\/[a-zA-Z]+)+:[a-zA-Z]+/g)) {
      if (!operations.has(op)) problems.push(name + ": unknown operation " + op);
    }
  }
}
