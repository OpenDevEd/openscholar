import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COUNTED_IN_PUBLIC } from "./awaiting";
import { checked, live, passed, setReview, setup, sign, type World } from "./reports.test-support";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-17T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const asked = async (world: World) => (await world.t.fetch("/reports/awaiting")).json();
/** The organisation's workspace gets the address of one that is counted in public. */
const named = (world: World) =>
  world.t.run(async (ctx) => {
    const organization = (await ctx.db.query("organizations").withIndex("by_slug_and_state", (q) => q.eq("slug", "lab").eq("state", "active")).unique())!;
    await ctx.db.patch("organizations", organization._id, { slug: COUNTED_IN_PUBLIC[0]! });
  });

describe("reports awaiting a DOI, for anyone who asks", () => {
  it("says nothing of an organisation that isn't named, or of a person's own workspace", async () => {
    const world = await setup({ humanReview: true });
    await checked(world, [passed("byline"), passed("harm")], world.member, world.lab);
    await checked(world, [passed("byline"), passed("harm")]);
    expect(await asked(world)).toEqual({ organizations: [] });
  });

  it("counts a named organisation's reports that wait to be activated or on a reviewer, by day, and no others", async () => {
    const world = await setup();
    await named(world);
    // Still being worked on, and already live: neither waits for a DOI.
    await sign(world.author, world.lab);
    await live(world, world.orgAdmin, world.lab);
    // Checked and ready for its admin to activate.
    await checked(world, [passed("byline"), passed("harm")], world.member, world.lab);
    expect(await asked(world)).toEqual({ organizations: [{ slug: COUNTED_IN_PUBLIC[0], name: "Learning Lab", days: [{ day: "2026-12-17", count: 1 }] }] });
    // With a reviewer, as the two handed in the next day are.
    await setReview(world, true);
    vi.setSystemTime(new Date("2026-12-18T09:00:00Z"));
    await checked(world, [passed("byline"), passed("harm")], world.member, world.lab);
    await checked(world, [passed("byline"), passed("harm")], world.orgAdmin, world.lab);
    expect(await asked(world)).toEqual({
      organizations: [{ slug: COUNTED_IN_PUBLIC[0], name: "Learning Lab", days: [{ day: "2026-12-17", count: 1 }, { day: "2026-12-18", count: 2 }] }],
    });
  });
});
