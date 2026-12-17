// How the publisher uses each identifier service in the publish mock, held in the page's address so the mock of its
// settings and the mock of a report read the same thing.

import { parseAsStringLiteral } from "nuqs";

export const MODES = ["required", "optional", "off"] as const;
export type Mode = (typeof MODES)[number];
/** Zenodo's fourth choice: it goes with every Crossref DOI, which is what every publisher has today. */
export const WITH = "with";
export type Offer = { crossref: Mode; zenodo: typeof WITH | Mode; docid: Mode };

export const OFFER = {
  crossref: parseAsStringLiteral(MODES).withDefault("optional"),
  zenodo: parseAsStringLiteral([WITH, ...MODES] as const).withDefault(WITH),
  docid: parseAsStringLiteral(MODES).withDefault("optional"),
};
