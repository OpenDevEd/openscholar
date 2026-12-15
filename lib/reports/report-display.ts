import "server-only";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { fileSizes } from "@/lib/files/use-bytes";
import { getRegionDisplayName, type RegionNameTranslator } from "@/lib/i18n/region-names";
import { embargoDate, removalDate } from "./file-dates";
import type { readReport } from "./paper-data";
import { fileHidden, isAuthor, linkHref, supplementAddress } from "./report";

type LiveReport = Extract<Awaited<ReturnType<typeof readReport>>, { state: "live" }>;

/** A public page only needs the credits, places, references and files it displays. Format the labels
 * here so a browser with different date and place names can reuse the server's text. */
export async function reportDisplay(report: LiveReport) {
  const { metadata, fileAccess } = report;
  const [t, places, locale, format] = await Promise.all([
    getTranslations("publishReports.page"),
    getTranslations("searchFilters"),
    getLocale(),
    getFormatter(),
  ]);
  const bytes = fileSizes(format);
  // Zenodo keeps a readers-only file back even when we can show it under the cover.
  const held = fileAccess.mode !== "open" ? {
    onCover: fileHidden(fileAccess),
    note: fileAccess.mode === "embargo"
      ? t("fileUntil", { date: embargoDate(format, fileAccess.until) })
      : t("filePrivate"),
  } : undefined;

  const supplements = (metadata.supplements ?? []).map(({ id, title, description, file, removedAt, url }) => {
    const gone = removedAt !== undefined;
    const href = gone ? null : file ? (report.pdfUrl ? supplementAddress(report.key, id) : null) : url ? linkHref(url) : null;
    return {
      id, title, href,
      description: gone ? "" : description,
      file: file ? { name: file.name, size: bytes(file.bytes) } : null,
      address: !file && url !== title ? url : undefined,
      removed: gone ? t("supplementRemoved", { date: removalDate(format, removedAt) }) : null,
    };
  });
  return {
    held,
    main: {
      // Credit all other contributors, and authors with a named role.
      credited: metadata.authors.flatMap((person) => {
        const { name, openalexId, roles } = person;
        const kind = isAuthor(person) ? undefined : person.kind;
        return kind || roles.length ? [{ name, openalexId, roles, kind }] : [];
      }),
      links: metadata.relations.flatMap(({ target, kind }) => {
        const href = linkHref(target);
        return href ? [{ target, kind, href }] : [];
      }),
      // Prefer the references as written, otherwise list their DOIs.
      cited: metadata.citations ?? metadata.references.map((doi) => ({ text: "", doi })),
      supplements,
      supplementsHeld: supplements.some(({ file, removed, href }) => file && removed === null && !href),
    },
    side: {
      countries: metadata.countries.map((code) => ({ code, name: getRegionDisplayName(code, locale, places as RegionNameTranslator) })),
      studyDesigns: metadata.studyDesigns,
    },
  };
}

export type ReportDisplay = Awaited<ReturnType<typeof reportDisplay>>;
