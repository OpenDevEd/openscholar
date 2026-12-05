// A DOI its author chose for their report, already printed on their PDF (./ownDoi.ts): what the series lets them change,
// when doi.org and the other reports refuse it, what changes with it, and the second ask of doi.org before activating.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { actorFor } from "../workspaces/actor";
import type { DoiEdit } from "../../lib/reports/settings";
import { activate, atDetails, checked, live, passed, read, refused, row, setup, sign, uploaded, type World } from "./reports.test-support";

// On fake timers: changing the DOI of a report with a PDF books its reading again, which must not fire after the file ends.
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://openscholar.test");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** doi.org's word on each DOI: registered, with where it opens, or unknown. Anything else asked doesn't answer. */
function doiOrg(registered: Record<string, string> = {}) {
  vi.stubGlobal("fetch", async (url: string) => {
    if (!String(url).startsWith("https://doi.org/api/handles/")) return new Response("busy", { status: 503 });
    const doi = decodeURI(String(url).replace("https://doi.org/api/handles/", "").replace("?type=URL", ""));
    const at = registered[doi];
    return at === undefined ? Response.json({ responseCode: 100 }, { status: 404 }) : Response.json({ responseCode: 1, values: [{ index: 1, type: "URL", data: { format: "string", value: at } }] });
  });
}
const allow = (world: World, doiEdit: DoiEdit) => world.reviewer.mutation(api.reports.settings.update, { series: { doiEdit } });
const change = (world: World, key: string, rest: string | null) => world.author.action(api.reports.ownDoi.change, { workspaceId: world.own, key, rest });
const toDoiStep = (world: World, key: string) => world.author.mutation(api.reports.flow.goTo, { workspaceId: world.own, key, step: "doi" });
const reservedFor = (key: string) => `10.53832/openscholar-r.${key.toLowerCase()}`;

describe("an author's own DOI", () => {
  it("can't be chosen where the series lets authors change nothing", async () => {
    const world = await setup();
    const key = await sign(world.author, world.own);
    expect((await read(world.author, world.own, key)).doiEdit).toBe("none");
    await expect(change(world, key, "edtechhub.0999")).rejects.toMatchObject(refused("CONFLICT"));
    expect((await row(world.t, key)).doi).toBe(reservedFor(key));
  });

  it("takes a free DOI under the prefix, prints it, and keeps the reserved one to go back to", async () => {
    const world = await setup();
    await allow(world, "suffix");
    doiOrg();
    const key = await sign(world.author, world.own);
    expect(await change(world, key, " EdTechHub.0999 ")).toBeNull();
    const chosen = await row(world.t, key);
    expect(chosen).toMatchObject({ doi: "10.53832/edtechhub.0999", reservedDoi: reservedFor(key) });
    expect(chosen.byline).toContain("https://doi.org/10.53832/edtechhub.0999");
    expect(chosen.byline).not.toContain(reservedFor(key));
    expect(await read(world.author, world.own, key)).toMatchObject({ doiEdit: "suffix", reservedDoi: reservedFor(key) });
    // Back to the one reserved, even once the series lets authors change nothing: a chosen DOI is never one they're stuck with.
    await allow(world, "none");
    expect(await read(world.author, world.own, key)).toMatchObject({ doiEdit: "none", doiBack: true });
    doiOrg({ [reservedFor(key)]: "https://elsewhere.test" });
    expect(await change(world, key, null)).toEqual({ problem: "registered", url: "https://elsewhere.test" });
    doiOrg();
    expect(await change(world, key, null)).toBeNull();
    const back = await row(world.t, key);
    expect(back.doi).toBe(reservedFor(key));
    expect(back.reservedDoi).toBeUndefined();
    expect(back.byline).toContain(`https://doi.org/${reservedFor(key)}`);
  });

  it("is refused typed wrong, held by another report, registered on doi.org, or when doi.org doesn't answer", async () => {
    const world = await setup();
    await allow(world, "number");
    doiOrg({ "10.53832/openscholar-r.0999": "https://edtechhub.test/paper" });
    const key = await sign(world.author, world.own);
    // Another workspace's report on a DOI its author chose, still holding the one it was reserved to go back to.
    const other = await sign(world.orgAdmin, world.lab);
    await world.t.run(async (ctx) => {
      const report = (await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", other)).unique())!;
      await ctx.db.patch("reports", report._id, { doi: "10.53832/openscholar-r.0700", reservedDoi: "10.53832/openscholar-r.0500" });
    });
    // Only the end after the namespace is the author's: a dot is not part of a number.
    expect(await change(world, key, "")).toEqual({ problem: "empty" });
    expect(await change(world, key, "edtechhub.0999")).toEqual({ problem: "number" });
    // Another workspace's report isn't named: it is nothing its author can open.
    expect(await change(world, key, "0700")).toEqual({ problem: "held" });
    expect(await change(world, key, "0500")).toEqual({ problem: "held" });
    // One of the same workspace's is.
    const mine = await sign(world.author, world.lab);
    expect(await world.author.action(api.reports.ownDoi.change, { workspaceId: world.lab, key: mine, rest: "0700" })).toEqual({ problem: "held", key: other });
    // A report signed later is given the DOI with its key.
    expect(await change(world, key, "r100099")).toEqual({ problem: "key" });
    expect(await change(world, key, "0999")).toEqual({ problem: "registered", url: "https://edtechhub.test/paper" });
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    expect(await change(world, key, "1000")).toEqual({ problem: "unchecked" });
    expect((await row(world.t, key)).doi).toBe(reservedFor(key));
  });

  it("has its PDF read again, from the one uploaded where Openscholar added the byline's page", async () => {
    const world = await setup();
    await allow(world, "suffix");
    doiOrg();
    const { key } = await atDetails(world);
    // As a reading that added the page leaves it: the stamped PDF, with the one uploaded kept beside it.
    const original = await uploaded(world, { bytes: 17 });
    const stamped = (await row(world.t, key)).pdf!;
    await world.t.run(async (ctx) => {
      const report = (await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique())!;
      await ctx.db.patch("reports", report._id, { pdf: { ...report.pdf!, bylineBy: "added", stamped: true, original } });
    });
    // Its DOI changes on the DOI's page only.
    await expect(change(world, key, "edtechhub.0999")).rejects.toMatchObject(refused("CONFLICT"));
    await toDoiStep(world, key);
    expect(await change(world, key, "edtechhub.0999")).toBeNull();
    const { pdf, step } = await row(world.t, key);
    expect(step).toBe("doi");
    // A new reading of the PDF as uploaded, which adds the page again with the new line.
    expect(pdf).toMatchObject({ file: original, bylineBy: "added" });
    expect([pdf!.stamped, pdf!.original, pdf!.text, pdf!.pages]).toEqual([undefined, undefined, undefined, undefined]);
    expect(pdf!.at).toBeGreaterThan(stamped.at);
  });

  it("can't change once the report is live", async () => {
    const world = await setup();
    await allow(world, "suffix");
    const { key } = await live(world);
    expect((await read(world.author, world.own, key)).doiEdit).toBe("none");
    await expect(change(world, key, "edtechhub.0999")).rejects.toMatchObject(refused("CONFLICT"));
  });

  it("is asked of doi.org before activating, the DOI a report was given too", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline")]);
    // Known to doi.org with no address to open is registered all the same.
    doiOrg({ [reservedFor(key)]: "" });
    await expect(world.author.action(api.reports.activation.activate, { workspaceId: world.own, key, payWith: "balance", price: 10 })).rejects.toMatchObject({ data: expect.objectContaining({ code: "CONFLICT", reason: "doiTaken" }) });
  });

  it("is asked of doi.org again before activating, and refused once registered elsewhere since", async () => {
    const world = await setup();
    const { key } = await checked(world, [passed("byline")]);
    // Chosen while doi.org didn't know it, as `change` leaves a report.
    await world.t.run(async (ctx) => {
      const report = (await ctx.db.query("reports").withIndex("by_key", (q) => q.eq("key", key)).unique())!;
      await ctx.db.patch("reports", report._id, { doi: "10.53832/edtechhub.0999", reservedDoi: report.doi });
    });
    // Asked while doi.org doesn't know it, the report stays as it is.
    doiOrg();
    expect(await world.author.action(api.reports.ownDoi.recheck, { workspaceId: world.own, key })).toBeNull();
    expect((await read(world.author, world.own, key)).doiTaken).toBe(false);
    // Registered since: kept on the report, which its page shows, and every way of going live refuses it.
    doiOrg({ "10.53832/edtechhub.0999": "https://edtechhub.test/paper" });
    await world.author.action(api.reports.ownDoi.recheck, { workspaceId: world.own, key });
    expect(await read(world.author, world.own, key)).toMatchObject({ doiTaken: true, doiBack: true });
    await expect(world.author.action(api.reports.activation.activate, { workspaceId: world.own, key, payWith: "balance", price: 10 })).rejects.toMatchObject({ data: expect.objectContaining({ code: "CONFLICT", reason: "doiTaken" }) });
    // A payment that settles later goes through the same refusal, so what it bought stays in the balance.
    doiOrg();
    await expect(activate(world, key)).rejects.toMatchObject({ data: expect.objectContaining({ reason: "doiTaken" }) });
    const kept = await row(world.t, key);
    expect([kept.status, kept.activatedAt]).toEqual(["passed", undefined]);
    // One changed in another tab after doi.org was asked is asked about again, not activated on the old answer.
    const actor = await world.t.run(async (ctx) => actorFor(ctx, (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", "author")).unique())!, world.own));
    await expect(world.t.mutation(internal.reports.activation.begin, { actor, key, payWith: "balance", price: 10, doi: "10.53832/edtechhub.0998" })).rejects.toMatchObject(refused("CONFLICT"));
    // Going back to the DOI it was reserved clears it.
    await toDoiStep(world, key);
    expect(await change(world, key, null)).toBeNull();
    expect((await read(world.author, world.own, key)).doiTaken).toBe(false);
  });

  it("makes a report its author typed a DOI into one they did something with: signing again starts another", async () => {
    const world = await setup();
    await allow(world, "suffix");
    doiOrg();
    const key = await sign(world.orgAdmin, world.lab);
    expect(await world.orgAdmin.action(api.reports.ownDoi.change, { workspaceId: world.lab, key, rest: "edtechhub.0999" })).toBeNull();
    expect(await sign(world.orgAdmin, world.lab)).not.toBe(key);
  });

  it("is refused when the series changed what may be changed while doi.org was asked", async () => {
    const world = await setup();
    await allow(world, "suffix");
    const key = await sign(world.author, world.own);
    const actor = await world.t.run(async (ctx) => actorFor(ctx, (await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", "author")).unique())!, world.own));
    // Asked as the whole suffix, taken once the series allows only the number: the same typing asks for another DOI now.
    await allow(world, "number");
    expect(await world.t.mutation(internal.reports.ownDoi.take, { actor, key, rest: "edtechhub.0999", doi: "10.53832/edtechhub.0999" })).toEqual({ problem: "number" });
    expect((await row(world.t, key)).doi).toBe(reservedFor(key));
  });
});
