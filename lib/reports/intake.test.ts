import { describe, expect, it } from "vitest";
import { INTAKE_OFF, calendarStart, hoursAt, hoursBetween, intakeAt, intakeProblem, nthsOf, usedAt, type Intake, type Limit } from "./intake";

const at = (iso: string) => Date.parse(iso);
const DAY = 86_400_000;
const open = (patch: Partial<Intake> = {}): Intake => ({ ...INTAKE_OFF, mode: "on", openedAt: at("2026-11-01T00:00Z"), ...patch });
const limit = (patch: Partial<Limit>): Limit => ({ id: "a", count: 2, period: "week", reset: "calendar", ...patch });

describe("calendarStart", () => {
  it("starts the week on Monday at midnight in the timezone, not in UTC", () => {
    // Tuesday 24 November, noon UTC, is Tuesday evening in Tokyo: its week began Monday 23rd at 00:00 JST.
    expect(calendarStart("week", at("2026-11-24T12:00Z"), "Asia/Tokyo")).toBe(at("2026-11-22T15:00Z"));
    expect(calendarStart("week", at("2026-11-24T12:00Z"), "Asia/Tokyo", 1)).toBe(at("2026-11-29T15:00Z"));
    // Monday 01:00 in Tokyo is still Sunday in UTC: the week has just begun there.
    expect(calendarStart("week", at("2026-11-29T16:00Z"), "Asia/Tokyo")).toBe(at("2026-11-29T15:00Z"));
  });

  it("follows a clock change: midnights either side of New York's switch to summer time are 23 hours apart", () => {
    const now = at("2026-03-08T12:00Z");
    expect(calendarStart("day", now, "America/New_York")).toBe(at("2026-03-08T05:00Z"));
    expect(calendarStart("day", now, "America/New_York", 1)).toBe(at("2026-03-09T04:00Z"));
  });

  it("starts a day whose midnight a clock change skips at the first instant of it", () => {
    // Santiago goes from UTC-4 to UTC-3 at midnight on 6 September 2026: the day starts at 01:00, 04:00 UTC.
    expect(calendarStart("day", at("2026-09-06T12:00Z"), "America/Santiago")).toBe(at("2026-09-06T04:00Z"));
  });

  it("starts the month on the 1st, and the next one across the year's end", () => {
    expect(calendarStart("month", at("2026-12-20T10:00Z"), "UTC")).toBe(at("2026-12-01T00:00Z"));
    expect(calendarStart("month", at("2026-12-20T10:00Z"), "UTC", 1)).toBe(at("2027-01-01T00:00Z"));
  });
});

describe("intakeAt", () => {
  const now = at("2026-11-24T12:00Z");

  it("waits for the opening date and stops at the closing one", () => {
    const dates = open({ mode: "dates", opensAt: at("2026-11-30T08:00Z"), closesAt: at("2026-12-04T17:00Z") });
    expect(intakeAt(dates, {}, now)).toEqual({ open: false, why: "notYet", at: dates.opensAt });
    expect(intakeAt(dates, {}, at("2026-12-01T00:00Z"))).toEqual({ open: true, until: dates.closesAt });
    expect(intakeAt(dates, {}, at("2026-12-04T17:00Z"))).toEqual({ open: false, why: "ended", at: dates.closesAt });
    expect(intakeAt(INTAKE_OFF, {}, now)).toEqual({ open: false, why: "off" });
  });

  it("is full while the activation that filled a calendar week is in it, until next Monday", () => {
    const week = open({ limits: [limit({})] });
    expect(intakeAt(week, { a: at("2026-11-23T09:00Z") }, now)).toEqual({ open: false, why: "full", reopensAt: at("2026-11-30T00:00Z") });
    // The second latest was made last week: this week has one, a place left.
    expect(intakeAt(week, { a: at("2026-11-20T09:00Z") }, now)).toEqual({ open: true, until: null });
    expect(intakeAt(week, { a: null }, now)).toEqual({ open: true, until: null });
  });

  it("frees a rolling place when the activation that filled it is 7 days old", () => {
    const rolling = open({ limits: [limit({ reset: "rolling" })] });
    const filled = at("2026-11-20T09:00Z");
    expect(intakeAt(rolling, { a: filled }, now)).toEqual({ open: false, why: "full", reopensAt: filled + 7 * DAY });
    expect(intakeAt(rolling, { a: filled }, filled + 7 * DAY)).toEqual({ open: true, until: null });
  });

  it("never reopens a limit on the whole time open, nor one whose next period starts after new reports close", () => {
    const total = open({ limits: [limit({ period: "window", since: at("2026-11-01T00:00Z") })] });
    expect(intakeAt(total, { a: at("2026-11-02T00:00Z") }, now)).toEqual({ open: false, why: "full", reopensAt: null });
    // Filled before the limit was added: those don't count.
    expect(intakeAt(total, { a: at("2026-10-30T00:00Z") }, now)).toEqual({ open: true, until: null });
    // Switched to between dates, opening later and switched on again since, it still counts from when it was added.
    const moved = { ...total, mode: "dates" as const, opensAt: at("2026-11-03T00:00Z"), openedAt: at("2026-11-05T00:00Z") };
    expect(intakeAt(moved, { a: at("2026-11-02T00:00Z") }, now)).toEqual({ open: false, why: "full", reopensAt: null });
    const shortWindow = open({ mode: "dates", closesAt: at("2026-11-27T17:00Z"), limits: [limit({})] });
    expect(intakeAt(shortWindow, { a: at("2026-11-23T09:00Z") }, now)).toEqual({ open: false, why: "full", reopensAt: null });
  });
});

describe("intakeAt with daily hours", () => {
  // The Publithon: Monday 30 November to Friday 4 December, 12:00 to 13:00 GMT, Monday to Friday.
  const week = open({ mode: "dates", opensAt: at("2026-11-30T00:00Z"), closesAt: at("2026-12-05T00:00Z"), hours: { from: 12 * 60, to: 13 * 60, days: [1, 2, 3, 4, 5] } });

  it("opens at the first hours, not at the opening date's midnight, and only until they end", () => {
    expect(intakeAt(week, {}, at("2026-11-28T20:00Z"))).toEqual({ open: false, why: "notYet", at: at("2026-11-30T12:00Z") });
    // Past the opening date, the first day's hours are still to come: it says so with the hours.
    expect(intakeAt(week, {}, at("2026-11-30T09:00Z"))).toEqual({ open: false, why: "between", at: at("2026-11-30T12:00Z"), hours: week.hours });
    expect(intakeAt(week, {}, at("2026-11-30T12:30Z"))).toEqual({ open: true, until: at("2026-11-30T13:00Z") });
    expect(intakeAt(week, {}, at("2026-11-30T13:00Z"))).toEqual({ open: false, why: "between", at: at("2026-12-01T12:00Z"), hours: week.hours });
    expect(intakeAt(week, {}, at("2026-12-04T13:00Z"))).toEqual({ open: false, why: "ended", at: week.closesAt });
  });

  it("skips the days not picked", () => {
    const mondays = { ...week, hours: { ...week.hours!, days: [1, 3] } };
    expect(intakeAt(mondays, {}, at("2026-11-30T13:00Z"))).toEqual({ open: false, why: "between", at: at("2026-12-02T12:00Z"), hours: mondays.hours });
  });

  it("reads the hours on the timezone's clock", () => {
    // 12:00 in Johannesburg is 10:00 GMT.
    const sast = { ...week, timezone: "Africa/Johannesburg", opensAt: at("2026-11-29T22:00Z") };
    expect(intakeAt(sast, {}, at("2026-11-30T10:30Z"))).toEqual({ open: true, until: at("2026-11-30T11:00Z") });
  });

  it("has a day's limit, once full, open again at the next day's hours rather than at midnight", () => {
    const daily = { ...week, limits: [limit({ count: 1, period: "day" })] };
    expect(intakeAt(daily, { a: at("2026-11-30T12:10Z") }, at("2026-11-30T12:30Z"))).toEqual({ open: false, why: "full", reopensAt: at("2026-12-01T12:00Z") });
  });

  it("says a limit that never reopens is full, rather than that the next hours open it", () => {
    const total = { ...week, limits: [limit({ count: 1, period: "window" })] };
    expect(intakeAt(total, { a: at("2026-11-30T12:10Z") }, at("2026-11-30T13:30Z"))).toEqual({ open: false, why: "full", reopensAt: null });
  });

  it("ends hours on the night clocks go back at the first time the clock reads their end", () => {
    // London, 31 October 2027: 01:00 to 02:00 happens twice. 00:30 to 01:15 is 45 minutes, ending 01:15 BST.
    const night = hoursAt({ from: 30, to: 75, days: [0] }, at("2027-10-30T22:00Z"), "Europe/London");
    expect(night).toEqual({ start: at("2027-10-30T23:30Z"), end: at("2027-10-31T00:15Z") });
  });

  it("keeps open what is left of hours that start in the hour the clocks skip", () => {
    // New York, 14 March 2027: 02:00 jumps to 03:00 EDT, at 07:00 UTC. 02:30 to 03:30 opens at the jump.
    expect(hoursAt({ from: 150, to: 210, days: [0] }, at("2027-03-14T05:00Z"), "America/New_York")).toEqual({ start: at("2027-03-14T07:00Z"), end: at("2027-03-14T07:30Z") });
  });

  it("draws a day as open only within the dates, so the first day's hours start no sooner than the opening", () => {
    const days = hoursBetween(week.hours!, at("2026-11-30T12:30Z"), at("2026-12-01T12:15Z"), "UTC");
    expect(days.map((day) => [day.start, day.end, day.open])).toEqual([
      [at("2026-11-30T12:30Z"), at("2026-11-30T13:00Z"), true],
      [at("2026-12-01T12:00Z"), at("2026-12-01T12:15Z"), true],
    ]);
  });
});

describe("usedAt and nthsOf", () => {
  it("count only the activations in the period, from the latest", () => {
    const week = open({ limits: [limit({ count: 3 })] });
    const latest = [at("2026-11-24T08:00Z"), at("2026-11-23T01:00Z"), at("2026-11-22T23:00Z"), at("2026-11-10T00:00Z")];
    expect(usedAt(week.limits[0], week, latest, at("2026-11-24T12:00Z"))).toBe(2);
    expect(nthsOf(week.limits, latest)).toEqual({ a: latest[2] });
  });
});

describe("intakeProblem", () => {
  it("refuses a new closing time already past, but keeps one saved before", () => {
    const now = at("2026-11-24T12:00Z");
    const past = open({ mode: "dates", closesAt: at("2026-11-20T00:00Z") });
    expect(intakeProblem(past, now, INTAKE_OFF)).not.toBeNull();
    expect(intakeProblem(past, now, past)).toBeNull();
    expect(intakeProblem(open({ timezone: "Mars/Olympus" }), now, INTAKE_OFF)).not.toBeNull();
    expect(intakeProblem(open({ limits: [limit({ count: 0 })] }), now, INTAKE_OFF)).not.toBeNull();
  });

  it("refuses daily hours that end before they start or fall on no day, and a session link that isn't https", () => {
    const now = at("2026-11-24T12:00Z");
    const hours = { from: 12 * 60, to: 13 * 60, days: [1] };
    expect(intakeProblem(open({ hours }), now, INTAKE_OFF)).toBeNull();
    expect(intakeProblem(open({ hours: { ...hours, to: 11 * 60 } }), now, INTAKE_OFF)).not.toBeNull();
    expect(intakeProblem(open({ hours: { ...hours, days: [] } }), now, INTAKE_OFF)).not.toBeNull();
    expect(intakeProblem(open({ hours: { ...hours, days: [1, 1] } }), now, INTAKE_OFF)).not.toBeNull();
    expect(intakeProblem(open({ meeting: { url: "https://us06web.zoom.us/meeting/register/x", name: "", kind: "register" } }), now, INTAKE_OFF)).toBeNull();
    expect(intakeProblem(open({ meeting: { url: "javascript:alert(1)", name: "", kind: "join" } }), now, INTAKE_OFF)).not.toBeNull();
  });
});
