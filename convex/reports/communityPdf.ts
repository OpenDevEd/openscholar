// A community's copy of a report whose licence doesn't let anyone share it (#1467): Openscholar's readers may read its
// PDF, but a community gets it only once someone who may change the report agrees, told the licence, when they add
// the report there. Anyone else adds the report without its PDF (paper.ts `forCommunity`).
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalQuery, query, type MutationCtx, type QueryCtx } from "../_generated/server";
import { internalMutation, mutation } from "../lib/functions";
import { createError } from "../lib/errors";
import { getCurrentUser, refuseApps, requireActiveUser } from "../lib/auth";
import { forConnections } from "../lib/userActions";
import { actorIn } from "../workspaces/actor";
import { mayChange } from "./flow";
import { PDF_COMMUNITIES_MAX, communityPdfQuestionValidator } from "./validators";
import { fileAccessOf, licenceName, licenceOf, licenceUrl } from "../../lib/reports/report";

/**
 * The live report a DOI names that the person may change, while only Openscholar's readers may have its PDF: null
 * otherwise. A connection names the workspace it works in, and a report kept anywhere else isn't found.
 */
async function asked(ctx: QueryCtx, user: Doc<"users"> | null, doi: string, within?: Id<"workspaces">) {
  // A DOI is stored as it was reserved, in lower case.
  const report = user && (await ctx.db.query("reports").withIndex("by_doi", (q) => q.eq("doi", doi.trim().toLowerCase())).first());
  if (!user || !report || report.status !== "live" || fileAccessOf(licenceOf(report), report.fileAccess).mode !== "readers") return null;
  if (within && report.workspaceId !== within) return null;
  const actor = await actorIn(ctx, user, report.workspaceId);
  return actor && mayChange(actor, report) ? report : null;
}

function questionOf(report: Doc<"reports"> | null) {
  if (!report) return null;
  const licence = licenceOf(report);
  return { key: report.key, licence: licenceName(licence), licenceUrl: licenceUrl(licence), agreed: report.pdfCommunities ?? [] };
}

async function decide(ctx: MutationCtx, report: Doc<"reports"> | null, libraryId: Id<"evidenceLibraries">, give: boolean) {
  if (!report) throw createError("FORBIDDEN", "Only someone who can change this report decides whether a community gets its PDF.");
  const others = (report.pdfCommunities ?? []).filter((id) => id !== libraryId);
  if (give && others.length >= PDF_COMMUNITIES_MAX) throw createError("VALIDATION_ERROR", `A report's PDF goes to at most ${PDF_COMMUNITIES_MAX} communities. Write to us to raise it.`);
  await ctx.db.patch("reports", report._id, { pdfCommunities: give ? [...others, libraryId] : others, updatedAt: Math.max(Date.now(), report.updatedAt + 1) });
  return null;
}

/**
 * What to ask the person adding a paper to a community: its licence, when it is a report of theirs whose PDF only
 * Openscholar's readers may have, and whether each community was already given it. Null when nothing is asked.
 */
export const question = query({
  args: { doi: v.string() },
  returns: communityPdfQuestionValidator,
  handler: async (ctx, { doi }) => {
    await refuseApps(ctx);
    return questionOf(await asked(ctx, await getCurrentUser(ctx), doi));
  },
});
export const questionForAccess = forConnections(
  {
    path: "reports/communityPdf:question",
    description:
      "Says whether a community needs a yes before it gets a report's PDF. A live report whose licence doesn't let anyone share it, with its PDF open to Openscholar's readers only (reports/flow:setFileAccess), is added to a community without its PDF until someone who may change the report agrees for that community. " +
      "Takes the report's DOI and answers its key, its licence and `agreed`, the communities already given the PDF. Null when nothing is asked: the DOI names no live report in this workspace that the person may change, or its PDF isn't for readers only.",
  },
  internalQuery({
    args: { userId: v.id("users"), workspaceId: v.id("workspaces"), doi: v.string() },
    returns: communityPdfQuestionValidator,
    handler: async (ctx, { userId, workspaceId, doi }) => questionOf(await asked(ctx, await requireActiveUser(ctx, userId), doi, workspaceId)),
  }),
);

/** The person's answer for one community: `give` lets it have the PDF; no takes back a yes given before. */
export const answer = mutation({
  args: { doi: v.string(), libraryId: v.id("evidenceLibraries"), give: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { doi, libraryId, give }) => {
    await refuseApps(ctx);
    return decide(ctx, await asked(ctx, await getCurrentUser(ctx), doi), libraryId, give);
  },
});
export const answerForAccess = forConnections(
  {
    path: "reports/communityPdf:answer",
    description:
      "Lets one community have the PDF of a report that only Openscholar's readers may otherwise get, or takes that back: `give` true or false, `libraryId` the community, `doi` the report's. Only for a report reports/communityPdf:question answers for. " +
      "The community's copy gets or loses the PDF the next time the report is sent to it: adding the report there after a yes sends it with the PDF.",
    outsideEffect: true,
  },
  internalMutation({
    args: { userId: v.id("users"), workspaceId: v.id("workspaces"), doi: v.string(), libraryId: v.id("evidenceLibraries"), give: v.boolean() },
    returns: v.null(),
    handler: async (ctx, { userId, workspaceId, doi, libraryId, give }) => decide(ctx, await asked(ctx, await requireActiveUser(ctx, userId), doi, workspaceId), libraryId, give),
  }),
);
