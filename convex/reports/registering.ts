// Asking for a report to be registered (plans/publish-reports). Apart from ./registration.ts so the mutations that
// change what the registrars hold (activating, a correction, withdrawing, reinstating) can call it without loading
// one another.
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../lib/functions";
import { providersOf } from "../../lib/reports/report";

/**
 * Sends a report to its registrars as it now stands, once the lookup of its references' DOIs is over: each of them takes it again. Every asking has its own number,
 * which the registering action carries from start to finish, so an answer about the record as it stood before is
 * never taken for the record as it stands now.
 */
export async function register(ctx: MutationCtx, report: Pick<Doc<"reports">, "_id" | "registration" | "registrationRev" | "registrations">) {
  const registers = providersOf(report.registration);
  const rev = (report.registrationRev ?? 0) + 1;
  await ctx.db.patch("reports", report._id, {
    deposit: registers.includes("crossref") ? "queued" : "none",
    archive: registers.includes("zenodo") ? "queued" : "none",
    // Its DOCiD takes the report again too: what it holds, whether it's retired. Its Handle and record stay.
    ...(registers.includes("docid") && { registrations: { ...report.registrations, docid: { ...report.registrations?.docid, state: "queued" as const } } }),
    registrationRev: rev,
    registrationError: undefined,
    registrationTries: undefined,
    zenodoVerification: undefined,
    depositSent: undefined,
  });
  // A lookup of its references' DOIs still going on is waited for, so the registrars get the DOIs it finds: it sends the
  // report again when it ends, and this asking is the one at its deadline, should it stop without a word (./referenceLookup.ts).
  const details = await ctx.db.query("reportDetails").withIndex("by_reportId", (q) => q.eq("reportId", report._id)).unique();
  const wait = details?.lookup ? details.lookup.until - Date.now() : 0;
  if (wait > 0) await ctx.db.patch("reportDetails", details!._id, { lookup: { ...details!.lookup!, held: true } });
  await ctx.scheduler.runAfter(Math.max(0, wait), internal.reports.registrar.register, { reportId: report._id, rev });
  // Whatever changed what the registrars hold changed what a saved copy shows: its copies follow (./saved.ts).
  await ctx.scheduler.runAfter(0, internal.reports.saved.follow, { reportId: report._id });
}
