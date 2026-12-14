// The emails Openscholar Reports sends (plans/publish-reports). The team's inbox hears of what needs a person and of
// what went live; an author hears what a reviewer decided and when their report or their changes are live, and whoever
// uploaded a PDF hears its details are ready when they left before its reading finished. They are laid out as the
// contact form's are (lib/contact.ts) and sent by convex/reports/mailer.ts.
import { CONTACT_EMAIL } from "../billing/contact";
import { labelledEmail } from "../contact";
import type { CheckResult } from "./report";
import { PUBLISHER, namedOf, type Series } from "./settings";

/**
 * The name an email about a report comes from: its series, or its publisher where the series has no name, "via
 * Openscholar", whose address sends it. A name that says Openscholar already, as Openscholar Reports does, stands alone.
 */
export const senderOf = (series: Pick<Series, "name" | "publisher">) => (namedOf(series).includes(PUBLISHER) ? namedOf(series) : `${namedOf(series)} via ${PUBLISHER}`);

/** What an email says of its report, as the report stood when the email was written. */
export type MailFacts = {
  /** The name it comes from (`senderOf`). */
  sender: string;
  key: string;
  doi: string;
  /** The identifier its byline prints, when it isn't its DOI: its DOCiD's address. */
  printed?: string;
  title: string;
  /** It has gone live, so its DOI leads somewhere. */
  activated: boolean;
  live: boolean;
  signer: string;
  /** The account that started it: an author with no address can't be written to. */
  authorEmail: string | null;
  pdfName?: string;
  /** Its PDF's details couldn't be read, so its author fills them in. */
  unread?: boolean;
  results: CheckResult[];
  /** What the author wrote when asking for a person. */
  request?: string;
  /** A reviewer's note with their last decision. */
  note?: string;
  /** Changes to a live report that haven't gone live. */
  correction?: { changed: string[]; results: CheckResult[]; request?: string; declinedNote?: string };
  deposit: string;
  archive: string;
  /** Where its DOCiD stands, when it gets one. */
  docid?: string;
  /** What changed, for the email that says a reviewer edited the details or that the author's changes are live. */
  edited?: string;
  /** Where the report's workspace's pages are: `/o/<slug>` for an organisation's, empty for a person's own. */
  prefix: string;
  /** For the organisation's admins: their addresses and its name. */
  admins?: { emails: string[]; organization: string };
};

type Row = readonly [string, string];
type Event = { to: "team" | "author" | "admins"; label: string; heading: string; rows: (report: MailFacts, origin: string) => Row[] };

/**
 * Each check that didn't pass, with how far it fell short and why, or `none` when every check passed. `told` says
 * the author read what to do about it: only one left with a failed check does. A report or changes that went
 * straight to a reviewer showed its author no such advice, so the email doesn't say they were told.
 */
const failedIn = (results: CheckResult[] | undefined, none: string, told: boolean) =>
  (results ?? [])
    .filter((r) => !r.pass)
    // A decision model gives a score and no reason: what the author was told to do about it says what the check wanted.
    .map((r) => `${r.name}: ${[r.confidence === undefined || r.threshold === undefined ? "" : `${Math.round(r.confidence * 100)}% sure of yes, needs ${Math.round(r.threshold * 100)}%.`, r.reasoning ?? r.detail ?? "", told && r.fix ? `The author was told: ${r.fix}` : ""].filter(Boolean).join(" ") || "failed"}`)
    .join("\n") || none;
// Every link opens the thing its email is about: the report's dialog for a reviewer, and for its author the report
// on Publish where its next step is, or its own page once it's live.
const reviewLink = (r: MailFacts, origin: string): Row => ["Open it", `${origin}/settings/admin/publishing?report=${r.key}`];
// Under the report's workspace, so an organisation's report opens there, not one step away in the person's own.
const publishLink = (label: string, r: MailFacts, origin: string): Row => [label, `${origin}${r.prefix}/publish?report=${r.key}`];
/** Who makes the report's DOI live: in an organisation one of its admins, not necessarily the author being written to. */
const activating = (r: MailFacts) => (r.admins ? `An admin of ${r.admins.organization} activates it to make its DOI live` : "Activate it to make its DOI live");
const pageLink = (r: MailFacts, origin: string): Row => ["Its page", `${origin}/papers/${r.key}`];
const noteOf = (note: string | undefined): Row[] => (note ? [["The reviewer's note", note]] : []);
/** Replies to an author's email reach the team's inbox. */
const QUESTIONS: Row = ["Questions", "Reply to this email."];
/** What a payment for a report that then couldn't go live says: where what it bought is now, and why. */
const keptRows = (r: MailFacts, origin: string): Row[] => [
  ["Why", "The report couldn't go live when its payment went through, for example because it had changed, been declined, or whoever paid no longer had access."],
  ["What you paid", `It stays in ${r.admins ? `${r.admins.organization}'s` : "your"} publication balance. The next report activated is paid from it, and nothing more is charged.`],
  publishLink("The report", r, origin),
  QUESTIONS,
];
const changesRows = (told: boolean) => (r: MailFacts, origin: string): Row[] => [
  ["What changed", r.correction?.changed.join(", ") || "Nothing"],
  ["Checks that didn't pass", failedIn(r.correction?.results, "None. Human review is on, so changes wait for a reviewer.", told)],
  ...(r.correction?.request !== undefined ? ([["What the author says", r.correction.request || "No comment"]] as Row[]) : []),
  reviewLink(r, origin),
];

/** What each email is about: who gets it, its name on the report's record, its heading, and what it says. */
const EVENTS = {
  // To the team's inbox.
  "review-requested": {
    to: "team",
    label: "Review requested",
    heading: "An author asked for a human review",
    rows: (r, origin) => [["Checks that failed", failedIn(r.results, "None", true)], ["What the author says", r.request || "No comment"], reviewLink(r, origin)],
  },
  "waiting-for-review": {
    to: "team",
    label: "Waiting for review",
    heading: "A report is waiting for review",
    rows: (r, origin) => [["Checks that didn't pass", failedIn(r.results, "None. Human review is on, so every report waits for a reviewer.", false)], reviewLink(r, origin)],
  },
  "changes-waiting": { to: "team", label: "Changes waiting for review", heading: "Changes to a live report are waiting for review", rows: changesRows(false) },
  "changes-review-requested": { to: "team", label: "Review of changes requested", heading: "An author asked for a review of changes to a live report", rows: changesRows(true) },
  live: { to: "team", label: "Went live", heading: "A report went live", rows: (r, origin) => [pageLink(r, origin), reviewLink(r, origin)] },
  "check-unfinished": {
    to: "team",
    label: "A check couldn't finish",
    heading: "A check couldn't finish",
    rows: (r, origin) => [
      ["Checks", [...r.results, ...(r.correction?.results ?? [])].filter((c) => c.errored).map((c) => c.name).join("\n")],
      ["What happens now", "Another check stopped it, so nothing is waiting for review. The author can run the checks again."],
      reviewLink(r, origin),
    ],
  },
  "pdf-unopened": {
    to: "team",
    label: "PDF couldn't be opened",
    heading: "A PDF couldn't be opened",
    rows: (r, origin) => [["PDF", r.pdfName ?? "Unknown"], ["What happened", "The file couldn't be opened as a PDF. The author was asked to save it again as a PDF and upload that."], reviewLink(r, origin)],
  },
  "pdf-unread": {
    to: "team",
    label: "Details couldn't be read",
    heading: "A PDF's details couldn't be read",
    rows: (r, origin) => [["PDF", r.pdfName ?? "Unknown"], ["What happened", "Openscholar couldn't read the details from the PDF. The author is filling them in."], reviewLink(r, origin)],
  },
  "zenodo-unverified": {
    to: "team",
    label: "Zenodo verification incomplete",
    heading: "Zenodo published the record, but verification is still incomplete",
    rows: (r, origin) => [["What happened", "Openscholar couldn't confirm the published details after several checks. Retry verification from the report."], reviewLink(r, origin)],
  },
  "registration-refused": {
    to: "team",
    label: "Registration refused",
    heading: "A registration was refused",
    rows: (r, origin) => [["Refused by", [r.deposit === "failed" ? "Crossref" : "", r.archive === "failed" ? "Zenodo" : "", r.docid === "failed" ? "DOCiD" : ""].filter(Boolean).join(" and ")], reviewLink(r, origin)],
  },
  // To the admins of the organisation the report is in, who activate it (#1261).
  "waiting-for-admin": {
    to: "admins",
    label: "Waiting for an admin",
    heading: "A report is waiting for you to activate",
    rows: (r, origin) => [
      ["Started by", `${r.signer}${r.authorEmail ? ` <${r.authorEmail}>` : ""}`],
      // One a reviewer approved over a check that didn't pass is said as that: its checks still read as they did.
      ["What happens next", `${r.results.every((result) => result.pass) ? "It passed its checks." : "A reviewer approved it."} An admin of ${r.admins?.organization ?? "the organisation"} activates it to make its DOI live.`],
      publishLink("Activate it", r, origin),
    ],
  },
  "kept-admins": { to: "admins", label: "Payment kept", heading: "What you paid for a report is kept for the next one", rows: keptRows },
  // To the report's author, or to whoever uploaded its PDF.
  "details-ready": {
    to: "author",
    label: "Details ready",
    heading: "Your report's details are ready to check",
    rows: (r, origin) => [
      ["What happens next", r.unread ? "Openscholar couldn't read the details from your PDF. Fill them in, then go on with publishing." : "Openscholar read the details from your PDF. Check them and correct anything it got wrong, then go on with publishing."],
      publishLink("Check the details", r, origin),
    ],
  },
  kept: { to: "author", label: "Payment kept", heading: "What you paid for a report is kept for your next one", rows: keptRows },
  approved: { to: "author", label: "Approved", heading: "A reviewer approved your report", rows: (r, origin) => [publishLink(activating(r), r, origin)] },
  released: {
    to: "author",
    label: "Ready to activate",
    heading: "Your report can be activated now",
    rows: (r, origin) => [["What changed", "Reports no longer wait for a reviewer, and yours passed its checks."], publishLink(activating(r), r, origin)],
  },
  declined: { to: "author", label: "Declined", heading: "A reviewer declined your report", rows: (r, origin) => [...noteOf(r.note), publishLink("Your report and what its checks said", r, origin), QUESTIONS] },
  withdrawn: {
    to: "author",
    label: "Withdrawn",
    heading: "A reviewer withdrew your report",
    rows: (r, origin) => [...noteOf(r.note), ["What happens now", "Its page says it was withdrawn. Its DOI keeps leading there."], pageLink(r, origin), QUESTIONS],
  },
  reinstated: { to: "author", label: "Reinstated", heading: "Your report is live again", rows: (r, origin) => [pageLink(r, origin)] },
  "live-author": {
    to: "author",
    label: "Live",
    heading: "Your report is live",
    // A report registered with DOCiD alone has no DOI: the Report row every email carries already gives its DOCiD.
    rows: (r, origin) => [pageLink(r, origin), ...(r.doi ? ([["Its DOI", `https://doi.org/${r.doi}\nIt starts working once it's registered, which can take a few minutes.`]] as Row[]) : [])],
  },
  "changes-live": { to: "author", label: "Changes live", heading: "Your changes are live", rows: (r, origin) => [...(r.edited ? ([["What changed", r.edited]] as Row[]) : []), pageLink(r, origin)] },
  "details-edited": {
    to: "author",
    label: "Details edited",
    heading: "A reviewer edited your report's details",
    rows: (r, origin) => [["What changed", r.edited || "Its details"], r.live ? pageLink(r, origin) : publishLink("Your report", r, origin), QUESTIONS],
  },
  "changes-declined": {
    to: "author",
    label: "Changes declined",
    heading: "A reviewer declined your changes",
    rows: (r, origin) => [...noteOf(r.correction?.declinedNote), ["What happens now", "Your report stays live as it was. Change the details and send them again, or discard the changes."], publishLink("Your changes", r, origin), QUESTIONS],
  },
} as const satisfies Record<string, Event>;

export type MailEvent = keyof typeof EVENTS;
export const MAIL_EVENTS = Object.keys(EVENTS) as [MailEvent, ...MailEvent[]];
/** Who an email is for and what it is called on the report's record. */
export const mailAbout = (event: MailEvent): Pick<Event, "to" | "label"> => EVENTS[event];

/**
 * One email about a report: to the team's inbox with replies going to the author, or to the author or the
 * organisation's admins with replies going to the team. Null when there's nobody with an address to write to. `origin` is the site's address: a link in an email is never
 * relative.
 */
export function reportEmail(event: MailEvent, report: MailFacts, origin: string) {
  const { to, label, heading, rows }: Event = EVENTS[event];
  const author = report.authorEmail ?? "";
  if (to === "author" && !author) return null;
  if (to === "admins" && !report.admins?.emails.length) return null;
  const site = origin.replace(/\/+$/, "");
  return {
    audience: to,
    label,
    /** Each address is written to on its own: admins don't see each other's. */
    to: to === "team" ? [CONTACT_EMAIL] : to === "admins" ? report.admins!.emails : [author],
    // No reply address is better than a wrong one: the team's email about an author without an address replies to the team.
    replyTo: to === "team" ? author || CONTACT_EMAIL : CONTACT_EMAIL,
    // The team tells one report's emails apart by its key; an author reads what happened, and to which report.
    subject: to === "team" ? `${label}: ${report.title} (${report.key})` : `${heading}: ${report.title}`,
    ...labelledEmail(heading, [
      // A DOI leads somewhere only once its report has gone live: until then it's given as text, not as a link.
      ["Report", `${report.title}\n${report.key}, ${report.printed ? report.printed : report.activated ? `https://doi.org/${report.doi}` : `DOI ${report.doi}, reserved`}`],
      ...(to === "team" ? ([["Author", `${report.signer}${author ? ` <${author}>` : ""}`]] as Row[]) : []),
      ...rows(report, site),
    ]),
  };
}
