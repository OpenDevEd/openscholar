"use client";

// Where a report's Crossref DOI leads (lib/reports/report.ts `Landing`): its page here; its page with a banner that
// moves the reader on to its official page; or the official page. The series, or a workspace with its own settings,
// allows any of them. Where it leads is one of a report's details: picked in the details step, checked and reviewed
// with the rest, and changed later as a correction. Crossref is sent the address once the details stand.

import { useEffect, useId, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useMutation } from "convex/react";
import { useQueryState } from "nuqs";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { api } from "@/convex/_generated/api";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { FadeRow } from "@/components/ui/fade-row";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { ArrowRight, ArrowUpRight, Check, CircleCheck, Copy, FileText, Globe, Hash, Hourglass, Info, Lock } from "@/components/icons";
import { FieldLabel } from "@/components/reports/field-help";
import { LogoMark } from "@/components/logo";
import { LIST, LOCKED_LOOK, Locked, Shut, Zone } from "@/components/settings/parts";
import { FieldMessage } from "@/components/reports/form";
import { useScopeArgs } from "@/components/reports/settings-scope";
import { useFailed } from "@/components/reports/words";
import { holdCookieCard } from "@/lib/consent-storage";
import { cn } from "@/lib/utils";
import { LANDING_PLACES, NOTICE_SECONDS, VIA_DOI, landingPlaceOf, landingProblem, type Landing, type LandingPlace } from "@/lib/reports/report";
import { allowedPlaces, type Landings } from "@/lib/reports/settings";

const ICON = { page: FileText, notice: Hourglass, official: Globe } as const;
const needsUrl = (place: LandingPlace) => place !== "page";
/** An address as it is read: its host and path, without the scheme or a closing slash. */
const shortUrl = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/**
 * Settings > Admin > Publishing, and a workspace's own page: which places a report's DOI may lead to. One place on is
 * where every report's DOI leads; more lets the author pick. The last one on can't go off.
 */
export function LandingSettings({ landings, crossrefOn }: { landings: Landings; /** Crossref registers reports here: only its DOI leads where this says. */ crossrefOn: boolean }) {
  const t = useTranslations("publishReports.lead");
  const at = useScopeArgs();
  const failed = useFailed();
  // A switch moves at once and the server's answer follows; a refusal moves it back.
  const update = useMutation(api.reports.settings.update).withOptimisticUpdate((store, { landing }) => {
    const now = store.getQuery(api.reports.settings.admin, at);
    if (now && landing) store.setQuery(api.reports.settings.admin, at, { ...now, landing: { ...now.landing, ...landing } });
  });
  return <LandingZone landings={landings} crossrefOn={crossrefOn} onChange={(place, on) => void update({ ...at, landing: { [place]: on } }).catch(failed)} />;
}

/** The places a DOI may lead, each switched on or off: the settings' own rows, told of each change. */
export function LandingZone({ landings, crossrefOn, onChange }: { landings: Landings; crossrefOn: boolean; onChange: (place: LandingPlace, on: boolean) => void }) {
  const t = useTranslations("publishReports.lead");
  const allowed = allowedPlaces(landings);
  return (
    <Zone
      label={t("title")}
      aside={
        crossrefOn ? (
          <StatusChip tone={allowed.length > 1 ? "neutral" : "success"} icon={allowed.length > 1 ? undefined : ICON[allowed[0]!]}>
            {allowed.length > 1 ? t("authorsPick") : t(`short_${allowed[0]!}`)}
          </StatusChip>
        ) : null
      }
    >
      <ul className={LIST}>
        {crossrefOn ? null : (
          <li className="flex items-start gap-2 px-4 py-3.5 text-xs text-pretty text-muted-foreground">
            <Lock className="mt-px size-3.5 shrink-0" />
            {t("crossrefOff")}
          </li>
        )}
        {LANDING_PLACES.map((place) => {
          const Icon = ICON[place];
          const on = landings[place];
          const last = on && allowed.length === 1;
          return (
            <li key={place} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5 transition-[opacity,filter] duration-200", !crossrefOn && LOCKED_LOOK)}>
              <Shut shut={!crossrefOn}>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="flex items-start gap-2 text-sm font-medium">
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {t(place)}
                  </span>
                  <span className="block ps-6 text-xs text-pretty text-muted-foreground">{t(`${place}Hint`, { seconds: NOTICE_SECONDS })}</span>
                </span>
                {/* The one place left on can't go off: a DOI leads somewhere. */}
                <Locked why={t("lastOn")} locked={last} className="shrink-0 gap-2">
                  <Switch checked={on} disabled={last} onCheckedChange={(next) => onChange(place, next)} aria-label={t("offer", { choice: t(place) })} />
                </Locked>
              </Shut>
            </li>
          );
        })}
        <li className={cn("px-4 py-3 text-xs text-pretty text-muted-foreground transition-[opacity,filter] duration-200", !crossrefOn && LOCKED_LOOK)}>
          {allowed.length > 1 ? t("pickNote") : t(needsUrl(allowed[0]!) ? "fixedUrlNote" : "fixedNote", { to: t(`to_${allowed[0]!}`) })}
          {/* What a place past the report's page asks of its authors, said to the admin who allows it. */}
          {landings.notice || landings.official ? ` ${t("adminWhy")}` : null}
        </li>
      </ul>
    </Zone>
  );
}

/** The way a reader takes from the DOI: the DOI, the report's page here, the wait, and the official page, each a pill. */
function LandingPath({ place, url }: { place: LandingPlace; url: string | undefined }) {
  const t = useTranslations("publishReports.lead");
  const host = url && !landingProblem(url, "") ? hostOf(url) : null;
  const PILL = "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs";
  const steps: Array<{ key: string; node: React.ReactNode }> = [
    { key: "doi", node: <span className={cn(PILL, "bg-inset text-muted-foreground")}><Hash className="size-3.5" />{t("doi")}</span> },
    ...(place === "official" ? [] : [{ key: "page", node: <span className={cn(PILL, "bg-inset text-foreground")}><LogoMark className="size-3.5" />{t("ourPage")}</span> }]),
    ...(place === "notice" ? [{ key: "wait", node: <span className={cn(PILL, "bg-inset text-muted-foreground")}><Hourglass className="size-3.5" />{t("seconds", { seconds: NOTICE_SECONDS })}</span> }] : []),
    ...(place === "page" ? [] : [{ key: "official", node: <span className={cn(PILL, host ? "bg-primary/10 text-primary" : "border border-dashed border-border text-muted-foreground")} dir="ltr"><Globe className="size-3.5" />{host ?? t("officialPending")}</span> }]),
  ];
  return (
    <FadeRow scrolls scrollbar="none" className="flex min-w-0 items-center gap-1.5" aria-label={t("title")}>
      {steps.map((step, at) => (
        <span key={step.key} className="flex shrink-0 items-center gap-1.5">
          {at ? <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : null}
          {step.node}
        </span>
      ))}
    </FadeRow>
  );
}

/**
 * The places a report's DOI may lead, as cards. A place no longer allowed shows while the live report still leads
 * there; one place allowed is shown locked.
 */
function PlaceChoice({ id: at, landings, value, onChange, from }: { /** The choice, for a step's way on to take the person to. */ id: string; landings: Landings; value: LandingPlace; onChange: (place: LandingPlace) => void; /** Where a live report's DOI leads now. */ from: LandingPlace | undefined }) {
  const t = useTranslations("publishReports.lead");
  const id = useId();
  // A place picked that is no longer allowed stays shown, so it can be left.
  const shown = LANDING_PLACES.filter((place) => landings[place] || place === from || place === value);
  const fixed = shown.length === 1;
  const card = (place: LandingPlace) => {
    const Icon = ICON[place];
    return (
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2 text-sm font-medium">
          {/* At large text on a narrow phone the radio goes above the words and the icon goes: "Openscholar" was cut at 200%. */}
          <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground max-sm:@max-[22rem]:hidden" />
          <span className="min-w-0 flex-1 break-words">{t(place)}</span>
          {(place === from || !landings[place]) && !fixed ? <span className="mt-0.5 shrink-0 rounded bg-inset px-1.5 text-2xs text-muted-foreground">{t(landings[place] ? "now" : "noLonger")}</span> : null}
        </span>
        <span className="mt-0.5 block text-sm break-words text-muted-foreground">{t(`${place}Body`, { seconds: NOTICE_SECONDS })}</span>
      </span>
    );
  };
  return fixed ? (
    // The one place allowed: a lock where its radio would be, with why on hover.
    <Locked reads why={t("fixedWhy")} className="items-start gap-3 rounded-xl border border-border px-3.5 py-3" lock="mt-0.5 size-4" inner="min-w-0 flex-1">
      {card(shown[0]!)}
    </Locked>
  ) : (
    // One a row: beside each other, the titles wrapped unevenly.
    <RadioGroup id={at} aria-label={t("title")} value={value} onValueChange={(place) => onChange(place as LandingPlace)} className="grid-cols-1 gap-2">
      {shown.map((place) => {
        const on = value === place;
        // One no longer allowed can be kept, but not picked again once left.
        const off = !landings[place] && place !== from;
        return (
          <label key={place} htmlFor={`${id}-${place}`} className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors max-sm:@max-[22rem]:flex-col max-sm:@max-[22rem]:gap-2", off ? "opacity-60" : "cursor-pointer", on ? "border-primary bg-primary/[0.06]" : cn("border-border", !off && "hover:border-foreground/25 hover:bg-muted/50"))}>
            <RadioGroupItem id={`${id}-${place}`} value={place} disabled={off} className="mt-0.5" />
            {card(place)}
          </label>
        );
      })}
    </RadioGroup>
  );
}

/** What the details form knows of where a report's DOI may lead: the places allowed, whether it has a Crossref DOI, and where a live one's leads now. */
export type LandingOptions = { landings: Landings; crossref: boolean; /** Where the live report's DOI leads; none for a new report. */ from?: LandingPlace | undefined; /** The report's DOI, which the official page has to show. */ doi: string };

/**
 * Whether a report's details offer where its DOI leads: there is a choice, or a place past its page to give the address
 * of. A place picked that is no longer allowed is offered too, so it can be changed: sent, it would be refused.
 */
export const offersLanding = ({ landings, crossref, from }: LandingOptions, picked: Landing | undefined) =>
  (picked !== undefined && picked.place !== "page" && (!crossref || !landings[picked.place])) || (crossref && (allowedPlaces(landings).length > 1 || !landings.page || (from !== undefined && from !== "page")));

/** The place shown picked: the one picked, else the report's page where it may lead there, else the first allowed. */
const shownPlace = (landing: Landing | undefined, { landings, from }: LandingOptions): LandingPlace => (landing ? landing.place : landings.page || from === "page" ? "page" : allowedPlaces(landings)[0]!);

/** What keeps the details from being sent with this place: a place no longer allowed, or the official page's address where the place needs one. */
export function landingWrong(landing: Landing | undefined, options: LandingOptions) {
  if (!offersLanding(options, landing)) return null;
  const place = shownPlace(landing, options);
  if ((!options.landings[place] || !options.crossref) && place !== options.from) return "gone" as const;
  if (!needsUrl(place)) return null;
  return landingProblem(landing?.url ?? "", typeof window === "undefined" ? "" : window.location.hostname);
}

/**
 * In a report's details: where its DOI leads, and the official page's address where that is past its page. With its
 * page as the place, the report's page is its official page. A page the DOI leads on to has to show the DOI, which is
 * said under the way the reader takes. It isn't checked: many sites turn automated visits away.
 */
export function LandingSection({ value, options, onChange, id, invalid }: { value: Landing | undefined; options: LandingOptions; onChange: (next: Landing) => void; /** The address box, for the step's way on to take the person to. */ id: string; /** The way on was pressed with something here that stops it. */ invalid: boolean }) {
  const t = useTranslations("publishReports.lead");
  const place = shownPlace(value, options);
  // An address typed for another place is kept while its page is picked, so picking that place again brings it back.
  const url = value?.url ?? "";
  const away = needsUrl(place);
  const problem = landingWrong(value, options);
  const host = away && !problem ? hostOf(url.trim()) : "";
  return (
    <div className="space-y-3">
      <PlaceChoice id={`${id}-places`} landings={options.landings} value={place} from={options.from} onChange={(next) => onChange({ place: next, url })} />
      {invalid && problem === "gone" ? <FieldMessage id={`${id}-gone`} className="pt-0">{t("url_gone")}</FieldMessage> : null}
      {/* The official page's address, for a place past the report's page; its top space is inside it. */}
      <AutoHeight className="!mt-0">
        {away ? (
          <div className="space-y-1.5 pt-3">
            <FieldLabel label={t("officialLine")} help="officialPage" htmlFor={id} />
            <Input
              id={id}
              type="url"
              dir="ltr"
              inputMode="url"
              autoComplete="url"
              placeholder="https://"
              aria-invalid={invalid && problem && problem !== "gone" ? true : undefined}
              aria-describedby={invalid && problem && problem !== "gone" ? `${id}-error` : `${id}-hint`}
              value={url}
              onChange={(event) => onChange({ place, url: event.currentTarget.value })}
            />
            {invalid && problem && problem !== "gone" ? <FieldMessage id={`${id}-error`}>{t(`url_${problem}`)}</FieldMessage> : <p id={`${id}-hint`} className="ps-1 text-xs text-pretty text-muted-foreground">{t("officialHint2")}</p>}
          </div>
        ) : null}
      </AutoHeight>
      <LandingPath place={place} url={away ? url : undefined} />
      {/* The place picked leads into what the author has to do about it, and why. */}
      <WhatToDo place={place} host={host || null} doi={options.doi} />
    </div>
  );
}

/**
 * Under the place picked, what its author has to do and why. Its page: nothing. A place
 * past it: put the DOI on the official page, which readers from the DOI reach; with the DOI to copy once it is
 * reserved, or word that it comes when they sign.
 */
function WhatToDo({ place, host, doi }: { place: LandingPlace; /** The official page's host, once its address is right. */ host: string | null; /** The report's DOI; empty before it is reserved. */ doi: string }) {
  const t = useTranslations("publishReports.lead");
  const [copied, setCopied] = useState(false);
  if (place === "page") {
    return (
      <p className="flex items-start gap-2.5 rounded-xl bg-inset px-3.5 py-3 text-sm text-pretty">
        <CircleCheck className="mt-0.5 size-4 shrink-0 ink-success" />
        <span className="min-w-0">{t("todoPage")}</span>
      </p>
    );
  }
  return (
    <div className="space-y-2 rounded-xl bg-inset px-3.5 py-3 text-sm">
      <p className="flex items-start gap-2.5 font-medium text-pretty">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        <span className="min-w-0">{host ? t("todoTitle", { host }) : t("todoTitleNoHost")}</span>
      </p>
      <div className="space-y-2 ps-6.5 text-pretty text-muted-foreground">
        {doi ? (
          <>
            <p>{t("todoDoi")}</p>
            <p className="flex w-fit max-w-full items-center gap-1 rounded-lg border border-border bg-background py-0.5 ps-2.5 pe-1">
              <span dir="ltr" className="truncate font-mono text-xs text-foreground">{`https://doi.org/${doi}`}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t(copied ? "copied" : "copyDoi")}
                className="shrink-0 text-muted-foreground"
                onClick={() => void navigator.clipboard.writeText(`https://doi.org/${doi}`).then(() => setCopied(true))}
              >
                {copied ? <Check /> : <Copy />}
              </Button>
            </p>
          </>
        ) : (
          <p>{t("todoDoiLater")}</p>
        )}
        <p>{t(place === "notice" ? "todoWhy_notice" : "todoWhy_official", { seconds: NOTICE_SECONDS })}</p>
        <p className="text-xs">{t("todoUnchecked")}</p>
      </div>
    </div>
  );
}

/** For a reviewer: where the DOI leads, as a fact of the report. */
export function landingFact(landing: Landing | undefined) {
  return landingPlaceOf({ landing }) === "page" ? null : { url: landing!.url, short: shortUrl(landing!.url), place: landing!.place };
}

/** Under a live report's DOI on its page: its official page, where its DOI leads on to one. */
export function OfficialLine({ landing }: { landing: Landing }) {
  const t = useTranslations("publishReports.lead");
  return (
    <p className="mt-1 flex items-center gap-2 text-sm">
      <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded bg-inset px-1.5 text-[11px] font-semibold text-muted-foreground">
        <Globe className="size-3" />
        {t("officialLine")}
      </span>
      <a href={landing.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex min-w-0 items-center gap-1 hover:text-primary hover:underline">
        <span className="truncate">{shortUrl(landing.url)}</span>
        <ArrowUpRight className="size-3 shrink-0" />
      </a>
    </p>
  );
}

/**
 * On a report's page reached through its DOI, where the DOI leads on to the official page: a banner at the foot of the
 * window that says where the official page is, counts down and moves on, with a way to go at once and a way to stay.
 * Only Crossref's address carries `?via=doi`: the page opened from results, a library or a link never counts down. The
 * mark leaves the address before the reader moves on or stays, so Back, a reload or a copied link doesn't count again.
 */
export function LandingNotice({ url }: { /** The official page. */ url: string }) {
  const [via, setVia] = useQueryState("via");
  const reduce = useReducedMotion();
  // In the browser only: the banner is drawn on the page's body, which the server has none of.
  const browser = useSyncExternalStore(noChange, () => true, () => false);
  // Counting down, stopped by the reader doing anything on the page (so nobody is taken away mid-read, or while
  // tabbing to Stay), or closed. The visit is known by its mark only until the count starts.
  const [phase, setPhase] = useState<"none" | "counting" | "stopped" | "closed">("none");
  if (browser && via === VIA_DOI && phase === "none") setPhase("counting");
  const [left, setLeft] = useState(NOTICE_SECONDS);
  // The share of the count left when a press held it or stopped it: the bar under the count stays there. Null while it runs.
  const [bar, setBar] = useState<number | null>(null);
  const go = () => window.location.assign(url);
  // The address bar: the mark leaves it before the banner is first drawn, so a reload, Back or a copied link never
  // counts again, even one made on the banner's first frame (Firefox reloaded before a later removal).
  useLayoutEffect(() => {
    if (phase !== "counting") return;
    const address = new URL(window.location.href);
    address.searchParams.delete("via");
    window.history.replaceState(window.history.state, "", address);
    void setVia(null);
  }, [phase, setVia]);
  // A timer and the page's own input: the count goes down each second and takes the reader on at nought; a key, a
  // press or a scroll stops it.
  useEffect(() => {
    if (phase !== "counting") return;
    const started = Date.now();
    // A press on the banner's own Stay or Go holds the count instead of stopping it. Stopping redraws the line above them,
    // and at 320px and 200% text ("Opening it in 4 seconds" in two lines, the stopped line in four) Stay moved from under
    // the finger before it lifted, so the press did nothing. A held press ends in its button's action, or stops the count
    // when it is let go elsewhere, becomes a scroll, or a key is pressed.
    let held: Element | null = null;
    const tick = window.setInterval(() => {
      if (held) return;
      const now = NOTICE_SECONDS - Math.floor((Date.now() - started) / 1000);
      setLeft(Math.max(0, now));
      if (now > 0) return;
      window.clearInterval(tick);
      window.location.assign(url);
    }, 250);
    const stop = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key === "Escape") return;
      // Any other event holds the count or stops it, or comes while it is held: the bar stops where the count did.
      setBar((at) => at ?? Math.max(0, 1 - (Date.now() - started) / (NOTICE_SECONDS * 1000)));
      const target = event.target instanceof Element ? event.target : null;
      const button = event instanceof PointerEvent && event.type === "pointerdown" && event.button === 0 ? target?.closest("[data-landing-notice] button") : null;
      if (button) held = button;
      else if (!held || event.type === "keydown" || event.type === "pointercancel" || (event.type === "pointerup" && !held.contains(target))) setPhase("stopped");
    };
    const events = ["keydown", "pointerdown", "pointerup", "pointercancel", "wheel", "touchmove"] as const;
    for (const name of events) window.addEventListener(name, stop, { capture: true, passive: true });
    return () => {
      window.clearInterval(tick);
      for (const name of events) window.removeEventListener(name, stop, { capture: true });
    };
  }, [phase, url, setVia]);
  const open = phase === "counting" || phase === "stopped";
  // The keyboard: Escape closes the banner whenever it is up, stopped or not.
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPhase("closed");
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return <AnimatePresence>{open ? <Banner key="banner" host={hostOf(url)} left={phase === "counting" ? left : null} bar={bar} reduce={!!reduce} onStay={() => setPhase("closed")} onGo={go} /> : null}</AnimatePresence>;
}

const noChange = () => () => {};

/** The banner itself, on the body and only while open in the browser: the paper's header makes its own stacking context, and parts of the page drew over it. */
function Banner({ host, left, bar, reduce, onStay, onGo }: { host: string; /** Seconds before the reader is taken on; null once the count is stopped. */ left: number | null; /** Where the bar stays once a press held or stopped the count; null while it runs. */ bar: number | null; reduce: boolean; onStay: () => void; onGo: () => void }) {
  const t = useTranslations("publishReports.lead");
  // The cookie card, shared with the rest of the app: it waits while the banner is up. Over the banner, a first visit was
  // taken on to the official page without seeing where or its Stay. Before paint, so the card never shows a frame here.
  useLayoutEffect(() => holdCookieCard(), []);
  return createPortal(
    <motion.section
      data-landing-notice
      aria-label={t("noticeTitle")}
      // Never taller than the screen, less its margins: at 320px and 200% text the banner was 770px on a 640px screen, its
      // top and what it says above the screen. There it scrolls.
      className="@container/notice fixed inset-x-4 bottom-4 z-50 mx-auto max-h-[calc(100dvh-2rem)] max-w-2xl scroll-py-4 overflow-y-auto rounded-2xl border border-border bg-popover text-popover-foreground shadow-lg"
      // Where it scrolls, a button the keyboard focuses comes into view whole, with its ring and the padding under it.
      // Chromium stopped Stay at the banner's edge with its ring cut off, and Firefox left it half below, as it scrolls
      // only to an element out of sight. Only keyboard focus: a mouse press mustn't move the button from under the pointer.
      onFocus={(event) => {
        if (event.target.matches(":focus-visible")) event.target.scrollIntoView({ block: "nearest" });
      }}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
        <span className="flex min-w-0 flex-1 basis-60 items-start gap-3">
          <Globe className="mt-0.5 size-4 shrink-0 text-primary" />
          <span className="min-w-0">
            {/* A host longer than the line breaks inside itself rather than running out of the banner ("example.or" at
                320px and 200% text, and longer official hosts on any phone at large text). */}
            <span className="block text-sm font-medium text-pretty break-words">{t("noticeSays", { host })}</span>
            <span className="block text-xs tabular-nums text-muted-foreground" aria-live="polite">
              {left === null ? t("noticeStopped") : t("noticeCount", { seconds: left })}
            </span>
          </span>
        </span>
        {/* On a narrow phone the two wrap onto lines of their own, and a long host is cut rather than pushing Stay off the
            banner. Under 16rem, a phone at large text, a label is wider than the banner: it wraps between its words, host
            and all, as tall as before on one line (0.375rem above and below a 1.25rem line is the 2rem the buttons set). */}
        <span className="flex min-w-0 flex-wrap justify-end gap-2 max-sm:w-full">
          <Button variant="ghost" size="sm" className="min-w-0 max-w-full @max-[16rem]/notice:h-auto @max-[16rem]/notice:py-1.5 @max-[16rem]/notice:whitespace-normal @max-[16rem]/notice:text-start" onClick={onStay}>
            {t("stay")}
          </Button>
          <Button size="sm" className="min-w-0 max-w-full @max-[16rem]/notice:h-auto @max-[16rem]/notice:py-1.5 @max-[16rem]/notice:text-start" onClick={onGo}>
            <span className="truncate @max-[16rem]/notice:whitespace-normal @max-[16rem]/notice:wrap-anywhere">{t("goNow", { host })}</span>
            <ArrowUpRight />
          </Button>
        </span>
      </div>
      <div className="h-1 bg-inset">
        {/* Held, the bar waits with the count; stopped, it stays where it got to and fades. Left to Motion, it ran out under a
            held press, and filled back up as it faded. */}
        <motion.div
          className="h-full origin-left bg-primary"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: bar === null || reduce ? 0 : bar, opacity: left === null ? 0 : 1 }}
          transition={bar === null ? { duration: reduce ? 0 : NOTICE_SECONDS, ease: "linear" } : { duration: 0.2, scaleX: { duration: 0 } }}
        />
      </div>
    </motion.section>,
    document.body,
  );
}
