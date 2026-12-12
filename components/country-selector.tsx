"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Globe } from "@/components/icons";
import { OptionPicker } from "@/components/shared/option-picker";
import { CountryFlag } from "@/components/ui/country-flag";
import { AUTHOR_COUNTRIES_MAX, COUNTRY_NAME_CHANGES, getCountryCodesForRegions, placeCatalog } from "@/lib/constants";
import { getRegionDisplayName } from "@/lib/i18n/region-names";

/** Lower case and without accents, so "cote" finds Côte d'Ivoire. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function localizedPlaces(locale: string, tf: ReturnType<typeof useTranslations<"searchFilters">>) {
  const { places } = placeCatalog();
  const translate = (id: string) => getRegionDisplayName(id, locale, tf as (key: string) => string);
  const names = new Map(Array.from(places.keys(), (id) => [id, translate(id)]));
  const name = (id: string) => names.get(id) ?? translate(id);
  const regionGroup = tf("regionsGroup");
  const countryGroup = tf("countries");
  const collator = new Intl.Collator(locale);
  const options = Array.from(places.values(), ({ id, isCountry, parents }) => ({
    id,
    name: name(id),
    group: isCountry ? countryGroup : regionGroup,
    detail: parents.length ? name(parents[0]) : isCountry ? undefined : tf("nCountries", { count: getCountryCodesForRegions([id], true).totalCount }),
    icon: isCountry ? <CountryFlag countryCode={id} className="shrink-0" /> : <Globe aria-hidden className="size-4 shrink-0 text-muted-foreground" />,
    isCountry,
    title: plain(name(id)),
    code: plain(id),
    words: [...(COUNTRY_NAME_CHANGES[id] ?? []), ...parents.map(name)].map(plain),
  }));
  const all = [
    ...options.filter((option) => !option.isCountry),
    ...options.filter((option) => option.isCountry).sort((a, b) => collator.compare(a.name, b.name)),
  ];
  return { all, name };
}

function matchingPlaces(all: ReturnType<typeof localizedPlaces>["all"], search: string) {
  const query = plain(search.trim());
  if (!query) return all;
  // Direct matches precede matches through a former name or a parent region.
  const direct = [];
  const related = [];
  for (const option of all) {
    if (option.title.includes(query) || option.code === query) direct.push(option);
    else if (option.words.some((word) => word.includes(query))) related.push(option);
  }
  return direct.concat(related);
}

/**
 * Regions and countries for a search filter. One searchable list, like the
 * other filters: a row says what it is in on its second line, so nothing is
 * indented and it fits a narrow sidebar. Typing finds a place by any part of
 * its name, and a region's name also lists its countries.
 */
export function CountrySelector({
  label,
  placeholder,
  selectedRegions,
  onSelectionChange,
  bypassLimit = false,
}: {
  label: string;
  placeholder: string;
  selectedRegions: string[];
  onSelectionChange: (regions: string[]) => void;
  /** Without it OpenAlex's cap applies: only the first 100 countries are used, and the picker says so. */
  bypassLimit?: boolean;
}) {
  const locale = useLocale();
  const tf = useTranslations("searchFilters");
  const [search, setSearch] = useState("");
  const { all, name } = useMemo(() => localizedPlaces(locale, tf), [locale, tf]);
  const options = matchingPlaces(all, search);
  const picked = getCountryCodesForRegions(selectedRegions, bypassLimit);
  const hasRegion = selectedRegions.some((id) => placeCatalog().places.get(id)?.isCountry === false);

  return (
    <div className="space-y-2">
      <OptionPicker
        label={label}
        placeholder={placeholder}
        selectedText={tf("nSelected", { count: selectedRegions.length })}
        searchPlaceholder={tf("searchCountriesPlaceholder")}
        emptyText={tf("nothingFound")}
        removeLabel={(chosen) => tf("removeChoice", { name: chosen })}
        options={options}
        selected={selectedRegions}
        names={Object.fromEntries(selectedRegions.map((id) => [id, name(id)]))}
        // Each chip shows what its row does: a country its flag, a region the globe.
        icons={Object.fromEntries(all.filter((option) => selectedRegions.includes(option.id)).map((option) => [option.id, option.icon]))}
        onSearch={setSearch}
        onToggle={(id) =>
          onSelectionChange(selectedRegions.includes(id) ? selectedRegions.filter((one) => one !== id) : [...selectedRegions, id])
        }
      />
      {picked.isLimitExceeded ? (
        <p className="text-xs text-warning">{tf("countryLimit", { max: String(AUTHOR_COUNTRIES_MAX) })}</p>
      ) : hasRegion && !bypassLimit ? (
        <p className="text-xs text-subtle-foreground">{tf("filteringByCountries", { count: picked.countries.length })}</p>
      ) : null}
    </div>
  );
}
