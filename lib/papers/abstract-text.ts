/**
 * A tag as publishers mark abstracts up (<jats:p>, <inline-formula>, <tex-math notation="LaTeX">): a name right after
 * `<`, then only attributes written name="value", so "p < 0.05" and "x<y and z>0" stay.
 */
const TAG = /<\/?[A-Za-z][\w:.-]*(?:\s+[\w:.-]+="[^"]*")*\s*\/?>/g;

/** An abstract as words: its publisher's markup left out, its text kept. */
export const plainAbstract = (text: string) => text.replace(TAG, " ").replace(/\s{2,}/g, " ").trim();

export type WordIndex = Record<string, number[]>;
type Positions = "all" | "last" | "slots";

function placesOf(index: WordIndex, word: string, positions: Positions) {
  const places = index[word];
  // A missed report search must not be taken for evidence that the report is new.
  if (positions === "all" && !Array.isArray(places)) throw new TypeError("Expected a list of word positions");
  return places;
}

// Only overviews read array slots, so ignore positions that aren't array indices there.
// Extraction takes the last word at any position. Search and reports keep every word.
function sortedAbstract(index: WordIndex, words: string[], positions: Positions) {
  const entries: { place: number; word: string }[] = [];
  for (const word of words) {
    for (const position of placesOf(index, word, positions)) {
      // A slot may arrive as "1". As on an array, "01" is a different key and isn't a slot.
      const place = positions === "slots" ? Number(position) : position;
      if (positions === "slots" && (!Number.isInteger(place) || place < 0 || place >= 2 ** 32 - 1 || String(place) !== String(position))) continue;
      entries.push({ place, word });
    }
  }
  entries.sort((a, b) => a.place - b.place);
  const kept = positions === "all" ? entries : entries.filter(({ place }, i) => place !== entries[i + 1]?.place);
  return kept.map(({ word }) => word).join(" ");
}

/** OpenAlex normally numbers the words from zero without gaps. Put each word straight in its place. */
export function rawAbstract(index: WordIndex | null | undefined, positions: Positions = "all") {
  if (!index) return "";
  const words = Object.keys(index);
  const text = new Array<string>(words.length);
  let filled = 0;
  for (const word of words) {
    for (const place of placesOf(index, word, positions)) {
      // Leave room for repeated words, but never size an array from an arbitrary provider offset.
      if (!Number.isInteger(place) || place < 0 || place >= words.length * 8) return sortedAbstract(index, words, positions);
      const previous = text[place];
      if (previous === undefined) filled++;
      text[place] = previous !== undefined && positions === "all" ? previous + " " + word : word;
    }
  }
  return (filled === text.length ? text : text.filter((word) => word !== undefined)).join(" ");
}

export const abstractFromIndex = (index: WordIndex) => plainAbstract(rawAbstract(index));
