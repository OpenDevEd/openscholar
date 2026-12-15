"use client";
import { useRef } from "react";
import { unstable_serialize, useSWRConfig } from "swr";
import useSWRInfinite, { type SWRInfiniteConfiguration } from "swr/infinite";
import { OpenAlexLimitedError } from "@/lib/openalex/limited";

/** Continue the list the reader sees. Only Show more reuses its first page and cursor.
 * SWR can still refresh the list on arrival, focus, reconnect or an explicit retry. */
export function useResultPages<Page, Key extends readonly [string, ...unknown[]]>(
  keyFor: (index: number, previous: Page | null) => Key | null,
  read: (key: Key) => Promise<Page>,
  options?: SWRInfiniteConfiguration<Page>,
) {
  const { cache, onErrorRetry } = useSWRConfig();
  const appending = useRef<{ key: string; first: Page | undefined } | null>(null);
  const pages = useSWRInfinite(keyFor, async key => {
    const held = appending.current;
    if (held?.first && held.key === unstable_serialize(key)) return held.first;
    return read(key);
  }, {
    ...options,
    onErrorRetry(error, key, config, revalidate, retry) {
      // When results are already visible, let the reader spend the next
      // allowance on Show more. Keep automatic recovery on first load.
      if (error instanceof OpenAlexLimitedError && (cache.get(key)?.data || config.fallbackData)) return;
      (options?.onErrorRetry ?? onErrorRetry)(error, key, config, revalidate, retry);
    },
  });

  async function showMore(refreshFirst = false) {
    const data = pages.data;
    if (!data?.length || pages.isValidating || !keyFor(data.length, data[data.length - 1])) return;
    const key = unstable_serialize(keyFor(0, null));
    if (!key || appending.current?.key === key) return;
    const request = { key, first: refreshFirst ? undefined : data[0] };
    // setSize starts revalidation synchronously. The guard covers that call
    // and rapid repeat presses. isValidating covers the pending network read.
    appending.current = request;
    try {
      // A failed append can leave SWR's requested size ahead of the loaded pages.
      await pages.setSize(data.length + 1);
    } finally {
      if (appending.current === request) appending.current = null;
    }
  }
  return { pages, showMore };
}
