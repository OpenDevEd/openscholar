// A connection's files of a screening hold what the person's own download would (./exports.ts): the same rows, and nothing the pages keep from them.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { settleAll, started, team, type Team } from "./reviewers.test-support";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Written = { url: string; name: string; bytes: number; papers?: number; next?: string; text?: string };
type Asked = { jobId: Id<"screeningJobs">; what: "papers" | "votes" | "flow" | "methods"; format?: "csv" | "ris" | "bib"; result?: "include" | "exclude"; reviewer?: string; voted?: "include"; from?: string };

/** A file written for one of the team, with the text it holds. */
async function fileFor({ t, workspaceId, ids }: Team, name: string, asked: Asked) {
  const before = await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).map((file) => file._id));
  const written = (await t.action(internal.screening.exports.fileForAccess, { userId: ids[name]!, workspaceId, ...asked })) as Written;
  const text = await t.run(async (ctx) => {
    const [made] = (await ctx.db.system.query("_storage").collect()).filter((file) => !before.includes(file._id));
    return await (await ctx.storage.get(made!._id))!.text();
  });
  return { ...written, body: text };
}
/** A CSV's rows as cells: a cell in quotes may hold a comma. None of these files' cells holds a quote or a line break. */
const rowsOf = (csv: string) =>
  csv.split("\n").map((line) => {
    const cells = [""];
    let quoted = false;
    for (const sign of line) {
      if (sign === '"') quoted = !quoted;
      else if (sign === "," && !quoted) cells.push("");
      else cells[cells.length - 1] += sign;
    }
    return cells;
  });

it("writes the votes a person may see, and keeps the others from someone who has yet to vote on the paper", async () => {
  const made = await team(["ann", "ben"]);
  const { workspaceId } = made;
  const { jobId, papers } = await started(made, ["ann", "ben"], 2);
  await made.as.ann!.mutation(api.screening.voting.vote, { workspaceId, jobId, paperId: papers[0]!._id, decision: "include" });
  await settleAll(made.t);

  // Ann's own vote is in her file, by her decision.
  const anns = await fileFor(made, "ann", { jobId, what: "votes" });
  expect(anns).toMatchObject({ url: expect.stringMatching(/^https?:/), name: expect.stringMatching(/^tutoring-votes-unfinished-.*\.csv$/), papers: 2 });
  expect(new TextEncoder().encode(anns.body).byteLength).toBe(anns.bytes);
  const [head, ...rows] = rowsOf(anns.body);
  const cell = (row: string[], column: string) => row[head!.indexOf(column)];
  const annOn = (all: string[][], paper: string) => all.find((row) => cell(row, "paper") === paper && cell(row, "reviewer") === "ann@test")!;
  expect([cell(annOn(rows, "Paper 1"), "status"), cell(annOn(rows, "Paper 1"), "decision")]).toEqual(["Voted", "Include"]);
  // One row for each paper each of the two was given.
  expect(rows).toHaveLength(4);

  // Ben has yet to vote on that paper: his file says Ann voted, and not how. The papers file counts no vote on it for him either.
  const bens = rowsOf((await fileFor(made, "ben", { jobId, what: "votes" })).body).slice(1);
  expect([cell(annOn(bens, "Paper 1"), "status"), cell(annOn(bens, "Paper 1"), "decision")]).toEqual(["Voted, hidden", ""]);
  const [paperHead, ...paperRows] = rowsOf((await fileFor(made, "ben", { jobId, what: "papers" })).body);
  expect(paperRows.find((row) => row[paperHead!.indexOf("title")] === "Paper 1")![paperHead!.indexOf("votes_include")]).toBe("");

  // One reviewer's rows alone, named for them: Ben has voted on neither paper, and both are in it.
  const onlyBens = await fileFor(made, "ann", { jobId, what: "votes", reviewer: made.ids.ben });
  expect(onlyBens.name).toMatch(/^tutoring-votes-ben-test-/);
  expect(rowsOf(onlyBens.body).slice(1).map((row) => cell(row, "reviewer"))).toEqual(["ben@test", "ben@test"]);
  // The papers one reviewer voted one way, for a reference manager.
  const included = await fileFor(made, "ann", { jobId, what: "papers", format: "ris", reviewer: made.ids.ann, voted: "include" });
  expect(included).toMatchObject({ papers: 1, name: expect.stringMatching(/\.ris$/) });
  expect(included.body).toContain("TI  - Paper 1");
  expect(included.body).not.toContain("TI  - Paper 2");
});

it("ends a file at what one read of the papers holds, and writes what follows from where it says", async () => {
  const made = await team(["ann"]);
  const { jobId } = await started(made, ["ann"], 101, { rule: { each: 1, settle: "one", blind: "always" } });
  const first = await fileFor(made, "ann", { jobId, what: "papers", format: "bib" });
  expect(first).toMatchObject({ papers: 100, next: expect.any(String) });
  const rest = await fileFor(made, "ann", { jobId, what: "papers", format: "bib", from: first.next });
  expect(rest.papers).toBe(1);
  expect(rest).not.toHaveProperty("next");
  // Between them the two files hold every paper once.
  const titles = [...`${first.body}\n${rest.body}`.matchAll(/title = \{(Paper \d+)\}/g)].map((match) => match[1]);
  expect(new Set(titles).size).toBe(101);
  expect(titles).toHaveLength(101);
  // Each under a key of its own, though all share an author and a year: the files are made to be put together.
  const keys = [...`${first.body}\n${rest.body}`.matchAll(/^@\w+\{([^,]+),/gm)].map((match) => match[1]);
  expect(new Set(keys).size).toBe(101);
});

it("writes the flow diagram and the methods paragraph from the screening's own counts", async () => {
  const made = await team(["ann"]);
  const { workspaceId } = made;
  const { jobId, papers } = await started(made, ["ann"], 3, { rule: { each: 1, settle: "one", blind: "always" } });
  await made.as.ann!.mutation(api.screening.voting.vote, { workspaceId, jobId, paperId: papers[0]!._id, decision: "include" });
  await made.as.ann!.mutation(api.screening.voting.vote, { workspaceId, jobId, paperId: papers[1]!._id, decision: "exclude", reason: "other" });
  await settleAll(made.t);

  const methods = await fileFor(made, "ann", { jobId, what: "methods" });
  // The paragraph comes back as words too, the same as its file holds.
  expect(methods.text).toBe(methods.body);
  expect(methods.text).toContain("2 of 3 records settled");
  expect(methods.name).toMatch(/\.txt$/);
  const flow = await fileFor(made, "ann", { jobId, what: "flow" });
  expect(flow.name).toMatch(/\.svg$/);
  expect(flow.body).toMatch(/^<svg /);
  expect(flow.body).toContain("Records included on title and abstract");
  expect(flow).not.toHaveProperty("papers");
});

it("refuses a reviewer the screening doesn't have, a way of voting with no reviewer, and someone outside its workspace", async () => {
  const made = await team(["ann"]);
  const { jobId } = await started(made, ["ann"], 1);
  await expect(fileFor(made, "ann", { jobId, what: "votes", reviewer: "nobody" })).rejects.toThrow(/No reviewer of this screening is nobody/);
  await expect(fileFor(made, "ann", { jobId, what: "papers", voted: "include" })).rejects.toThrow(/give `reviewer` with it/);
  await expect(fileFor(made, "ann", { jobId, what: "votes", reviewer: made.ids.ann, voted: "include" })).rejects.toThrow(/in a file of papers/);
  // Someone who isn't in its workspace is told nothing of it.
  const outsider = await made.t.run(async (ctx) => ctx.db.insert("users", { clerkId: "out", email: "out@test", state: "active", createdAt: 1, updatedAt: 1 }));
  await expect(made.t.action(internal.screening.exports.fileForAccess, { userId: outsider, workspaceId: made.workspaceId, jobId, what: "papers" })).rejects.toThrow();
});

it("counts each file a connection writes as the Export page's download of it", async () => {
  const made = await team(["ann"]);
  const { jobId } = await started(made, ["ann"], 3, { rule: { each: 1, settle: "one", blind: "always" } });
  vi.stubEnv("POSTHOG_KEY", "phc_test");
  try {
    await fileFor(made, "ann", { jobId, what: "papers", format: "bib", result: "include" });
    await fileFor(made, "ann", { jobId, what: "votes" });
    await fileFor(made, "ann", { jobId, what: "flow" });
  } finally {
    vi.unstubAllEnvs();
  }
  const sent = await made.t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((job) => job.name === "lib/analytics:capture").flatMap((job) => (job.args[0] as { events: Array<{ event: string; properties: string }> }).events));
  expect(sent.filter((one) => one.event === "export_completed").map((one) => JSON.parse(one.properties))).toEqual([
    { export: "screening_papers", format: "bibtex", delivery: "download", subset: "include", count: 0, via_assistant: false, via_connection: true },
    { export: "screening_votes", format: "csv", delivery: "download", subset: "all", count: 3, via_assistant: false, via_connection: true },
    { export: "screening_flow", format: "svg", delivery: "download", via_assistant: false, via_connection: true },
  ]);
});
