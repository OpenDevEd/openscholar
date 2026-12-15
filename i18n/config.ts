export const locales = ["en-US", "en-GB", "zh", "fr", "hi", "ja", "ar", "sw", "pt", "es", "de", "af", "zu"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en-US";

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (locales as readonly string[]).includes(value);

export const localeCookie = { name: "NEXT_LOCALE", path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" } as const;

/** Each language in its own name, as its readers know it: someone who can't read the page's language still finds theirs. */
export const localeNames: Record<Locale, string> = {
  "en-US": "English (US)",
  "en-GB": "English (UK)",
  zh: "中文",
  fr: "Français",
  hi: "हिंदी",
  ja: "日本語",
  ar: "العربية",
  sw: "Kiswahili",
  pt: "Português",
  es: "Español",
  de: "Deutsch",
  af: "Afrikaans",
  zu: "IsiZulu",
};
