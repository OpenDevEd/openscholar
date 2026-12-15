// Generate the public argument reference from the exact internal endpoints reached
// by the scoped adapter. Keep a compact fingerprint of the return validator too.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { conditions, injected, operations } from "../lib/access-operations";

type Field = { optional: boolean; fieldType: Validator };
type Validator = { type: string; tableName?: string; value: unknown; keys?: Validator; values?: Field };
type Endpoint = { isInternal?: boolean; isQuery?: boolean; isAction?: boolean; isMutation?: boolean; exportArgs?: () => string; exportReturns?: () => string };
function typeOf(v: Validator): string {
  switch (v.type) {
    case "object": return "{ " + Object.entries(v.value as Record<string, Field>).map(([name, field]) => name + (field.optional ? "?" : "") + ": " + typeOf(field.fieldType)).join(", ") + " }";
    case "union": return (v.value as Validator[]).map(typeOf).join(" | ");
    case "array": return "Array<" + typeOf(v.value as Validator) + ">";
    case "literal": return JSON.stringify(v.value);
    case "id": return "Id<" + v.tableName + ">";
    case "record": return "Record<" + typeOf(v.keys!) + ", " + typeOf(v.values!.fieldType) + ">";
    default: return v.type;
  }
}
export function checkAccess(endpoints: Map<string, Endpoint>, problems: string[]) {
  const file = "marketing/src/data/access-reference.json";
  const reference = [];
  for (const [operation, entry] of operations) {
    const fn = endpoints.get(entry.target);
    if (!fn?.isInternal || !fn.exportArgs || !fn.exportReturns || !(entry.method === "query" ? fn.isQuery : entry.method === "mutation" ? fn.isMutation : fn.isAction)) {
      problems.push(operation + ": missing or incompatible internal endpoint " + entry.target);
      continue;
    }
    const args = JSON.parse(fn.exportArgs());
    if (!args.value.userId || !args.value.workspaceId) problems.push(operation + ": no workspace identity");
    for (const field of injected) delete args.value[field];
    const contract = createHash("sha256").update(fn.exportReturns()).digest("hex").slice(0, 16);
    reference.push({ operation, write: entry.write, needs: entry.needs, condition: entry.policy && conditions[entry.policy], args: typeOf(args), contract });
  }
  // The skill steps and runnable examples both cite operation paths literally.
  for (const name of ["data/research-skills.mjs", "data/agent-estimates.mjs", "components/ApiExamples.astro"]) {
    const text = readFileSync("marketing/src/" + name, "utf8");
    for (const [op] of text.matchAll(/\b[a-zA-Z]+(?:\/[a-zA-Z]+)+:[a-zA-Z]+/g)) {
      if (!operations.has(op)) problems.push(name + ": unknown operation " + op);
    }
  }
  const json = JSON.stringify(reference, null, 2) + "\n";
  if (process.argv.includes("--write-access") && !problems.length) writeFileSync(file, json);
  else if (readFileSync(file, "utf8") !== json) problems.push("API changed. Update research skills and run npm run check:user-actions -- --write-access.");
}
