import { isAuthor, personName, type Author } from "./report";

type Byline = Pick<Author, "name" | "organisation" | "kind" | "given" | "family">;
type Details = { authors: Byline[]; title: string; date: string };

// A letter or digit of a script that puts spaces between words. Chinese, Japanese, Thai and their like don't, so any
// of their characters is a place a name can end.
const SPACED = String.raw`(?:(?![\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}])[\p{L}\p{M}\p{N}])`;
const SPACED_CHAR = new RegExp(`^${SPACED}$`, "u");
const SPACED_WORD_END = new RegExp(`${SPACED}+$`, "u");

// Bound bytes, not UTF-16 units, so even a long non-Latin title leaves room for the year, key and extension.
function fragment(text: string, budget: number) {
  const safe = text.normalize("NFC").replace(/[\p{Cc}\p{Cs}<>:"/\\|?*\u202a-\u202e\u2066-\u2069]+/gu, " ").replace(/\s+/gu, " ").trim().replace(/^[. ]+/, "");
  let kept = "";
  let next: string | undefined;
  const encoder = new TextEncoder();
  for (const char of safe) {
    budget -= encoder.encode(char).length;
    if (budget < 0) {
      next = char;
      break;
    }
    kept += char;
  }
  if (next !== undefined) {
    // A shortened name ends on a whole word ("\u2026for the Blind", not "\u2026for the Blind & Vi"), unless that word is all it
    // has, and without a separator left hanging ("UK &", "Smith-"). A word's own symbols stay ("C++").
    const whole = SPACED_CHAR.test(next) ? kept.replace(SPACED_WORD_END, "") : kept;
    if (whole.trim()) kept = whole;
    kept = kept.replace(/(?:\s+[\p{P}\p{S}]+)+\s*$/u, "").replace(/[\s,;\p{Pd}]+$/u, "");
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
