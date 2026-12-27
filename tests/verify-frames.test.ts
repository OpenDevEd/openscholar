import { describe, expect, it } from "vitest";
import { judge, type Recording } from "../scripts/verify/frames.ts";

// A recording as `frames` reads it: one entry per video frame (40 ms apart), with the page's clock as the page last
// drew it and whether the watched part changed since the frame before.
function record(parts: { free?: number; held?: number; moving: boolean }[]): Recording {
  const clock: number[] = [], moved: boolean[] = [];
  let now = 1_000;
  for (const part of parts) {
    for (let i = 0; i < (part.free ?? 0); i++) { now += 40; clock.push(now); moved.push(part.moving); }
    // A blocked page draws nothing, so its clock stays where it was; then it jumps by the length of the block.
    if (part.held) {
      for (let i = 0; i < part.held; i++) { clock.push(now + (i % 2 ? 6 : -6)); moved.push(part.moving); }
      now += part.held * 40;
    }
  }
  return { clock, moved };
}

const block = (recording: Recording, nth: number) => {
  const jumps = recording.clock.flatMap((t, i) => (i > 0 && t - recording.clock[i - 1] > 200 ? [i] : []));
  const held = recording.clock[jumps[nth] - 1];
  return { from: held + 4, to: recording.clock[jumps[nth]] - 10 };
};

describe("judge", () => {
  it("says a part drawn from the page's thread froze when it stood still through a block that came while it moved", () => {
    const recording = record([{ free: 6, moving: true }, { held: 10, moving: false }, { free: 6, moving: true }]);
    expect(judge(recording, [block(recording, 0)])).toEqual([expect.objectContaining({ kind: "froze", frames: 10 })]);
  });

  it("says a part drawn off the page's thread kept moving through the block", () => {
    const recording = record([{ free: 6, moving: true }, { held: 10, moving: true }, { free: 6, moving: true }]);
    expect(judge(recording, [block(recording, 0)])).toEqual([expect.objectContaining({ kind: "moved" })]);
  });

  it("doesn't judge a block that came while the part was at rest, or as it came to rest", () => {
    const resting = record([{ free: 6, moving: false }, { held: 10, moving: false }, { free: 6, moving: false }]);
    const ending = record([{ free: 6, moving: true }, { held: 10, moving: false }, { free: 6, moving: false }]);
    expect(judge(resting, [block(resting, 0)])).toEqual([expect.objectContaining({ kind: "idle" })]);
    expect(judge(ending, [block(ending, 0)])).toEqual([expect.objectContaining({ kind: "idle" })]);
  });

  it("tells each block apart, and ignores a frame the recorder repeated while the page ran", () => {
    const recording = record([{ free: 6, moving: true }, { held: 10, moving: true }, { free: 8, moving: true }, { held: 10, moving: false }, { free: 6, moving: true }]);
    recording.clock[3] = recording.clock[2];
    recording.moved[3] = false;
    expect(judge(recording, [block(recording, 0), block(recording, 1)]).map((verdict) => verdict.kind)).toEqual(["moved", "froze"]);
  });

  it("says a block it can't find in the recording went unseen", () => {
    const recording = record([{ free: 20, moving: true }]);
    expect(judge(recording, [{ from: 5_000, to: 5_400 }])).toEqual([expect.objectContaining({ kind: "unseen" })]);
  });
});
