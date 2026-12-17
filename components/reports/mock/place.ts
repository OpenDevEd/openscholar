// How the publisher uses each identifier service in the publish mock, how many of those left to authors a report has to
// pick, and what of its DOI an author may change: held in the page's address so the mock of its settings and the mock
// of a report read the same thing.

import { parseAsBoolean, parseAsStringLiteral } from "nuqs";
import { DEFAULT_IDENTIFIERS, type Identifiers } from "@/lib/reports/identifiers";
import type { DoiEdit, Landings } from "@/lib/reports/settings";

export const MODES = ["required", "optional", "off"] as const;
export type Mode = (typeof MODES)[number];
/** Zenodo's fourth choice: it goes with every Crossref DOI, which is what every publisher has today. */
export const WITH = "with";
/** How many of the services left to the author a report picks: any, at least one, or exactly one. */
export const RULES = ["any", "one", "exactly"] as const;
export type Rule = (typeof RULES)[number];
const DOI_EDITS = ["none", "number", "suffix"] as const satisfies readonly DoiEdit[];
/** With where a report's Crossref DOI may lead: its page, its page and then the official one, or the official one. */
export type Offer = { crossref: Mode; zenodo: typeof WITH | Mode; docid: Mode; choose: Rule; doiEdit: DoiEdit; leadPage: boolean; leadNotice: boolean; leadOfficial: boolean };
/** The places allowed, as the series' settings hold them. */
export const landingsOf = (offer: Offer): Landings => ({ page: offer.leadPage, notice: offer.leadNotice, official: offer.leadOfficial });

export const OFFER = {
  crossref: parseAsStringLiteral(MODES).withDefault("optional"),
  zenodo: parseAsStringLiteral([WITH, ...MODES] as const).withDefault(WITH),
  docid: parseAsStringLiteral(MODES).withDefault("optional"),
  choose: parseAsStringLiteral(RULES).withDefault("any"),
  doiEdit: parseAsStringLiteral(DOI_EDITS).withDefault("none"),
  // All three, so the choice shows: a new series allows the report's page alone.
  leadPage: parseAsBoolean.withDefault(true),
  leadNotice: parseAsBoolean.withDefault(true),
  leadOfficial: parseAsBoolean.withDefault(true),
};

/** The services an author ticks, by the publisher's settings: Zenodo only where it is theirs to pick apart from Crossref. */
export const pickable = (offer: Offer) => [...(offer.crossref === "optional" ? (["crossref"] as const) : []), ...(offer.zenodo === "optional" ? (["zenodo"] as const) : []), ...(offer.docid === "optional" ? (["docid"] as const) : [])];

/** The fewest and the most of `count` services a report picks under the rule. */
export const chooseOf = (rule: Rule, count: number) => ({ min: rule === "any" ? 0 : Math.min(1, count), max: rule === "exactly" ? Math.min(1, count) : count });

/**
 * The settings as the flow's own rows read them. Paired, Zenodo is used whenever Crossref is; `tied` says so as the
 * rule's row needs it, where a copy that goes with Crossref is no pick of its own.
 */
export function identifiersOf(offer: Offer, tied = false): Identifiers {
  const zenodo = offer.zenodo === WITH ? (tied ? (offer.crossref === "off" ? "off" : "required") : offer.crossref) : offer.zenodo;
  const services = { crossref: { mode: offer.crossref, price: 0 }, zenodo: { mode: zenodo, price: 0 }, docid: { mode: offer.docid, price: 0 } };
  return { ...DEFAULT_IDENTIFIERS, services, choose: chooseOf(offer.choose, pickable(offer).length) };
}
