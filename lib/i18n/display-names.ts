// Retain only the last locale for each kind, even in a long-lived server process.
type Kind = "region" | "language";
const recent = new Map<Kind, { locale: string; names: Intl.DisplayNames }>();

export function displayNames(locale: string, type: Kind) {
  const last = recent.get(type);
  if (last?.locale === locale) return last.names;
  const names = new Intl.DisplayNames([locale], { type });
  recent.set(type, { locale, names });
  return names;
}

export function languageOptions(locale: string, codes: readonly string[]) {
  const names = displayNames(locale, "language");
  return codes.map((id) => ({ id, name: names.of(id) ?? id }));
}
