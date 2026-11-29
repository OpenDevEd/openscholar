/**
 * A new job's papers are read from its sources a step at a time after it starts (convex/extraction/actions.ts).
 * Until its setup is done they are on their way: how many have arrived of the papers it was given, or null once
 * they are all in, or when the job has stopped waiting for them.
 */
export function papersArriving(job: { status?: string; setup?: { papers: number; done?: true }; expectedPapers?: number }): { done: number; of: number } | null {
  if (job.status !== "pending" || !job.setup || job.setup.done || job.expectedPapers === undefined) return null;
  return { done: Math.min(job.setup.papers, job.expectedPapers), of: job.expectedPapers };
}
