"use client";

import { useMemo, type ReactNode } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { displayNames } from "@/lib/i18n/display-names";
import { DEFAULT_THEME_COLOURS } from "@/lib/evidence-libraries/configuration/theme";
import { WorkspaceTile } from "@/components/workspaces/parts";
import { CountryFlag } from "@/components/ui/country-flag";
import { TooltipHint } from "@/components/ui/tooltip";
import { FadeImage } from "@/components/ui/fade-image";
import { ApplyCorner } from "./applications/apply-corner";
import { fromCard, type Standing } from "./applications/open-application";
import { ownerLook, type DirectoryCard } from "./community-identity";

/** One public community: its colour with its icon blurred across it, the icon itself, then what it holds. Opens its public site. */
export function CommunityCard({ community, signedIn = false, standing }: { community: DirectoryCard; signedIn?: boolean; standing?: Standing }) {
  const t = useTranslations("libraryList.directory");
  const format = useFormatter();
  const locale = useLocale();
  // The countries' names in the page's language, for the flags' accessible name.
  const regions = useMemo(() => { try { return displayNames(locale, "region"); } catch { return null; } }, [locale]);
  // A backend from before these were kept sends neither, for the minute a deploy takes to reach it.
  const countries = community.countries ?? [];
  const people = community.people ?? null;
  const published = community.publishedAt ?? null;
  // Its theme's accent, as its site shows it; one that set none has the theme every community starts with. With no icon it shows Openscholar's, as its site does.
  const accent = community.accentColor ?? DEFAULT_THEME_COLOURS.accent;
  const icon = community.faviconUrl ?? "/icon.svg";
  const named = countries.map((code) => regionName(regions, code));
  return (
    // One height for every card, so a new sort changes what each holds without moving the rows.
    <li className="fade-enter h-(--card-h)">
      {/* The name's link covers the card, under its Apply button. */}
      <div className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-border-subtle bg-background transition-[border-color,translate] duration-200 hover:-translate-y-0.5 hover:border-border has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0">
        <ApplyCorner community={fromCard(community)} standing={standing} signedIn={signedIn} />
        {/* Its own icon blurred across its theme's accent; without one, the accent alone. */}
        <div aria-hidden className="relative h-20 shrink-0 overflow-hidden" style={{ background: community.faviconUrl ? accent : `linear-gradient(135deg, ${accent}, color-mix(in oklab, ${accent} 55%, var(--background)))` }}>
          {community.faviconUrl ? <FadeImage src={icon} className="absolute -inset-4 size-[calc(100%+2rem)] object-cover blur-xl saturate-150" shown="opacity-90" /> : null}
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-4">
          {/* The icon's tile holds its place, and the icon fades into it. */}
          <span className="relative -mt-7 mb-2 block size-14 overflow-hidden rounded-xl bg-background ring-4 ring-background">
            {/* One that won't load gives way to Openscholar's, as a community with no icon shows. */}
            <FadeImage src={icon} fallback="/icon.svg" className="size-full object-cover" />
          </span>
          <TooltipHint label={community.name} onlyWhenClipped>
            <h3 className="truncate text-sm font-semibold group-hover:underline">
              <a href={community.address} target="_blank" rel="noopener noreferrer" className="outline-none after:absolute after:inset-0">{community.name}</a>
            </h3>
          </TooltipHint>
          {/* Its tagline, or its description; one with neither says so, quieter, so the space reads as empty on purpose. */}
          {community.tagline ? <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{community.tagline}</p> : <p className="mt-1 text-xs leading-relaxed text-subtle-foreground">{t("noDescription")}</p>}
          {/* What it holds as a strip of figures over their labels, then who runs it and when it last changed. */}
          <div className="mt-auto pt-3">
            <dl className="grid grid-cols-3 gap-3 border-t border-border-subtle pt-3">
              <Stat label={t("recordsLabel", { count: community.records ?? 0 })}>{community.records !== null ? format.number(community.records) : <NotCounted />}</Stat>
              <Stat label={t("peopleLabel", { count: people ?? 0 })}>{people !== null ? format.number(people) : <NotCounted />}</Stat>
              {/* Its countries when its records name any: the flags, and the one it's most about with how many more. */}
              {countries.length ? (
                <Stat byBrowser label={`${named[0]}${named.length > 1 ? ` +${named.length - 1}` : ""}`}>
                  <span className="flex items-center gap-1">
                    {/* Browsers name a few places their own way ("China mainland"): the page keeps the server's name for them. */}
                    <span suppressHydrationWarning className="sr-only">{t("countries", { names: named.join(", ") })}</span>
                    {countries.slice(0, 3).map((code) => <CountryFlag key={code} countryCode={code} />)}
                  </span>
                </Stat>
              ) : null}
            </dl>
            <div className="mt-3 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {/* The owner as the switcher draws a workspace: its logo, or the mark made for it in its colour; a person's photo. */}
              <WorkspaceTile workspace={ownerLook(community.owner, community.owner.colour)} size="xxs" />
              <span className="min-w-0 truncate">{community.owner.name ?? t("unnamedOwner")}</span>
              {published !== null ? <span className="ms-auto shrink-0 text-subtle-foreground">{t("updated", { when: format.relativeTime(published) })}</span> : null}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

/** A country's name in the page's language, or its code: a code the browser doesn't know as a region (a three-letter one) makes it throw. */
function regionName(regions: Intl.DisplayNames | null, code: string) {
  try {
    return regions?.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** A figure not counted yet: a dash, and the words for a screen reader. */
function NotCounted() {
  const t = useTranslations("libraryList.directory");
  return <><span aria-hidden className="text-subtle-foreground">–</span><span className="sr-only">{t("notCounted")}</span></>;
}

/** One figure of a card's strip over its label. */
/** `byBrowser`: a label the browser words (a country's name), which may differ from the server's, whose wording the page keeps. */
function Stat({ label, byBrowser = false, children }: { label: string; byBrowser?: boolean; children: ReactNode }) {
  return (
    // The label comes first, as a list of terms reads; the figure shows above it.
    <div className="flex min-w-0 flex-col-reverse">
      <dt suppressHydrationWarning={byBrowser} className="truncate text-[11px] text-muted-foreground">{label}</dt>
      <dd className="flex h-5 items-center text-sm font-semibold tabular-nums text-foreground">{children}</dd>
    </div>
  );
}
