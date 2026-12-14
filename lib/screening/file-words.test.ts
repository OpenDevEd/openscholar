// A file's English (lib/screening/file-words/words.json) is a copy of the pages' own words, kept apart so a file
// doesn't load every message: it must say what the English pages say.
import { expect, it } from "vitest";
import FILE_WORDS from "@/lib/screening/file-words/words.json";
import FILE_EFFORTS from "@/lib/screening/file-words/efforts.json";
import US from "@/messages/en-US.json";
import GB from "@/messages/en-GB.json";

it("names everything as the English pages do", () => {
  expect(FILE_WORDS).toEqual(US.screening.words);
  expect(FILE_WORDS).toEqual(GB.screening.words);
  // A JSON record can take its activity sentences from either English page.
  expect(US.screening.effects).toEqual(GB.screening.effects);
  // A model on twice is named by its effort in a file as the model picker names it.
  expect(FILE_EFFORTS).toEqual(US.settingsAi.efforts);
  expect(FILE_EFFORTS).toEqual(GB.settingsAi.efforts);
});
