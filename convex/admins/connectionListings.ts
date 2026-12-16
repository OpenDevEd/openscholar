/**
 * What an admin's connection is told of the site administration actions that run in Node, with the arguments each
 * takes. The catalogue is read by modules that can't load a Node module (these reach nodemailer and node:crypto), so
 * it lists them from here (../lib/connectionActions.ts), and each action is defined from its own listing in its module.
 */
import { v } from "convex/values";
import { publicationSettingsValidator } from "../evidenceLibraries/publicationValidators";
import { listing } from "../lib/userActions";

export const INVITE_ADMIN = listing(
  {
    path: "admins/invitations:invite",
    description:
      "Invites someone who has no Openscholar account yet to be one of Openscholar's admins, by `email`, and emails them: they are an admin from their first sign-in with that address. An admin reviews every report, changes prices, models and publishing rules, and adds and removes admins, so be sure who the person means. Someone who already has an account is added with admins/mutations:addUser instead, and is refused here. Returns the invitation's ID, which admins/invitations:resend and admins/mutations:remove take.",
    outsideEffect: true,
  },
  { email: v.string() },
);

export const RESEND_ADMIN_INVITE = listing(
  {
    path: "admins/invitations:resend",
    description: "Sends an admin invitation's email again, by its ID (`_id` in admins/queries:listAdmins, where `joined` is false and `delivery` says whether the last one was sent or failed). Refused once the person has signed in.",
    outsideEffect: true,
  },
  { adminId: v.id("admins") },
);

export const SAVE_REPORT_ACCOUNTS = listing(
  {
    path: "reports/publicationActions:save",
    description:
      "Saves which registrars reports are registered with, and their details, for the series or with `workspace` a workspace whose Registration section is its own: `settings` is the whole of `publication` as reports/settings:admin gives it, with the changes made, and `expectedUpdatedAt` its `publicationSavedAt` as read, so a save never overwrites another admin's. " +
      "Each of zenodo, crossref and docid has a `mode`: off, sandbox (the registrar's test system, where nothing real is registered) or custom (its real account). The accounts are checked with the registrars before anything is saved, and a refusal says what they answered. " +
      "A token, login or password is never given here: the ones already saved are used, and an account that has none yet is connected by the person at /settings/admin/publishing. Reports already signed keep the accounts they were signed under.",
    outsideEffect: true,
  },
  { /** The workspace whose own accounts these are; without, the series'. */ workspace: v.optional(v.id("workspaces")), settings: publicationSettingsValidator, expectedUpdatedAt: v.union(v.null(), v.number()) },
);
