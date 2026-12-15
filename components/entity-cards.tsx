"use client";

import { useVocabulary } from "@/lib/openalex/use-vocabulary";
import { cloneElement, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactElement, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import useSWR from "swr";
import { readAuthorCard, readInstitutionCard } from "@/app/actions/author-card";
import type { AuthorCard } from "@/lib/authors/card";
import { readTopic } from "@/app/actions/topics";
import { AuthorAvatar } from "@/components/authors/author-avatar";
import { ArrowUpRight, Building, ChevronRight, Filter, Globe, Search, TopicsIcon } from "@/components/icons";
import { OpenAlexIcon } from "@/components/icons/openalex-icon";
import { FadeRow } from "@/components/ui/fade-row";
import { useAuthorFilter, useInstitutionFilter, useTopicFilter } from "@/components/paper-card/hooks";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import Link from "@/components/workspace-link";
import { useNoHover } from "@/lib/hooks/use-media-query";
import { usePointerApproach } from "@/lib/hooks/use-prepare-control";
import { isOwnId } from "@/lib/search/source";
import { useSearchSource } from "@/lib/search/use-search-source";
import { Button } from "@/components/ui/button";
import { CountryFilterFlag } from "@/components/country-filter-flag";
import { useCloseFocus } from "@/components/focus-mode/close-context";
import { TooltipHint } from "@/components/ui/tooltip";
import { SkeletonBar } from "@/components/library/library-item-skeleton";
import { isAuthorId } from "@/lib/openalex/author-filter";
import { unlessLimited } from "@/lib/openalex/limited";
import { topicHref } from "@/lib/topics/links";
import { cn } from "@/lib/utils";

// Every research area's name and place, 86 KB of script: fetched when a topic's card is first wanted, not with every
// page. A catalog that can't be fetched leaves the card with the name it was given.
let topics: typeof import("@/lib/topics/search") | undefined;
const loadTopics = () => import("@/lib/topics/search").then((catalog) => { topics = catalog; }, () => {});

/** How long the pointer rests before a card opens, and how long it may be away before it closes, so it can reach the card. */
const OPEN_MS = 250;
const CLOSE_MS = 80;

/**
 * A card that opens over a name after a short hover, holding what the name is and what can be done with it. It's a popover so
 * that its links take Tab: Down opens it from the name, and moves into it. A screen that can't hover opens it on a tap, in
 * place of what the name does on a click, which the card holds too. Its clicks stay inside it: React carries a portal's
 * events up to the paper card the name sits in, which would open focus mode. `load` is what its body needs before it
 * opens: asked for as the pointer arrives, and the card waits for it, so it never opens and then fills in.
 */
function EntityHoverCard({ trigger, label, children, load }: { trigger: ReactElement; label: string; children: ReactNode; load?: () => Promise<unknown> }) {
  const touch = useNoHover();
  const [open, setOpen] = useState(false);
  const fromKeyboard = useRef(false);
  // The name that a keyboard opened the card from, which focus goes back to.
  const openedFrom = useRef<HTMLElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Whether the card is still wanted once `load` is done: by then the pointer may have left, a second tap or Escape
  // may have called it off, or focus may have moved on from the name a keyboard asked from.
  const wanted = useRef(false);
  const show = (next: boolean) => {
    wanted.current = next;
    if (!next || !load) return setOpen(next);
    const from = fromKeyboard.current ? openedFrom.current : null;
    void load().then(() => {
      if (wanted.current && (!from || document.activeElement === from)) setOpen(true);
      else if (from) fromKeyboard.current = false;
    });
  };
  const after = (ms: number, next: boolean) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => show(next), ms);
  };
  const hover = usePointerApproach(() => {
    void load?.();
    after(OPEN_MS, true);
  }, () => after(CLOSE_MS, false));
  const name = cloneElement(trigger as ReactElement<NameProps>, touch
    ? { onToggle: () => {}, onClick: () => show(!(open || wanted.current)), "aria-expanded": open, "aria-haspopup": "dialog" }
    : {
        ...hover,
        onKeyDown: (event) => {
          // Escape calls off a card that is still on its way. It goes on up, to whatever else it closes.
          if (event.key === "Escape" && !open) wanted.current = false;
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          openedFrom.current = event.currentTarget as HTMLElement;
          clearTimeout(timer.current);
          // Open already, from a hover: nothing will move focus for it.
          if (open) card.current?.querySelector<HTMLElement>("a, button")?.focus();
          else {
            fromKeyboard.current = true;
            show(true);
          }
        },
        "aria-expanded": open,
        "aria-haspopup": "dialog",
      });
  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverAnchor asChild>{name}</PopoverAnchor>
      <PopoverContent
        ref={card}
        aria-label={label}
        align="start"
        className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden p-0"
        onClick={(event) => event.stopPropagation()}
        // Escape goes on up, to what closes the card.
        onKeyDown={(event) => {
          if (event.key !== "Escape") event.stopPropagation();
        }}
        onPointerEnter={() => clearTimeout(timer.current)}
        onPointerLeave={() => !touch && after(CLOSE_MS, false)}
        // Only Down moves focus into it: a card opened by hovering leaves focus where it was.
        onOpenAutoFocus={(event) => {
          if (!fromKeyboard.current && !touch) event.preventDefault();
          fromKeyboard.current = false;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          openedFrom.current?.focus();
          openedFrom.current = null;
        }}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

type NameProps = {
  onToggle?: () => void;
  onClick?: (event: MouseEvent) => void;
  onPointerMove?: (event: PointerEvent) => void;
  onPointerLeave?: (event: PointerEvent) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  "aria-expanded"?: boolean;
  "aria-haspopup"?: "dialog";
};

function CardHeader({ icon, name, line }: { icon: ReactNode; name: string; line: ReactNode }) {
  return (
    <div className="flex gap-3 px-4 pt-4">
      {icon}
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-medium leading-snug">{name}</p>
        <div className="mt-0.5 flex h-5 min-w-0 items-center gap-1.5 text-xs text-muted-foreground">{line}</div>
      </div>
    </div>
  );
}

/**
 * The brand's light behind a detail page's intro, an author's or a paper's: a glow from the start corner and, where the end
 * would otherwise be empty, rings there. Put it first in a `relative isolate overflow-hidden` header.
 */
export function IntroGlow({ rings = true }: { rings?: boolean }) {
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_0%_0%,var(--primary),transparent_65%)] opacity-[0.09] dark:opacity-[0.12]" />
      {rings && <svg aria-hidden focusable="false" viewBox="0 0 480 320" fill="none" className="pointer-events-none absolute -bottom-20 -end-16 -z-10 h-80 w-[480px] text-primary opacity-[0.07] dark:opacity-[0.10]">
        {[90, 125, 160, 195, 230, 265].map((radius) => <circle key={radius} cx="370" cy="240" r={radius} stroke="currentColor" strokeWidth="1" />)}
        <path d="M0 240H480M370 0V320" stroke="currentColor" strokeWidth="1" />
      </svg>}
    </>
  );
}

/** A count and what it counts. While it loads, a bar holds its place; then it fades in there. */
export function Stat({ value, label, loading = false }: { value: number | null | undefined; label: string; loading?: boolean }) {
  const locale = useLocale();
  return (
    <div className="min-w-0">
      <div className="flex h-6 items-center text-base font-semibold tabular-nums">
        {loading ? <SkeletonBar className="h-4 w-14" /> : value != null && <span className="fade-enter">{value.toLocaleString(locale)}</span>}
      </div>
      <div className="truncate text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

/**
 * The card's actions: narrow the page's search by the record (or start one where the page has
 * none), go to its page, and open it on OpenAlex. The page link fills the space between the two
 * when it is known, so nothing moves when it arrives.
 */
function CardFilterButton({ filter, value, name }: { filter: ReturnType<typeof useAuthorFilter>; value: string; name: string }) {
  const t = useTranslations("entityCards");
  const pressed = filter.selected.includes(value);
  const closeFocus = useCloseFocus();
  return (
    <Button size="sm" variant={pressed ? "outline" : "default"} className="min-w-0" aria-pressed={pressed} onClick={() => {
      // Filtering changes the list behind focus mode, so that's what it goes back to.
      closeFocus();
      filter.toggle({ value, name });
    }}>
      {filter.canFilter ? <Filter aria-hidden /> : <Search aria-hidden />}
      <span className="truncate">{filter.canFilter ? (pressed ? t("removeFilter") : t("filterResults")) : t("searchPapers")}</span>
    </Button>
  );
}

function CardActions({ filter, value, name, page, openAlex }: {
  filter: ReturnType<typeof useAuthorFilter>;
  value: string;
  name: string;
  page: { href: string; label: string } | null;
  /** The record on OpenAlex; none for a name it has no record for. */
  openAlex: string | null;
}) {
  const t = useTranslations("entityCards");
  const closeFocus = useCloseFocus();
  return (
    <div className="mt-4 flex items-center gap-2 bg-inset/60 px-3 py-2.5">
      <CardFilterButton filter={filter} value={value} name={name} />
      {page && (
        <Button size="sm" variant="ghost" className="fade-enter min-w-0" asChild>
          <Link href={page.href} onNavigate={closeFocus}><span className="truncate">{page.label}</span><ArrowUpRight aria-hidden /></Link>
        </Button>
      )}
      {openAlex && <TooltipHint label={t("openOnOpenAlex")}>
        <Button size="icon-sm" variant="ghost" className="ml-auto shrink-0" asChild>
          <a href={openAlex} target="_blank" rel="noreferrer" aria-label={t("openOnOpenAlex")}><OpenAlexIcon className="size-4" /></a>
        </Button>
      </TooltipHint>}
    </div>
  );
}

/**
 * An author's top topics, each a link to its page with the number of their papers it holds, on a
 * bar scaled to the first. Three rows' space is kept whether they are loading or there are fewer.
 */
export function TopTopics({ topics, onNavigate }: { topics: AuthorCard["topics"] | undefined; onNavigate: () => void }) {
  const t = useTranslations("entityCards");
  const locale = useLocale();
  const most = Math.max(1, ...(topics ?? []).map((topic) => topic.papers));
  return (
    <div className="mt-3 -mx-2 space-y-0.5">
      {/* Bars the shape of the rows to come, longest first. */}
      {!topics && ["w-full", "w-3/5", "w-2/5"].map((width) => <SkeletonBar key={width} className={cn("h-7 rounded-md", width)} />)}
      {topics?.map((topic) => (
        <TooltipHint key={topic.id} label={topic.name} onlyWhenClipped>
          <Link
            href={`/topics/${topic.id}`}
            onNavigate={onNavigate}
            aria-label={t("topicPapers", { name: topic.name, count: topic.papers })}
            className="relative flex h-7 items-center gap-3 overflow-hidden rounded-md px-2 text-xs transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span aria-hidden className="absolute inset-y-0 left-0 rounded-md bg-primary/10" style={{ width: `${(topic.papers / most) * 100}%` }} />
            <span className="relative min-w-0 flex-1 truncate">{topic.name}</span>
            <span className="relative tabular-nums text-muted-foreground">{topic.papers.toLocaleString(locale)}</span>
          </Link>
        </TooltipHint>
      ))}
      {topics && !topics.length && <p className="px-2 text-xs text-muted-foreground">{t("noTopics")}</p>}
    </div>
  );
}

function AuthorCardBody({ id, name }: { id: string; name: string }) {
  const t = useTranslations("entityCards");
  const closeFocus = useCloseFocus();
  const filter = useAuthorFilter();
  const source = useSearchSource();
  const card = useSWR(["author-card", id, source], ([, author, reading]) => unlessLimited(readAuthorCard(author, reading)), { revalidateOnFocus: false });
  // A record the source doesn't have is an answer, not a read still going.
  const author = card.data ?? undefined;
  return (
    <>
      <CardHeader
        icon={<AuthorAvatar className="size-10" />}
        name={name}
        line={author?.institution ? (
          <>
            {author.institution.country && <CountryFilterFlag code={author.institution.country} />}
            {/* ui-rules-allow: entity-name -- a line inside the author's own hover card, which opens no second card */}
            <span className="truncate">{author.institution.name}</span>
          </>
        ) : author || card.data === null || card.error ? <span>{t("noInstitution")}</span> : <SkeletonBar className="h-3 w-44" />}
      />
      {/* Counts and top topics, at one height whether loading, loaded, empty or failed. */}
      {card.error || card.data === null ? (
        <div role="alert" className="mx-4 mt-3 flex h-[8.75rem] flex-col items-start justify-center gap-2 text-sm text-muted-foreground">
          {card.data === null ? t("noAuthorRecord") : t("authorFailed")}
          {card.error && <Button size="sm" variant="outline" onClick={() => void card.mutate()}>{t("tryAgain")}</Button>}
        </div>
      ) : (
        <div className="mt-3 h-[8.75rem] px-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat value={author?.works} label={t("papers")} loading={!author} />
            <Stat value={author?.citations} label={t("citations")} loading={!author} />
            <Stat value={author?.hIndex} label={t("hIndex")} loading={!author} />
          </div>
          <TopTopics topics={author?.topics} onNavigate={closeFocus} />
        </div>
      )}
      <CardActions
        filter={filter}
        value={id}
        name={author?.name ?? name}
        page={{ href: `/authors/${author?.profileId ?? id}`, label: t("authorPage") }}
        openAlex={source === "openalex" && !isOwnId(id) ? `https://openalex.org/${id}` : null}
      />
    </>
  );
}

/**
 * A name OpenAlex has no author record for, such as an organisation printed as an author or an
 * unmatched person: what the card can say is that, and the search by the name as printed.
 */
function UnmatchedAuthorBody({ value, name }: { value: string; name: string }) {
  const t = useTranslations("entityCards");
  const filter = useAuthorFilter();
  return (
    <>
      <CardHeader icon={<AuthorAvatar className="size-10" />} name={name} line={<span>{t("noAuthorRecord")}</span>} />
      <CardActions filter={filter} value={value} name={name} page={null} openAlex={null} />
    </>
  );
}

/**
 * An author's name with their card, by the value the search keeps for them: an OpenAlex id
 * (A5023888391) opens their record, a name OpenAlex has no record for a smaller card.
 */
export function AuthorHoverCard({ value, name, children }: { value: string; name: string; children: ReactElement }) {
  return (
    <EntityHoverCard trigger={children} label={name}>
      {isAuthorId(value) ? <AuthorCardBody id={value} name={name} /> : <UnmatchedAuthorBody value={value} name={name} />}
    </EntityHoverCard>
  );
}

function TopicCardBody({ id, name }: { id: string; name: string }) {
  const t = useTranslations("entityCards");
  const filter = useTopicFilter();
  const source = useSearchSource();
  const node = topics?.catalogNode(id);
  const isTopic = node?.level === "topic";
  // A topic's description and count are read; an area's place and size are in the bundled catalog.
  const detail = useSWR(isTopic ? ["topic", id] : null, ([, topic]) => readTopic(topic), { revalidateOnFocus: false });
  const path = node?.path.slice(0, -1) ?? [];
  return (
    <>
      <CardHeader
        icon={<span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-inset text-primary"><TopicsIcon aria-hidden className="size-5" /></span>}
        name={node?.name ?? name}
        line={path.length ? (
          <FadeRow className="min-w-0">
            <span className="flex w-max items-center gap-1">
              {path.map((step, index) => <span key={step} className="flex items-center gap-1">{index > 0 && <ChevronRight aria-hidden className="size-3" />}{step}</span>)}
            </span>
          </FadeRow>
        ) : <span>{t(`level.${node?.level ?? "topic"}`)}</span>}
      />
      {isTopic ? (
        <>
          {detail.data || detail.error ? (
            <p className="fade-enter mx-4 mt-3 line-clamp-3 h-[3lh] text-xs leading-relaxed text-muted-foreground">
              {detail.error ? t("topicFailed") : detail.data?.description || t("noDescription")}
            </p>
          ) : (
            // Three lines of bars in the description's three lines.
            <div className="mx-4 mt-3 flex h-[3lh] flex-col justify-around text-xs leading-relaxed">
              {["w-full", "w-full", "w-2/3"].map((width, index) => <SkeletonBar key={index} className={width} />)}
            </div>
          )}
          {/* A failed read offers to try again in the count's place, the same height. */}
          <div className="mt-3 grid h-10 grid-cols-3 items-center gap-3 px-4">
            {detail.error
              ? <Button size="xs" variant="outline" className="justify-self-start" onClick={() => void detail.mutate()}>{t("tryAgain")}</Button>
              : <Stat value={detail.data?.worksCount} label={t("papers")} loading={!detail.data} />}
          </div>
        </>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-3 px-4">
          <Stat value={node?.childCount} label={t(`below.${node?.level === "topic" || !node ? "domain" : node.level}`)} />
        </div>
      )}
      <CardActions
        filter={filter}
        value={id}
        name={node?.name ?? name}
        page={{ href: topicHref(id, name), label: isTopic ? t("topicPage") : t("browseTopics") }}
        openAlex={source === "openalex" ? `https://openalex.org/${id}` : null}
      />
    </>
  );
}

function InstitutionCardBody({ id, name }: { id: string; name: string }) {
  const { institutionType } = useVocabulary();
  const t = useTranslations("entityCards");
  const filter = useInstitutionFilter();
  const source = useSearchSource();
  const card = useSWR(["institution-card", id, source], ([, institution, reading]) => unlessLimited(readInstitutionCard(institution, reading)), { revalidateOnFocus: false });
  const institution = card.data;
  return (
    <>
      <CardHeader
        icon={<span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-inset text-primary"><Building aria-hidden className="size-5" /></span>}
        name={name}
        line={institution ? (
          <>
            {institution.country && <CountryFilterFlag code={institution.country} />}
            {institution.type && <span className="truncate capitalize">{institutionType(institution.type)}</span>}
          </>
        ) : card.error ? <span>{t("institutionFailed")}</span> : <SkeletonBar className="h-3 w-32" />}
      />
      <div className="mt-3 grid h-10 grid-cols-3 items-center gap-3 px-4">
        {card.error
          ? <Button size="xs" variant="outline" className="justify-self-start" onClick={() => void card.mutate()}>{t("tryAgain")}</Button>
          : <><Stat value={institution?.works} label={t("papers")} loading={!institution} /><Stat value={institution?.citations} label={t("citations")} loading={!institution} /></>}
      </div>
      <div className="mt-4 flex items-center gap-2 bg-inset/60 px-3 py-2.5">
        <CardFilterButton filter={filter} value={id} name={name} />
        {institution?.homepage && (
          <Button size="sm" variant="ghost" className="fade-enter min-w-0" asChild>
            <a href={institution.homepage} target="_blank" rel="noreferrer"><Globe aria-hidden /><span className="truncate">{t("website")}</span><ArrowUpRight aria-hidden /></a>
          </Button>
        )}
      </div>
    </>
  );
}

/** An institution's name with its card, by its ID. */
export function InstitutionHoverCard({ id, name, children }: { id: string; name: string; children: ReactElement }) {
  return (
    <EntityHoverCard trigger={children} label={name}>
      <InstitutionCardBody id={id} name={name} />
    </EntityHoverCard>
  );
}

/** A topic's (or a research area's) name with its card, by catalog id: T10017 or subfields/3304. */
export function TopicHoverCard({ id, name, children }: { id: string; name: string; children: ReactElement }) {
  return (
    <EntityHoverCard trigger={children} label={name} load={loadTopics}>
      <TopicCardBody id={id} name={name} />
    </EntityHoverCard>
  );
}
