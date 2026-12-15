import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("deliver missing published reports", { hours: 1 }, internal.reports.registration.reconcileCommunity, {});

// A living screening looks in its sources again every day, week or month (screening/living.ts): within the hour after its check is due.
crons.interval(
  "check living screenings",
  { hours: 1 },
  internal.screening.living.due,
  {},
);

// A screening given sources and never started goes after a week untouched (screening/screenings.ts).
crons.interval(
  "clear screenings never started",
  { hours: 24 },
  internal.screening.screenings.sweepDrafts,
  {},
);

// The public directory's record counts (#1090): an import runs inside the community, which doesn't tell us.
crons.interval(
  "refresh community record counts",
  { hours: 24 },
  internal.evidenceLibraries.directory.refreshAllRecords,
  {},
);

// A report's file opens on its embargo's day (reports/fileAccess.ts): within the hour after midnight UTC.
crons.interval(
  "open embargoed report files",
  { hours: 1 },
  internal.reports.fileAccess.openEmbargoes,
  {},
);

// Uploads never finished, and uploaded files nothing took, are deleted from R2 (files/uploads.ts).
crons.interval(
  "sweep stray uploads",
  { hours: 1 },
  internal.files.uploads.sweep,
  {},
);

// Custom domains that stop pointing at us should stop showing as working.
crons.interval(
  "recheck evidence library custom domains",
  { hours: 6 },
  internal.evidenceLibraries.domainActions.sweepWorkingDomains,
  {},
);

// What the community releases page lists. new-el publishes without telling us.
crons.interval(
  "sync community releases",
  { minutes: 10 },
  internal.evidenceLibraries.releases.syncCatalog,
  {},
);

// Convex allows only one executing run of this cron. The action never
// schedules a continuation; a failed run waits for the next daily tick.
crons.interval(
  "sync openrouter models",
  { hours: 24 },
  internal.models.sync.syncFromOpenRouter,
  {},
);

// Plans and features are edited in Autumn's dashboard, which sends no event
// for catalog changes, so the copy is re-read on a short interval.
crons.interval(
  "sync autumn billing catalog",
  { minutes: 5 },
  internal.billing.catalog.sync,
  {},
);

// An assistant reply whose action died without releasing its chat is released here (#324).
crons.interval(
  "release dead assistant replies",
  { minutes: 5 },
  internal.assistant.replies.sweep,
  {},
);

// Files attached to assistant chats that no reply has read for 30 days, or that were never sent (#647).
crons.interval(
  "expire assistant chat files",
  { hours: 1 },
  internal.assistant.files.expire,
  {},
);

// Seats follow memberships as they change; this catches one an event missed (#652).
crons.interval(
  "sync team seats",
  { hours: 24 },
  internal.billing.seats.syncTeams,
  {},
);

// The privacy policy says a deleted account's data goes within about 30 days.
crons.interval(
  "clean up deleted users",
  { hours: 24 },
  internal.maintenance.mutations.cleanupDeletedUsers,
  {},
);

export default crons;
