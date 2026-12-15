import { isAuthor, personName, type Author } from "./report";

type Byline = Pick<Author, "name" | "organisation" | "kind" | "given" | "family">;
type Details = { authors: Byline[]; title: string; date: string };

// Bound bytes, not UTF-16 units, so even a long non-Latin title leaves room for the year, key and extension.
function fragment(text: string, budget: number) {
  const safe = text.normalize("NFC").replace(/[\p{Cc}\p{Cs}<>:"/\\|?*\u202a-\u202e\u2066-\u2069]+/gu, " ").replace(/\s+/gu, " ").trim().replace(/^[. ]+/, "");
  let kept = "";
  let cut = false;
  const encoder = new TextEncoder();
  for (const char of safe) {
    budget -= encoder.encode(char).length;
    if (budget < 0) {
      cut = char !== " ";
      break;
    }
    kept += char;
  }
  // A shortened name ends on a whole word ("\u2026for the Blind", not "\u2026for the Blind & Vi"), with no dangling "&" or
  // comma. Text without spaces (Chinese, Japanese) has no words to keep whole, so it is cut where the budget ends.
  const space = kept.lastIndexOf(" ");
  if (cut && space > kept.length / 2) kept = kept.slice(0, space).replace(/[\s\p{Pd}\p{Po}+]+$/u, "");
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
