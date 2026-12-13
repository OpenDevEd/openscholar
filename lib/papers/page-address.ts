import { CITATION_FILES, type CitationFile } from "@/lib/citations/formats";
import { legacyPaperRef, paperTitle, type PaperNames } from "./paper-ref";

/** A paper page's ID: one of our index (OS…), an OpenAlex work (W…), which redirects to ours, or a report published on Openscholar (R…). */
const PAGE_ID = /^(OS|W|R)(\d+)$/i;

/** The bare ID a paper page takes, upper-cased, or null for anything else. */
export function paperPageId(raw: string): string | null {
  const match = PAGE_ID.exec(raw.trim().split("/").at(-1) ?? "");
  return match ? `${match[1]!.toUpperCase()}${match[2]}` : null;
}

/** Bare work pages normally move to their titled address. Reports need the page's withdrawal check first. */
export function barePaperRequest(pathname: string, search: string) {
  if (!pathname.startsWith("/papers/")) return null;
  const id = pathname.slice("/papers/".length, pathname.endsWith("/") ? -1 : undefined);
  const kind = PAGE_ID.exec(id)?.[1]?.toUpperCase();
  if (kind !== "OS" && kind !== "W") return null;
  const via = new URLSearchParams(search).getAll("via");
  return { id, via: via.length === 1 ? via[0] : undefined };
}

/** The words of a title as they read in an address: letters and digits of any script, joined by dashes, cut at a word. */
export function paperSlug(title: string | null | undefined): string {
  const words = (title ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
  let slug = "";
  for (const word of words) {
    if (slug && slug.length + word.length + 1 > 80) break;
    slug = slug ? `${slug}-${word}` : word.slice(0, 80);
  }
  return slug;
}

type PaperId = { id: string; openscholar_id?: string };
type PaperName = PaperId & PaperNames;

/** Link to our own ID even when the work also carries an OpenAlex ID. */
export function ownIdOf(paper: PaperId) {
  const id = paper.openscholar_id ?? paper.id;
  return id.slice(id.lastIndexOf("/") + 1);
}

/** Headers need the encoded slug. Next may give the page the decoded one. */
function pathForSlug(id: string, slug: string) {
  return slug ? `/papers/${id}/${encodeURIComponent(slug)}` : `/papers/${id}`;
}

export function paperPath(id: string, title: string | null | undefined) {
  return pathForSlug(id, paperSlug(title));
}

/** Resolve the address once for the redirect, metadata and structured data. */
export function paperAddress(paper: PaperName) {
  const id = ownIdOf(paper);
  const title = paperTitle(paper);
  const slug = paperSlug(title);
  return { id, title, slug, path: pathForSlug(id, slug) };
}

/**
 * A search result's own page here, for a paper from OpenAlex or our index, or a report published on Openscholar; null
 * for one that lives elsewhere (a community's record, Zotero, an upload). Named by our ID when the paper carries it, so
 * the link needs no redirect.
 */
export function ourPaperPage(paper: PaperName): string | null {
  const ref = legacyPaperRef(paper.id);
  if (ref?.source === "report") return paperPath(ref.key, paperTitle(paper));
  if (ref?.source !== "openalex" && ref?.source !== "openscholar") return null;
  return paperPath(ownIdOf({ id: ref.work, openscholar_id: paper.openscholar_id }), paperTitle(paper));
}

/** Where a paper's citation file is served: beside its page, named by its kind. */
export const citeFilePath = (id: string, kind: CitationFile) => `/papers/${id}/cite.${CITATION_FILES[kind].extension}`;
