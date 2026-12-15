// The docs and the setup instructions describe the same read-only queries.
// Results are illustrative. Only an authenticated query can price the user's inputs.
export const estimates = [
  {
    title: "Extraction estimate",
    fn: "extraction/queries/costs:estimateJob",
    args: `{
    papers: 3,
    questions: ["number", "string", "number"], usePdfs: false
  }`,
    description: "Get the maximum credits for an extraction. Supply the paper count, one type per question (number, string, boolean or array) and whether to read PDFs. This example uses three abstracts.",
    output: "{ maxCredits: result }",
    result: { maxCredits: 9 },
  },
  {
    title: "Screening estimate",
    fn: "screening/screenings:estimate",
    description: "Estimate one reviewer reading three abstracts and a ten-page PDF. Set OPENSCHOLAR_MODEL to a model from the screening models example.",
    args: '{ models: [{ model: process.env.OPENSCHOLAR_MODEL }], abstracts: 3, pdfPages: [10] }',
    result: { papers: 4, maxCredits: 13 },
  },
  {
    title: "Publication prices",
    fn: "reports/settings:forAuthors",
    description: "Read base prices in US dollars by licence tier. Check result.identifiers.services for additional fees. The base price alone is not a final quote.",
    output: "{ basePricesUSD: result.prices }",
    result: { basePricesUSD: { standard: 10, other: 30, closed: 100 } },
  },
];
