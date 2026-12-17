// The two reports the publish mock is walked with: both are real Openscholar Reports, with their own titles, authors,
// summaries, topics, references, links, DOIs and DOCiDs, as their pages on openscholar.ai show them (sample-data.json
// holds the long parts: the summaries and R100012's 122 references). One is about a cultural tradition, which the
// Africa PID Alliance's DOCiD is for, and cites nothing; the other isn't, and has a reference list to look up.

import { DEFAULT_LICENCE, type Author, type Metadata, type Reference } from "@/lib/reports/report";
import data from "./sample-data.json";

const person = (name: string, given: string, family: string, orcid: string): Author => ({
  name,
  given,
  family,
  orcid,
  openalexId: null,
  affiliations: [{ id: "I241749", name: "University of Cambridge", country: "GB", ror: "https://ror.org/013meh722" }],
  corresponding: false,
  roles: [],
});

const cited: Reference[] = data.R100012.cited;
/** A reference whose own words give its DOI: read with the PDF. Any other DOI was found by the lookup afterwards. */
const printed = (reference: Reference) => !!reference.doi && reference.text.toLowerCase().includes(reference.doi.toLowerCase());

const details = (m: Omit<Metadata, "type" | "language" | "licence" | "references"> & { citations: Reference[] }): Metadata => ({
  type: "report",
  language: "en",
  licence: DEFAULT_LICENCE,
  references: m.citations.flatMap((reference) => (reference.doi ? [reference.doi] : [])),
  ...m,
});

export type Sample = {
  key: string;
  file: string;
  bytes: number;
  pages: number;
  cover: string;
  doi: string;
  docid: string;
  /** Its record on Zenodo. */
  zenodo: string;
  /** What the reader found the report to be about, where that is something a DOCiD is for. */
  heritage: string | null;
  /** Its details as the reader gives them, before the lookup of its references' DOIs. */
  metadata: Metadata;
  /** The DOIs the lookup finds afterwards, by the reference's words, in the order it finds them. */
  lookup: Array<{ text: string; doi: string }>;
  /** How many of its references the lookup goes through: those whose words give no DOI. */
  looked: number;
  /** What "Write abstract" writes from its PDF. */
  written: string;
};

export const SAMPLES = {
  heritage: {
    key: "R100018",
    file: "ntanka-storytelling-pilot.pdf",
    bytes: 513_112,
    pages: 6,
    cover: "/mock/publish/R100018.jpg",
    doi: "10.53832/openscholar-reports.r100018",
    docid: "20.500.14351/96442d8791da9b1b3f6c",
    zenodo: "24685329",
    heritage: "traditional African storytelling",
    metadata: details({
      title: "Using Traditional African Story Telling to Prevent and Mitigate a Wicked Problem, Sexual and Gender Based Violence (SGBV) For Rural and Low Literacy Communities in Cameroon",
      subtitle: "The Ntanka Community Partnership Pilot Project",
      date: "2022",
      authors: [{ name: "eBASE Africa", orcid: "", openalexId: null, affiliations: [], corresponding: true, roles: [], organisation: true }],
      abstract: data.R100018.abstract,
      topics: [
        { id: "T11548", name: "Sexual Assault and Victimization Studies", score: 0.51 },
        { id: "T10380", name: "Intimate Partner and Family Violence", score: 0.4 },
      ],
      keywords: ["sexual and gender-based violence", "traditional storytelling", "community health workers", "sexual and reproductive health and rights", "culturally sensitive interventions"],
      sdgs: ["3", "5"],
      studyDesigns: ["observational-study"],
      countries: ["CM"],
      funding: [{ funder: { id: null, name: "Grand Challenges Canada", ror: "https://ror.org/02snbhr24" }, awards: [] }],
      citations: [],
      relations: [],
    }),
    lookup: [],
    looked: 0,
    written:
      "eBASE Africa tested whether traditional African storytelling, led by storytellers and community health workers, could help prevent sexual and gender-based violence and child, early and forced marriage in the Ntanka Community in the North West Region of Cameroon. Storytelling events opened community conversations about what makes people vulnerable, and health workers followed up with households to refer cases to health and legal services. 4,917 community members took part in person, and a child protection song reached 4,230 children and 200 teachers in 10 schools.",
  },
  other: {
    key: "R100012",
    file: "perspectives-on-technology-resources-and-learning.pdf",
    bytes: 370_860,
    pages: 61,
    cover: "/mock/publish/R100012.jpg",
    doi: "10.53832/openscholar-reports.r100012",
    docid: "20.500.14351/669ac3230dec09bfdd19",
    zenodo: "24678785",
    heritage: null,
    metadata: details({
      title: "Perspectives on Technology, Resources and Learning",
      subtitle: "Productive Classroom Practices, Effective Teacher Professional Development",
      date: "2016-04",
      authors: [
        { ...person("Björn Haßler", "Björn", "Haßler", "0000-0002-5277-9947"), corresponding: true },
        person("Louis Major", "Louis", "Major", "0000-0002-7658-1417"),
        person("Paul Warwick", "Paul", "Warwick", "0000-0002-0463-150X"),
        person("Steven Watson", "Steven", "Watson", "0000-0003-4818-1472"),
        person("Sara Hennessy", "Sara", "Hennessy", "0000-0002-9050-4995"),
        person("Bill Nicholl", "Bill", "Nicholl", "0000-0003-4089-7820"),
      ],
      abstract: data.R100012.abstract,
      topics: [{ id: "T13412", name: "Education and Technology Integration", score: 0.98 }],
      keywords: ["educational technology", "technology integration in classrooms", "pedagogy", "teacher professional development", "mobile learning"],
      sdgs: ["4"],
      studyDesigns: [],
      countries: ["GB", "GH", "MW", "RW", "ZM", "ZA"],
      funding: [{ funder: { id: null, name: "ARM" }, awards: [] }],
      // As the PDF's own list gives them: a DOI only where the reference prints it.
      citations: cited.map((reference) => (printed(reference) ? reference : { text: reference.text })),
      relations: [{ kind: "version", target: "http://tiny.cc/perspectives" }],
    }),
    lookup: cited.flatMap((reference) => (reference.doi && !printed(reference) ? [{ text: reference.text, doi: reference.doi }] : [])),
    looked: cited.filter((reference) => !printed(reference)).length,
    written:
      "This report offers six perspectives on how technology, pedagogy and educational resources interact in the classroom. Drawing on educational research and the authors' own experience, it argues that learning outcomes depend on how technology is used and not on the technology itself, and that teachers and their professional development are central to using it well. It closes with a toolkit for discussion between educators and technologists.",
  },
} satisfies Record<string, Sample>;

export type SampleId = keyof typeof SAMPLES;
export const SAMPLE_IDS = Object.keys(SAMPLES) as SampleId[];
