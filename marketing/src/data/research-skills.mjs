import { permissions, permissionPresets } from "../../../lib/agent-preview";

export const skills = [
  {
    icon: "sieve",
    name: "Screen papers",
    description: "Review criteria, collect votes and resolve disagreements.",
    permission: permissionPresets.Screening.join(", "),
    example: "Show me the criteria for my tutoring review. Check which papers still need votes and list disagreements separately. Show the cost before running any model.",
    verify: "Check individual votes and unresolved papers before reporting the final inclusion count.",
  },
  {
    icon: "pen",
    name: "Publish a report",
    description: "Prepare a PDF, check the byline and track registration.",
    permission: permissionPresets.Publishing.join(", "),
    extra: "Submitting for review requires separate approval. The author signs the agreement.",
    example: "Help me publish my report. Check the agreement, licence, authors and PDF. Show me any issues and the total price. Ask before signing, submitting or publishing.",
    verify: "Check review and payment separately. Confirm the public link, DOI registration and archive status.",
  },
  {
    icon: "search",
    name: "Find papers",
    description: "Turn a research question into a reproducible search.",
    permission: permissions.read,
    example: "Find controlled trials of peer tutoring in secondary schools since 2020. Show the exact search and filters before saving anything.",
    verify: "Report the source, search date and number of results.",
  },
  {
    icon: "list",
    name: "Organize a library",
    description: "Save papers and build collections.",
    permission: [permissions.read, permissions.organize].join(", "),
    example: "Find duplicates in my tutoring collection using DOIs and titles. Show me the matches before changing the collection.",
    verify: "Leave uncertain matches for review and check the collection count after any change.",
  },
  {
    icon: "table",
    name: "Extract data",
    description: "Define fields and check answers against the source.",
    permission: permissionPresets.Extraction.join(", "),
    example: "Draft fields for sample size, intervention and effect size. Estimate the cost of a three-paper pilot and wait for approval.",
    verify: "Give a source passage for each value and mark missing evidence explicitly.",
  },
  {
    icon: "merge",
    name: "Synthesize findings",
    description: "Compare results and trace claims back to papers.",
    permission: permissions.read,
    example: "Summarize the included studies by age group. Cite the papers for every finding and flag conflicting outcomes.",
    verify: "Verify each citation against its source and distinguish missing evidence from a null result.",
  },
];
