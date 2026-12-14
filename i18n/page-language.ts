import type { LocalizationResource } from "@clerk/nextjs/types";
import type { AbstractIntlMessages } from "next-intl";
import type { Locale } from "./config";

type PageLanguage = {
  messages: AbstractIntlMessages;
  /** Our packs fill Clerk's English gaps and cover Swahili, Afrikaans and Zulu.
   * US English only customises the lines that name Openscholar. */
  clerk: LocalizationResource;
};

// One promise per language keeps React's use() stable. The page and the sign-in screens
// travel in the same script, so both are ready after one request.
const asked = new Map<Locale, Promise<PageLanguage>>();

export function pageLanguage(locale: Locale) {
  const pending = asked.get(locale);
  if (pending) return pending;
  const language: Promise<PageLanguage> = import(`./pages/${locale}`);
  asked.set(locale, language);
  // A failed download must leave the next attempt free to fetch the script again.
  void language.catch(() => asked.delete(locale));
  return language;
}

// A screening file uses the same activity sentences in both English editions.
// Reuse either one the reader has loaded. US English has the smaller sign-in pack.
export function englishForFile() {
  return asked.get("en-GB") ?? pageLanguage("en-US");
}
