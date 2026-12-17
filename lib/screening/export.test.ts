// What the votes file says of each reviewer's place on a paper (lib/screening/export.ts `voteRows`).
import { describe, expect, it } from "vitest";
import { NO_VOTE, type Paper, type Screening } from "@/components/screening/data";
import { voteRows } from "./export";

const screening = (finishedAt?: number) =>
  ({
    reviewers: [
      { id: "jev", kind: "model", name: "Jev", addedAt: 0 },
      { id: "ada", kind: "person", name: "Ada", addedAt: 5 },
    ],
    ...(finishedAt === undefined ? {} : { finishedAt }),
  }) as unknown as Screening;

// A paper the model included before Ada joined. `adaPlace` is her place on it: one given to check it, or one closed when it was settled without her.
const settled = (adaPlace: Record<string, unknown>) => ({ id: "p1", result: "include", cast: [{ reviewer: "jev", vote: { decision: "include" } }, { reviewer: "ada", ...adaPlace }] }) as unknown as Paper;

const statusOf = (rows: ReturnType<typeof voteRows>, reviewer: string) => rows.find((row) => row.reviewer.id === reviewer)?.status;

describe("the votes file's row for a reviewer who hasn't voted on a settled paper", () => {
  it("says a vote is still to come where they were given the paper to check", () => {
    expect(statusOf(voteRows(screening(), [settled({ checked: "include" })]), "ada")).toBe(NO_VOTE.yet);
  });

  it("says there is no vote where the paper was settled without them, or once the screening is finished", () => {
    expect(statusOf(voteRows(screening(), [settled({})]), "ada")).toBe(NO_VOTE.none);
    expect(statusOf(voteRows(screening(10), [settled({ checked: "include" })]), "ada")).toBe(NO_VOTE.none);
  });
});
