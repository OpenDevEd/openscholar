// The two reports the publish mock is walked with: both are real Openscholar Reports, with their own titles, authors,
// summaries, DOIs and DOCiDs. One is about a cultural tradition, which the Africa PID Alliance's DOCiD is for; the
// other isn't.

import { DEFAULT_LICENCE, type Author, type Metadata } from "@/lib/reports/report";

const person = (name: string, given: string, family: string, orcid: string): Author => ({
  name,
  given,
  family,
  orcid,
  openalexId: null,
  affiliations: [{ id: null, name: "University of Cambridge", country: "GB", ror: "https://ror.org/013meh722" }],
  corresponding: false,
  roles: [],
});

const details = (m: Pick<Metadata, "title" | "subtitle" | "date" | "authors" | "abstract" | "keywords" | "sdgs" | "countries" | "funding">): Metadata => ({
  type: "report",
  language: "en",
  licence: DEFAULT_LICENCE,
  topics: [],
  studyDesigns: [],
  references: [],
  relations: [],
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
  metadata: Metadata;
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
      abstract:
        "Effective Basic Services (eBASE) Africa tested the acceptability and feasibility of African traditional storytelling approaches, by storytellers and community health workers (CHWs) trained in storytelling, to prevent sexual and gender-based violence (SGBV) and child, early, and forced marriage (CEFM) and mitigate their impact on underserved populations in the Ntanka Community in the North West Region of Cameroon. Community conversations during storytelling events enabled identification of determinants of SGBV vulnerability and offer an opportunity to explore solutions. This traditional storytelling approach offered a culturally appropriate and cost-effective solution for SGBV prevention and sexual and reproductive health and rights (SRHR) promotion.",
      keywords: ["storytelling", "gender-based violence", "community health workers"],
      sdgs: ["3", "5"],
      countries: ["CM"],
      funding: [{ funder: { id: null, name: "Grand Challenges Canada", ror: "https://ror.org/02snbhr24" }, awards: [] }],
    }),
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
      subtitle: "",
      date: "2016-04",
      authors: [
        { ...person("Björn Haßler", "Björn", "Haßler", "0000-0002-5277-9947"), corresponding: true },
        person("Louis Major", "Louis", "Major", "0000-0002-7658-1417"),
        person("Paul Warwick", "Paul", "Warwick", "0000-0002-0463-150X"),
        person("Steven Watson", "Steven", "Watson", "0000-0003-4818-1472"),
        person("Sara Hennessy", "Sara", "Hennessy", "0000-0002-9050-4995"),
        person("Bill Nicholl", "Bill", "Nicholl", "0000-0003-4089-7820"),
      ],
      abstract:
        "An effective, high-quality education system is of central societal importance. Educational institutions are embedded in society, and educational practice is shaped by various factors, including norms and values, government policy, the overall availability of resources (including content and technology), as well as research evidence for effective teaching and learning. In this report, we offer six wider perspectives on the interaction between technology, pedagogy, and educational resources.",
      keywords: ["educational technology", "pedagogy", "teacher professional development"],
      sdgs: ["4"],
      countries: [],
      funding: [{ funder: { id: null, name: "ARM" }, awards: [] }],
    }),
  },
} as const satisfies Record<string, Sample>;

export type SampleId = keyof typeof SAMPLES;
export const SAMPLE_IDS = Object.keys(SAMPLES) as SampleId[];
