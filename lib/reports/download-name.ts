import { isAuthor, personName, type Author } from "./report";

type Byline = Pick<Author, "name" | "organisation" | "kind" | "given" | "family">;
type Details = { authors: Byline[]; title: string; date: string };

// Bound bytes, not UTF-16 units, so even a long non-Latin title leaves room for the year, key and extension.
function fragment(text: string, budget: number) {
  const safe = text.normalize("NFC").replace(/[\p{Cc}\p{Cs}<>:"/\\|?*\u202a-\u202e\u2066-\u2069]+/gu, " ").replace(/\s+/gu, " ").trim().replace(/^[. ]+/, "");
  let kept = "";
  const encoder = new TextEncoder();
  for (const char of safe) {
    budget -= encoder.encode(char).length;
    if (budget < 0) break;
    kept += char;
  }
  return kept.replace(/[. ]+$/, "");
}

function credit(author: Byline) {
  const family = personName(author)?.family;
  return fragment(family || author.name.match(/\(([\p{L}\d-]{2,20})\)\s*$/u)?.[1] || author.name, 36);
}

/** The name offered to readers, independent of storage, archive names and author profile matches. */
export function reportPdfName(key: string, metadata?: Details) {
  if (!metadata) return `${key}.pdf`;
  const names = metadata.authors.filter(isAuthor).map(credit).filter(Boolean);
  const byline = names.length > 2 ? `${names[0]} et al` : names.join(" and ");
  const year = metadata.date.match(/^\d{4}/)?.[0];
  return [byline, fragment(metadata.title, 128), year, key].filter(Boolean).join(" - ") + ".pdf";
}
