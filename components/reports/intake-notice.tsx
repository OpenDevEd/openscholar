"use client";

// What the Publish page says while new reports are closed (lib/reports/intake.ts): above the list, on a draft, on a
// new report, and as the reason beside a Next or Activate that waits.

import { createContext, useContext, useSyncExternalStore } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowUpRight, Ban, CalendarClock, Clock3, FileText, Hourglass } from "@/components/icons";
import { MeetingMark, serviceOf, type MeetingService } from "@/components/icons/meeting-icons";
import { ListEmpty } from "@/components/evidence-libraries/list-controls";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { Button } from "@/components/ui/button";
import { TooltipHint } from "@/components/ui/tooltip";
import { hoursAt, type IntakeState, type Meeting } from "@/lib/reports/intake";
import { cn } from "@/lib/utils";

type Closed = Exclude<IntakeState, { open: true }>;

// The clock, read every 30 seconds: a period that starts or ends while a page is open changes it there.
const TICK = 30_000;
function subscribeClock(listener: () => void) {
  const timer = window.setInterval(listener, TICK);
  return () => window.clearInterval(timer);
}
const tick = () => Math.floor(Date.now() / TICK) * TICK;

/** Now, to the last 30 seconds. */
export function useNow(): number {
  return useSyncExternalStore(subscribeClock, tick, tick);
}

/** Whether new reports are open on this page, worked out once where the page reads its settings (PublishFlow). */
export const IntakeOpen = createContext<IntakeState>({ open: true });
/** The reason a draft's Next waits, given to every Next of a draft (NextButton). Null while a draft can go on. */
export const IntakeShut = createContext<string | null>(null);
export const useShutNext = () => useContext(IntakeShut);

/** The call authors can join while new reports are open, if the admin gave one. */
export const IntakeMeeting = createContext<Meeting | null>(null);

/** The timezone the admin set new reports' dates and calendar periods in (Settings > Admin > Publications). */
export const IntakeClock = createContext("UTC");

// A zone named by its offset ("GMT", "GMT+1"): every reader knows it, where "WET" or "CAT" leaves most guessing.
// next-intl types only the older names; Intl takes it as it is.
const OFFSET = "shortOffset" as "short";

// The reader's own timezone, from their browser. None on the server, where the admin's stands in until the page is here.
const noSubscribe = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The timezone times are shown in on the Publish page: the reader's own, or the admin's before the browser says. */
function useReaderZone(given?: string) {
  const read = useContext(IntakeClock);
  return useSyncExternalStore(noSubscribe, browserZone, () => null) ?? given ?? read;
}

/**
 * A date in the reader's own time, with the zone's name, so it reads right wherever they are. Left to itself the
 * formatter reads the server's clock, and says nothing of it.
 */
const useWhen = (given?: string) => {
  const format = useFormatter();
  const timeZone = useReaderZone(given);
  return (at: number) => format.dateTime(at, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: OFFSET });
};

/** Why a new report can't start or a draft go on now, in a few words for beside the button; null while they can. `given` and `timeZone` are for the page that provides them. */
export function useIntakeShut(given?: IntakeState, timeZone?: string): string | null {
  const t = useTranslations("publishReports.flow.intake.shut");
  const when = useWhen(timeZone);
  const read = useContext(IntakeOpen);
  const state = given ?? read;
  if (state.open) return null;
  if (state.why === "off") return t("off");
  if (state.why === "notYet") return t("notYet", { date: when(state.at) });
  if (state.why === "between") return t("between", { date: when(state.at) });
  if (state.why === "full" && state.reopensAt !== null) return t("next", { date: when(state.reopensAt) });
  return t("over");
}

/** The title and words for a closed state, and the date its chip gives, if any. */
function useIntakeWords(state: Closed) {
  const t = useTranslations("publishReports.flow.intake");
  const when = useWhen();
  const format = useFormatter();
  const admin = useContext(IntakeClock);
  const timeZone = useReaderZone();
  if (state.why === "between") {
    const time = (at: number, zone: boolean) => format.dateTime(at, { hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: zone ? OFFSET : undefined });
    // The hours as they fall next, on the admin's clock: their true end across a clock change, and the reader's
    // weekdays from the days they really fall on, which hours near midnight can move.
    const to = hoursAt(state.hours, state.at, admin)?.end ?? state.at;
    const weekday = (at: number) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(at));
    const starts: number[] = [];
    for (let next = hoursAt(state.hours, state.at, admin); next && starts.length < state.hours.days.length; next = hoursAt(state.hours, next.end, admin)) starts.push(next.start);
    starts.sort((a, b) => weekday(a) - weekday(b));
    const days = starts.map((at) => format.dateTime(at, { weekday: "long", timeZone }));
    const words = { from: time(state.at, false), to: time(to, true), days: format.list(days) };
    return { icon: Clock3, title: t("between.title"), body: t(days.length === 7 ? "between.everyDay" : "between.someDays", words), chip: t("opens", { date: when(state.at) }) };
  }
  if (state.why === "off") return { icon: Ban, title: t("off.title"), body: t("off.body"), chip: null };
  if (state.why === "notYet") return { icon: CalendarClock, title: t("notYet.title"), body: t("notYet.body"), chip: t("opens", { date: when(state.at) }) };
  if (state.why === "ended") return { icon: Hourglass, title: t("over.title"), body: t("ended.body"), chip: t("closed", { date: when(state.at) }) };
  return { icon: Hourglass, title: t("over.title"), body: t(state.reopensAt === null ? "full.last" : "full.body"), chip: state.reopensAt === null ? null : t("next", { date: when(state.reopensAt) }) };
}

/** The notice above the list or a draft: what is closed, why, and when it opens again. */
export function IntakeNotice({ className }: { className?: string }) {
  const state = useContext(IntakeOpen);
  if (state.open) return null;
  return <ClosedNotice state={state} className={className} />;
}

function ClosedNotice({ state, className }: { state: Closed; className?: string }) {
  const { icon: Icon, title, body, chip } = useIntakeWords(state);
  return (
    <div role="status" className={cn("flex flex-wrap items-start gap-x-4 gap-y-2.5 rounded-2xl bg-inset px-4 py-3", className)}>
      <span className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <Icon className="mt-0.5 size-4 shrink-0 ink-warning" />
        <span className="min-w-0">
          <span className="block text-sm font-medium">{title}</span>
          <span className="block text-sm text-muted-foreground">{body}</span>
        </span>
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        {chip ? (
          <StatusChip tone="neutral" icon={CalendarClock} className="shrink-0">
            {chip}
          </StatusChip>
        ) : null}
        <WaitingJoin state={state} />
      </span>
    </div>
  );
}

/** The way into the call, while new reports wait for their hours or their opening: there, and shut until then. */
function WaitingJoin({ state }: { state: Closed }) {
  const t = useTranslations("publishReports.flow.intake.meeting");
  const meeting = useContext(IntakeMeeting);
  const when = useWhen();
  if (!meeting) return null;
  // A sign-up page is open whenever there is a session still to come: signing up before it is the point.
  if (meeting.kind === "register") return state.why === "between" || state.why === "notYet" || (state.why === "full" && state.reopensAt !== null) ? <SignUp meeting={meeting} variant="outline" /> : null;
  if (state.why !== "between" && state.why !== "notYet") return null;
  return (
    <TooltipHint label={t("opensAt", { date: when(state.at) })}>
      <span tabIndex={0}>
        <Button size="sm" variant="outline" disabled>
          <MeetingMark url={meeting.url} className="size-4" /> {t("join")}
        </Button>
      </span>
    </TooltipHint>
  );
}

/** A service's name for a button, where it has one: people know where the button takes them. */
const SERVICE_NAME: Partial<Record<MeetingService, string>> = { zoom: "Zoom", meet: "Google Meet", teams: "Teams" };

/** The way to a sign-up page, named for its service. */
function SignUp({ meeting, variant }: { meeting: Meeting; variant?: "outline" }) {
  const t = useTranslations("publishReports.flow.intake.meeting");
  const name = SERVICE_NAME[serviceOf(meeting.url)];
  return (
    <Button size="sm" variant={variant} asChild>
      <a href={meeting.url} target="_blank" rel="noreferrer">
        {variant ? <MeetingMark url={meeting.url} className="size-4" /> : null}
        {name ? t("signUpOn", { service: name }) : t("signUp")} <ArrowUpRight />
      </a>
    </Button>
  );
}

/** While new reports are open, the session the admin gave: what it is, until when or how to get in, and the way there. */
export function MeetingBar({ className }: { className?: string }) {
  const t = useTranslations("publishReports.flow.intake.meeting");
  const state = useContext(IntakeOpen);
  const meeting = useContext(IntakeMeeting);
  const format = useFormatter();
  const timeZone = useReaderZone();
  if (!meeting || !state.open) return null;
  const service = serviceOf(meeting.url);
  const until = state.until == null ? null : format.dateTime(state.until, { hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: OFFSET });
  return (
    // The mark sits at the title's top, as far from the box's top as from its side: 12px both ways.
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl bg-inset p-3", className)}>
      <span className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        {/* Zoom's mark is a tile of its own; the others get one the same size. */}
        {service === "zoom" ? (
          <MeetingMark url={meeting.url} className="size-9 shrink-0 self-start" />
        ) : (
          <span className="flex size-9 shrink-0 self-start items-center justify-center rounded-lg bg-background">
            <MeetingMark url={meeting.url} className={cn("size-5", service !== "meet" && "text-primary")} />
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{meeting.name || t(`service.${service}`)}</span>
          <span className="block text-sm text-muted-foreground">
            {meeting.kind === "register" ? (SERVICE_NAME[service] ? t("emailed", { service: SERVICE_NAME[service] }) : t("emailedAny")) : until ? t("onUntil", { time: until }) : t("on")}
          </span>
        </span>
      </span>
      {meeting.kind === "register" ? (
        <SignUp meeting={meeting} />
      ) : (
        <Button size="sm" asChild>
          <a href={meeting.url} target="_blank" rel="noreferrer">
            {t("join")} <ArrowUpRight />
          </a>
        </Button>
      )}
    </div>
  );
}

/** The Publish page's new report while new reports are closed: why, when they open again, and the way to the list. */
export function IntakeClosedPage({ hasReports, onReports }: { hasReports: boolean; onReports: () => void }) {
  const state = useContext(IntakeOpen);
  if (state.open) return null;
  return <ClosedPage state={state} hasReports={hasReports} onReports={onReports} />;
}

function ClosedPage({ state, hasReports, onReports }: { state: Closed; hasReports: boolean; onReports: () => void }) {
  const t = useTranslations("publishReports.flow");
  const { icon, title, body, chip } = useIntakeWords(state);
  return (
    <ListEmpty
      icon={icon}
      description={body}
      action={
        <div className="flex flex-wrap items-center justify-center gap-2">
          {chip ? (
            <StatusChip tone="neutral" icon={CalendarClock}>
              {chip}
            </StatusChip>
          ) : null}
          <WaitingJoin state={state} />
          {hasReports ? (
            <Button size="sm" variant="outline" onClick={onReports}>
              <FileText /> {t("yourReports")}
            </Button>
          ) : null}
        </div>
      }
    >
      {title}
    </ListEmpty>
  );
}
