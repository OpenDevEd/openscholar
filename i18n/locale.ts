"use server";

import { cookies } from "next/headers";
import { isLocale, localeCookie, type Locale } from "./config";

export async function setLocale(locale: Locale): Promise<void> {
  if (!isLocale(locale)) {
    throw new Error(`Invalid locale: ${locale}`);
  }
  const cookieStore = await cookies();
  cookieStore.set({ ...localeCookie, value: locale });
}
