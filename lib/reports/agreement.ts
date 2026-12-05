// The agreement as its signer reads it (plans/publish-reports). The text an admin keeps has blanks in square
// brackets; what's known is written into them: who signs, the date, the identifiers and archive the report gets, and
// the work once it has a DOI and a title. A blank nothing fills reads "to be confirmed".

import { identifierName, type ServiceId } from "./identifiers";
import { LICENCES, type Licence } from "./report";

export type AgreementFacts = {
  name: string;
  date: Date;
  /** The line the work's PDF carries, with its DOI once there is one: the one the upload asks for. */
  byline: string;
  /** The licence the author chose, which `[licence]` names. */
  licence: Licence;
  /** The services the report registers with, as signing fixes them (`routeOf`), which `[identifiers]` names. */
  services: ServiceId[];
  /** Its copy is archived in the signer's own Zenodo account, not Openscholar's. */
  ownArchive: boolean;
  doi?: string;
  title?: string;
  authors?: string[];
  pages?: number;
  /** The series it's published in, empty where it has none, and who publishes it, which `[series]` and `[publisher]` name. */
  series: string;
  publisher: string;
  /** Its workspace doesn't ask for the byline: the clause that holds it is left out, and those after it move up. */
  bylineOff?: boolean;
  /** What is signed for costs nothing: the section that holds `[fee]` is left out, and those after it move up. */
  feeOff?: boolean;
};

/** What `[fee]` reads as: no amount, since the price is the one the settings have when the work goes live. */
const FEE = "the publication fee shown on openscholar.ai when the Work is made live";

/**
 * The text without the numbered section that holds `[fee]`, the sections after it and their clauses numbered one
 * less. A section runs from its `## N.` heading to the next one, or to the signature line or the end of the text.
 * ponytail: a sentence that names a later section by its number ("Section 8 continues to apply") keeps the old
 * number; the text Openscholar ships names only sections before the fee's. Renumber those too if an admin's text does.
 */
function withoutFee(text: string) {
  const section = [...text.matchAll(/^## (\d+)\.[^]*?(?=^## \d+\.|^Signed for |(?![^]))/gm)].find((found) => found[0].includes("[fee]"));
  if (!section) return text;
  const at = Number(section[1]);
  const down = (n: string) => (Number(n) > at ? String(Number(n) - 1) : n);
  const rest = text.slice(section.index + section[0].length).replace(/^## (\d+)\./gm, (_, n: string) => `## ${down(n)}.`).replace(/^(\d+)\.(\d+)\./gm, (_, n: string, clause: string) => `${down(n)}.${clause}.`);
  return text.slice(0, section.index) + rest;
}

/** With no series, the work is published on behalf of its publisher, who names it where the series would. */
const withoutSeries = (text: string, none: boolean) => (none ? text.replace(" ([series])", "").replace("in the series [series], published by [publisher],", "on behalf of [publisher],") : text);

/**
 * The text without the numbered clause that holds `[byline]`, its section's later clauses numbered one less. A clause
 * runs from its number to the next clause, the next heading or the end of the text, however many lines it takes.
 */
function withoutByline(text: string) {
  const clauses = [...text.matchAll(/^(\d+)\.(\d+)\.[^]*?(?=^\d+\.\d+\.|^#|(?![^]))/gm)];
  const clause = clauses.find((found) => found[0].includes("[byline]"));
  if (!clause) return text;
  const [whole, section, at] = clause;
  const rest = text.slice(clause.index + whole.length).replace(new RegExp(`^${section}\\.(\\d+)\\.`, "gm"), (line, n: string) => (Number(n) > Number(at) ? `${section}.${Number(n) - 1}.` : line));
  return text.slice(0, clause.index) + rest;
}

const day = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** An agreement whose author chooses the licence: one that names a licence of its own offers only CC BY 4.0. */
export const choosesLicence = (text: string) => text.includes("[licence]");

/** A licence as the agreement names it: in full, with its short name and the address of its text. */
const licenceWords = (licence: Licence) =>
  typeof licence === "string" ? `the ${LICENCES[licence].title} licence (${licence}, ${LICENCES[licence].url})` : `the licence “${licence.name}” (${licence.url})`;

/** What Openscholar does with the work's identifiers and copy, as one sentence: "Openscholar will register a DOI … and …". */
function identifierWords(services: ServiceId[], ownArchive: boolean) {
  const does = [
    services.includes("crossref") && "register a DOI for the Work with Crossref",
    services.includes("docid") && "register a DOCiD for the Work with the Africa PID Alliance",
    services.includes("zenodo") && (ownArchive ? "archive a copy of the Work in the Author’s own Zenodo account" : "archive a copy of the Work on Zenodo"),
  ].filter((part): part is string => !!part);
  return does.length ? `Openscholar will ${does.slice(0, -1).join(", ")}${does.length > 1 ? " and " : ""}${does.at(-1)}.` : "";
}

/** What `[DOI or DOCiD]` reads as: the identifier the work is known by, a DOCiD only where it gets no DOI (`identifierName`). */
const identifierWord = (services: ServiceId[]) => (identifierName({ crossref: services.includes("crossref"), zenodo: services.includes("zenodo"), docid: services.includes("docid") }) === "docid" ? "DOCiD" : "DOI");

/**
 * What an agreement's text has wrong for the rules that leave parts of it out, or null. `[fee]` has to sit in a
 * numbered section (`## 7. Fee`) and `[byline]` in a numbered clause (`2.2. …`): written anywhere else, a report that
 * costs nothing, or carries no byline, would still be signed for them.
 */
export const agreementProblem = (text: string): "fee" | "byline" | null => (withoutFee(text).includes("[fee]") ? "fee" : withoutByline(text).includes("[byline]") ? "byline" : null);

export function fillAgreement(text: string, { name, date, byline, licence, services, ownArchive, doi, title, authors, pages, bylineOff, feeOff, series, publisher }: AgreementFacts) {
  const signer = name.trim() || "the person signing below";
  const work = title ? `“${title}”${authors?.length ? `, by ${authors.join(", ")}` : ""}${pages ? `, ${pages} ${pages === 1 ? "page" : "pages"}` : ""}` : "the work the Author uploads for publication after signing";
  return (
    withoutSeries(feeOff ? withoutFee(bylineOff ? withoutByline(text) : text) : bylineOff ? withoutByline(text) : text, !series)
      // Versions signed before the final text open with a note to the people drafting it, which isn't part of what's signed.
      .replace(/^Draft for discussion.*\n+/m, "")
      .replaceAll("[date]", day(date))
      .replaceAll("[series]", series)
      .replaceAll("[publisher]", publisher)
      .replaceAll("[byline]", `“${byline}”`)
      .replaceAll("[fee]", FEE)
      .replaceAll("[licence]", licenceWords(licence))
      .replaceAll("[identifiers]", identifierWords(services, ownArchive))
      .replaceAll("[DOI or DOCiD]", identifierWord(services))
      // Who signs, for the authors. Versions before that line named the signer as the Author.
      .replaceAll("[name of the person signing]", signer)
      .replaceAll("[Name of author(s) or organisation], of [address]", signer)
      .replaceAll("[Name of author(s) or organisation]", signer)
      .replaceAll("[title], by [authors], [number of pages], [date of completion]", work)
      .replaceAll("https://doi.org/[prefix]/[suffix]", doi ? `https://doi.org/${doi}` : "reserved when the Author signs")
      // The author's signature line carries who signs and when. Versions before the final text had a line for
      // Openscholar too, left open; Openscholar now accepts by publishing.
      .replace(/(Signed for the Author:)\s*_+\s*Name, date/, `$1 ${signer}, ${day(date)}`)
      .replace(/(Signed for Openscholar:)\s*_+\s*Name, role, date/, "$1 (to be confirmed)")
      // Whatever is left is Openscholar's to settle.
      .replace(/\[[^\][]*(?:\[[^\][]*\][^\][]*)*\]/g, "(to be confirmed)")
  );
}
