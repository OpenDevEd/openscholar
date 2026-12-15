#!/usr/bin/env node

// Run the Next.js server in WEB_CONCURRENCY processes sharing one port (one when it isn't set).
//
// A Next server draws pages on a single thread, so one process serves one page at a time and the rest wait. On
// discover in the 15 days to 4 December 2026 that process ran at 145% of a core, and a person's paper page took
// 0.23 s with 4 to 6 requests in flight and 0.90 s with 14 or more. Node's cluster gives each connection to the next
// process in turn.
//
// What the processes share is on disk or in Convex: the build, Next's cache folder, and the request limits
// (lib/openalex/spend-requests.ts). Each keeps its own memory of what it read last, which only repeats a read.

import cluster from "node:cluster";
import process from "node:process";

const count = Math.max(1, Number.parseInt(process.env.WEB_CONCURRENCY ?? "", 10) || 1);
/** A process that ends this soon after starting can't start at all: the port is taken, or the build is missing. */
const FAILED_START_MS = 10_000;

if (cluster.isPrimary && count > 1) {
  const started = new Map();
  const fork = () => {
    const worker = cluster.fork();
    started.set(worker.id, Date.now());
  };
  let stopping = false;
  for (let index = 0; index < count; index += 1) fork();
  cluster.on("exit", (worker, code, signal) => {
    if (stopping) return;
    const cause = signal ?? `code ${code}`;
    if (Date.now() - started.get(worker.id) < FAILED_START_MS) {
      // Starting another would fail the same way, for ever. Ending here leaves the restart, and its pause, to Docker.
      console.error(`[start] a server process ended ${cause} as it started; stopping`);
      process.exit(1);
    }
    console.error(`[start] server process ${worker.process.pid} ended (${cause}); starting another`);
    started.delete(worker.id);
    fork();
  });
  // Docker stops the container by signalling this process. Each server gets the signal and finishes what it has in hand.
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
      stopping = true;
      for (const worker of Object.values(cluster.workers ?? {})) worker?.kill(signal);
    });
  }
} else if (process.argv[2] === "--standalone") {
  await import("../.next/standalone/server.js");
} else {
  // Next's own command line, with whatever followed `npm run start --`.
  process.argv.splice(2, 0, "start");
  await import("next/dist/bin/next");
}
