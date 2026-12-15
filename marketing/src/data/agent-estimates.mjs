// The docs and the setup instructions describe the same read-only queries.
// Results are illustrative. Only an authenticated query can price the user's inputs.
export const estimates = [
  {
    title: "Extraction estimate",
    fn: "extraction.queries.costs.estimateJob",
    args: `{
    workspaceId, papers: 3,
    questions: ["number", "string", "number"], usePdfs: false
  }`,
    description: "Get the maximum credits for an extraction. Supply the paper count, one type per question (number, string, boolean or array) and whether to read PDFs. This example uses three abstracts.",
    output: "{ maxCredits: result }",
    result: { maxCredits: 9 },
  },
  {
    title: "Screening estimate",
    fn: "ai.estimates.mine",
    description: "Get the credit estimate for one screening call on one abstract. A full screening depends on the reviewer models, their workloads and PDF lengths. This figure alone cannot price the whole job.",
    output: "{ creditsPerCall: result.screening.paper }",
    result: { creditsPerCall: 1 },
  },
  {
    title: "Publication prices",
    fn: "reports.settings.forAuthors",
    description: "Read base prices in US dollars by licence tier. Check result.identifiers.services for additional fees. The base price alone is not a final quote.",
    output: "{ basePricesUSD: result.prices }",
    result: { basePricesUSD: { standard: 10, other: 30, closed: 100 } },
  },
];
