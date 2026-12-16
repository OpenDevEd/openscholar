/**
 * What a connection is told of the community actions that run in Node, with the arguments each takes. The catalogue
 * is read by modules that can't load a Node module (these reach nodemailer, node:https and node:crypto), so it
 * lists them from here (../lib/connectionActions.ts), and each action is defined from its own listing in its module.
 */
import { v } from "convex/values";
import { listing } from "../lib/userActions";

export const MOVE_ADDRESS = listing(
  {
    path: "evidenceLibraries/addressActions:moveLibraryAddress",
    description:
      "Moves a running Evidence Community to the next free address Openscholar can give its name, for an owner: the way out when evidenceLibraries/updates:getAddressNotice says another site answers on the address it has (`addressState` not-ours) or nothing does (unreachable), and refused while its address answers as its own. The address it leaves stops answering, with nothing sending visitors on, so a working one is never moved to suit a new name: a domain of the person's own gives a community another address (evidenceLibraries/domainActions:addDomain). " +
      "The site is deployed again at the new address, and the records take it only once it answers there, so a move that fails leaves the community where it is. Addresses of its own (custom domains) stay as they are: when its main domain is the one that stopped answering, evidenceLibraries/versions:setDomainPrimary with `primary` false sends it back to Openscholar's address instead. " +
      "Returns `movedFrom` and `movedTo`, or unavailable with why: check-failed (the addresses couldn't be checked just now) or no-address (none is free). It runs on, and evidenceLibraries/assistant:draft shows how it stands.",
    outsideEffect: true,
  },
  { libraryId: v.id("evidenceLibraries") },
);

export const ADD_DOMAIN = listing(
  {
    path: "evidenceLibraries/domainActions:addDomain",
    description:
      "Adds a domain of the person's own to a running Evidence Community, for an owner: `host` is the name alone, such as library.example.org. It is refused, with why, when the name isn't a valid one (invalid), is one of Openscholar's own addresses (platform-host), is already served by another site here (host-taken), the community has as many domains as it may (too-many), nothing in DNS holds the name (no-zone: the domain it is under isn't registered, or is misspelt), or it couldn't be checked just now (check-failed: try again in a moment). " +
      "Adding it changes nothing on the site yet. evidenceLibraries/domains:listDomains then gives the DNS records to set where the domain's DNS is managed, which Openscholar can't do, and evidenceLibraries/domainActions:checkDomains checks them and puts the domain to work. `isApex` says the name is its DNS zone's own, which takes an A record where a name under it takes a CNAME.",
  },
  { libraryId: v.id("evidenceLibraries"), host: v.string() },
);

export const CHECK_DOMAINS = listing(
  {
    path: "evidenceLibraries/domainActions:checkDomains",
    description:
      "Checks every domain of a running Evidence Community that isn't working yet, for an owner, and takes each as far as it can go: its DNS records are looked up, its ownership record is compared, and the ones that pass are handed to the proxy and proven to answer over HTTPS. `results` gives the state each reached, with `failure` saying what was wrong (evidenceLibraries/domains:listDomains explains both, and gives the records to set). " +
      "`status` is checked, check-failed (it couldn't be checked just now), busy (another change to these domains is running), rate-limited (checked too often: wait a few minutes) or deploying, when the domains that passed are being put to work, which takes a few minutes and ends with their state active. DNS changes take time to be seen, so a domain whose records were just set may need checking again later. A working domain becomes the community's address only when chosen with evidenceLibraries/domains:chooseMainAddress.",
    outsideEffect: true,
  },
  { libraryId: v.id("evidenceLibraries") },
);

export const REMOVE_DOMAIN = listing(
  {
    path: "evidenceLibraries/domainActions:removeDomain",
    description:
      "Takes a domain off a running Evidence Community, for an owner, by its `domainId` from evidenceLibraries/domains:listDomains: the community stops answering there. The domain that is the community's address is refused: mark it with evidenceLibraries/domains:stageMainDomainRemoval, or choose another address first. " +
      "`status` is removed, removing (the site is being deployed without it, which takes a few minutes, and the domain goes when that is live) or busy (another change to it is running: run this again later, which also carries on a removal that stopped partway). The DNS records the person set stay where they set them.",
    outsideEffect: true,
  },
  { libraryId: v.id("evidenceLibraries"), domainId: v.id("evidenceLibraryDomains") },
);

export const SEND_DIGEST = listing(
  {
    path: "evidenceLibraries/digests/manualActions:send",
    description:
      "Asks a running Evidence Community to send its digest now, for an owner, where its organization has manual digests switched on: otherwise it is refused. The community makes an edition from what is new since the last one and emails it to the people subscribed to it. " +
      "Returns queued with the `editionId` and how many publications it holds, empty when nothing is new, or disabled when the community's digests are off. An edition is never sent twice.",
    outsideEffect: true,
  },
  { libraryId: v.id("evidenceLibraries") },
);

export const INVITE_ORGANIZATION = listing(
  {
    path: "evidenceLibraries/invitationActions:inviteOrganization",
    description:
      "Invites a whole organization to an Evidence Community, for an owner, by an email to one of that organization's admins: on accepting, they pick which of the organizations they're an admin of gets it, and every member of that one then has `role` on the community: editor (reviews and publishes its records and manages its content) or creator (adds and edits records and sends them for review). Neither changes its settings or its team, which are its owners'. " +
      "For an organization the owner is an admin of themselves, evidenceLibraries/organizationGrants:grant shares it straight away. The invitation waits seven days; evidenceLibraries/assistant:team lists it with `toOrganization`, and evidenceLibraries/assistant:changeInvitation changes or withdraws it. It answers with nothing: the team's list shows it was sent.",
    outsideEffect: true,
  },
  { libraryId: v.id("evidenceLibraries"), email: v.string(), role: v.union(v.literal("editor"), v.literal("creator")) },
);
