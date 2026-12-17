// What can go another way at each step of the publish mock, picked in its bar and held in the page's address: a day's
// limit used up, a PDF that won't open, a check that fails, a card that is declined, a registrar that refuses. Each is a
// state the flow has today; here it is asked for, where the flow meets it by accident.

import { parseAsStringLiteral } from "nuqs";

export const SITUATIONS = {
  /** Whether a new report can start. */
  start: {
    label: "New reports",
    options: { open: "Open", closed: "Closed for now", limit: "Today's limit is used", waiting: "Some wait elsewhere" },
  },
  /** What happens to the PDF sent. */
  pdf: {
    label: "The PDF",
    options: { fine: "Reads fine", notPdf: "Isn't a PDF", empty: "Is empty", tooBig: "Is too big", offline: "No connection", unopened: "Won't open", textless: "Is a scan", stuck: "Reading gets stuck" },
  },
  /** What the checks say. */
  checks: {
    label: "The checks",
    options: { pass: "All pass", flagged: "One is flagged", failed: "One fails", errored: "One can't finish" },
  },
  /** Who pays, and how it goes. */
  pay: {
    label: "Paying",
    options: { card: "A saved card", nocard: "No saved card", declined: "The card is declined", member: "An admin has to pay" },
  },
  /** How its registrars answer once it is live. */
  registers: {
    label: "Registering",
    options: { fine: "Goes through", refused: "Crossref refuses it" },
  },
} as const;

export type SituationId = keyof typeof SITUATIONS;
export type Situations = { [K in SituationId]: keyof (typeof SITUATIONS)[K]["options"] };

const keys = <T extends object>(of: T) => Object.keys(of) as Array<keyof T & string>;

export const SITUATION = {
  start: parseAsStringLiteral(keys(SITUATIONS.start.options)).withDefault("open"),
  pdf: parseAsStringLiteral(keys(SITUATIONS.pdf.options)).withDefault("fine"),
  checks: parseAsStringLiteral(keys(SITUATIONS.checks.options)).withDefault("pass"),
  pay: parseAsStringLiteral(keys(SITUATIONS.pay.options)).withDefault("card"),
  registers: parseAsStringLiteral(keys(SITUATIONS.registers.options)).withDefault("fine"),
};

/** The promotion codes the mock knows, for the code's field on the checks: any other is one it doesn't know. */
export const CODES = { HALF: 0.5, FREE: 1 } as const;
/** A code that has been used up. */
export const USED_CODE = "USED";
