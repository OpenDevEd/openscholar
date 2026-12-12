import { COUNTRIES } from "../constants";

/** Build each name index on first use. For ambiguous names, keep the first match in catalog order. */
export function countryLookup(names: (code: string, formal: string) => (string | undefined)[]) {
  let codes: Map<string, string> | undefined;
  return (name: string) => {
    if (!codes) {
      const index = new Map<string, string>();
      for (const [code, formal] of Object.entries(COUNTRIES)) {
        for (const alias of names(code, formal)) {
          const key = alias?.toLowerCase();
          if (key && !index.has(key)) index.set(key, code);
        }
      }
      codes = index;
    }
    return codes.get(name.toLowerCase());
  };
}
