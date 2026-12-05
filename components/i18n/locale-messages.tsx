"use client";

import dynamic from "next/dynamic";
import { NextIntlClientProvider, useLocale, type AbstractIntlMessages } from "next-intl";
import { use, type ReactNode } from "react";
import type { Locale } from "@/i18n/config";

// A language's translations are 120 KB compressed. Passed down from the root layout they were written into every
// page's HTML; imported here they are one script per language, which a browser fetches once and keeps until the
// translations change.
const FILES: Record<Locale, () => Promise<{ default: AbstractIntlMessages }>> = {
  "en-US": () => import("@/messages/en-US.json"),
  "en-GB": () => import("@/messages/en-GB.json"),
  zh: () => import("@/messages/zh.json"),
  fr: () => import("@/messages/fr.json"),
  hi: () => import("@/messages/hi.json"),
  ja: () => import("@/messages/ja.json"),
  ar: () => import("@/messages/ar.json"),
  sw: () => import("@/messages/sw.json"),
  pt: () => import("@/messages/pt.json"),
  es: () => import("@/messages/es.json"),
  de: () => import("@/messages/de.json"),
  af: () => import("@/messages/af.json"),
  zu: () => import("@/messages/zu.json"),
};

const Nothing = () => null;
// Rendered for what it tells Next alone: a `dynamic()` drawn on the server puts its script among the page's preloads,
// so the browser fetches the translations beside the page's other scripts and not after them. Next reads the
// `import()` from inside each `dynamic()`, so they can't share the list above.
const PRELOAD: Record<Locale, ReturnType<typeof dynamic>> = {
  "en-US": dynamic(() => import("@/messages/en-US.json").then(() => Nothing)),
  "en-GB": dynamic(() => import("@/messages/en-GB.json").then(() => Nothing)),
  zh: dynamic(() => import("@/messages/zh.json").then(() => Nothing)),
  fr: dynamic(() => import("@/messages/fr.json").then(() => Nothing)),
  hi: dynamic(() => import("@/messages/hi.json").then(() => Nothing)),
  ja: dynamic(() => import("@/messages/ja.json").then(() => Nothing)),
  ar: dynamic(() => import("@/messages/ar.json").then(() => Nothing)),
  sw: dynamic(() => import("@/messages/sw.json").then(() => Nothing)),
  pt: dynamic(() => import("@/messages/pt.json").then(() => Nothing)),
  es: dynamic(() => import("@/messages/es.json").then(() => Nothing)),
  de: dynamic(() => import("@/messages/de.json").then(() => Nothing)),
  af: dynamic(() => import("@/messages/af.json").then(() => Nothing)),
  zu: dynamic(() => import("@/messages/zu.json").then(() => Nothing)),
};

// One promise per language, so `use` is handed the same one on every render.
const asked = new Map<Locale, Promise<AbstractIntlMessages>>();
function messagesOf(locale: Locale) {
  let messages = asked.get(locale);
  if (!messages) asked.set(locale, (messages = FILES[locale]().then((file) => file.default)));
  return messages;
}

/**
 * The page's language for the client components under it. It sits under the root layout's provider, which gives the
 * locale, clock and time zone. One component for every language, so a change of language swaps the translations in
 * place once the new ones have arrived, and nothing under it is drawn again from scratch.
 */
export function LocaleMessages({ children }: { children: ReactNode }) {
  const locale = useLocale() as Locale;
  const Preload = PRELOAD[locale];
  return (
    <NextIntlClientProvider locale={locale} messages={use(messagesOf(locale))}>
      <Preload />
      {children}
    </NextIntlClientProvider>
  );
}
