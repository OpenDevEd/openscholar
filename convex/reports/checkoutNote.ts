// What Stripe's checkout page says beside its Pay button when a report's fee is paid there.

import { defaultLocale, isLocale, type Locale } from "../../i18n/config";

/**
 * The note in each of the site's languages: the page names Autumn's plan, the same for every report, and this says
 * which report the payment publishes. Written here, not in messages/, which only the app's pages read: the server
 * writes it from the report it stores, so no page can put other words, or a link, beside Stripe's button.
 */
const NOTES: Record<Locale, (key: string, title: string) => string> = {
  "en-GB": (key, title) => `Publication fee for ${key}, “${title}”`,
  "en-US": (key, title) => `Publication fee for ${key}, “${title}”`,
  fr: (key, title) => `Frais de publication de ${key}, « ${title} »`,
  de: (key, title) => `Publikationsgebühr für ${key}, „${title}“`,
  es: (key, title) => `Tarifa de publicación de ${key}, «${title}»`,
  pt: (key, title) => `Taxa de publicação de ${key}, «${title}»`,
  ar: (key, title) => `رسوم نشر ${key}، «${title}»`,
  hi: (key, title) => `${key} का प्रकाशन शुल्क, “${title}”`,
  ja: (key, title) => `${key}「${title}」の公開料`,
  zh: (key, title) => `${key}《${title}》的发布费`,
  sw: (key, title) => `Ada ya uchapishaji ya ${key}, “${title}”`,
  af: (key, title) => `Publikasiefooi vir ${key}, “${title}”`,
  zu: (key, title) => `Imali yokushicilela ye-${key}, “${title}”`,
};

/**
 * Text as written on Stripe's page. Its custom text is Markdown: `[words](address)` is a link and `**words**` bold,
 * and a backslash escape shows as typed (seen on a sandbox checkout, 2026-12-15). A word joiner, which shows as
 * nothing, after each marker leaves the text as it was with no link or emphasis.
 */
const asText = (text: string) => text.replace(/[\]*_~`]/g, "$&\u2060");

/**
 * The note for a report's payment on Stripe's page, in the language the Publish page asked for (`locale`). A report
 * whose checks ran has a title, at most 500 characters, so the note stays inside Stripe's 1,200.
 */
export const checkoutNote = (locale: string | undefined, key: string, title: string) => NOTES[isLocale(locale) ? locale : defaultLocale](key, asText(title));
