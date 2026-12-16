/**
 * An action's arguments as a connection is told them: written as a type, which an agent reads
 * in a fraction of what a JSON Schema takes. Made from the validator the function checks its
 * arguments with, so what is told is what is taken. No AI SDK here: the endpoint's own queries
 * load this.
 */
import type { PropertyValidators } from "convex/values";
import { v } from "convex/values";
import { injected } from "../../lib/access-operations";

type Field = { optional: boolean; fieldType: Json };
/** A validator as Convex writes it out (`validator.json`, `fn.exportArgs()`). */
export type Json = { type: string; tableName?: string; value?: unknown; keys?: Json; values?: Field };

/** A page of a list, as a caller asks for it. Convex's own page options also hold read limits a caller has no use for. */
const PAGE = "{ numItems: number, cursor: string | null }";

const name = (field: string) => (/^[A-Za-z_$][\w$]*$/.test(field) ? field : JSON.stringify(field));

export function typeOf(validator: Json): string {
  switch (validator.type) {
    case "object":
      return (
        "{ " +
        Object.entries(validator.value as Record<string, Field>)
          .map(([field, { optional, fieldType }]) => name(field) + (optional ? "?" : "") + ": " + (field === "paginationOpts" ? PAGE : typeOf(fieldType)))
          .join(", ") +
        " }"
      );
    case "union":
      return (validator.value as Json[]).map(typeOf).join(" | ");
    case "array": {
      const of = validator.value as Json;
      return of.type === "union" ? `Array<${typeOf(of)}>` : typeOf(of) + "[]";
    }
    case "literal":
      return JSON.stringify(validator.value);
    case "id":
      return `Id<"${validator.tableName}">`;
    case "record":
      return `Record<${typeOf(validator.keys!)}, ${typeOf(validator.values!.fieldType)}>`;
    case "float64":
      return "number";
    default:
      return validator.type;
  }
}

/** The arguments a caller gives: without the ones only the endpoint fills in, or the one it fills with the call's requestId. */
export function argumentsOf(args: Json, retryKey?: string): string {
  const fields = Object.fromEntries(Object.entries((args.value ?? {}) as Record<string, Field>).filter(([field]) => !injected.has(field) && field !== retryKey));
  return Object.keys(fields).length ? typeOf({ type: "object", value: fields }) : "{}";
}

/** A registry entry's arguments, written out as a function's are. */
// `json` is how a validator writes itself out: Convex reads it for a function's `exportArgs`, and types it as internal.
export const jsonOf = (args: PropertyValidators) => (v.object(args) as unknown as { json: Json }).json;
