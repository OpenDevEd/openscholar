type Direction = "ltr" | "rtl";

/** Words set together in the other direction from the line's (`dir`), or a word in the line's own flow. */
export type WordRun<T> = { dir?: Direction; words: T[] };

/** Letters of the scripts written from right to left. */
const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u;

/** A word's direction: its first letter's, and none for a word without one, such as a number or a dash. */
function directionOf(text: string): Direction | undefined {
  const letter = /\p{L}/u.exec(text)?.[0];
  return letter === undefined ? undefined : RIGHT_TO_LEFT.test(letter) ? "rtl" : "ltr";
}

/** The direction a browser gives a text with `dir="auto"`: its first letter's. */
export const lineDirection = (text: string): Direction => directionOf(text) ?? "ltr";

/**
 * A question's words in the runs a browser would set them in. A headline that puts each word in a box of its own (to
 * move it) loses the browser's ordering of mixed directions, as boxes in a row follow only the row's direction: an
 * English name in an Arabic question would read backwards. The line takes `base`, or the direction of its first word
 * that has one, as `dir="auto"` does; a stretch in the other direction is one run, to be set in its own direction inside
 * the line. Words with no direction join it between two of its words, and a number after a left-to-right one joins it,
 * as Unicode's bidirectional rules have them (N1, W7).
 */
export function wordRuns<T extends { text: string }>(words: readonly T[], base?: Direction): WordRun<T>[] {
  const line = base ?? words.map((word) => directionOf(word.text)).find(Boolean) ?? "ltr";
  const runs: WordRun<T>[] = [];
  let run: { dir: Direction; words: T[] } | null = null;
  // Words with no direction met in a run, until it's known whether the run goes on past them.
  let held: T[] = [];
  for (const word of words) {
    const direction = directionOf(word.text);
    if (run && (direction === run.dir || (!direction && run.dir === "ltr" && /\p{Nd}/u.test(word.text)))) {
      run.words.push(...held, word);
      held = [];
    } else if (run && !direction) {
      held.push(word);
    } else {
      if (run) runs.push(run);
      runs.push(...held.map((was) => ({ words: [was] })));
      held = [];
      run = direction && direction !== line ? { dir: direction, words: [word] } : null;
      if (!run) runs.push({ words: [word] });
    }
  }
  if (run) runs.push(run);
  runs.push(...held.map((was) => ({ words: [was] })));
  return runs;
}
