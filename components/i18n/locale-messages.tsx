"use client";

import dynamic from "next/dynamic";
import { NextIntlClientProvider, useLocale } from "next-intl";
import { createContext, use, type ReactNode } from "react";
import type { LocalizationResource } from "@clerk/nextjs/types";
import type { Locale } from "@/i18n/config";
import { pageLanguage } from "@/i18n/page-language";

const Nothing = () => null;
// Next needs each import written out to preload the current language alongside the other page scripts.
const PRELOAD: Record<Locale, ReturnType<typeof dynamic>> = {
  "en-US": dynamic(() => import("@/i18n/pages/en-US").then(() => Nothing)),
  "en-GB": dynamic(() => import("@/i18n/pages/en-GB").then(() => Nothing)),
  zh: dynamic(() => import("@/i18n/pages/zh").then(() => Nothing)),
  fr: dynamic(() => import("@/i18n/pages/fr").then(() => Nothing)),
  hi: dynamic(() => import("@/i18n/pages/hi").then(() => Nothing)),
  ja: dynamic(() => import("@/i18n/pages/ja").then(() => Nothing)),
  ar: dynamic(() => import("@/i18n/pages/ar").then(() => Nothing)),
  sw: dynamic(() => import("@/i18n/pages/sw").then(() => Nothing)),
  pt: dynamic(() => import("@/i18n/pages/pt").then(() => Nothing)),
  es: dynamic(() => import("@/i18n/pages/es").then(() => Nothing)),
  de: dynamic(() => import("@/i18n/pages/de").then(() => Nothing)),
  af: dynamic(() => import("@/i18n/pages/af").then(() => Nothing)),
  zu: dynamic(() => import("@/i18n/pages/zu").then(() => Nothing)),
};

export const ClerkLanguage = createContext<LocalizationResource | undefined>(undefined);

/** Switching languages replaces the strings in place so the session and open screens survive. */
export function LocaleMessages({ children }: { children: ReactNode }) {
  const locale = useLocale() as Locale;
  const Preload = PRELOAD[locale];
  const { messages, clerk } = use(pageLanguage(locale));
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <Preload />
      <ClerkLanguage value={clerk}>{children}</ClerkLanguage>
    </NextIntlClientProvider>
  );
}
