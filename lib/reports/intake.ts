// Whether new reports are open (Settings > Admin > Publishing, "New reports"): off, on, or on between two dates, with
// limits on how many reports are activated in a day, a week, a month or the whole time open. Convex refuses with it
// (convex/reports/intake.ts) and the Publish page says with it why a new report or a draft waits. Nothing here reads
// the clock: `now` is given, so a page works it out again as time passes and a query never goes stale.

export const INTAKE_MODES = ["off", "on", "dates"] as const;
/** How long a limit's count runs: a day, a week, a month, or the whole time new reports are open. */
export const PERIODS = ["day", "week", "month", "window"] as const;
/** Rolling counts the last 24 hours, 7 days or 30 days; calendar starts again at midnight, on Monday, or on the 1st. */
export const RESETS = ["rolling", "calendar"] as const;
export type Period = (typeof PERIODS)[number];
export type Reset = (typeof RESETS)[number];

/** The most limits, and the most activations one counts: the latest that many are read each time one is checked. */
export const LIMITS_MAX = 50;
export const LIMIT_COUNT_MAX = 5000;
/** The longest session link and name: a link with its tracking, and a name that fits beside its button. */
export const MEETING_URL_MAX = 2000;
export const MEETING_NAME_MAX = 60;

/** `since`: when the limit was added, which "in total" counts from. Only its period passing or its removal starts it again. */
export type Limit = { id: string; count: number; period: Period; reset: Reset; since?: number };
/** With `dates`: open only from `from` to `to` (minutes after midnight) on the weekdays in `days` (0 is Sunday). */
export type Hours = { from: number; to: number; days: number[] };
/**
 * A live session for authors, shown on the Publish page: the call itself, joined while new reports are open, or a
 * sign-up page (Zoom's registration, say), open at any time, after which the service sends each person their link.
 */
export type Meeting = { url: string; name: string; kind: "join" | "register" };
/** Weekdays as a week reads, Monday first. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
export type Intake = {
  mode: (typeof INTAKE_MODES)[number];
  /** With `dates`: when new reports open (none is from `openedAt`) and close (none is never). */
  opensAt: number | null;
  closesAt: number | null;
  /** Where the dates and calendar periods are read. */
  timezone: string;
  limits: Limit[];
  /** With `dates`: the hours they open each day; none is all day. */
  hours?: Hours | null;
  meeting?: Meeting | null;
  /** When new reports were last switched on: where the opening days are drawn from when no opening date is set. */
  openedAt: number | null;
};

export const INTAKE_OFF: Intake = { mode: "off", opensAt: null, closesAt: null, timezone: "UTC", limits: [], openedAt: null };

const DAY = 24 * 3_600_000;
const ROLLING: Record<Exclude<Period, "window">, number> = { day: DAY, week: 7 * DAY, month: 30 * DAY };

/** The offset of a timezone from UTC at an instant, in milliseconds. */
function offsetAt(at: number, timeZone: string) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  return match ? (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) * 60_000 : 0;
}

/**
 * A wall-clock time in a timezone as an instant. Month from 0; days past the month's end roll on. A time a clock
 * change skips (Santiago's midnight on its first day of summer time) is the first instant after the gap.
 */
export function zoned(year: number, month: number, day: number, hour: number, minute: number, timeZone: string) {
  const guess = Date.UTC(year, month, day, hour, minute);
  // The instant under the offset before the change and under the one after: the wall clock reads `guess` at one of
  // them, or, in a gap, at neither, and the later one is where the skipped time lands.
  const first = guess - offsetAt(guess, timeZone);
  const candidates = [first, guess - offsetAt(first, timeZone)];
  const shows = candidates.filter((at) => at + offsetAt(at, timeZone) === guess);
  return shows.length ? Math.min(...shows) : Math.max(...candidates);
}

/** An instant as the wall clock in a timezone: month from 1, weekday from 0 on Sunday. */
function wall(at: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(at).map((part) => [part.type, part.value]),
  );
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour), minute: Number(parts.minute), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday) };
}

/** Whether a timezone is one the clock knows. */
export function isTimezone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The midnight, Monday or 1st of the month that starts the calendar period `now` is in, in a timezone; `ahead` 1 is the next one. */
export function calendarStart(period: Exclude<Period, "window">, now: number, timeZone: string, ahead: 0 | 1 = 0) {
  const { year, month, day, weekday } = wall(now, timeZone);
  if (period === "day") return zoned(year, month - 1, day + ahead, 0, 0, timeZone);
  if (period === "week") return zoned(year, month - 1, day - ((weekday + 6) % 7) + 7 * ahead, 0, 0, timeZone);
  return zoned(year, month - 1 + ahead, 1, 0, 0, timeZone);
}

/** A `datetime-local` box's value for an instant in a timezone, and back. */
export const toLocalInput = (at: number, timeZone: string) => {
  const { year, month, day, hour, minute } = wall(at, timeZone);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${year}-${two(month)}-${two(day)}T${two(hour)}:${two(minute)}`;
};
export const fromLocalInput = (value: string, timeZone: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  return match ? zoned(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), timeZone) : null;
};

/**
 * Whether an activation counts in a limit's period at `now`, worked out once for the period: a rolling period leaves
 * out its first instant, which is exactly 24 hours, 7 days or 30 days ago.
 */
function countsFrom(limit: Limit, intake: Intake, now: number): (at: number) => boolean {
  if (limit.period === "window") {
    // From when the limit was added: switching new reports on, off or between dates, or moving the dates, keeps its count.
    const start = limit.since ?? 0;
    return (at) => at >= start;
  }
  if (limit.reset === "rolling") {
    const after = now - ROLLING[limit.period];
    return (at) => at > after;
  }
  const start = calendarStart(limit.period, now, intake.timezone);
  return (at) => at >= start;
}

/**
 * Where a limit stands at `now`, from `nth`: when the activation that would fill it was made, counting back from the
 * latest (the `count`-th latest), or null with fewer than that ever. It is full while that one is in its period, and a
 * rolling one has a place again once that one leaves it.
 */
export function limitAt(limit: Limit, intake: Intake, nth: number | null, now: number) {
  const full = nth !== null && countsFrom(limit, intake, now)(nth);
  const startsAgain = limit.period === "window" ? null : limit.reset === "calendar" ? calendarStart(limit.period, now, intake.timezone, 1) : full ? nth! + ROLLING[limit.period] : null;
  return { full, startsAgain };
}

export type IntakeState =
  | { open: true; /** When they close next: the day's hours end, or the closing date. */ until?: number | null }
  | { open: false; why: "off" }
  | { open: false; why: "notYet"; at: number }
  | { open: false; why: "ended"; at: number }
  | { open: false; why: "between"; /** The next day's hours start. */ at: number; hours: Hours }
  | { open: false; why: "full"; /** When a place opens again; null when none will before new reports close, or ever. */ reopensAt: number | null };

/**
 * The first instant a day's clock reads `minutes` after midnight, in a timezone: a time a clock change repeats counts
 * the first time round, so hours on the night clocks go back are no longer than on any other.
 */
function onClock(year: number, month: number, day: number, minutes: number, timeZone: string) {
  const at = zoned(year, month, day, Math.floor(minutes / 60), minutes % 60, timeZone);
  const shown = wall(at, timeZone);
  // A time the clocks skip (02:30 when they go from 02:00 to 03:00) is the moment they jump: what's left of the
  // hours after it stays open. Found by halving the hours before, on the offset changing.
  if (shown.hour * 60 + shown.minute !== minutes) {
    const after = offsetAt(at, timeZone);
    let low = at - 3 * 3_600_000;
    let high = at;
    while (high - low > 1000) {
      const mid = Math.floor((low + high) / 2);
      if (offsetAt(mid, timeZone) === after) high = mid;
      else low = mid;
    }
    // Clocks change on the minute: the second found is just after it.
    return Math.floor(high / 60_000) * 60_000;
  }
  const hourBefore = wall(at - 3_600_000, timeZone);
  // ponytail: one-hour repeats only; Lord Howe's half-hour one is read the second time round.
  return hourBefore.day === shown.day && hourBefore.hour === shown.hour && hourBefore.minute === shown.minute ? at - 3_600_000 : at;
}

/** A day's hours, `ahead` days after the day `at` is in, read in a timezone, with that day's midnight. */
function dayHours(hours: Hours, at: number, ahead: number, timeZone: string) {
  const { year, month, day } = wall(at, timeZone);
  const midnight = zoned(year, month - 1, day + ahead, 0, 0, timeZone);
  return { midnight, start: onClock(year, month - 1, day + ahead, hours.from, timeZone), end: onClock(year, month - 1, day + ahead, hours.to, timeZone), picked: hours.days.includes(wall(midnight, timeZone).weekday) };
}

/** The day's hours `at` is in, or the next to start, read in a timezone; null when none starts in the next week. */
export function hoursAt(hours: Hours, at: number, timeZone: string): { start: number; end: number } | null {
  for (let ahead = 0; ahead <= 7; ahead++) {
    const { start, end, picked } = dayHours(hours, at, ahead, timeZone);
    if (picked && end > at) return { start, end };
  }
  return null;
}

/** Every day from one instant to another, for drawing them, with its hours cut to the two: at most `most` days. */
export function hoursBetween(hours: Hours, from: number, to: number, timeZone: string, most = 31) {
  const days: { day: number; start: number; end: number; open: boolean }[] = [];
  for (let ahead = 0; days.length < most; ahead++) {
    const { midnight, start, end, picked } = dayHours(hours, from, ahead, timeZone);
    if (midnight >= to) break;
    const opens = Math.max(start, from);
    const closes = Math.min(end, to);
    days.push({ day: midnight, start: opens, end: closes, open: picked && closes > opens });
  }
  return days;
}

/** `intakeAt` for a caller that reads it once and has no clock to show hours on: the day's hours themselves are left out. */
export const takingOf = (intake: Intake, nths: Record<string, number | null>, now: number) => {
  const state = intakeAt(intake, nths, now);
  return state.open || state.why !== "between" ? state : { open: false as const, why: state.why, at: state.at };
};

/** Whether a new report can start and a draft go on at `now`, and why not. `nths` is each limit's `nth`, by its id. */
export function intakeAt(intake: Intake, nths: Record<string, number | null>, now: number): IntakeState {
  if (intake.mode === "off") return { open: false, why: "off" };
  const hours = intake.mode === "dates" ? (intake.hours ?? null) : null;
  const closes = intake.mode === "dates" ? intake.closesAt : null;
  let until: number | null = closes;
  // Waiting for today's hours or the next day's: said only once no limit is full, which says more.
  let between: IntakeState | null = null;
  if (intake.mode === "dates") {
    if (closes !== null && now >= closes) return { open: false, why: "ended", at: closes };
    const opens = intake.opensAt;
    if (hours) {
      // The first hours from now, or from the opening date: none before they close is the same as closed.
      const next = hoursAt(hours, Math.max(now, opens ?? now), intake.timezone);
      if (!next || (closes !== null && next.start >= closes)) return opens !== null && now < opens ? { open: false, why: "notYet", at: opens } : { open: false, why: "ended", at: closes ?? now };
      const start = Math.max(next.start, opens ?? next.start);
      if (opens !== null && now < opens) return { open: false, why: "notYet", at: start };
      if (now < start) between = { open: false, why: "between", at: start, hours };
      until = closes === null ? next.end : Math.min(next.end, closes);
    } else if (opens !== null && now < opens) return { open: false, why: "notYet", at: opens };
  }
  const full = intake.limits.map((limit) => limitAt(limit, intake, nths[limit.id] ?? null, now)).filter((limit) => limit.full);
  if (!full.length) return between ?? { open: true, until };
  // Every full limit has to have a place again before a report can go on: the latest of them, or never.
  let reopensAt = full.some((limit) => limit.startsAgain === null) ? null : Math.max(...full.map((limit) => limit.startsAgain!));
  // With daily hours, a place that frees outside them is taken up when they next start.
  if (reopensAt !== null && hours) {
    const next = hoursAt(hours, reopensAt, intake.timezone);
    reopensAt = next ? Math.max(next.start, reopensAt) : null;
  }
  return { open: false, why: "full", reopensAt: reopensAt !== null && closes !== null && reopensAt >= closes ? null : reopensAt };
}

/** Each limit's `nth` from the times of the latest activations, newest first. */
export const nthsOf = (limits: Limit[], latest: number[]) => Object.fromEntries(limits.map((limit) => [limit.id, latest[limit.count - 1] ?? null]));

/** How many activations a limit has counted in the period `now` is in, from the latest activations, newest first. */
export function usedAt(limit: Limit, intake: Intake, latest: number[], now: number) {
  const counts = countsFrom(limit, intake, now);
  let used = 0;
  while (used < latest.length && counts(latest[used])) used++;
  return used;
}

/** What is wrong with intake settings an admin saves, in words for them; null when they can be kept. */
export function intakeProblem(intake: Intake, now: number, saved: Intake): string | null {
  if (!isTimezone(intake.timezone)) return "Pick a timezone from the list.";
  if (intake.limits.length > LIMITS_MAX) return `Keep to ${LIMITS_MAX} limits.`;
  if (intake.limits.some((limit) => !Number.isInteger(limit.count) || limit.count < 1 || limit.count > LIMIT_COUNT_MAX)) return `A limit is a whole number of publications, from 1 to ${LIMIT_COUNT_MAX.toLocaleString("en")}.`;
  if (new Set(intake.limits.map((limit) => limit.id)).size !== intake.limits.length) return "Each limit needs its own id.";
  if (intake.opensAt !== null && intake.closesAt !== null && intake.closesAt <= intake.opensAt) return "Pick a closing time after they open.";
  const { hours, meeting } = intake;
  if (hours) {
    const minute = (at: number) => Number.isInteger(at) && at >= 0 && at < 24 * 60;
    if (!minute(hours.from) || !minute(hours.to)) return "Enter the hours as times of day, such as 12:00.";
    if (hours.to <= hours.from) return "Pick an end time after the start.";
    if (!hours.days.length) return "Pick at least one day.";
    if (hours.days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) || new Set(hours.days).size !== hours.days.length) return "Pick each day once.";
  }
  if (meeting) {
    if (!/^https:\/\/\S+$/.test(meeting.url) || meeting.url.length > MEETING_URL_MAX) return "Enter a session link that starts with https://.";
    if (meeting.name.length > MEETING_NAME_MAX) return `Keep the session's name to ${MEETING_NAME_MAX} characters.`;
  }
  // A closing time already past is kept as it was saved, but a new one has to be still to come.
  if (intake.closesAt !== null && intake.closesAt !== saved.closesAt && intake.closesAt <= now) return "Pick a closing time still to come.";
  return null;
}
