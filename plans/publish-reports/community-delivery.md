# Published reports in the Reports community

[Working agreement](../../AGENTS.md) · [Project guide](../../docs/agents/project.md)

## Contract

Openscholar owns the published byline, file access and download name. Its registrar schedules delivery after a successful production Crossref deposit. The hourly reconciliation includes earlier live reports and interrupted deliveries. Signed custom series and test deposits are excluded. Publication never waits for community access or profile matching.

The existing authenticated community endpoint `POST /api/v1/openscholar/papers` accepts a report key and DOI. It checks both against Openscholar's live record and reuses Added papers. Only an added or existing record with an item key gets a receipt. An outstanding editorial submission stays in review. On 2026-12-15 we separated queued and returned submissions from successful receipts. Keep the community’s decision and item key so the hourly job leaves the editor in control. Retry missing records, incomplete responses and service failures. Once acknowledged, corrections, withdrawals, file restrictions and editorial removals follow the community's normal source sync.

The community checks author identities after publication. Keep the original names and order. Require matching names and corroborating ORCID, institution or authorship evidence. Leave ambiguous authors unlinked. Explicit editorial links take precedence. Report PDF labels and downloads use the generated name even when reusing cached bytes.

## Release and verification

The optional receipt and lookup timestamp require no data migration. Earlier consumers ignore the additive fields. Upgrade the community runtime first, then the publishing backend and app. Only configure the production Convex variable `REPORTS_COMMUNITY_ID` after verifying the destination and runtime version. Unsetting it stops delivery without affecting existing records.

Run the registration and file tests and the community's isolated Added papers tests, including redelivery, withdrawal and an ORCID correction. Require green CI on both changes. Verify the public report list against eligible live DOIs, each byline, existing editorial links and a PDF download. A missing destination, unavailable profile index or pending review must remain visible to operators and must never trigger a second publication.
