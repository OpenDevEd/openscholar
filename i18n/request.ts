import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { isLocale, localeCookie, locales, defaultLocale, type Locale } from "./config";
import { detectLocaleFromAcceptLanguage } from "./locale-detection";

export { locales, defaultLocale };
export type { Locale };

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const raw = cookieStore.get(localeCookie.name)?.value;
  const locale = isLocale(raw) ? raw : detectLocaleFromAcceptLanguage((await headers()).get("accept-language"));

  let messages: Record<string, unknown>;
  try {
    messages = (await import(`../messages/${locale}.json`)).default;
  } catch {
    messages = (await import("../messages/en-US.json")).default;
  }

  return {
    locale,
    messages,
    // One clock for the server's render and the browser's, so a relative time ("3 days ago") reads the same in both.
    now: new Date(),
    getMessageFallback({ namespace, key }) {
      return `${namespace}.${key}`;
    },
  };
});
