import { permissions, permissionPresets } from "../../../lib/agent-access";

/**
 * The one guide an agent installs. It only says when to use Openscholar and where to start:
 * what an agent can do, and what each action means, the connection tells it from the server
 * (lib/agent-brief.ts, convex/access/catalogue.ts), so nothing on disk goes stale.
 */
export const skill = {
  slug: "openscholar",
  name: "Openscholar",
  description: "Work in the person's Openscholar account: find and read papers, keep a library, screen papers, extract data, publish reports, and manage teams and communities. Use for any request that names Openscholar or needs their saved research.",
};

/**
 * Tasks people give an agent, as the docs show them: a prompt to try and what to check in the
 * answer. Each slug was a guide of its own once, which older installations still ask for.
 */
export const skills = [
  {
    slug: "openscholar-estimate",
    icon: "layers",
    name: "Estimate costs",
    description: "Compare credit estimates without starting a job.",
    permission: permissionPresets["Read only"].join(", "),
    example: "For three papers, estimate the credits to extract sample size, intervention and effect size. Compare abstracts with full PDFs. Only show me the estimates.",
    verify: "Check the workspace, paper count, field types and whether PDFs are included. No credits are needed to look up an estimate.",
  },
  {
    slug: "openscholar-screen",
    icon: "sieve",
    name: "Screen papers",
    extra: "Saving results to a collection also needs permission to organize the library.",
    description: "Review criteria, collect votes and resolve disagreements.",
    permission: permissionPresets.Screening.join(", "),
    example: "Show me the criteria for my tutoring review. Check which papers still need votes and list disagreements separately. Show the cost before running any model.",
    verify: "Check individual votes and unresolved papers before reporting the final inclusion count.",
  },
  {
    slug: "openscholar-publish",
    icon: "pen",
    name: "Publish a report",
    description: "Prepare a PDF, check the byline and track registration.",
    permission: permissionPresets.Publishing.join(", "),
    extra: "Charging a saved card requires separate card permission.",
    example: "Help me publish my report. Check the agreement, licence, authors and PDF. Look up the base price for my licence and list any additional fees.",
    verify: "Check review and payment separately. Confirm the public link, DOI registration and archive status.",
  },
  {
    slug: "openscholar-search",
    icon: "search",
    name: "Find papers",
    description: "Turn a research question into a reproducible search.",
    permission: permissions.read,
    example: "Find controlled trials of peer tutoring in secondary schools since 2020. Show the exact search and filters before saving anything.",
    verify: "Report the source, search date and number of results.",
  },
  {
    slug: "openscholar-library",
    icon: "list",
    name: "Organize a library",
    description: "Save papers and build collections.",
    permission: [permissions.read, permissions.organize].join(", "),
    example: "Find duplicates in my tutoring collection using DOIs and titles. Show me the matches before changing the collection.",
    verify: "Leave uncertain matches for review and check the collection count after any change.",
  },
  {
    slug: "openscholar-extract",
    icon: "table",
    name: "Extract data",
    description: "Define fields and check answers against the source.",
    permission: permissionPresets.Extraction.join(", "),
    example: "Extract sample size, intervention and effect size from these three papers. Include the supporting passages in the table.",
    verify: "Give a source passage for each value and mark missing evidence explicitly.",
  },
  {
    slug: "openscholar-synthesize",
    icon: "merge",
    name: "Synthesize findings",
    description: "Compare results and trace claims back to papers.",
    permission: permissions.read,
    example: "Summarize the included studies by age group. Cite the papers for every finding and flag conflicting outcomes.",
    verify: "Verify each citation against its source and distinguish missing evidence from a null result.",
  },
];
