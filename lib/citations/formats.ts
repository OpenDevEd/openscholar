export const APA = { id: "apa", label: "APA 7", style: "apa" } as const;
export const CITATION_FORMATS = [
	APA,
	{ id: "harvard", label: "Harvard (Cite Them Right)", style: "harvard-cite-them-right" },
	{ id: "chicago", label: "Chicago 18 (author–date)", style: "chicago-author-date" },
	{ id: "mla", label: "MLA 9", style: "modern-language-association" },
	{ id: "vancouver", label: "Vancouver (NLM)", style: "nlm-citation-sequence" },
	{ id: "bibtex", label: "BibTeX", style: null },
] as const;

export type CitationStyle =
  | ((typeof CITATION_FORMATS)[number] & { asset?: undefined })
  | { id: string; label: string; asset: string };

export function commonStyle(id: string) {
  return CITATION_FORMATS.find((style) => style.id === id);
}

export type FormattedCitation = { text: string; html: string | null };

type CitationName = { literal: string } | { family: string; given?: string };
type CitationDate = { "date-parts": number[][] } | { literal: string };
export type CitationData = {
	id: string;
	type: string;
	title: string;
	"citation-key": string;
	[field: string]: string | number | CitationName[] | CitationDate | undefined;
};

/** The files reference managers import: RIS for EndNote, Mendeley and Zotero, BibTeX for LaTeX. */
export const CITATION_FILES = {
	ris: { extension: "ris", type: "application/x-research-info-systems", format: "ris" },
	bibtex: { extension: "bib", type: "application/x-bibtex", format: "bibtex" },
} as const;

export type CitationFile = keyof typeof CITATION_FILES;

/**
 * A record as BibTeX and RIS are written from it. A report's number in its series is CSL's `collection-number`, which the
 * formatted styles print after the series ("Openscholar Reports R100022"); BibTeX's `number` comes only from CSL's
 * `number`, so it goes in as that too. Copied BibTeX and both files go through here.
 */
export function forFiles(data: CitationData): CitationData {
	// Only an Openscholar Report (R…): another paper's series number is not its BibTeX number.
	const number = /^R\d+$/.test(data.id) ? data["collection-number"] : undefined;
	return number && !data.number ? { ...data, number } : data;
}
