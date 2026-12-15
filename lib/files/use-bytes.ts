import { useFormatter } from "next-intl";

/**
 * A file's size as the reader's language writes it: gigabytes, megabytes or kilobytes, counted in 1,024s as the limits
 * are (lib/files/limits.ts), so a file just under one never reads as over it.
 */
export function fileSizes(format: ReturnType<typeof useFormatter>) {
  return (n: number) =>
    n >= 1024 ** 3
      ? format.number(n / 1024 ** 3, { style: "unit", unit: "gigabyte", minimumFractionDigits: 1, maximumFractionDigits: 1 })
      : n > 1024 * 1024
        ? format.number(n / 1024 / 1024, { style: "unit", unit: "megabyte", minimumFractionDigits: 1, maximumFractionDigits: 1 })
        : format.number(Math.max(1, Math.round(n / 1024)), { style: "unit", unit: "kilobyte" });
}

export function useBytes() {
  return fileSizes(useFormatter());
}
