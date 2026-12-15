// The country a place's name ends in, for an institution OpenAlex's lookup describes as "Accra, Ghana".
import { countryLookup } from "../i18n/country-lookup";
import { displayNames } from "../i18n/display-names";

/** Each country's names as text says them: its short English name and the catalog's formal one. */
const byPlace = countryLookup((code, formal) =>
  [displayNames("en", "region").of(code) ?? formal, formal.split(",")[0]!].filter((name) => name.length > 3));

/** The short forms OpenAlex's lookup writes for a few countries ("Cambridge, UK", "Boston, USA"). */
const ABBREVIATED: Record<string, string> = { uk: "GB", usa: "US", us: "US", uae: "AE" };

/** The ISO code of the country a place names last, or none. */
export function countryOfPlace(place: string | undefined): string {
  const last = place?.split(",").at(-1)?.trim().toLowerCase();
  if (!last) return "";
  return ABBREVIATED[last] ?? byPlace(last) ?? "";
}
