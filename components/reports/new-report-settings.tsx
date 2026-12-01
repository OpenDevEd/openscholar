"use client";

// Settings > Admin > Publishing: whether new reports are open, between which dates, and how many activations each
// period takes (lib/reports/intake.ts). Saved whole on each change (convex/reports/intake.ts `save`).

import { useId, useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useFormatter, useTranslations } from "next-intl";
import { api } from "@/convex/_generated/api";
import { Ban, CalendarClock, CircleCheck, Clock3, Gauge, Globe2, Hourglass, Plus, Sun, TimerReset, Trash2, UserPlus, Video } from "@/components/icons";
import { MeetingMark, isSignUp, serviceOf } from "@/components/icons/meeting-icons";
import { LIST, Segmented, Zone } from "@/components/settings/parts";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { TimezonePicker } from "@/components/evidence-libraries/configuration/sections/notifications-fields";
import { FieldMessage } from "@/components/reports/form";
import { useNow } from "@/components/reports/intake-notice";
import { useFailed } from "@/components/reports/words";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TooltipHint } from "@/components/ui/tooltip";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useHeld } from "@/lib/hooks/use-held";
import { useScopeArgs, useSettingsScope } from "@/components/reports/settings-scope";
import { LIMITS_MAX, LIMIT_COUNT_MAX, MEETING_NAME_MAX, WEEK, fromLocalInput, hoursBetween, intakeAt, limitAt, toLocalInput, type Hours, type Intake, type IntakeState, type Limit, type Meeting, type Period } from "@/lib/reports/intake";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;
/** The most days the daily hours draw one by one. */
const DRAWN_DAYS = 14;
/** The hours a new daily window starts with: the hour after midday, Monday to Friday. */
const HOURS_FIRST: Hours = { from: 12 * 60, to: 13 * 60, days: [1, 2, 3, 4, 5] };

/** Every calendar day the dates touch, when they are few enough to draw one by one; null when they aren't. */
function drawnDays(hours: Hours, start: number, end: number, timeZone: string) {
  if (end <= start) return null;
  const days = hoursBetween(hours, start, end, timeZone, DRAWN_DAYS + 1);
  return days.length <= DRAWN_DAYS ? days : null;
}

/** Minutes after midnight as a `time` box's value, and back. */
const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const fromTime = (value: string) => {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** A date and time as the admin reads it, in the timezone the settings use. */
function useWhen(timeZone: string) {
  const format = useFormatter();
  return (at: number) => format.dateTime(at, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
}

type Admin = FunctionReturnType<typeof api.reports.intake.admin>;

/** What the section reads, asked where the page waits for its settings, so the section is there when the page is. */
export function useIntakeAdmin() {
  const now = useNow();
  // Counted to the minute: each minute asks again, and the last answer stays up until the next is in.
  const minute = Math.floor(now / 60_000) * 60_000;
  const { value: data } = useHeld(useProtectedQuery(api.reports.intake.admin, { ...useScopeArgs(), now: minute }).data);
  return { data, minute, now };
}

export function NewReportSettings({ data: { intake, uses }, minute, now }: { data: Admin; /** The minute the counts are for, which the query was asked with. */ minute: number; now: number }) {
  const t = useTranslations("publishReports.settings.intake");
  const failed = useFailed();
  const when = useWhen(intake.timezone);
  // A change shows at once and the server's answer follows; a refusal puts it back and says why.
  const at = useScopeArgs();
  const scope = useSettingsScope();
  const saveIntake = useMutation(api.reports.intake.save).withOptimisticUpdate((store, { workspace: _workspace, ...asked }) => {
    const shown = store.getQuery(api.reports.intake.admin, { ...at, now: minute });
    if (shown) store.setQuery(api.reports.intake.admin, { ...at, now: minute }, { ...shown, intake: { ...shown.intake, ...asked } });
  });
  const save = (asked: Omit<Parameters<typeof saveIntake>[0], "workspace">) => saveIntake({ ...at, ...asked });
  // Only what changed is sent: the server keeps the rest as saved.
  const set = (patch: Partial<Omit<Intake, "openedAt">>) => void save(patch).catch(failed);
  const setLimit = (id: string, patch: Partial<Limit>) => set({ limits: intake.limits.map((limit) => (limit.id === id ? { ...limit, ...patch } : limit)) });
  const add = () => {
    // The first limit is the one most need: the whole time open between dates, or a week. Another is most often a day.
    const period: Period = intake.limits.length ? "day" : intake.mode === "dates" ? "window" : "week";
    set({ limits: [...intake.limits, { id: crypto.randomUUID(), count: 1000, period, reset: "calendar" }] });
  };
  const counted = (id: string) => uses.find((use) => use.id === id);
  const state = intakeAt(intake, Object.fromEntries(uses.map((use) => [use.id, use.nth])), now);
  // The timezone matters only where something is read on a clock: the dates, or a period that starts at midnight.
  const clocked = intake.mode === "dates" || intake.limits.some((limit) => limit.period !== "window" && limit.reset === "calendar");

  return (
    <Zone label={t("title")} aside={<StateChip state={state} when={when} />}>
      <ul className={LIST}>
        <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5">
          <span className="min-w-0 flex-1 basis-64">
            <span className="block text-sm font-medium">{t("when")}</span>
            <span className="block text-xs text-muted-foreground">{t(scope && intake.mode !== "dates" ? `hintWorkspace.${intake.mode}` : `hint.${intake.mode}`)}</span>
          </span>
          <Segmented
            wraps
            label={t("when")}
            value={intake.mode}
            onChange={(mode) => set({ mode })}
            options={[
              { id: "off", label: t("mode.off"), icon: Ban },
              { id: "on", label: t("mode.on"), icon: CircleCheck },
              { id: "dates", label: t("mode.dates"), icon: CalendarClock },
            ]}
          />
        </li>
        {/* Keyed by the timezone, which reads the dates again. A saved date that changes (refused, or from elsewhere) goes
            into its box without a remount, so saving one date never takes the focus from the other. */}
        {intake.mode === "dates" ? <DatesRow key={intake.timezone} intake={intake} now={now} onChange={set} /> : null}
        {intake.mode === "dates" ? <HoursRow key={intake.hours ? "set" : "all"} intake={intake} now={now} onChange={(hours) => set({ hours })} /> : null}
        {clocked ? (
          <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3.5">
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-medium">
                <Globe2 className="size-4 text-muted-foreground" />
                {t("timezone")}
              </span>
              <span className="block text-xs text-muted-foreground">{t("timezoneHint")}</span>
            </span>
            <span className="w-full sm:w-64">
              <TimezonePicker id="intake-timezone" invalid={false} value={intake.timezone} onChange={(timezone) => set({ timezone })} />
            </span>
          </li>
        ) : null}
      </ul>

      <div className="space-y-2.5 pt-3">
        {/* At large text on a phone, Add limit goes under the heading and its label wraps, rather than running off the screen. */}
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-3 ps-1">
          <h3 className="text-xs font-medium text-muted-foreground">{t("limits")}</h3>
          <Button
            size="sm"
            variant="outline"
            className="ms-auto max-sm:h-auto max-sm:min-h-8 max-sm:shrink max-sm:py-1 max-sm:whitespace-normal"
            disabled={intake.limits.length >= LIMITS_MAX}
            onClick={add}
          >
            <Plus /> {t("addLimit")}
          </Button>
        </div>
        <ul className={LIST}>
          {intake.limits.length ? (
            intake.limits.map((limit) => (
              <LimitRow
                key={limit.id}
                limit={limit}
                // A limit just added or changed has its count once the server answers.
                used={counted(limit.id)?.used ?? 0}
                {...limitAt(limit, intake, counted(limit.id)?.nth ?? null, now)}
                dates={intake.mode === "dates"}
                when={when}
                onChange={(patch) => setLimit(limit.id, patch)}
                onRemove={() => set({ limits: intake.limits.filter((kept) => kept.id !== limit.id) })}
              />
            ))
          ) : (
            <li className="flex items-center gap-3 px-4 py-3.5 text-sm text-muted-foreground">
              <Gauge className="size-4 shrink-0" />
              {t("noLimits")}
            </li>
          )}
        </ul>
        {/* Whose activations a limit counts: the series' limits count every workspace that follows them, a workspace's own count only its own. */}
        <p className="ps-1 text-xs text-muted-foreground">{t(scope?.own.includes("intake") ? "limitsHintOwn" : "limitsHint")}</p>
      </div>

      <div className="space-y-2.5 pt-3">
        <h3 className="flex min-h-7 items-center ps-1 text-xs font-medium text-muted-foreground">{t("meeting.title")}</h3>
        <ul className={LIST}>
          <MeetingRow meeting={intake.meeting ?? null} onChange={(meeting) => set({ meeting })} />
        </ul>
      </div>
    </Zone>
  );
}

/** Where new reports stand, beside the heading. */
function StateChip({ state, when }: { state: IntakeState; when: (at: number) => string }) {
  const t = useTranslations("publishReports.settings.intake.state");
  if (state.open) return <StatusChip tone="success" icon="tone">{state.until == null ? t("open") : t("openUntil", { date: when(state.until) })}</StatusChip>;
  if (state.why === "between") return <StatusChip tone="neutral" icon={Clock3}>{t("between", { date: when(state.at) })}</StatusChip>;
  if (state.why === "off") return <StatusChip tone="neutral" icon={Ban}>{t("off")}</StatusChip>;
  if (state.why === "notYet") return <StatusChip tone="neutral" icon={CalendarClock}>{t("opens", { date: when(state.at) })}</StatusChip>;
  if (state.why === "ended") return <StatusChip tone="neutral" icon={Hourglass}>{t("ended", { date: when(state.at) })}</StatusChip>;
  return <StatusChip tone="warning" icon="tone">{state.reopensAt === null ? t("full") : t("fullUntil", { date: when(state.reopensAt) })}</StatusChip>;
}

/** When new reports open and close, and where now is between them. */
function DatesRow({ intake, now, onChange }: { intake: Intake; now: number; onChange: (patch: Partial<Intake>) => void }) {
  const t = useTranslations("publishReports.settings.intake");
  const format = useFormatter();
  const id = useId();
  const { timezone } = intake;
  const shown = (at: number | null) => (at === null ? "" : toLocalInput(at, timezone));
  const [opens, setOpens] = useState(shown(intake.opensAt));
  const [closes, setCloses] = useState(shown(intake.closesAt));
  const [was, setWas] = useState({ opensAt: intake.opensAt, closesAt: intake.closesAt });
  if (was.opensAt !== intake.opensAt || was.closesAt !== intake.closesAt) {
    setWas({ opensAt: intake.opensAt, closesAt: intake.closesAt });
    if (was.opensAt !== intake.opensAt) setOpens(shown(intake.opensAt));
    if (was.closesAt !== intake.closesAt) setCloses(shown(intake.closesAt));
  }
  const opensAt = opens ? fromLocalInput(opens, timezone) : null;
  const closesAt = closes ? fromLocalInput(closes, timezone) : null;
  // A new close still to come, and after the opening: anything else is said at the box and not saved.
  const closeWrong = closesAt === null ? null : closesAt !== intake.closesAt && closesAt <= now ? t("closePast") : opensAt !== null && closesAt <= opensAt ? t("closeBeforeOpen") : null;
  const commit = () => {
    if (!closeWrong && (opensAt !== intake.opensAt || closesAt !== intake.closesAt)) onChange({ opensAt, closesAt });
  };
  const start = intake.opensAt ?? intake.openedAt ?? now;
  const end = intake.closesAt;
  // With daily hours over two weeks or less, their own row draws the days instead (HoursRow).
  const span = end !== null && end > start && !(intake.hours && drawnDays(intake.hours, start, end, timezone)) ? end - start : null;
  const through = span === null ? 0 : Math.min(1, Math.max(0, (now - start) / span));
  return (
    <li className="space-y-3 px-4 py-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-opens`} className="flex items-center gap-2 text-sm font-medium">
            <CalendarClock className="size-4 text-muted-foreground" />
            {t("opens")}
          </label>
          <Input id={`${id}-opens`} type="datetime-local" value={opens} onChange={(event) => setOpens(event.target.value)} onBlur={commit} aria-describedby={`${id}-opens-hint`} />
          <span id={`${id}-opens-hint`} className="block ps-1 text-xs text-muted-foreground">
            {t("opensHint")}
          </span>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-closes`} className="flex items-center gap-2 text-sm font-medium">
            <Hourglass className="size-4 text-muted-foreground" />
            {t("closes")}
          </label>
          <Input
            id={`${id}-closes`}
            type="datetime-local"
            min={toLocalInput(now, timezone)}
            value={closes}
            onChange={(event) => setCloses(event.target.value)}
            onBlur={commit}
            aria-invalid={closeWrong ? true : undefined}
            aria-describedby={closeWrong ? `${id}-closes-error` : `${id}-closes-hint`}
          />
          {closeWrong ? (
            <FieldMessage id={`${id}-closes-error`}>{closeWrong}</FieldMessage>
          ) : (
            <span id={`${id}-closes-hint`} className="block ps-1 text-xs text-muted-foreground">
              {t("closesHint")}
            </span>
          )}
        </div>
      </div>
      {/* Where now is between the two, as saved: a track that fills as the time runs. */}
      {span !== null ? (
        <div className="space-y-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
            <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${through * 100}%` }} />
          </div>
          <div className="flex items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground">
            <span>{format.dateTime(start, { day: "numeric", month: "short", timeZone: timezone })}</span>
            <span className="flex items-center gap-1.5">
              <Clock3 className="size-3.5" />
              {now < start ? t("startsIn", { time: format.relativeTime(start, now) }) : now >= end! ? t("over") : t("left", { time: format.relativeTime(end!, now) })}
            </span>
            <span>{format.dateTime(end!, { day: "numeric", month: "short", timeZone: timezone })}</span>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** One limit: how many activations, in what period, counted how, and how far through it is. */
function LimitRow({ limit, used, full, startsAgain, dates, when, onChange, onRemove }: { limit: Limit; /** Activations counted in the period now. */ used: number; full: boolean; /** When its count starts again, or a rolling one has a place again; null when it doesn't. */ startsAgain: number | null; /** New reports open between dates: "in total" is while they are. */ dates: boolean; when: (at: number) => string; onChange: (patch: Partial<Limit>) => void; onRemove: () => void }) {
  const t = useTranslations("publishReports.settings.intake");
  const format = useFormatter();
  const settings = useTranslations("publishReports.settings");
  const id = useId();
  const [count, setCount] = useState(String(limit.count));
  const [was, setWas] = useState(limit.count);
  // A count saved from elsewhere, or put back after a refusal, replaces the box unless something else is being typed.
  if (limit.count !== was) {
    setWas(limit.count);
    if (Number(count) === was) setCount(String(limit.count));
  }
  const typed = Number(count.trim());
  const wrong = !/^\d+$/.test(count.trim()) || typed < 1 || typed > LIMIT_COUNT_MAX ? settings("wholeNumber", { min: format.number(1), max: format.number(LIMIT_COUNT_MAX) }) : null;
  const commit = () => {
    if (!wrong && typed !== limit.count) onChange({ count: typed });
  };
  return (
    <li className="space-y-3 px-4 py-3.5">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Input
            id={`${id}-count`}
            inputMode="numeric"
            aria-label={t("countLabel")}
            value={count}
            onChange={(event) => setCount(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            aria-invalid={wrong ? true : undefined}
            aria-describedby={wrong ? `${id}-count-error` : undefined}
            className="h-8 w-24 text-end tabular-nums"
          />
          <span className="text-sm">{t("activations", { count: wrong ? limit.count : typed })}</span>
          <Select value={limit.period} onValueChange={(period) => onChange({ period: period as Period })}>
            <SelectTrigger size="sm" aria-label={t("periodLabel")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="day">{t("period.day")}</SelectItem>
              <SelectItem value="week">{t("period.week")}</SelectItem>
              <SelectItem value="month">{t("period.month")}</SelectItem>
              <SelectItem value="window">{t(dates ? "period.dates" : "period.total")}</SelectItem>
            </SelectContent>
          </Select>
          {limit.period === "window" ? null : (
            <Segmented
              label={t("resetLabel")}
              value={limit.reset}
              onChange={(reset) => onChange({ reset })}
              options={[
                { id: "rolling", label: t(`rolling.${limit.period}`), icon: TimerReset },
                { id: "calendar", label: t(`calendar.${limit.period}`), icon: CalendarClock },
              ]}
            />
          )}
        </div>
        <TooltipHint label={t("remove")}>
          <Button variant="ghost" size="icon" aria-label={t("remove")} className="size-8 shrink-0 text-muted-foreground" onClick={onRemove}>
            <Trash2 />
          </Button>
        </TooltipHint>
      </div>
      {wrong ? (
        <FieldMessage id={`${id}-count-error`} className="-mt-1.5">
          {wrong}
        </FieldMessage>
      ) : null}
      {/* How much of this period it has taken, as a meter, with when the count starts again. */}
      <div className="space-y-1.5">
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={limit.count} aria-valuenow={Math.min(used, limit.count)} aria-label={t("usedLabel")}>
          <div className={cn("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", full ? "bg-warning" : "bg-primary")} style={{ width: `${Math.min(1, used / limit.count) * 100}%` }} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <span className="text-xs tabular-nums text-muted-foreground">{t("used", { used: format.number(Math.min(used, limit.count)), count: format.number(limit.count) })}</span>
          <span className="flex flex-wrap items-center gap-1.5">
            {full ? (
              <StatusChip tone="warning" icon="tone">
                {t("full")}
              </StatusChip>
            ) : null}
            {limit.period === "window" && (dates || limit.since !== undefined) ? (
              <StatusChip tone="neutral" icon={Hourglass}>
                {dates ? t("untilClose") : t("sinceAdded", { date: when(limit.since!) })}
              </StatusChip>
            ) : startsAgain !== null ? (
              <StatusChip tone="neutral" icon={limit.reset === "calendar" ? CalendarClock : TimerReset}>
                {t(limit.reset === "calendar" ? "startsAgain" : "frees", { date: when(startsAgain) })}
              </StatusChip>
            ) : null}
          </span>
        </div>
      </div>
    </li>
  );
}

/** The hours new reports open each day between the dates, on which weekdays, and those days drawn one by one. */
function HoursRow({ intake, now, onChange }: { intake: Intake; now: number; onChange: (hours: Hours | null) => void }) {
  const t = useTranslations("publishReports.settings.intake.hours");
  const format = useFormatter();
  const id = useId();
  const { hours = null, timezone } = intake;
  const [from, setFrom] = useState(toTime(hours?.from ?? HOURS_FIRST.from));
  const [to, setTo] = useState(toTime(hours?.to ?? HOURS_FIRST.to));
  // Hours saved from elsewhere, or put back after a refusal, go into their boxes without a remount.
  const [was, setWas] = useState({ from: hours?.from, to: hours?.to });
  if (was.from !== hours?.from || was.to !== hours?.to) {
    setWas({ from: hours?.from, to: hours?.to });
    if (was.from !== hours?.from) setFrom(toTime(hours?.from ?? HOURS_FIRST.from));
    if (was.to !== hours?.to) setTo(toTime(hours?.to ?? HOURS_FIRST.to));
  }
  const fromAt = fromTime(from);
  const toAt = fromTime(to);
  const wrong = fromAt === null || toAt === null ? t("timeWrong") : toAt <= fromAt ? t("endBeforeStart") : null;
  const commit = () => {
    if (hours && !wrong && (fromAt !== hours.from || toAt !== hours.to)) onChange({ ...hours, from: fromAt!, to: toAt! });
  };
  const toggle = (day: number) => hours && onChange({ ...hours, days: hours.days.includes(day) ? hours.days.filter((kept) => kept !== day) : [...hours.days, day] });
  // A Monday, to name each weekday in the page's language.
  const monday = Date.UTC(2026, 10, 30, 12);
  return (
    <li className="space-y-3 px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <span className="min-w-0 flex-1 basis-64">
          <span className="flex items-center gap-2 text-sm font-medium">
            <Clock3 className="size-4 text-muted-foreground" />
            {t("title")}
          </span>
          <span className="block text-xs text-muted-foreground">{t(hours ? "hintSet" : "hintAll")}</span>
        </span>
        <Segmented
          wraps
          label={t("title")}
          value={hours ? "set" : "all"}
          onChange={(value) => onChange(value === "all" ? null : HOURS_FIRST)}
          options={[
            { id: "all", label: t("all"), icon: Sun },
            { id: "set", label: t("set"), icon: Clock3 },
          ]}
        />
      </div>
      {hours ? (
        <>
          <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor={`${id}-from`} className="block ps-1 text-xs font-medium text-muted-foreground">
                  {t("from")}
                </label>
                <Input id={`${id}-from`} type="time" step={300} value={from} onChange={(event) => setFrom(event.target.value)} onBlur={commit} className="w-32 tabular-nums" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${id}-to`} className="block ps-1 text-xs font-medium text-muted-foreground">
                  {t("to")}
                </label>
                <Input
                  id={`${id}-to`}
                  type="time"
                  step={300}
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  onBlur={commit}
                  aria-invalid={wrong ? true : undefined}
                  aria-describedby={wrong ? `${id}-to-error` : undefined}
                  className="w-32 tabular-nums"
                />
              </div>
            </div>
            <div className="min-w-0 space-y-1.5 max-sm:w-full">
              <span id={`${id}-days`} className="block ps-1 text-xs font-medium text-muted-foreground">
                {t("days")}
              </span>
              {/* Any number of days, so each is its own switch in one pill, as Segmented draws a choice of one. */}
              <div role="group" aria-labelledby={`${id}-days`} aria-describedby={hours.days.length ? undefined : `${id}-days-error`} className="inline-flex rounded-full bg-inset p-1 max-sm:grid max-sm:w-full max-sm:grid-cols-7">
                {WEEK.map((day, index) => {
                  const on = hours.days.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(day)}
                      className={cn(
                        "flex h-8 min-w-11 items-center justify-center rounded-full px-2.5 text-xs font-medium transition-colors max-sm:min-w-0 max-sm:px-0",
                        on ? "bg-primary/15 text-primary ring-1 ring-primary/40" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {format.dateTime(monday + index * DAY, { weekday: "short", timeZone: "UTC" })}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          {wrong ? <FieldMessage id={`${id}-to-error`}>{wrong}</FieldMessage> : null}
          {hours.days.length ? null : <FieldMessage id={`${id}-days-error`}>{t("noDays")}</FieldMessage>}
          {intake.closesAt !== null ? <Days hours={hours} start={intake.opensAt ?? intake.openedAt ?? now} end={intake.closesAt} now={now} timeZone={timezone} /> : null}
        </>
      ) : null}
    </li>
  );
}

/** Each day between the dates, two weeks at most: whether it opens, and how far through its hours now is. */
function Days({ hours, start, end, now, timeZone }: { hours: Hours; start: number; end: number; now: number; timeZone: string }) {
  const t = useTranslations("publishReports.settings.intake.hours");
  const format = useFormatter();
  const days = drawnDays(hours, start, end, timeZone);
  if (!days) return null;
  const sessions = days.filter((day) => day.open);
  const left = sessions.filter((day) => day.end > now).length;
  const time = (at: number, zone = false) => format.dateTime(at, { hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: zone ? "short" : undefined });
  return (
    <div className="space-y-2">
      {/* A week a row at most, and no day narrower than its words: two weeks take two rows, a phone four days a row. */}
      <ol className="grid grid-cols-[repeat(auto-fit,minmax(max(4.25rem,calc((100%-2.25rem)/7)),1fr))] gap-1.5">
        {days.map((day) => {
          const live = day.open && now >= day.start && now < day.end;
          const done = day.open && now >= day.end;
          return (
            <li
              key={day.day}
              className={cn("min-w-0 space-y-1.5 rounded-xl px-1.5 py-2 text-center", live ? "bg-primary/10 ring-1 ring-primary/40" : "bg-inset", !day.open && "opacity-50")}
            >
              <span className={cn("block truncate text-[0.6875rem] leading-none", live ? "text-primary" : "text-muted-foreground")}>{format.dateTime(day.day, { weekday: "short", timeZone })}</span>
              <span className={cn("block text-sm font-semibold tabular-nums leading-none", live && "text-primary")}>{format.dateTime(day.day, { day: "numeric", timeZone })}</span>
              {/* Where the day stands: over, on now, when it opens, or not a day it opens. */}
              <span className={cn("flex items-center justify-center gap-1 truncate text-[0.6875rem] font-medium leading-4", done ? "ink-success" : live ? "text-primary" : "text-muted-foreground")}>
                {done ? <CircleCheck className="size-3 shrink-0" /> : null}
                {!day.open ? t("dayClosed") : done ? t("dayDone") : live ? t("dayLive") : time(day.start)}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusChip tone="neutral" icon={Clock3}>
          {t("range", { from: time(sessions[0]?.start ?? start), to: time(sessions[0]?.end ?? end, true) })}
        </StatusChip>
        <StatusChip tone="neutral" icon={CalendarClock}>
          {left === sessions.length ? t("sessions", { count: sessions.length }) : t("sessionsLeft", { left, count: sessions.length })}
        </StatusChip>
      </div>
    </div>
  );
}

/** An optional call authors can join from the Publish page while new reports are open: its link and its name. */
function MeetingRow({ meeting, onChange }: { meeting: Meeting | null; onChange: (meeting: Meeting | null) => void }) {
  const t = useTranslations("publishReports.settings.intake.meeting");
  const id = useId();
  const [url, setUrl] = useState(meeting?.url ?? "");
  const [name, setName] = useState(meeting?.name ?? "");
  // A link or name saved from elsewhere goes into its box, without a remount that would take the focus.
  const [was, setWas] = useState({ url: meeting?.url ?? "", name: meeting?.name ?? "" });
  if (was.url !== (meeting?.url ?? "") || was.name !== (meeting?.name ?? "")) {
    setWas({ url: meeting?.url ?? "", name: meeting?.name ?? "" });
    if (was.url !== (meeting?.url ?? "")) setUrl(meeting?.url ?? "");
    if (was.name !== (meeting?.name ?? "")) setName(meeting?.name ?? "");
  }
  const typed = url.trim();
  const wrong = typed && !/^https:\/\/\S+$/.test(typed) ? t("urlWrong") : null;
  const commit = () => {
    if (wrong) return;
    // A new link that is plainly a sign-up page says so by itself; otherwise it keeps the kind it had, or is the call.
    const kind = typed !== meeting?.url && isSignUp(typed) ? "register" : (meeting?.kind ?? "join");
    const next = typed ? { url: typed, name: name.trim(), kind } : null;
    if (next?.url !== meeting?.url || next?.name !== meeting?.name || next?.kind !== meeting?.kind) onChange(next);
  };
  const service = typed && !wrong ? serviceOf(typed) : null;
  return (
    <>
    <li className="space-y-3 px-4 py-3.5">
      <span className="block min-w-0">
        <span className="block text-sm font-medium">{t("label")}</span>
        <span className="block text-xs text-muted-foreground">{t("hint")}</span>
      </span>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-url`} className="block ps-1 text-xs font-medium text-muted-foreground">
            {t("url")}
          </label>
          <div className="relative">
            <MeetingMark url={service ? typed : ""} className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id={`${id}-url`}
              type="url"
              inputMode="url"
              placeholder="https://zoom.us/j/…"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onBlur={commit}
              aria-invalid={wrong ? true : undefined}
              aria-describedby={wrong ? `${id}-url-error` : `${id}-url-hint`}
              className="ps-9"
            />
          </div>
          {wrong ? (
            <FieldMessage id={`${id}-url-error`}>{wrong}</FieldMessage>
          ) : (
            <span id={`${id}-url-hint`} className="block ps-1 text-xs text-muted-foreground">
              {service ? t(isSignUp(typed) ? "service.zoomSignUp" : `service.${service}`) : t("urlHint")}
            </span>
          )}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-name`} className="block ps-1 text-xs font-medium text-muted-foreground">
            {t("name")}
          </label>
          <Input id={`${id}-name`} placeholder={t("namePlaceholder")} maxLength={MEETING_NAME_MAX} value={name} onChange={(event) => setName(event.target.value)} onBlur={commit} disabled={!typed} />
          <span className="block ps-1 text-xs text-muted-foreground">{t("nameHint")}</span>
        </div>
      </div>
    </li>
      {meeting ? (
        <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5">
          <span className="min-w-0 flex-1 basis-64">
            <span className="block text-sm font-medium">{t("kindLabel")}</span>
            <span className="block text-xs text-muted-foreground">{t(`kindHint.${meeting.kind}`)}</span>
          </span>
          <Segmented
            wraps
            label={t("kindLabel")}
            value={meeting.kind}
            onChange={(kind) => onChange({ ...meeting, kind })}
            options={[
              { id: "join", label: t("kind.join"), icon: Video },
              { id: "register", label: t("kind.register"), icon: UserPlus },
            ]}
          />
        </li>
      ) : null}
    </>
  );
}
